/* Minimal, strict TypeScript declarations for Office.js Excel Add-in APIs */

declare namespace Office {
  enum HostType {
    Excel = 'Excel',
    Word = 'Word',
    PowerPoint = 'PowerPoint',
    Outlook = 'Outlook',
  }

  interface ReadyInfo {
    host: HostType | null;
    platform: string | null;
  }

  function onReady(callback?: (info: ReadyInfo) => void): Promise<ReadyInfo>;
}

declare namespace Excel {
  interface RequestContext {
    workbook: Workbook;
    sync(): Promise<void>;
  }

  interface Workbook {
    worksheets: WorksheetCollection;
  }

  interface WorksheetCollection {
    items: Worksheet[];
    load(properties: string | string[]): WorksheetCollection;
    getActiveWorksheet(): Worksheet;
    getItem(key: string): Worksheet;
    getItemOrNullObject(key: string): Worksheet;
    add(name?: string): Worksheet;
  }

  interface Worksheet {
    name: string;
    isNullObject: boolean;
    load(properties: string | string[]): Worksheet;
    activate(): void;
    getUsedRange(valuesOnly?: boolean): Range;
    getRange(address: string): Range;
    getRangeByIndexes(
      startRow: number,
      startColumn: number,
      rowCount: number,
      columnCount: number
    ): Range;
  }

  interface RangeFormat {
    fill: { color: string; clear(): void };
    font: { color: string; bold: boolean; size: number };
    autofitColumns(): void;
  }

  interface RangeAreas {
    isNullObject: boolean;
    areas: {
      items: Range[];
      load(properties: string | string[]): void;
    };
    load(properties: string | string[]): RangeAreas;
  }

  interface Range {
    address: string;
    rowIndex: number;
    columnIndex: number;
    rowCount: number;
    columnCount: number;
    values: unknown[][];
    formulas: unknown[][];
    numberFormat: unknown[][];
    format: RangeFormat;
    load(properties: string | string[]): Range;
    getMergedAreasOrNullObject(): RangeAreas;
  }

  function run<T>(callback: (context: RequestContext) => Promise<T>): Promise<T>;
}
