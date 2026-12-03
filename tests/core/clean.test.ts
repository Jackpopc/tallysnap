import { describe, expect, it } from 'vitest';
import { cleanTable } from '../../src/core/clean';
import type { SheetTable } from '../../src/core/types';

describe('cleanTable (One-Click Clean)', () => {
  it('unmerges and fills down, cleans invisible chars, normalizes numbers/dates, and removes empty/subtotal rows', () => {
    const dirty: SheetTable = {
      name: 'RawExport',
      headers: ['Dept\u200B', 'EmpID', 'Date', 'Amount'],
      rows: [
        ['Finance', '00123', '2026年3月1日', '$1,250.50'],
        ['', '00124', '03/02/2026', '(300.00)'],
        ['', '', '', ''],
        ['小计', '', '', '$950.50'],
        ['Sales', '00125', '2026/03/05', '  800  '],
        ['Grand Total', '', '', '1750.50'],
      ],
    };

    const res = cleanTable(dirty, {}, [
      { startRow: 0, endRow: 1, startCol: 0, endCol: 0 }, // Finance merged across rows 0..1
    ]);

    expect(res.table.headers[0]).toBe('Dept');
    expect(res.table.rows).toHaveLength(3);
    expect(res.table.rows[1][0]).toBe('Finance'); // Filled down!
    expect(res.table.rows[0][1]).toBe('00123'); // Leading-zero ID preserved!
    expect(res.table.rows[0][2]).toBe('2026-03-01');
    expect(res.table.rows[1][2]).toBe('2026-03-02');
    expect(res.table.rows[0][3]).toBe(1250.5);
    expect(res.table.rows[1][3]).toBe(-300);
    expect(res.table.rows[2][3]).toBe(800);

    expect(res.summary.unmergedCellsFilled).toBe(1);
    expect(res.summary.emptyRowsRemoved).toBe(1);
    expect(res.summary.subtotalRowsRemoved).toBe(2);
    expect(res.summary.numbersNormalized).toBe(3);
    expect(res.summary.datesNormalized).toBe(3);
  });
});
