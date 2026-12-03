import { parseAmount, parseDate } from './normalize.js';
import type {
  AutoMapResult,
  CellValue,
  ColumnMapping,
  ColumnMappingCandidate,
  ColumnRole,
  SheetTable
} from './types.js';

const HEADER_KEYWORDS: Record<Exclude<ColumnRole, 'ignore'>, RegExp[]> = {
  entity: [
    /^(vendor|supplier|customer|client|merchant|payee|payer|counterparty|company|name|entity|account|partner|description|memo)$/i,
    /(vendor|supplier|customer|client|merchant|payee|counterparty|company|entity|name|对象|客户|供应商|商户|名称|往来单位|对方户名|摘要)/i
  ],
  amount: [
    /^(amount|total|sum|price|value|net|gross|balance|debit|credit|payment|paid)$/i,
    /(amount|amt|total|price|value|debit|credit|balance|fee|revenue|cost|金额|总额|发生额|实付|应收|应付|借方|贷方|价税合计)/i
  ],
  date: [
    /^(date|time|timestamp|day|created|posted|dt)$/i,
    /(date|posted|txn_date|trans_date|invoice_date|due_date|日期|时间|记账日|交易日|开票日)/i
  ],
  reference: [
    /^(id|ref|reference|invoice|inv|order|txn|tx_id|txn_id|voucher|po|receipt|no|number)$/i,
    /(invoice|order|voucher|reference|ref[\s_-]?no|txn[\s_-]?id|tx[\s_-]?id|\bid\b|流水号|单号|发票号|凭证号|订单号|编号)/i
  ]
};

function scoreHeader(header: string, role: Exclude<ColumnRole, 'ignore'>): number {
  const clean = header.trim();
  if (!clean) return 0;
  const patterns = HEADER_KEYWORDS[role];
  if (patterns[0].test(clean)) return 0.9;
  if (patterns[1].test(clean)) return 0.72;
  return 0;
}

function inferDataProfile(rows: CellValue[][], colIndex: number): {
  amountRatio: number;
  dateRatio: number;
  textRatio: number;
  uniquenessRatio: number;
} {
  const sample = rows.slice(0, 30);
  let nonEmpty = 0;
  let amountHits = 0;
  let dateHits = 0;
  let textHits = 0;
  const uniqueValues = new Set<string>();

  for (const row of sample) {
    const cell = row[colIndex];
    if (cell === null || cell === undefined || String(cell).trim() === '') continue;
    nonEmpty++;
    uniqueValues.add(String(cell).trim());

    const asDate = parseDate(cell);
    const asAmount = parseAmount(cell);

    // Avoid counting pure serial numbers as dates unless it's clearly a date string or Date object
    const isLikelyDate =
      asDate !== null && (cell instanceof Date || (typeof cell === 'string' && /[-/年月]/.test(cell)));

    if (isLikelyDate) {
      dateHits++;
    } else if (asAmount !== null) {
      amountHits++;
    } else {
      textHits++;
    }
  }

  if (nonEmpty === 0) {
    return { amountRatio: 0, dateRatio: 0, textRatio: 0, uniquenessRatio: 0 };
  }

  return {
    amountRatio: amountHits / nonEmpty,
    dateRatio: dateHits / nonEmpty,
    textRatio: textHits / nonEmpty,
    uniquenessRatio: uniqueValues.size / nonEmpty
  };
}

export function analyzeTableColumns(table: SheetTable): ColumnMappingCandidate[] {
  const candidates: ColumnMappingCandidate[] = [];

  for (let i = 0; i < table.headers.length; i++) {
    const header = table.headers[i] ?? `Column ${i + 1}`;
    const profile = inferDataProfile(table.rows, i);

    const roleScores: { role: Exclude<ColumnRole, 'ignore'>; score: number; reason: string }[] = [
      {
        role: 'entity',
        score: scoreHeader(header, 'entity') * 0.7 + profile.textRatio * 0.3,
        reason: 'Header & text profile'
      },
      {
        role: 'amount',
        score: scoreHeader(header, 'amount') * 0.65 + profile.amountRatio * 0.35,
        reason: 'Header & numeric currency profile'
      },
      {
        role: 'date',
        score: scoreHeader(header, 'date') * 0.65 + profile.dateRatio * 0.35,
        reason: 'Header & date format profile'
      },
      {
        role: 'reference',
        score:
          scoreHeader(header, 'reference') * 0.75 +
          (profile.textRatio + profile.amountRatio > 0 ? profile.uniquenessRatio * 0.25 : 0),
        reason: 'Header & high-uniqueness ID profile'
      }
    ];

    roleScores.sort((a, b) => b.score - a.score);
    const best = roleScores[0];

    candidates.push({
      colIndex: i,
      header,
      role: best.score >= 0.25 ? best.role : 'ignore',
      score: Math.round(best.score * 100) / 100,
      reason: best.reason
    });
  }

  return candidates;
}

function pickBestColumn(
  candidates: ColumnMappingCandidate[],
  role: Exclude<ColumnRole, 'ignore'>,
  usedCols: Set<number>
): number | null {
  const matching = candidates
    .filter((c) => c.role === role && !usedCols.has(c.colIndex))
    .sort((a, b) => b.score - a.score);

  if (matching.length > 0) {
    usedCols.add(matching[0].colIndex);
    return matching[0].colIndex;
  }
  return null;
}

/**
 * Deterministically infer column mapping between two tables using header semantics + data profiling.
 */
export function autoMapColumns(left: SheetTable, right: SheetTable): AutoMapResult {
  const leftCandidates = analyzeTableColumns(left);
  const rightCandidates = analyzeTableColumns(right);

  const usedLeft = new Set<number>();
  const usedRight = new Set<number>();

  const leftEntityCol = pickBestColumn(leftCandidates, 'entity', usedLeft) ?? 0;
  const rightEntityCol = pickBestColumn(rightCandidates, 'entity', usedRight) ?? 0;
  usedLeft.add(leftEntityCol);
  usedRight.add(rightEntityCol);

  const leftAmountCol =
    pickBestColumn(leftCandidates, 'amount', usedLeft) ?? Math.min(1, left.headers.length - 1);
  const rightAmountCol =
    pickBestColumn(rightCandidates, 'amount', usedRight) ?? Math.min(1, right.headers.length - 1);
  usedLeft.add(leftAmountCol);
  usedRight.add(rightAmountCol);

  const leftDateCol = pickBestColumn(leftCandidates, 'date', usedLeft);
  const rightDateCol = pickBestColumn(rightCandidates, 'date', usedRight);

  const leftRefCol = pickBestColumn(leftCandidates, 'reference', usedLeft);
  const rightRefCol = pickBestColumn(rightCandidates, 'reference', usedRight);

  const mapping: Partial<ColumnMapping> = {
    leftEntityCol,
    rightEntityCol,
    leftAmountCol,
    rightAmountCol,
    leftDateCol,
    rightDateCol,
    leftRefCol,
    rightRefCol
  };

  const coreScores = [
    leftCandidates[leftEntityCol]?.score ?? 0,
    rightCandidates[rightEntityCol]?.score ?? 0,
    leftCandidates[leftAmountCol]?.score ?? 0,
    rightCandidates[rightAmountCol]?.score ?? 0
  ];
  const avgConfidence = Math.round((coreScores.reduce((a, b) => a + b, 0) / 4) * 100);

  return {
    mapping,
    leftCandidates,
    rightCandidates,
    confidence: avgConfidence
  };
}
