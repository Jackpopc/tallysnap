import type {
  AutoMapResult,
  ColumnMapping,
  ColumnMappingCandidate,
  ColumnRole,
  SheetTable,
} from './types';
import { parseAmount, parseDate } from './normalize';

const HEADER_HINTS: Record<Exclude<ColumnRole, 'ignore'>, RegExp[]> = {
  entity: [
    /vendor|supplier|customer|client|merchant|payee|payer|counterparty|company|name|desc|memo|entity/i,
    /供应商|客户|往来单位|对方单位|收款方|付款方|商户|企业|公司|名称|摘要|抬头|姓名|编号|编码|单号|id$/i,
  ],
  amount: [
    /amount|amt|total|sum|price|value|balance|debit|credit|net|gross|payment|invoice/i,
    /金额|总额|合计|发生额|借方|贷方|余额|实付|应收|应付|款项|价税/i,
  ],
  date: [
    /date|time|day|posted|created|issued|due|period|month/i,
    /日期|时间|记账日|开票日|付款日|发生日期|账期/i,
  ],
  reference: [
    /ref|invoice|inv|voucher|doc|tx|transaction|order|po|receipt|serial/i,
    /单号|发票号|凭证号|流水号|订单号|参考号|编号|合同号/i,
  ],
};

function scoreHeader(header: string, role: Exclude<ColumnRole, 'ignore'>): number {
  const h = header.trim();
  if (!h) return 0;
  for (const rx of HEADER_HINTS[role]) {
    if (rx.test(h)) return 0.6;
  }
  return 0;
}

function profileColumn(table: SheetTable, colIndex: number): ColumnMappingCandidate {
  const header = table.headers[colIndex] ?? `Col ${colIndex + 1}`;
  const sampleLimit = Math.min(table.rows.length, 50);

  let nonEmpty = 0;
  let numericCount = 0;
  let dateCount = 0;
  let textCount = 0;
  const distinctTexts = new Set<string>();

  for (let r = 0; r < sampleLimit; r++) {
    const val = table.rows[r]?.[colIndex];
    if (val === null || val === undefined || String(val).trim() === '') continue;
    nonEmpty++;

    if (val instanceof Date) {
      dateCount++;
      continue;
    }

    const amt = parseAmount(val);
    if (amt !== null) {
      if (typeof val === 'number' && val > 25000 && val < 70000 && /date|日|期/i.test(header)) {
        dateCount++;
      } else {
        numericCount++;
      }
      continue;
    }

    const d = parseDate(val);
    if (d !== null) {
      dateCount++;
      continue;
    }

    textCount++;
    distinctTexts.add(String(val).trim().toLowerCase());
  }

  if (nonEmpty === 0) {
    return { colIndex, header, role: 'ignore', score: 0, reason: 'Empty column' };
  }

  const numRatio = numericCount / nonEmpty;
  const dateRatio = dateCount / nonEmpty;
  const textRatio = textCount / nonEmpty;
  const uniqueness = distinctTexts.size / nonEmpty;

  const scores: Record<Exclude<ColumnRole, 'ignore'>, { score: number; reason: string }> = {
    amount: {
      score: scoreHeader(header, 'amount') + numRatio * 0.45,
      reason: `Header + ${(numRatio * 100).toFixed(0)}% numeric`,
    },
    date: {
      score: scoreHeader(header, 'date') + dateRatio * 0.5,
      reason: `Header + ${(dateRatio * 100).toFixed(0)}% date-like`,
    },
    reference: {
      score: scoreHeader(header, 'reference') + (uniqueness > 0.8 ? 0.25 : 0.05),
      reason: `Header + ${(uniqueness * 100).toFixed(0)}% unique`,
    },
    entity: {
      score: scoreHeader(header, 'entity') + textRatio * 0.35 + (uniqueness > 0.25 ? 0.1 : 0),
      reason: `Header + ${(textRatio * 100).toFixed(0)}% text`,
    },
  };

  let bestRole: ColumnRole = 'ignore';
  let bestScore = 0.2;
  let bestReason = 'No strong signal';

  (Object.keys(scores) as Array<Exclude<ColumnRole, 'ignore'>>).forEach((role) => {
    if (scores[role].score > bestScore) {
      bestScore = scores[role].score;
      bestRole = role;
      bestReason = scores[role].reason;
    }
  });

  return {
    colIndex,
    header,
    role: bestRole,
    score: Math.min(1, Number(bestScore.toFixed(2))),
    reason: bestReason,
  };
}

function pickBest(
  candidates: ColumnMappingCandidate[],
  role: Exclude<ColumnRole, 'ignore'>,
  exclude: Set<number>
): number | null {
  let best: ColumnMappingCandidate | null = null;
  for (const c of candidates) {
    if (exclude.has(c.colIndex)) continue;
    if (c.role === role && (!best || c.score > best.score)) {
      best = c;
    }
  }
  return best ? best.colIndex : null;
}

export function autoMapColumns(left: SheetTable, right: SheetTable): AutoMapResult {
  const leftCandidates = left.headers.map((_, i) => profileColumn(left, i));
  const rightCandidates = right.headers.map((_, i) => profileColumn(right, i));

  const usedLeft = new Set<number>();
  const usedRight = new Set<number>();

  let leftEntityCol = pickBest(leftCandidates, 'entity', usedLeft);
  if (leftEntityCol === null && left.headers.length > 0) leftEntityCol = 0;
  if (leftEntityCol !== null) usedLeft.add(leftEntityCol);

  let rightEntityCol = pickBest(rightCandidates, 'entity', usedRight);
  if (rightEntityCol === null && right.headers.length > 0) rightEntityCol = 0;
  if (rightEntityCol !== null) usedRight.add(rightEntityCol);

  const leftAmountCol = pickBest(leftCandidates, 'amount', usedLeft);
  if (leftAmountCol !== null) usedLeft.add(leftAmountCol);

  const rightAmountCol = pickBest(rightCandidates, 'amount', usedRight);
  if (rightAmountCol !== null) usedRight.add(rightAmountCol);

  const leftDateCol = pickBest(leftCandidates, 'date', usedLeft);
  if (leftDateCol !== null) usedLeft.add(leftDateCol);

  const rightDateCol = pickBest(rightCandidates, 'date', usedRight);
  if (rightDateCol !== null) usedRight.add(rightDateCol);

  const leftRefCol = pickBest(leftCandidates, 'reference', usedLeft);
  const rightRefCol = pickBest(rightCandidates, 'reference', usedRight);

  const mapping: Partial<ColumnMapping> = {
    leftEntityCol: leftEntityCol ?? undefined,
    rightEntityCol: rightEntityCol ?? undefined,
    leftKeyCols: leftEntityCol !== null ? [leftEntityCol] : undefined,
    rightKeyCols: rightEntityCol !== null ? [rightEntityCol] : undefined,
    leftAmountCol: leftAmountCol ?? -1,
    rightAmountCol: rightAmountCol ?? -1,
    leftDateCol,
    rightDateCol,
    leftRefCol,
    rightRefCol,
  };

  let signals = 0;
  if (leftEntityCol !== null && rightEntityCol !== null) signals += 0.45;
  if (leftAmountCol !== null && rightAmountCol !== null) signals += 0.45;
  if (leftDateCol !== null && rightDateCol !== null) signals += 0.1;

  return {
    mapping,
    leftCandidates,
    rightCandidates,
    confidence: Number(signals.toFixed(2)),
  };
}
