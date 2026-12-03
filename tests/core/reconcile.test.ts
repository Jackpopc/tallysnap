import { describe, expect, it } from 'vitest';
import { reconcileTables } from '../../src/core/reconcile';
import type { SheetTable } from '../../src/core/types';

describe('reconcileTables', () => {
  it('handles dirty keys, fuzzy names, tolerance, and leftward lookup columns', () => {
    const left: SheetTable = {
      name: 'Bank',
      headers: ['Vendor', 'Amount', 'Date'],
      rows: [
        ['  Acme\u200B Corp., Inc. ', '$1,200.00', '2026-03-10'],
        ['Cloud Nine Ltd', '500.00', '2026-03-12'],
        ['Unknown Co', '99.00', '2026-03-14'],
      ],
    };

    const right: SheetTable = {
      name: 'Ledger',
      headers: ['Dept', 'Vendor Name', 'Total', 'Posting Date'],
      rows: [
        ['Ops', 'ACME CORP', 1200, '2026/03/10'],
        ['IT', 'CloudNine Technologies', 500.01, '2026-03-13'],
        ['HR', 'Extra Vendor', 250, '2026-03-15'],
      ],
    };

    const result = reconcileTables(
      left,
      right,
      {
        leftEntityCol: 0,
        rightEntityCol: 1,
        leftAmountCol: 1,
        rightAmountCol: 2,
        leftDateCol: 2,
        rightDateCol: 3,
        rightLookupCols: [0], // Leftward lookup! Dept is to the left of Vendor Name
      },
      { amountTolerance: 0.05, fuzzyThreshold: 0.8 }
    );

    expect(result.summary.exactMatchCount).toBe(1);
    expect(result.summary.fuzzyMatchCount).toBe(1);
    expect(result.summary.leftOnlyCount).toBe(1);
    expect(result.summary.rightOnlyCount).toBe(1);

    const exactRow = result.rows.find((r) => r.status === 'EXACT_MATCH');
    expect(exactRow?.lookupValues?.Dept).toBe('Ops');
  });

  it('supports multi-column composite keys', () => {
    const left: SheetTable = {
      name: 'PO',
      headers: ['OrderID', 'Line', 'Amount'],
      rows: [
        ['PO-100', '001', 300],
        ['PO-100', '002', 450],
      ],
    };
    const right: SheetTable = {
      name: 'Invoice',
      headers: ['Order', 'LineNo', 'Total'],
      rows: [
        ['po 100', 2, 450],
        ['PO-100', 1, 300],
      ],
    };

    const result = reconcileTables(left, right, {
      leftEntityCol: 0,
      rightEntityCol: 0,
      leftKeyCols: [0, 1],
      rightKeyCols: [0, 1],
      leftAmountCol: 2,
      rightAmountCol: 2,
    });

    expect(result.summary.exactMatchCount).toBe(2);
    expect(result.summary.matchRatePercent).toBe(100);
  });
});
