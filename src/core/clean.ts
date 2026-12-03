import type {
  CellValue,
  CleanChangeSample,
  CleanOptions,
  CleanResult,
  MergedRangeInfo,
  SheetTable,
} from './types';
import {
  formatIsoDate,
  parseAmount,
  parseDate,
  stripInvisibleChars,
  toHalfWidth,
} from './normalize';

const DEFAULT_CLEAN_OPTIONS: Required<CleanOptions> = {
  unmergeAndFillDown: true,
  trimAndStripInvisible: true,
  normalizeNumbers: true,
  normalizeDates: true,
  removeEmptyRows: true,
  removeSubtotalRows: true,
};

const SUBTOTAL_REGEX =
  /^(?:合计|小计|总计|总\s*计|小\s*计|合\s*计|本页合计|累计|total|sub-?total|grand\s+total|summary)(?:[:：\s].*)?$/i;

const CURRENCY_OR_ACCOUNTING_REGEX = /(?:[$¥€£₹₩฿₫]|^\(.*\)$|,\d{3}|\.\d{1,4}$|-$)/;

function isLeadingZeroCode(str: string): boolean {
  return /^0\d+$/.test(str);
}

function isLikelyDateString(str: string): boolean {
  return (
    /^\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?$/.test(str) ||
    /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(str)
  );
}

function isRowEmpty(row: CellValue[]): boolean {
  return row.every((cell) => cell === null || cell === undefined || String(cell).trim() === '');
}

function isSubtotalRow(row: CellValue[]): boolean {
  let checked = 0;
  for (const cell of row) {
    if (cell === null || cell === undefined) continue;
    const text = stripInvisibleChars(toHalfWidth(String(cell)), true);
    if (!text) continue;
    checked++;
    if (SUBTOTAL_REGEX.test(text)) {
      return true;
    }
    if (checked >= 2) break;
  }
  return false;
}

export function cleanTable(
  table: SheetTable,
  options: CleanOptions = {},
  mergedRanges: MergedRangeInfo[] = []
): CleanResult {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const opts: Required<CleanOptions> = { ...DEFAULT_CLEAN_OPTIONS, ...options };

  const colCount = table.headers.length;
  const headers = opts.trimAndStripInvisible
    ? table.headers.map((h) => stripInvisibleChars(toHalfWidth(h), true))
    : [...table.headers];

  // Clone rows to uniform width
  const workingRows: CellValue[][] = table.rows.map((row) => {
    const copy: CellValue[] = new Array(colCount).fill('');
    for (let c = 0; c < colCount; c++) {
      copy[c] = row[c] ?? '';
    }
    return copy;
  });

  let unmergedCellsFilled = 0;
  let textCellsCleaned = 0;
  let numbersNormalized = 0;
  let datesNormalized = 0;
  let emptyRowsRemoved = 0;
  let subtotalRowsRemoved = 0;
  const samples: CleanChangeSample[] = [];

  const recordSample = (sample: CleanChangeSample) => {
    if (samples.length < 30) {
      samples.push(sample);
    }
  };

  // Step 1: Unmerge & Fill Down
  if (opts.unmergeAndFillDown && mergedRanges.length > 0) {
    for (const region of mergedRanges) {
      const startR = Math.max(0, region.startRow);
      const endR = Math.min(workingRows.length - 1, region.endRow);
      const startC = Math.max(0, region.startCol);
      const endC = Math.min(colCount - 1, region.endCol);
      if (startR > endR || startC > endC) continue;

      const anchorVal = workingRows[startR][startC];
      if (anchorVal === null || anchorVal === undefined || String(anchorVal).trim() === '') {
        continue;
      }

      for (let r = startR; r <= endR; r++) {
        for (let c = startC; c <= endC; c++) {
          if (r === startR && c === startC) continue;
          const current = workingRows[r][c];
          if (current === null || current === undefined || String(current).trim() === '') {
            workingRows[r][c] = anchorVal;
            unmergedCellsFilled++;
            recordSample({
              rowIndex: r,
              colIndex: c,
              header: headers[c] ?? `Col ${c + 1}`,
              before: current,
              after: anchorVal,
              kind: 'unmerge',
            });
          }
        }
      }
    }
  }

  // Step 2: Row-level filtering (empty rows & subtotal rows)
  const filteredRows: CellValue[][] = [];
  for (const row of workingRows) {
    if (opts.removeEmptyRows && isRowEmpty(row)) {
      emptyRowsRemoved++;
      continue;
    }
    if (opts.removeSubtotalRows && isSubtotalRow(row)) {
      subtotalRowsRemoved++;
      continue;
    }
    filteredRows.push(row);
  }

  // Step 3: Cell-level cleaning (invisible chars, numbers, dates)
  for (let r = 0; r < filteredRows.length; r++) {
    for (let c = 0; c < colCount; c++) {
      let val = filteredRows[r][c];
      if (val === null || val === undefined || val === '') continue;

      if (val instanceof Date) {
        if (opts.normalizeDates) {
          const iso = formatIsoDate(val);
          if (iso) {
            filteredRows[r][c] = iso;
            datesNormalized++;
          }
        }
        continue;
      }

      if (typeof val === 'string') {
        const before = val;
        if (opts.trimAndStripInvisible) {
          const cleanedText = stripInvisibleChars(toHalfWidth(val), true);
          if (cleanedText !== val) {
            val = cleanedText;
            filteredRows[r][c] = val;
            textCellsCleaned++;
            recordSample({
              rowIndex: r,
              colIndex: c,
              header: headers[c] ?? `Col ${c + 1}`,
              before,
              after: val,
              kind: 'whitespace',
            });
          }
        }

        if (typeof val === 'string' && val !== '') {
          // Check date normalization before number normalization
          if (opts.normalizeDates && isLikelyDateString(val)) {
            const parsedDate = parseDate(val);
            const iso = formatIsoDate(parsedDate);
            if (iso && iso !== val) {
              filteredRows[r][c] = iso;
              datesNormalized++;
              recordSample({
                rowIndex: r,
                colIndex: c,
                header: headers[c] ?? `Col ${c + 1}`,
                before: val,
                after: iso,
                kind: 'date',
              });
              continue;
            }
          }

          if (opts.normalizeNumbers) {
            const trimmed = val.trim();
            if (!isLeadingZeroCode(trimmed) && (CURRENCY_OR_ACCOUNTING_REGEX.test(trimmed) || /^[+-]?\d+(?:\.\d+)?$/.test(trimmed))) {
              const num = parseAmount(trimmed);
              if (num !== null) {
                filteredRows[r][c] = num;
                numbersNormalized++;
                recordSample({
                  rowIndex: r,
                  colIndex: c,
                  header: headers[c] ?? `Col ${c + 1}`,
                  before: trimmed,
                  after: num,
                  kind: 'number',
                });
              }
            }
          }
        }
      }
    }
  }

  const end = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    table: {
      name: `${table.name}_Clean`,
      headers,
      rows: filteredRows,
    },
    summary: {
      inputRows: table.rows.length,
      outputRows: filteredRows.length,
      unmergedCellsFilled,
      textCellsCleaned,
      numbersNormalized,
      datesNormalized,
      emptyRowsRemoved,
      subtotalRowsRemoved,
      durationMs: Math.max(1, Math.round(end - start)),
    },
    samples,
  };
}
