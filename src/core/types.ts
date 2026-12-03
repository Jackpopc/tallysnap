export type CellValue = string | number | boolean | Date | null | undefined;

export interface SheetTable {
  name: string;
  headers: string[];
  rows: CellValue[][];
}

// ---------------------------------------------------------------------------
// 1. Smart Match & Reconcile
// ---------------------------------------------------------------------------

export type ColumnRole = 'entity' | 'amount' | 'date' | 'reference' | 'ignore';

export interface ColumnMapping {
  /** Primary entity/key column on left (0-based). Used when leftKeyCols is not provided. */
  leftEntityCol: number;
  /** Primary entity/key column on right (0-based). Used when rightKeyCols is not provided. */
  rightEntityCol: number;
  /** Optional multi-column composite key indices on left (0-based). */
  leftKeyCols?: number[];
  /** Optional multi-column composite key indices on right (0-based). */
  rightKeyCols?: number[];
  /** Amount column on left (0-based, -1 if none). */
  leftAmountCol: number;
  /** Amount column on right (0-based, -1 if none). */
  rightAmountCol: number;
  leftDateCol?: number | null;
  rightDateCol?: number | null;
  leftRefCol?: number | null;
  rightRefCol?: number | null;
  /** Extra columns from the right sheet to pull into the audit result (supports leftward lookup!). */
  rightLookupCols?: number[];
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
  /** Treat numeric/text mix like "00123" and 123 as equal when key is numeric. Default: true */
  normalizeNumericKeys?: boolean;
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
  /** Values pulled from rightLookupCols (if configured) */
  lookupValues?: Record<string, CellValue>;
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
  rows: CellValue[][];
}

// ---------------------------------------------------------------------------
// 2. One-Click Clean
// ---------------------------------------------------------------------------

export interface MergedRangeInfo {
  /** 0-based row index relative to data rows (or -1 if header) */
  startRow: number;
  endRow: number;
  /** 0-based column index */
  startCol: number;
  endCol: number;
}

export interface CleanOptions {
  /** Unmerge merged cells and fill down the top-left value. Default: true */
  unmergeAndFillDown?: boolean;
  /** Strip invisible characters (ZWSP, NBSP, control chars) and collapse spaces. Default: true */
  trimAndStripInvisible?: boolean;
  /** Convert text-formatted numbers & currency strings to clean numbers. Default: true */
  normalizeNumbers?: boolean;
  /** Convert messy date strings & Excel serials to YYYY-MM-DD. Default: true */
  normalizeDates?: boolean;
  /** Remove completely empty rows. Default: true */
  removeEmptyRows?: boolean;
  /** Remove subtotal / summary rows (e.g. 合计, 小计, Total, Subtotal). Default: true */
  removeSubtotalRows?: boolean;
}

export interface CleanSummary {
  inputRows: number;
  outputRows: number;
  unmergedCellsFilled: number;
  textCellsCleaned: number;
  numbersNormalized: number;
  datesNormalized: number;
  emptyRowsRemoved: number;
  subtotalRowsRemoved: number;
  durationMs: number;
}

export interface CleanChangeSample {
  rowIndex: number;
  colIndex: number;
  header: string;
  before: CellValue;
  after: CellValue;
  kind: 'unmerge' | 'whitespace' | 'number' | 'date';
}

export interface CleanResult {
  table: SheetTable;
  summary: CleanSummary;
  samples: CleanChangeSample[];
}

// ---------------------------------------------------------------------------
// 3. Visual Rule Builder
// ---------------------------------------------------------------------------

export type RuleOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'not_contains'
  | 'starts_with'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'is_empty'
  | 'is_not_empty';

export type RuleLogic = 'AND' | 'OR';

export type HighlightColor = 'none' | 'green' | 'yellow' | 'red' | 'blue';

export interface RuleCondition {
  id: string;
  colIndex: number;
  operator: RuleOperator;
  value: string;
}

export interface BusinessRule {
  id: string;
  name: string;
  enabled: boolean;
  logic: RuleLogic;
  conditions: RuleCondition[];
  outputTag: string;
  highlightColor: HighlightColor;
}

export interface RuleEvalRowResult {
  rowIndex: number;
  matchedRuleId: string | null;
  matchedRuleName: string | null;
  outputTag: string;
  highlightColor: HighlightColor;
}

export interface RuleEvalResult {
  rows: RuleEvalRowResult[];
  matchedCount: number;
  unmatchedCount: number;
  defaultTag: string;
}

export interface GeneratedFormulaResult {
  formula: string;
  explanationEn: string;
  explanationZh: string;
}
