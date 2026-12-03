interface SheetMetadata {
  name: string;
  rowCount: number;
  colCount: number;
}

interface SerializedSheetTable {
  name: string;
  headers: string[];
  rows: (string | number | boolean | null)[][];
}

interface WriteAuditPayload {
  sheetName: string;
  summaryRows: (string | number)[][];
  headers: string[];
  rows: (string | number | null)[][];
}

interface WriteAuditResult {
  sheetName: string;
  rowsWritten: number;
}

function onInstall(e: GoogleAppsScript.Events.AddonOnInstall): void {
  onOpen(e as unknown as GoogleAppsScript.Events.SheetsOnOpen);
}

function onOpen(_e?: GoogleAppsScript.Events.SheetsOnOpen): void {
  SpreadsheetApp.getUi()
    .createAddonMenu()
    .addItem('Open Reconciler', 'showSidebar')
    .addToUi();
}

function showSidebar(): void {
  const html = HtmlService.createHtmlOutputFromFile('Sidebar')
    .setTitle('TallySnap')
    .setWidth(340);
  SpreadsheetApp.getUi().showSidebar(html);
}

function getSheetsMetadata(): SheetMetadata[] {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheets().map((sheet) => ({
    name: sheet.getName(),
    rowCount: sheet.getLastRow(),
    colCount: sheet.getLastColumn()
  }));
}

function serializeCell(val: unknown): string | number | boolean | null {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  if (typeof val === 'number' || typeof val === 'boolean' || typeof val === 'string') {
    return val;
  }
  return String(val);
}

function readSheetData(sheetName: string): SerializedSheetTable {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    throw new Error(`Sheet "${sheetName}" not found`);
  }

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow === 0 || lastCol === 0) {
    return { name: sheetName, headers: [], rows: [] };
  }

  const values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = values[0].map((h, idx) => {
    const str = String(h ?? '').trim();
    return str || `Column ${idx + 1}`;
  });

  const rows = values.slice(1).map((row) => row.map(serializeCell));
  return {
    name: sheetName,
    headers,
    rows
  };
}

function createUniqueSheet(
  ss: GoogleAppsScript.Spreadsheet.Spreadsheet,
  desiredName: string
): GoogleAppsScript.Spreadsheet.Sheet {
  const base = desiredName.slice(0, 90);
  let candidate = base;
  let counter = 1;
  while (ss.getSheetByName(candidate)) {
    candidate = `${base}_${counter++}`;
  }
  return ss.insertSheet(candidate);
}

/**
 * Non-destructively write reconciliation summary & line items to a new sheet
 * using chunked setValues() calls to avoid Apps Script timeout/payload limits,
 * followed by semantic conditional formatting on the Status column.
 */
function writeReconciliationSheet(payload: WriteAuditPayload): WriteAuditResult {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = createUniqueSheet(ss, payload.sheetName || 'TallySnap_Audit');
  const colCount = Math.max(payload.headers.length, 4);

  // 1. Write summary block
  if (payload.summaryRows.length > 0) {
    const paddedSummary = payload.summaryRows.map((row) => {
      const copy = [...row];
      while (copy.length < colCount) copy.push('');
      return copy.slice(0, colCount);
    });
    sheet.getRange(1, 1, paddedSummary.length, colCount).setValues(paddedSummary);
    sheet
      .getRange(1, 1, 1, colCount)
      .setBackground('#0F766E')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold');
  }

  const headerRowIdx = payload.summaryRows.length + 2;

  // 2. Write table headers
  sheet.getRange(headerRowIdx, 1, 1, payload.headers.length).setValues([payload.headers]);
  sheet
    .getRange(headerRowIdx, 1, 1, payload.headers.length)
    .setBackground('#0F172A')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold');
  sheet.setFrozenRows(headerRowIdx);

  // 3. Chunked write for data rows to prevent 6-min timeout / RPC payload spikes
  const CHUNK_SIZE = 500;
  const dataStartRow = headerRowIdx + 1;
  for (let offset = 0; offset < payload.rows.length; offset += CHUNK_SIZE) {
    const chunk = payload.rows.slice(offset, offset + CHUNK_SIZE);
    sheet
      .getRange(dataStartRow + offset, 1, chunk.length, payload.headers.length)
      .setValues(chunk);
    SpreadsheetApp.flush();
  }

  // 4. Semantic conditional formatting on Status column (Column B)
  if (payload.rows.length > 0) {
    const statusRange = sheet.getRange(dataStartRow, 2, payload.rows.length, 1);
    const rules: GoogleAppsScript.Spreadsheet.ConditionalFormatRule[] = [
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo('EXACT_MATCH')
        .setBackground('#D1FAE5')
        .setFontColor('#065F46')
        .setRanges([statusRange])
        .build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo('TOLERANCE_MATCH')
        .setBackground('#DBEAFE')
        .setFontColor('#1E40AF')
        .setRanges([statusRange])
        .build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo('FUZZY_MATCH')
        .setBackground('#FEF3C7')
        .setFontColor('#92400E')
        .setRanges([statusRange])
        .build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo('AMOUNT_MISMATCH')
        .setBackground('#FFE4E6')
        .setFontColor('#9F1239')
        .setRanges([statusRange])
        .build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo('LEFT_ONLY')
        .setBackground('#FFE4E6')
        .setFontColor('#9F1239')
        .setRanges([statusRange])
        .build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo('RIGHT_ONLY')
        .setBackground('#FFE4E6')
        .setFontColor('#9F1239')
        .setRanges([statusRange])
        .build()
    ];
    sheet.setConditionalFormatRules(rules);
  }

  sheet.autoResizeColumns(1, Math.min(payload.headers.length, 12));
  sheet.activate();

  return {
    sheetName: sheet.getName(),
    rowsWritten: payload.rows.length
  };
}

const BYOK_USER_PROP_KEY = 'TALLYSNAP_BYOK_CONFIG';

function getByokConfig(): string | null {
  return PropertiesService.getUserProperties().getProperty(BYOK_USER_PROP_KEY);
}

function saveByokConfig(configJson: string | null): void {
  const props = PropertiesService.getUserProperties();
  if (!configJson) {
    props.deleteProperty(BYOK_USER_PROP_KEY);
  } else {
    props.setProperty(BYOK_USER_PROP_KEY, configJson);
  }
}

// Keep global references intact when bundled
void onInstall;
void onOpen;
void showSidebar;
void getSheetsMetadata;
void readSheetData;
void writeReconciliationSheet;
void getByokConfig;
void saveByokConfig;
