import type {
  AuditReportExport,
  AuditSummary,
  CellValue,
  HighlightColor,
  MatchStatus,
  MergedRangeInfo,
  RuleEvalResult,
  SheetTable,
} from '../core/types';
import { MOCK_MERGED_RANGES, MOCK_SHEETS } from './mockFixtures';

export interface SheetMeta {
  name: string;
  rowCount: number;
  colCount: number;
  isActive: boolean;
}

export interface SheetReadPayload {
  table: SheetTable;
  mergedRanges: MergedRangeInfo[];
}

const READ_CHUNK_ROWS = 1000;
const WRITE_CHUNK_ROWS = 500;

const STATUS_COLORS: Record<MatchStatus, { bg: string; fg: string }> = {
  EXACT_MATCH: { bg: '#D1FAE5', fg: '#065F46' },
  TOLERANCE_MATCH: { bg: '#DBEAFE', fg: '#1E40AF' },
  FUZZY_MATCH: { bg: '#FEF3C7', fg: '#92400E' },
  AMOUNT_MISMATCH: { bg: '#FFE4E6', fg: '#9F1239' },
  LEFT_ONLY: { bg: '#FFE4E6', fg: '#9F1239' },
  RIGHT_ONLY: { bg: '#FFE4E6', fg: '#9F1239' },
};

const HIGHLIGHT_COLORS: Record<Exclude<HighlightColor, 'none'>, string> = {
  green: '#D1FAE5',
  yellow: '#FEF3C7',
  red: '#FFE4E6',
  blue: '#DBEAFE',
};

let officeReadyPromise: Promise<boolean> | null = null;

export function isExcelHost(): boolean {
  return typeof Office !== 'undefined' && typeof Excel !== 'undefined';
}

export function initOffice(): Promise<boolean> {
  if (officeReadyPromise) return officeReadyPromise;

  officeReadyPromise = new Promise<boolean>((resolve) => {
    if (typeof Office === 'undefined' || typeof Office.onReady !== 'function') {
      resolve(false);
      return;
    }
    const timer = setTimeout(() => resolve(isExcelHost()), 1500);
    Office.onReady((info) => {
      clearTimeout(timer);
      resolve(info.host === Office.HostType.Excel && typeof Excel !== 'undefined');
    }).catch(() => {
      clearTimeout(timer);
      resolve(false);
    });
  });

  return officeReadyPromise;
}

function getUniqueSheetName(existingNames: Set<string>, baseName: string): string {
  const sanitized = baseName.replace(/[\\/*?:\[\]]/g, '_').slice(0, 26);
  if (!existingNames.has(sanitized)) return sanitized;
  let idx = 1;
  while (existingNames.has(`${sanitized}_${idx}`)) {
    idx++;
  }
  return `${sanitized}_${idx}`;
}

export async function listWorksheets(): Promise<SheetMeta[]> {
  const inExcel = await initOffice();
  if (!inExcel) {
    return Object.values(MOCK_SHEETS).map((s, idx) => ({
      name: s.name,
      rowCount: s.rows.length + 1,
      colCount: s.headers.length,
      isActive: idx === 0,
    }));
  }

  return Excel.run(async (context) => {
    const sheets = context.workbook.worksheets;
    sheets.load('items/name');
    const active = sheets.getActiveWorksheet();
    active.load('name');
    await context.sync();

    const metas: SheetMeta[] = [];
    const usedRanges = sheets.items.map((ws) => {
      const ur = ws.getUsedRange(true);
      ur.load(['rowCount', 'columnCount']);
      return { ws, ur };
    });
    await context.sync();

    for (const { ws, ur } of usedRanges) {
      metas.push({
        name: ws.name,
        rowCount: ur.rowCount ?? 0,
        colCount: ur.columnCount ?? 0,
        isActive: ws.name === active.name,
      });
    }
    return metas;
  });
}

export async function readWorksheet(sheetName: string): Promise<SheetReadPayload> {
  const inExcel = await initOffice();
  if (!inExcel) {
    const mock = MOCK_SHEETS[sheetName] ?? Object.values(MOCK_SHEETS)[0];
    return {
      table: {
        name: mock.name,
        headers: [...mock.headers],
        rows: mock.rows.map((r) => [...r]),
      },
      mergedRanges: MOCK_MERGED_RANGES[mock.name] ?? [],
    };
  }

  return Excel.run(async (context) => {
    const ws = context.workbook.worksheets.getItem(sheetName);
    const used = ws.getUsedRange(true);
    used.load(['rowIndex', 'columnIndex', 'rowCount', 'columnCount']);
    const mergedAreas = used.getMergedAreasOrNullObject();
    mergedAreas.load('isNullObject');
    await context.sync();

    const totalRows = used.rowCount;
    const totalCols = used.columnCount;
    const baseRow = used.rowIndex;
    const baseCol = used.columnIndex;

    if (totalRows <= 1 || totalCols === 0) {
      return {
        table: { name: sheetName, headers: [], rows: [] },
        mergedRanges: [],
      };
    }

    // Collect merged ranges relative to data rows (row 0 = first data row)
    const mergedRanges: MergedRangeInfo[] = [];
    if (!mergedAreas.isNullObject) {
      mergedAreas.areas.load('items/rowIndex,items/columnIndex,items/rowCount,items/columnCount');
      await context.sync();
      for (const area of mergedAreas.areas.items) {
        const relStartRow = area.rowIndex - baseRow - 1;
        const relEndRow = relStartRow + area.rowCount - 1;
        const relStartCol = area.columnIndex - baseCol;
        const relEndCol = relStartCol + area.columnCount - 1;
        if (relEndRow >= 0) {
          mergedRanges.push({
            startRow: relStartRow,
            endRow: relEndRow,
            startCol: relStartCol,
            endCol: relEndCol,
          });
        }
      }
    }

    // Chunked read to keep Excel responsive on large sheets
    const allValues: unknown[][] = [];
    for (let offset = 0; offset < totalRows; offset += READ_CHUNK_ROWS) {
      const count = Math.min(READ_CHUNK_ROWS, totalRows - offset);
      const chunkRange = ws.getRangeByIndexes(baseRow + offset, baseCol, count, totalCols);
      chunkRange.load('values');
      await context.sync();
      for (const row of chunkRange.values) {
        allValues.push(row);
      }
    }

    const rawHeaders = allValues[0] ?? [];
    const headers = rawHeaders.map((h, i) => {
      const text = h === null || h === undefined ? '' : String(h).trim();
      return text || `Col ${i + 1}`;
    });

    const rows: CellValue[][] = allValues.slice(1).map((r) =>
      r.map((cell) => (cell === null || cell === undefined ? '' : (cell as CellValue)))
    );

    return {
      table: { name: sheetName, headers, rows },
      mergedRanges,
    };
  });
}

async function writeChunkedValues(
  ws: Excel.Worksheet,
  startRow: number,
  startCol: number,
  values: CellValue[][]
): Promise<void> {
  if (values.length === 0) return;
  const cols = values[0].length;
  for (let offset = 0; offset < values.length; offset += WRITE_CHUNK_ROWS) {
    const slice = values.slice(offset, offset + WRITE_CHUNK_ROWS);
    const range = ws.getRangeByIndexes(startRow + offset, startCol, slice.length, cols);
    range.values = slice;
  }
}

export async function writeAuditToNewSheet(
  report: AuditReportExport,
  summary: AuditSummary
): Promise<string> {
  const inExcel = await initOffice();
  if (!inExcel) {
    const mockName = `Audit_${summary.leftTableName.slice(0, 10)}`;
    MOCK_SHEETS[mockName] = {
      name: mockName,
      headers: report.headers,
      rows: report.rows,
    };
    return mockName;
  }

  return Excel.run(async (context) => {
    const sheets = context.workbook.worksheets;
    sheets.load('items/name');
    await context.sync();

    const existing = new Set(sheets.items.map((s) => s.name));
    const targetName = getUniqueSheetName(existing, 'TallySnap_Audit');
    const ws = sheets.add(targetName);

    // Row 0: Summary banner
    const bannerText = `TallySnap Audit: ${summary.leftTableName} vs ${summary.rightTableName} | Match Rate: ${summary.matchRatePercent}% | Exact: ${summary.exactMatchCount} | Fuzzy: ${summary.fuzzyMatchCount} | Mismatch: ${summary.amountMismatchCount} | Net Diff: ${summary.netDiscrepancy}`;
    const bannerRange = ws.getRangeByIndexes(0, 0, 1, report.headers.length);
    const bannerRow: CellValue[] = new Array(report.headers.length).fill('');
    bannerRow[0] = bannerText;
    bannerRange.values = [bannerRow];
    bannerRange.format.fill.color = '#0F766E';
    bannerRange.format.font.color = '#FFFFFF';
    bannerRange.format.font.bold = true;

    // Row 1: Headers
    const headerRange = ws.getRangeByIndexes(1, 0, 1, report.headers.length);
    headerRange.values = [report.headers];
    headerRange.format.fill.color = '#F1F5F9';
    headerRange.format.font.bold = true;

    // Rows 2+: Data in chunks
    await writeChunkedValues(ws, 2, 0, report.rows);

    // Semantic color coding on Status column (column 0)
    const colorLimit = Math.min(report.rows.length, 2000);
    for (let i = 0; i < colorLimit; i++) {
      const status = report.rows[i][0] as MatchStatus;
      const palette = STATUS_COLORS[status];
      if (palette) {
        const cell = ws.getRangeByIndexes(2 + i, 0, 1, 1);
        cell.format.fill.color = palette.bg;
        cell.format.font.color = palette.fg;
        cell.format.font.bold = true;
      }
    }

    const fullUsed = ws.getRangeByIndexes(1, 0, report.rows.length + 1, report.headers.length);
    fullUsed.format.autofitColumns();
    ws.activate();
    await context.sync();
    return targetName;
  });
}

export async function writeCleanedToNewSheet(
  cleaned: SheetTable,
  sourceSheetName: string
): Promise<string> {
  const inExcel = await initOffice();
  if (!inExcel) {
    const mockName = `${sourceSheetName}_Clean`;
    MOCK_SHEETS[mockName] = cleaned;
    return mockName;
  }

  return Excel.run(async (context) => {
    const sheets = context.workbook.worksheets;
    sheets.load('items/name');
    await context.sync();

    const existing = new Set(sheets.items.map((s) => s.name));
    const targetName = getUniqueSheetName(existing, `${sourceSheetName}_Clean`);
    const ws = sheets.add(targetName);

    const headerRange = ws.getRangeByIndexes(0, 0, 1, cleaned.headers.length);
    headerRange.values = [cleaned.headers];
    headerRange.format.fill.color = '#0F766E';
    headerRange.format.font.color = '#FFFFFF';
    headerRange.format.font.bold = true;

    await writeChunkedValues(ws, 1, 0, cleaned.rows);

    const used = ws.getRangeByIndexes(0, 0, cleaned.rows.length + 1, cleaned.headers.length);
    used.format.autofitColumns();
    ws.activate();
    await context.sync();
    return targetName;
  });
}

export async function applyRuleResultsToSheet(
  sheetName: string,
  columnTitle: string,
  evalResult: RuleEvalResult,
  formula: string,
  mode: 'values' | 'formula'
): Promise<void> {
  const inExcel = await initOffice();
  if (!inExcel) {
    const mock = MOCK_SHEETS[sheetName];
    if (mock) {
      const colIdx = mock.headers.indexOf(columnTitle);
      const targetIdx = colIdx >= 0 ? colIdx : mock.headers.length;
      if (colIdx < 0) mock.headers.push(columnTitle);
      mock.rows.forEach((row, i) => {
        row[targetIdx] = evalResult.rows[i]?.outputTag ?? '';
      });
    }
    return;
  }

  await Excel.run(async (context) => {
    const ws = context.workbook.worksheets.getItem(sheetName);
    const used = ws.getUsedRange(true);
    used.load(['rowIndex', 'columnIndex', 'rowCount', 'columnCount']);
    await context.sync();

    const targetCol = used.columnIndex + used.columnCount;
    const headerCell = ws.getRangeByIndexes(used.rowIndex, targetCol, 1, 1);
    headerCell.values = [[columnTitle]];
    headerCell.format.fill.color = '#0F766E';
    headerCell.format.font.color = '#FFFFFF';
    headerCell.format.font.bold = true;

    const rowCount = evalResult.rows.length;
    if (rowCount > 0) {
      if (mode === 'formula') {
        const formulaRange = ws.getRangeByIndexes(used.rowIndex + 1, targetCol, rowCount, 1);
        // Excel auto-adjusts relative row references when filling a column with formulas?
        // To be 100% deterministic across Mac/Windows/Web, generate per-row formula by shifting startRow!
        const baseMatch = formula;
        const perRowFormulas = evalResult.rows.map((_, idx) => {
          const excelRow = used.rowIndex + 2 + idx;
          return [baseMatch.replace(/([A-Z]+)2\b/g, `$1${excelRow}`)];
        });
        for (let offset = 0; offset < perRowFormulas.length; offset += WRITE_CHUNK_ROWS) {
          const slice = perRowFormulas.slice(offset, offset + WRITE_CHUNK_ROWS);
          const r = ws.getRangeByIndexes(used.rowIndex + 1 + offset, targetCol, slice.length, 1);
          r.formulas = slice;
        }
        formulaRange.format.autofitColumns();
      } else {
        const values = evalResult.rows.map((r) => [r.outputTag]);
        await writeChunkedValues(ws, used.rowIndex + 1, targetCol, values);
      }

      // Apply semantic row highlighting
      const limit = Math.min(rowCount, 1500);
      for (let i = 0; i < limit; i++) {
        const color = evalResult.rows[i].highlightColor;
        if (color !== 'none') {
          const rowRange = ws.getRangeByIndexes(
            used.rowIndex + 1 + i,
            used.columnIndex,
            1,
            used.columnCount + 1
          );
          rowRange.format.fill.color = HIGHLIGHT_COLORS[color];
        }
      }
    }

    await context.sync();
  });
}
