export type CellValue = string | number | boolean | Date | null | undefined;

export interface SheetTable {
  name: string;
  headers: string[];
  rows: CellValue[][];
}

export type ColumnRole = 'entity' | 'amount' | 'date' | 'reference' | 'ignore';

export interface ColumnMapping {
  leftEntityCol: number;
  rightEntityCol: number;
  leftAmountCol: number;
  rightAmountCol: number;
  leftDateCol?: number | null;
  rightDateCol?: number | null;
  leftRefCol?: number | null;
  rightRefCol?: number | null;
}

export interface ColumnMappingCandidate {
  colIndex: number;
  header: string;
  role: ColumnRole;
  score: number;
  reason: string;
}

export interface AutoMapResult {
  mapping: Partial<ColumnMapping>;
  leftCandidates: ColumnMappingCandidate[];
  rightCandidates: ColumnMappingCandidate[];
  confidence: number;
}

export interface ReconcileOptions {
  /** Absolute amount tolerance (e.g., 0.01 for 1 cent rounding). Default: 0.01 */
  amountTolerance?: number;
  /** Relative amount tolerance as a ratio (e.g., 0.005 for 0.5%). Default: 0 */
  amountTolerancePercent?: number;
  /** Allowed date difference in days. Default: 3 */
  dateToleranceDays?: number;
  /** Minimum similarity score [0..1] for fuzzy entity matching. Default: 0.82 */
  fuzzyThreshold?: number;
  /** Case-insensitive text normalization. Default: true */
  ignoreCase?: boolean;
  /** Strip common corporate legal suffixes (Inc, LLC, Ltd, 有限公司, etc.). Default: true */
  stripLegalSuffixes?: boolean;
  /** Strip punctuation and symbols during text normalization. Default: true */
  stripPunctuation?: boolean;
  /** Collapse consecutive whitespace and trim. Default: true */
  normalizeWhitespace?: boolean;
  /** Allow matching positive vs negative amounts (e.g. bank debit vs ledger credit). Default: false */
  allowSignFlip?: boolean;
  /** Optional alias dictionary mapping raw/normalized names to canonical entity names */
  customAliases?: Record<string, string>;
}

export type MatchStatus =
  | 'EXACT_MATCH'
  | 'TOLERANCE_MATCH'
  | 'FUZZY_MATCH'
  | 'AMOUNT_MISMATCH'
  | 'LEFT_ONLY'
  | 'RIGHT_ONLY';

export interface ReconcileRow {
  id: string;
  status: MatchStatus;
  /** Match confidence from 0 to 100 */
  confidence: number;
  /** 0-based index into left.rows (null if RIGHT_ONLY) */
  leftRowIndex: number | null;
  /** 0-based index into right.rows (null if LEFT_ONLY) */
  rightRowIndex: number | null;
  leftEntity: string;
  rightEntity: string;
  normalizedLeftEntity: string;
  normalizedRightEntity: string;
  leftAmount: number | null;
  rightAmount: number | null;
  amountDiff: number | null;
  leftDate: string | null;
  rightDate: string | null;
  dateDiffDays: number | null;
  leftRef: string;
  rightRef: string;
  reason: string;
  leftRawRow?: CellValue[];
  rightRawRow?: CellValue[];
}

export interface AuditSummary {
  leftTableName: string;
  rightTableName: string;
  leftTotalRows: number;
  rightTotalRows: number;
  exactMatchCount: number;
  toleranceMatchCount: number;
  fuzzyMatchCount: number;
  amountMismatchCount: number;
  leftOnlyCount: number;
  rightOnlyCount: number;
  leftTotalAmount: number;
  rightTotalAmount: number;
  matchedAmountLeft: number;
  matchedAmountRight: number;
  netDiscrepancy: number;
  matchRatePercent: number;
  durationMs: number;
}

export interface ReconcileResult {
  summary: AuditSummary;
  rows: ReconcileRow[];
  options: Required<ReconcileOptions>;
}

export interface AuditReportExport {
  headers: string[];
  rows: (string | number | null)[][];
  summaryRows: (string | number)[][];
}
