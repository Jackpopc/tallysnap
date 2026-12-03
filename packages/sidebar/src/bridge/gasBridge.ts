import type { CellValue, SheetTable } from '@tallysnap/engine';

export interface SheetMetadata {
  name: string;
  rowCount: number;
  colCount: number;
}

export interface WriteAuditPayload {
  sheetName: string;
  summaryRows: (string | number)[][];
  headers: string[];
  rows: (string | number | null)[][];
}

export interface WriteAuditResult {
  sheetName: string;
  rowsWritten: number;
}

export type HostEnvironment = 'gas' | 'excel' | 'preview';

declare const google:
  | {
      script?: {
        run?: {
          withSuccessHandler: (fn: (res: unknown) => void) => {
            withFailureHandler: (errFn: (err: Error) => void) => Record<string, (...args: unknown[]) => void>;
          };
        };
      };
    }
  | undefined;

interface ExcelRangeLike {
  isNullObject?: boolean;
  rowCount: number;
  columnCount: number;
  values: CellValue[][];
  format: {
    fill: { color: string };
    font: { color: string; bold: boolean };
    autofitColumns: () => void;
  };
  conditionalFormats: {
    add: (type: string) => {
      textComparison: {
        format: { fill: { color: string }; font: { color: string } };
        rule: { operator: string; text: string };
      };
    };
  };
  load: (props: string | string[]) => void;
}

interface ExcelWorksheetLike {
  name: string;
  freezePanes: { freezeRows: (count: number) => void };
  activate: () => void;
  getUsedRangeOrNullObject: (valuesOnly?: boolean) => ExcelRangeLike;
  getRangeByIndexes: (
    startRow: number,
    startCol: number,
    rowCount: number,
    colCount: number
  ) => ExcelRangeLike;
}

interface ExcelContextLike {
  workbook: {
    worksheets: {
      items: ExcelWorksheetLike[];
      load: (props: string | string[]) => void;
      getItem: (name: string) => ExcelWorksheetLike;
      getItemOrNullObject: (name: string) => ExcelWorksheetLike & { isNullObject: boolean; load: (p: string) => void };
      add: (name: string) => ExcelWorksheetLike;
    };
  };
  sync: () => Promise<void>;
}

declare const Office:
  | {
      onReady?: (cb: (info: { host?: unknown }) => void) => Promise<{ host?: unknown }>;
    }
  | undefined;

declare const Excel:
  | {
      run: <T>(callback: (context: ExcelContextLike) => Promise<T>) => Promise<T>;
    }
  | undefined;

export function getHostEnvironment(): HostEnvironment {
  if (typeof google !== 'undefined' && Boolean(google?.script?.run)) {
    return 'gas';
  }
  if (typeof Excel !== 'undefined' && typeof Office !== 'undefined') {
    return 'excel';
  }
  return 'preview';
}

export function isGasEnvironment(): boolean {
  return getHostEnvironment() === 'gas';
}

function callGas<T>(fnName: string, ...args: unknown[]): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!google?.script?.run) {
      reject(new Error('Not running inside Google Apps Script'));
      return;
    }
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(
          new Error(
            `Apps Script "${fnName}" timed out (15s). If you are signed into multiple Google accounts in Chrome, try an Incognito window with only one Google account, or check Apps Script Executions.`
          )
        );
      }
    }, 15000);

    google.script.run
      .withSuccessHandler((res) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(res as T);
        }
      })
      .withFailureHandler((err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      })[fnName](...args);
  });
}

// Realistic dirty-data mock sheets for local Vite preview outside Sheets/Excel
const MOCK_SHEETS: Record<string, SheetTable> = {
  Bank_Statement_Mar: {
    name: 'Bank_Statement_Mar',
    headers: ['Posted Date', 'Payee / Description', 'Amount (USD)', 'Txn Ref'],
    rows: [
      ['2026-03-01', 'STRIPE, INC.', '$1,250.00', 'TXN-9001'],
      ['2026-03-03', 'AMZN MKTP US*2K9', '$319.99', ''],
      ['2026-03-05', 'Figma, LLC', '$240.01', ''],
      ['2026-03-07', 'Cloudflar', '$89.00', ''],
      ['2026-03-09', 'Datadog Inc.', '$520.00', 'TXN-9005'],
      ['2026-03-11', 'Blue Bottle Coffee', '$18.50', '']
    ]
  },
  ERP_Ledger_Mar: {
    name: 'ERP_Ledger_Mar',
    headers: ['Voucher', 'Vendor Name', 'Total', 'Book Date'],
    rows: [
      ['TXN-9001', 'Stripe', 1250, '2026/03/01'],
      ['', 'Amazon', 319.99, '2026-03-04'],
      ['', 'Figma', 240, '2026-03-03'],
      ['', 'Cloudflare', 89, '2026-03-07'],
      ['TXN-9005', 'Datadog', 480, '2026-03-09'],
      ['', 'Notion Labs', 96, '2026-03-12']
    ]
  }
};

export async function getSheetsMetadata(): Promise<SheetMetadata[]> {
  const host = getHostEnvironment();
  if (host === 'gas') {
    return callGas<SheetMetadata[]>('getSheetsMetadata');
  }
  if (host === 'excel' && Excel) {
    return Excel.run(async (context) => {
      const sheets = context.workbook.worksheets;
      sheets.load('items/name');
      await context.sync();

      const tracked = sheets.items.map((s) => {
        const range = s.getUsedRangeOrNullObject(true);
        range.load(['isNullObject', 'rowCount', 'columnCount']);
        return { name: s.name, range };
      });
      await context.sync();

      return tracked.map(({ name, range }) => ({
        name,
        rowCount: range.isNullObject ? 0 : range.rowCount,
        colCount: range.isNullObject ? 0 : range.columnCount
      }));
    });
  }
  return Object.values(MOCK_SHEETS).map((s) => ({
    name: s.name,
    rowCount: s.rows.length + 1,
    colCount: s.headers.length
  }));
}

export async function readSheetTable(sheetName: string): Promise<SheetTable> {
  const host = getHostEnvironment();
  if (host === 'gas') {
    return callGas<SheetTable>('readSheetData', sheetName);
  }
  if (host === 'excel' && Excel) {
    return Excel.run(async (context) => {
      const sheet = context.workbook.worksheets.getItem(sheetName);
      const range = sheet.getUsedRangeOrNullObject(true);
      range.load(['isNullObject', 'values']);
      await context.sync();

      if (range.isNullObject || range.values.length === 0) {
        return { name: sheetName, headers: [], rows: [] };
      }

      const headers = range.values[0].map((h, idx) => {
        const str = String(h ?? '').trim();
        return str || `Column ${idx + 1}`;
      });
      return {
        name: sheetName,
        headers,
        rows: range.values.slice(1)
      };
    });
  }
  const found = MOCK_SHEETS[sheetName];
  if (!found) {
    throw new Error(`Mock sheet "${sheetName}" not found`);
  }
  return found;
}

export async function writeAuditSheet(payload: WriteAuditPayload): Promise<WriteAuditResult> {
  const host = getHostEnvironment();
  if (host === 'gas') {
    return callGas<WriteAuditResult>('writeReconciliationSheet', payload);
  }
  if (host === 'excel' && Excel) {
    return Excel.run(async (context) => {
      const base = (payload.sheetName || 'TallySnap_Audit').slice(0, 26);
      let candidate = base;
      let counter = 1;
      while (true) {
        const existing = context.workbook.worksheets.getItemOrNullObject(candidate);
        existing.load('isNullObject');
        await context.sync();
        if (existing.isNullObject) break;
        candidate = `${base}_${counter++}`;
      }

      const sheet = context.workbook.worksheets.add(candidate);
      const colCount = Math.max(payload.headers.length, 4);

      if (payload.summaryRows.length > 0) {
        const paddedSummary = payload.summaryRows.map((row) => {
          const copy: CellValue[] = [...row];
          while (copy.length < colCount) copy.push('');
          return copy.slice(0, colCount);
        });
        const sumRange = sheet.getRangeByIndexes(0, 0, paddedSummary.length, colCount);
        sumRange.values = paddedSummary;
        const titleRange = sheet.getRangeByIndexes(0, 0, 1, colCount);
        titleRange.format.fill.color = '#0F766E';
        titleRange.format.font.color = '#FFFFFF';
        titleRange.format.font.bold = true;
      }

      const headerRowIdx = payload.summaryRows.length + 1;
      const headerRange = sheet.getRangeByIndexes(headerRowIdx, 0, 1, payload.headers.length);
      headerRange.values = [payload.headers];
      headerRange.format.fill.color = '#0F172A';
      headerRange.format.font.color = '#FFFFFF';
      headerRange.format.font.bold = true;
      sheet.freezePanes.freezeRows(headerRowIdx + 1);

      const CHUNK_SIZE = 500;
      const dataStartRow = headerRowIdx + 1;
      for (let offset = 0; offset < payload.rows.length; offset += CHUNK_SIZE) {
        const chunk = payload.rows.slice(offset, offset + CHUNK_SIZE);
        const dataRange = sheet.getRangeByIndexes(
          dataStartRow + offset,
          0,
          chunk.length,
          payload.headers.length
        );
        dataRange.values = chunk;
        await context.sync();
      }

      if (payload.rows.length > 0) {
        const statusCol = sheet.getRangeByIndexes(dataStartRow, 1, payload.rows.length, 1);
        const rules: Array<[string, string, string]> = [
          ['EXACT_MATCH', '#D1FAE5', '#065F46'],
          ['TOLERANCE_MATCH', '#DBEAFE', '#1E40AF'],
          ['FUZZY_MATCH', '#FEF3C7', '#92400E'],
          ['AMOUNT_MISMATCH', '#FFE4E6', '#9F1239'],
          ['LEFT_ONLY', '#FFE4E6', '#9F1239'],
          ['RIGHT_ONLY', '#FFE4E6', '#9F1239']
        ];
        for (const [text, bg, fg] of rules) {
          const cf = statusCol.conditionalFormats.add('TextComparison');
          cf.textComparison.rule = { operator: 'EqualTo', text };
          cf.textComparison.format.fill.color = bg;
          cf.textComparison.format.font.color = fg;
        }
      }

      sheet.getRangeByIndexes(0, 0, 1, Math.min(payload.headers.length, 12)).format.autofitColumns();
      sheet.activate();
      await context.sync();

      return {
        sheetName: candidate,
        rowsWritten: payload.rows.length
      };
    });
  }
  await new Promise((r) => setTimeout(r, 300));
  return {
    sheetName: payload.sheetName,
    rowsWritten: payload.rows.length
  };
}

export async function fetchGasByokConfig(): Promise<string | null> {
  if (!isGasEnvironment()) return null;
  return callGas<string | null>('getByokConfig');
}

export async function persistGasByokConfig(configJson: string | null): Promise<void> {
  if (!isGasEnvironment()) return;
  await callGas<void>('saveByokConfig', configJson);
}
