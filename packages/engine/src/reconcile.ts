import { diffDays, normalizeText, parseAmount, parseDate, roundCurrency } from './normalize.js';
import { entitySimilarity } from './similarity.js';
import type {
  AuditSummary,
  CellValue,
  ColumnMapping,
  MatchStatus,
  ReconcileOptions,
  ReconcileResult,
  ReconcileRow,
  SheetTable
} from './types.js';

interface PreparedRow {
  rowIndex: number;
  rawRow: CellValue[];
  rawEntity: string;
  normEntity: string;
  amount: number | null;
  date: Date | null;
  dateIso: string | null;
  rawRef: string;
  normRef: string;
}

const DEFAULT_OPTIONS: Required<ReconcileOptions> = {
  amountTolerance: 0.01,
  amountTolerancePercent: 0,
  dateToleranceDays: 3,
  fuzzyThreshold: 0.82,
  ignoreCase: true,
  stripLegalSuffixes: true,
  stripPunctuation: true,
  normalizeWhitespace: true,
  allowSignFlip: false,
  customAliases: {}
};

function resolveOptions(options?: ReconcileOptions): Required<ReconcileOptions> {
  return {
    ...DEFAULT_OPTIONS,
    ...options,
    customAliases: options?.customAliases ?? {}
  };
}

function prepareTable(
  table: SheetTable,
  entityCol: number,
  amountCol: number,
  dateCol: number | null | undefined,
  refCol: number | null | undefined,
  opts: Required<ReconcileOptions>
): PreparedRow[] {
  const prepared: PreparedRow[] = [];

  for (let i = 0; i < table.rows.length; i++) {
    const row = table.rows[i] ?? [];
    const entityCell = row[entityCol];
    const amountCell = row[amountCol];
    const dateCell = dateCol !== null && dateCol !== undefined ? row[dateCol] : undefined;
    const refCell = refCol !== null && refCol !== undefined ? row[refCol] : undefined;

    const rawEntity = entityCell !== null && entityCell !== undefined ? String(entityCell).trim() : '';
    const normEntity = normalizeText(entityCell, opts);
    const amount = parseAmount(amountCell);
    const parsedDate = parseDate(dateCell);
    const rawRef = refCell !== null && refCell !== undefined ? String(refCell).trim() : '';
    const normRef = rawRef.toLowerCase().replace(/[^a-z0-9]/g, '');

    // Skip completely blank trailing/spacer rows
    if (!rawEntity && amount === null && !parsedDate && !rawRef) {
      continue;
    }

    prepared.push({
      rowIndex: i,
      rawRow: row,
      rawEntity,
      normEntity,
      amount,
      date: parsedDate?.date ?? null,
      dateIso: parsedDate?.iso ?? null,
      rawRef,
      normRef
    });
  }

  return prepared;
}

function evaluateAmounts(
  leftAmt: number | null,
  rightAmt: number | null,
  opts: Required<ReconcileOptions>
): {
  exact: boolean;
  withinTolerance: boolean;
  diff: number | null;
  signFlipped: boolean;
} {
  if (leftAmt === null || rightAmt === null) {
    return { exact: false, withinTolerance: false, diff: null, signFlipped: false };
  }

  let effectiveRight = rightAmt;
  let signFlipped = false;

  if (opts.allowSignFlip && leftAmt * rightAmt < 0) {
    effectiveRight = -rightAmt;
    signFlipped = true;
  }

  const diff = roundCurrency(leftAmt - effectiveRight);
  const absDiff = Math.abs(diff);

  if (absDiff <= 0.001) {
    return { exact: true, withinTolerance: true, diff: 0, signFlipped };
  }

  const maxAllowed = Math.max(
    opts.amountTolerance,
    Math.abs(leftAmt) * opts.amountTolerancePercent
  );

  return {
    exact: false,
    withinTolerance: absDiff <= maxAllowed + 1e-9,
    diff,
    signFlipped
  };
}

function evaluateDates(
  leftDate: Date | null,
  rightDate: Date | null,
  toleranceDays: number
): {
  present: boolean;
  exact: boolean;
  withinTolerance: boolean;
  diffDays: number | null;
} {
  if (!leftDate || !rightDate) {
    return { present: false, exact: true, withinTolerance: true, diffDays: null };
  }
  const days = diffDays(leftDate, rightDate);
  return {
    present: true,
    exact: days === 0,
    withinTolerance: days <= toleranceDays,
    diffDays: days
  };
}

function buildMatchedRow(
  id: string,
  status: MatchStatus,
  confidence: number,
  left: PreparedRow,
  right: PreparedRow,
  amountDiff: number | null,
  dateDiffDays: number | null,
  reason: string
): ReconcileRow {
  return {
    id,
    status,
    confidence,
    leftRowIndex: left.rowIndex,
    rightRowIndex: right.rowIndex,
    leftEntity: left.rawEntity,
    rightEntity: right.rawEntity,
    normalizedLeftEntity: left.normEntity,
    normalizedRightEntity: right.normEntity,
    leftAmount: left.amount,
    rightAmount: right.amount,
    amountDiff,
    leftDate: left.dateIso,
    rightDate: right.dateIso,
    dateDiffDays,
    leftRef: left.rawRef,
    rightRef: right.rawRef,
    reason,
    leftRawRow: left.rawRow,
    rightRawRow: right.rawRow
  };
}

export function reconcileTables(
  leftTable: SheetTable,
  rightTable: SheetTable,
  mapping: ColumnMapping,
  options?: ReconcileOptions
): ReconcileResult {
  const startTime = Date.now();
  const opts = resolveOptions(options);

  const leftRows = prepareTable(
    leftTable,
    mapping.leftEntityCol,
    mapping.leftAmountCol,
    mapping.leftDateCol,
    mapping.leftRefCol,
    opts
  );
  const rightRows = prepareTable(
    rightTable,
    mapping.rightEntityCol,
    mapping.rightAmountCol,
    mapping.rightDateCol,
    mapping.rightRefCol,
    opts
  );

  const matchedLeft = new Set<number>();
  const matchedRight = new Set<number>();
  const results: ReconcileRow[] = [];
  let rowSeq = 1;
  const nextId = () => `REC-${String(rowSeq++).padStart(4, '0')}`;

  // Pass 1: Exact Reference ID Match (if ref columns are mapped)
  if (
    mapping.leftRefCol !== null &&
    mapping.leftRefCol !== undefined &&
    mapping.rightRefCol !== null &&
    mapping.rightRefCol !== undefined
  ) {
    const rightByRef = new Map<string, PreparedRow[]>();
    for (const r of rightRows) {
      if (!r.normRef) continue;
      const list = rightByRef.get(r.normRef) ?? [];
      list.push(r);
      rightByRef.set(r.normRef, list);
    }

    for (const l of leftRows) {
      if (!l.normRef) continue;
      const candidates = rightByRef.get(l.normRef);
      if (!candidates) continue;

      const available = candidates.find((c) => !matchedRight.has(c.rowIndex));
      if (!available) continue;

      const amt = evaluateAmounts(l.amount, available.amount, opts);
      const dt = evaluateDates(l.date, available.date, opts.dateToleranceDays);

      matchedLeft.add(l.rowIndex);
      matchedRight.add(available.rowIndex);

      if (amt.exact && dt.exact) {
        results.push(
          buildMatchedRow(
            nextId(),
            'EXACT_MATCH',
            100,
            l,
            available,
            amt.diff,
            dt.diffDays,
            `Matched by reference ID "${l.rawRef}"${amt.signFlipped ? ' (sign flipped)' : ''}`
          )
        );
      } else if (amt.withinTolerance && dt.withinTolerance) {
        results.push(
          buildMatchedRow(
            nextId(),
            'TOLERANCE_MATCH',
            95,
            l,
            available,
            amt.diff,
            dt.diffDays,
            `Matched by reference ID "${l.rawRef}" within tolerance`
          )
        );
      } else {
        results.push(
          buildMatchedRow(
            nextId(),
            'AMOUNT_MISMATCH',
            85,
            l,
            available,
            amt.diff,
            dt.diffDays,
            `Reference ID "${l.rawRef}" matched, but amount/date differs`
          )
        );
      }
    }
  }

  // Pass 2 & 3: Exact Normalized Entity + Amount (Exact first, then Tolerance)
  const rightByNormEntity = new Map<string, PreparedRow[]>();
  for (const r of rightRows) {
    if (matchedRight.has(r.rowIndex) || !r.normEntity) continue;
    const list = rightByNormEntity.get(r.normEntity) ?? [];
    list.push(r);
    rightByNormEntity.set(r.normEntity, list);
  }

  for (const pass of ['exact', 'tolerance'] as const) {
    for (const l of leftRows) {
      if (matchedLeft.has(l.rowIndex) || !l.normEntity) continue;
      const candidates = rightByNormEntity.get(l.normEntity);
      if (!candidates) continue;

      let bestCandidate: PreparedRow | null = null;
      let bestScore = -1;
      let bestAmt: ReturnType<typeof evaluateAmounts> | null = null;
      let bestDt: ReturnType<typeof evaluateDates> | null = null;

      for (const r of candidates) {
        if (matchedRight.has(r.rowIndex)) continue;
        const amt = evaluateAmounts(l.amount, r.amount, opts);
        const dt = evaluateDates(l.date, r.date, opts.dateToleranceDays);

        if (pass === 'exact') {
          if (!amt.exact || !dt.exact) continue;
        } else {
          if (!amt.withinTolerance || !dt.withinTolerance) continue;
        }

        const datePenalty = dt.diffDays ?? 0;
        const amtPenalty = Math.abs(amt.diff ?? 0);
        const score = 1000 - amtPenalty * 10 - datePenalty;
        if (score > bestScore) {
          bestScore = score;
          bestCandidate = r;
          bestAmt = amt;
          bestDt = dt;
        }
      }

      if (bestCandidate && bestAmt && bestDt) {
        matchedLeft.add(l.rowIndex);
        matchedRight.add(bestCandidate.rowIndex);

        const isExact = bestAmt.exact && bestDt.exact;
        const status: MatchStatus = isExact ? 'EXACT_MATCH' : 'TOLERANCE_MATCH';
        const confidence = isExact ? 99 : 92;
        const reasons: string[] = ['Exact normalized entity'];
        if (!bestAmt.exact && bestAmt.diff !== null) {
          reasons.push(`amount diff ${bestAmt.diff > 0 ? '+' : ''}${bestAmt.diff}`);
        }
        if (bestDt.present && !bestDt.exact && bestDt.diffDays !== null) {
          reasons.push(`date diff ${bestDt.diffDays}d`);
        }
        if (bestAmt.signFlipped) {
          reasons.push('sign flipped');
        }

        results.push(
          buildMatchedRow(
            nextId(),
            status,
            confidence,
            l,
            bestCandidate,
            bestAmt.diff,
            bestDt.diffDays,
            reasons.join('; ')
          )
        );
      }
    }
  }

  // Pass 4: Fuzzy Entity Match + Amount Within Tolerance (global best-pair greedy matching)
  interface FuzzyCandidatePair {
    left: PreparedRow;
    right: PreparedRow;
    similarity: number;
    score: number;
    amt: ReturnType<typeof evaluateAmounts>;
    dt: ReturnType<typeof evaluateDates>;
  }

  const fuzzyPairs: FuzzyCandidatePair[] = [];
  for (const l of leftRows) {
    if (matchedLeft.has(l.rowIndex) || !l.normEntity) continue;
    for (const r of rightRows) {
      if (matchedRight.has(r.rowIndex) || !r.normEntity) continue;

      const amt = evaluateAmounts(l.amount, r.amount, opts);
      if (!amt.withinTolerance) continue;

      const dt = evaluateDates(l.date, r.date, opts.dateToleranceDays);
      if (!dt.withinTolerance) continue;

      const sim = entitySimilarity(l.normEntity, r.normEntity);
      if (sim < opts.fuzzyThreshold) continue;

      const amtFactor = amt.exact ? 1 : 0.9;
      const dateFactor = dt.exact ? 1 : 0.92;
      const compositeScore = sim * 0.75 + amtFactor * 0.15 + dateFactor * 0.1;

      fuzzyPairs.push({ left: l, right: r, similarity: sim, score: compositeScore, amt, dt });
    }
  }

  fuzzyPairs.sort((a, b) => b.score - a.score);
  for (const pair of fuzzyPairs) {
    if (matchedLeft.has(pair.left.rowIndex) || matchedRight.has(pair.right.rowIndex)) continue;
    matchedLeft.add(pair.left.rowIndex);
    matchedRight.add(pair.right.rowIndex);

    const pct = Math.round(pair.similarity * 100);
    const confidence = Math.min(94, Math.max(60, Math.round(pair.similarity * 92)));
    const reasons = [`Fuzzy entity match (${pct}% similarity)`];
    if (!pair.amt.exact && pair.amt.diff !== null) {
      reasons.push(`amount diff ${pair.amt.diff > 0 ? '+' : ''}${pair.amt.diff}`);
    }
    if (pair.dt.present && !pair.dt.exact && pair.dt.diffDays !== null) {
      reasons.push(`date diff ${pair.dt.diffDays}d`);
    }

    results.push(
      buildMatchedRow(
        nextId(),
        'FUZZY_MATCH',
        confidence,
        pair.left,
        pair.right,
        pair.amt.diff,
        pair.dt.diffDays,
        reasons.join('; ')
      )
    );
  }

  // Pass 5: Amount Mismatch (strong entity match, but amount differs beyond tolerance)
  const mismatchPairs: FuzzyCandidatePair[] = [];
  for (const l of leftRows) {
    if (matchedLeft.has(l.rowIndex) || !l.normEntity) continue;
    for (const r of rightRows) {
      if (matchedRight.has(r.rowIndex) || !r.normEntity) continue;

      const sim = l.normEntity === r.normEntity ? 1 : entitySimilarity(l.normEntity, r.normEntity);
      if (sim < Math.max(0.88, opts.fuzzyThreshold)) continue;

      const dt = evaluateDates(l.date, r.date, opts.dateToleranceDays);
      if (!dt.withinTolerance) continue;

      const amt = evaluateAmounts(l.amount, r.amount, opts);
      const amtDiffAbs = Math.abs(amt.diff ?? 1e9);
      const score = sim * 1000 - Math.min(amtDiffAbs, 500);

      mismatchPairs.push({ left: l, right: r, similarity: sim, score, amt, dt });
    }
  }

  mismatchPairs.sort((a, b) => b.score - a.score);
  for (const pair of mismatchPairs) {
    if (matchedLeft.has(pair.left.rowIndex) || matchedRight.has(pair.right.rowIndex)) continue;
    matchedLeft.add(pair.left.rowIndex);
    matchedRight.add(pair.right.rowIndex);

    const pct = Math.round(pair.similarity * 100);
    results.push(
      buildMatchedRow(
        nextId(),
        'AMOUNT_MISMATCH',
        Math.round(pair.similarity * 80),
        pair.left,
        pair.right,
        pair.amt.diff,
        pair.dt.diffDays,
        `Entity matched (${pct}%), amount differs (${pair.amt.diff ?? 'N/A'})`
      )
    );
  }

  // Pass 6: Unmatched Left & Right
  for (const l of leftRows) {
    if (matchedLeft.has(l.rowIndex)) continue;
    results.push({
      id: nextId(),
      status: 'LEFT_ONLY',
      confidence: 0,
      leftRowIndex: l.rowIndex,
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
      leftRef: l.rawRef,
      rightRef: '',
      reason: `Only in ${leftTable.name}`,
      leftRawRow: l.rawRow
    });
  }

  for (const r of rightRows) {
    if (matchedRight.has(r.rowIndex)) continue;
    results.push({
      id: nextId(),
      status: 'RIGHT_ONLY',
      confidence: 0,
      leftRowIndex: null,
      rightRowIndex: r.rowIndex,
      leftEntity: '',
      rightEntity: r.rawEntity,
      normalizedLeftEntity: '',
      normalizedRightEntity: r.normEntity,
      leftAmount: null,
      rightAmount: r.amount,
      amountDiff: r.amount !== null ? roundCurrency(-r.amount) : null,
      leftDate: null,
      rightDate: r.dateIso,
      dateDiffDays: null,
      leftRef: '',
      rightRef: r.rawRef,
      reason: `Only in ${rightTable.name}`,
      rightRawRow: r.rawRow
    });
  }

  // Sort results: anomalies/unmatched first or structured order (AMOUNT_MISMATCH, LEFT_ONLY, RIGHT_ONLY, FUZZY_MATCH, TOLERANCE_MATCH, EXACT_MATCH)
  const statusOrder: Record<MatchStatus, number> = {
    AMOUNT_MISMATCH: 0,
    LEFT_ONLY: 1,
    RIGHT_ONLY: 2,
    FUZZY_MATCH: 3,
    TOLERANCE_MATCH: 4,
    EXACT_MATCH: 5
  };
  results.sort((a, b) => statusOrder[a.status] - statusOrder[b.status]);

  const summary = computeSummary(
    leftTable.name,
    rightTable.name,
    leftRows,
    rightRows,
    results,
    Date.now() - startTime
  );

  return {
    summary,
    rows: results,
    options: opts
  };
}

function computeSummary(
  leftTableName: string,
  rightTableName: string,
  leftRows: PreparedRow[],
  rightRows: PreparedRow[],
  results: ReconcileRow[],
  durationMs: number
): AuditSummary {
  let exactMatchCount = 0;
  let toleranceMatchCount = 0;
  let fuzzyMatchCount = 0;
  let amountMismatchCount = 0;
  let leftOnlyCount = 0;
  let rightOnlyCount = 0;
  let matchedAmountLeft = 0;
  let matchedAmountRight = 0;

  for (const r of results) {
    switch (r.status) {
      case 'EXACT_MATCH':
        exactMatchCount++;
        matchedAmountLeft += r.leftAmount ?? 0;
        matchedAmountRight += r.rightAmount ?? 0;
        break;
      case 'TOLERANCE_MATCH':
        toleranceMatchCount++;
        matchedAmountLeft += r.leftAmount ?? 0;
        matchedAmountRight += r.rightAmount ?? 0;
        break;
      case 'FUZZY_MATCH':
        fuzzyMatchCount++;
        matchedAmountLeft += r.leftAmount ?? 0;
        matchedAmountRight += r.rightAmount ?? 0;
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

  const leftTotalAmount = roundCurrency(
    leftRows.reduce((sum, r) => sum + (r.amount ?? 0), 0)
  );
  const rightTotalAmount = roundCurrency(
    rightRows.reduce((sum, r) => sum + (r.amount ?? 0), 0)
  );
  const netDiscrepancy = roundCurrency(leftTotalAmount - rightTotalAmount);

  const totalMatchedPairs = exactMatchCount + toleranceMatchCount + fuzzyMatchCount;
  const denom = Math.max(leftRows.length, rightRows.length, 1);
  const matchRatePercent = Math.round((totalMatchedPairs / denom) * 1000) / 10;

  return {
    leftTableName,
    rightTableName,
    leftTotalRows: leftRows.length,
    rightTotalRows: rightRows.length,
    exactMatchCount,
    toleranceMatchCount,
    fuzzyMatchCount,
    amountMismatchCount,
    leftOnlyCount,
    rightOnlyCount,
    leftTotalAmount,
    rightTotalAmount,
    matchedAmountLeft: roundCurrency(matchedAmountLeft),
    matchedAmountRight: roundCurrency(matchedAmountRight),
    netDiscrepancy,
    matchRatePercent,
    durationMs
  };
}
