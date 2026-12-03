import { describe, expect, it } from 'vitest';
import { autoMapColumns } from '../src/mapper.js';
import type { SheetTable } from '../src/types.js';

describe('autoMapColumns', () => {
  it('infers entity, amount, date, and reference columns across bilingual headers', () => {
    const bank: SheetTable = {
      name: 'Bank_Statement',
      headers: ['Posted Date', 'Payee / Merchant', 'Debit Amount', 'Txn ID'],
      rows: [
        ['2026-03-01', 'Stripe Inc.', '$1,200.00', 'TXN-1001'],
        ['2026-03-02', 'AWS EMEA', '$450.50', 'TXN-1002']
      ]
    };

    const ledger: SheetTable = {
      name: 'ERP_Ledger',
      headers: ['单号', '供应商名称', '实付金额', '记账日期'],
      rows: [
        ['TXN-1001', 'Stripe', 1200, '2026-03-01'],
        ['TXN-1002', 'Amazon Web Services', 450.5, '2026-03-03']
      ]
    };

    const result = autoMapColumns(bank, ledger);
    expect(result.mapping.leftDateCol).toBe(0);
    expect(result.mapping.leftEntityCol).toBe(1);
    expect(result.mapping.leftAmountCol).toBe(2);
    expect(result.mapping.leftRefCol).toBe(3);

    expect(result.mapping.rightRefCol).toBe(0);
    expect(result.mapping.rightEntityCol).toBe(1);
    expect(result.mapping.rightAmountCol).toBe(2);
    expect(result.mapping.rightDateCol).toBe(3);
    expect(result.confidence).toBeGreaterThan(70);
  });
});
