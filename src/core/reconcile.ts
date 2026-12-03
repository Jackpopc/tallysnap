import type {
  AuditSummary,
  CellValue,
  ColumnMapping,
  MatchStatus,
  ReconcileOptions,
  ReconcileResult,
  ReconcileRow,
  SheetTable,
} from './types';
import {
  buildCompositeKey,
  diffDays,
  formatIsoDate,
  parseAmount,
  parseDate,
} from './normalize';
import { entitySimilarity } from './similarity';

const DEFAULT_OPTIONS: Required<ReconcileOptions> = {
  amountTolerance: 0.01,
  amountTolerancePercent: 0,
  dateToleranceDays: 3,
  fuzzyThreshold: 0.82,
  ignoreCase: true,
  stripLegalSuffixes: true,
  stripPunctuation: true,
  normalizeWhitespace: true,
  normalizeNumericKeys: true,
  allowSignFlip: false,
  customAliases: {},
};

interface ParsedRecord {
  index: number;
  rawEntity: string;
  normEntity: string;
  amount: number | null;
  date: Date | null;
  dateIso: string | null;
  ref: string;
  rawRow: CellValue[];
}

function resolveKeyCols(primary: number, multi?: number[]): number[] {
  if (multi && multi.length > 0) return multi;
  return primary >= 0 ? [primary] : [0];
}

function parseTableRecords(
  table: SheetTable,
  keyCols: number[],
  amountCol: number,
  dateCol: number | null | undefined,
  refCol: number | null | undefined,
  opts: Required<ReconcileOptions>
): ParsedRecord[] {
  return table.rows.map((row, index) => {
    const key = buildCompositeKey(row, keyCols, opts);
    const amount = amountCol >= 0 ? parseAmount(row[amountCol]) : null;
    const date = dateCol !== null && dateCol !== undefined && dateCol >= 0 ? parseDate(row[dateCol]) : null;
    const refCell = refCol !== null && refCol !== undefined && refCol >= 0 ? row[refCol] : '';
    const ref = refCell === null || refCell === undefined ? '' : String(refCell).trim();

    return {
      index,
      rawEntity: key.raw,
      normEntity: key.normalized,
      amount,
      date,
      dateIso: formatIsoDate(date),
      ref,
      rawRow: row,
    };
  });
}

function isAmountWithinTolerance(
  leftAmt: number | null,
  rightAmt: number | null,
  opts: Required<ReconcileOptions>
): { exact: boolean; withinTolerance: boolean; diff: number | null } {
  if (leftAmt === null && rightAmt === null) {
    return { exact: true, withinTolerance: true, diff: 0 };
  }
  if (leftAmt === null || rightAmt === null) {
    return { exact: false, withinTolerance: false, diff: null };
  }

  let effectiveRight = rightAmt;
  if (opts.allowSignFlip && leftAmt !== 0 && rightAmt !== 0 && Math.sign(leftAmt) !== Math.sign(rightAmt)) {
    effectiveRight = -rightAmt;
  }

  const diff = Number((leftAmt - effectiveRight).toFixed(4));
  const absDiff = Math.abs(diff);

  if (absDiff === 0) {
    return { exact: true, withinTolerance: true, diff: 0 };
  }

  const pctLimit =
    opts.amountTolerancePercent > 0
      ? Math.max(Math.abs(leftAmt), Math.abs(effectiveRight)) * opts.amountTolerancePercent
      : 0;
  const maxAllowed = Math.max(opts.amountTolerance, pctLimit);

  return {
    exact: false,
    withinTolerance: absDiff <= maxAllowed,
    diff,
  };
}

function extractLookupValues(
  rightTable: SheetTable,
  rightRow: CellValue[] | undefined,
  lookupCols?: number[]
): Record<string, CellValue> | undefined {
  if (!rightRow || !lookupCols || lookupCols.length === 0) return undefined;
  const out: Record<string, CellValue> = {};
  for (const colIdx of lookupCols) {
    const header = rightTable.headers[colIdx] ?? `Col ${colIdx + 1}`;
    out[header] = rightRow[colIdx] ?? '';
  }
  return out;
}

export function reconcileTables(
  leftTable: SheetTable,
  rightTable: SheetTable,
  mapping: ColumnMapping,
  options: ReconcileOptions = {}
): ReconcileResult {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const opts: Required<ReconcileOptions> = {
    ...DEFAULT_OPTIONS,
    ...options,
    customAliases: options.customAliases ?? {},
  };

  const leftKeyCols = resolveKeyCols(mapping.leftEntityCol, mapping.leftKeyCols);
  const rightKeyCols = resolveKeyCols(mapping.rightEntityCol, mapping.rightKeyCols);
  const hasAmounts = mapping.leftAmountCol >= 0 && mapping.rightAmountCol >= 0;

  const leftRecords = parseTableRecords(
    leftTable,
    leftKeyCols,
    mapping.leftAmountCol,
    mapping.leftDateCol,
    mapping.leftRefCol,
    opts
  );
  const rightRecords = parseTableRecords(
    rightTable,
    rightKeyCols,
    mapping.rightAmountCol,
    mapping.rightDateCol,
    mapping.rightRefCol,
    opts
  );

  const matchedLeft = new Set<number>();
  const matchedRight = new Set<number>();
  const resultRows: ReconcileRow[] = [];

  const rightByNorm = new Map<string, ParsedRecord[]>();
  for (const r of rightRecords) {
    if (!r.normEntity) continue;
    const list = rightByNorm.get(r.normEntity);
    if (list) list.push(r);
    else rightByNorm.set(r.normEntity, [r]);
  }

  const pushPair = (
    left: ParsedRecord,
    right: ParsedRecord,
    status: MatchStatus,
    confidence: number,
    diff: number | null,
    dateDiff: number | null,
    reason: string
  ) => {
    matchedLeft.add(left.index);
    matchedRight.add(right.index);
    resultRows.push({
      id: `L${left.index}-R${right.index}`,
      status,
      confidence: Math.round(confidence),
      leftRowIndex: left.index,
      rightRowIndex: right.index,
      leftEntity: left.rawEntity,
      rightEntity: right.rawEntity,
      normalizedLeftEntity: left.normEntity,
      normalizedRightEntity: right.normEntity,
      leftAmount: left.amount,
      rightAmount: right.amount,
      amountDiff: diff,
      leftDate: left.dateIso,
      rightDate: right.dateIso,
      dateDiffDays: dateDiff,
      leftRef: left.ref,
      rightRef: right.ref,
      reason,
      lookupValues: extractLookupValues(rightTable, right.rawRow, mapping.rightLookupCols),
      leftRawRow: left.rawRow,
      rightRawRow: right.rawRow,
    });
  };

  // Pass 1: Exact normalized key + exact/tolerance amount
  for (const l of leftRecords) {
    if (matchedLeft.has(l.index) || !l.normEntity) continue;
    const candidates = rightByNorm.get(l.normEntity);
    if (!candidates) continue;

    let bestCandidate: { r: ParsedRecord; exact: boolean; diff: number | null; dateDiff: number | null; score: number } | null = null;

    for (const r of candidates) {
      if (matchedRight.has(r.index)) continue;
      if (hasAmounts) {
        const amtCheck = isAmountWithinTolerance(l.amount, r.amount, opts);
        if (!amtCheck.withinTolerance) continue;

        const dDiff = diffDays(l.date, r.date);
        const dateScore = dDiff === null ? 0 : dDiff <= opts.dateToleranceDays ? 10 - dDiff : -dDiff;
        const score = (amtCheck.exact ? 100 : 80) + dateScore;

        if (!bestCandidate || score > bestCandidate.score) {
          bestCandidate = { r, exact: amtCheck.exact, diff: amtCheck.diff, dateDiff: dDiff, score };
        }
      } else {
        const dDiff = diffDays(l.date, r.date);
        bestCandidate = { r, exact: true, diff: 0, dateDiff: dDiff, score: 100 };
        break;
      }
    }

    if (bestCandidate) {
      const status: MatchStatus = bestCandidate.exact ? 'EXACT_MATCH' : 'TOLERANCE_MATCH';
      const conf = bestCandidate.exact ? 100 : 95;
      const reason = bestCandidate.exact
        ? 'Normalized key and value match'
        : `Normalized key match; amount within tolerance (Δ=${bestCandidate.diff})`;
      pushPair(l, bestCandidate.r, status, conf, bestCandidate.diff, bestCandidate.dateDiff, reason);
    }
  }

  // Pass 2: Fuzzy key + amount within tolerance
  for (const l of leftRecords) {
    if (matchedLeft.has(l.index) || !l.normEntity) continue;

    let best: {
      r: ParsedRecord;
      sim: number;
      diff: number | null;
      dateDiff: number | null;
      score: number;
    } | null = null;

    for (const r of rightRecords) {
      if (matchedRight.has(r.index) || !r.normEntity) continue;
      let diff: number | null = 0;
      if (hasAmounts) {
        const amtCheck = isAmountWithinTolerance(l.amount, r.amount, opts);
        if (!amtCheck.withinTolerance) continue;
        diff = amtCheck.diff;
      }

      const sim = entitySimilarity(l.normEntity, r.normEntity);
      if (sim < opts.fuzzyThreshold) continue;

      const dDiff = diffDays(l.date, r.date);
      const datePenalty = dDiff !== null && dDiff > opts.dateToleranceDays ? 0.05 : 0;
      const score = sim - datePenalty;

      if (!best || score > best.score) {
        best = { r, sim, diff, dateDiff: dDiff, score };
      }
    }

    if (best) {
      const conf = Math.min(94, Math.max(60, best.sim * 100));
      const reason = `Fuzzy key match (${Math.round(best.sim * 100)}% similarity)`;
      pushPair(l, best.r, 'FUZZY_MATCH', conf, best.diff, best.dateDiff, reason);
    }
  }

  // Pass 3: Exact or strong fuzzy key, but amount mismatch
  if (hasAmounts) {
    for (const l of leftRecords) {
      if (matchedLeft.has(l.index) || !l.normEntity) continue;

      let best: { r: ParsedRecord; sim: number; diff: number | null; dateDiff: number | null } | null = null;

      for (const r of rightRecords) {
        if (matchedRight.has(r.index) || !r.normEntity) continue;
        const sim = l.normEntity === r.normEntity ? 1 : entitySimilarity(l.normEntity, r.normEntity);
        if (sim < Math.max(0.88, opts.fuzzyThreshold)) continue;

        const dDiff = diffDays(l.date, r.date);
        const diff =
          l.amount !== null && r.amount !== null ? Number((l.amount - r.amount).toFixed(4)) : null;

        if (!best || sim > best.sim) {
          best = { r, sim, diff, dateDiff: dDiff };
        }
      }

      if (best) {
        const conf = Math.round(best.sim * 70);
        const reason =
          best.diff !== null
            ? `Key matched (${Math.round(best.sim * 100)}%), amount differs by ${best.diff}`
            : `Key matched (${Math.round(best.sim * 100)}%), one side missing amount`;
        pushPair(l, best.r, 'AMOUNT_MISMATCH', conf, best.diff, best.dateDiff, reason);
      }
    }
  }

  // Pass 4: Left-only and Right-only
  for (const l of leftRecords) {
    if (matchedLeft.has(l.index)) continue;
    resultRows.push({
      id: `L${l.index}-NONE`,
      status: 'LEFT_ONLY',
      confidence: 0,
      leftRowIndex: l.index,
      rightRowIndex: null,
      leftEntity: l.rawEntity,
      rightEntity: '',
      normalizedLeftEntity: l.normEntity,
      normalizedRightEntity: '',
      leftAmount: l.amount,
      rightAmount: null,
      amountDiff: l.amount,
      leftDate: l.dateIso,
      rightDate: null,
      dateDiffDays: null,
      leftRef: l.ref,
      rightRef: '',
      reason: `Only in ${leftTable.name}`,
      leftRawRow: l.rawRow,
    });
  }

  for (const r of rightRecords) {
    if (matchedRight.has(r.index)) continue;
    resultRows.push({
      id: `NONE-R${r.index}`,
      status: 'RIGHT_ONLY',
      confidence: 0,
      leftRowIndex: null,
      rightRowIndex: r.index,
      leftEntity: '',
      rightEntity: r.rawEntity,
      normalizedLeftEntity: '',
      normalizedRightEntity: r.normEntity,
      leftAmount: null,
      rightAmount: r.amount,
      amountDiff: r.amount !== null ? -r.amount : null,
      leftDate: null,
      rightDate: r.dateIso,
      dateDiffDays: null,
      leftRef: '',
      rightRef: r.ref,
      reason: `Only in ${rightTable.name}`,
      lookupValues: extractLookupValues(rightTable, r.rawRow, mapping.rightLookupCols),
      rightRawRow: r.rawRow,
    });
  }

  const order: Record<MatchStatus, number> = {
    FUZZY_MATCH: 0,
    AMOUNT_MISMATCH: 1,
    LEFT_ONLY: 2,
    RIGHT_ONLY: 3,
    TOLERANCE_MATCH: 4,
    EXACT_MATCH: 5,
  };
  resultRows.sort((a, b) => order[a.status] - order[b.status]);

  let exactMatchCount = 0;
  let toleranceMatchCount = 0;
  let fuzzyMatchCount = 0;
  let amountMismatchCount = 0;
  let leftOnlyCount = 0;
  let rightOnlyCount = 0;
  let matchedAmountLeft = 0;
  let matchedAmountRight = 0;

  for (const row of resultRows) {
    switch (row.status) {
      case 'EXACT_MATCH':
        exactMatchCount++;
        matchedAmountLeft += row.leftAmount ?? 0;
        matchedAmountRight += row.rightAmount ?? 0;
        break;
      case 'TOLERANCE_MATCH':
        toleranceMatchCount++;
        matchedAmountLeft += row.leftAmount ?? 0;
        matchedAmountRight += row.rightAmount ?? 0;
        break;
      case 'FUZZY_MATCH':
        fuzzyMatchCount++;
        matchedAmountLeft += row.leftAmount ?? 0;
        matchedAmountRight += row.rightAmount ?? 0;
        break;
      case 'AMOUNT_MISMATCH':
        amountMismatchCount++;
        break;
      case 'LEFT_ONLY':
        leftOnlyCount++;
        break;
      case 'RIGHT_ONLY':
        rightOnlyCount++;
        break;
    }
  }

  const leftTotalAmount = leftRecords.reduce((acc, r) => acc + (r.amount ?? 0), 0);
  const rightTotalAmount = rightRecords.reduce((acc, r) => acc + (r.amount ?? 0), 0);
  const matchedPairs = exactMatchCount + toleranceMatchCount + fuzzyMatchCount;
  const denom = Math.max(leftRecords.length, rightRecords.length, 1);
  const end = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const summary: AuditSummary = {
    leftTableName: leftTable.name,
    rightTableName: rightTable.name,
    leftTotalRows: leftRecords.length,
    rightTotalRows: rightRecords.length,
    exactMatchCount,
    toleranceMatchCount,
    fuzzyMatchCount,
    amountMismatchCount,
    leftOnlyCount,
    rightOnlyCount,
    leftTotalAmount: Number(leftTotalAmount.toFixed(2)),
    rightTotalAmount: Number(rightTotalAmount.toFixed(2)),
    matchedAmountLeft: Number(matchedAmountLeft.toFixed(2)),
    matchedAmountRight: Number(matchedAmountRight.toFixed(2)),
    netDiscrepancy: Number((leftTotalAmount - rightTotalAmount).toFixed(2)),
    matchRatePercent: Number(((matchedPairs / denom) * 100).toFixed(1)),
    durationMs: Math.max(1, Math.round(end - start)),
  };

  return { summary, rows: resultRows, options: opts };
}
