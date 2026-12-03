import { describe, expect, it } from 'vitest';
import { buildAuditReport, exportReportToCsv, reconcileTables } from '../src/index.js';
import type { ColumnMapping, SheetTable } from '../src/types.js';

describe('reconcileTables', () => {
  const mapping: ColumnMapping = {
    leftEntityCol: 0,
    leftAmountCol: 1,
    leftDateCol: 2,
    leftRefCol: 3,
    rightEntityCol: 0,
    rightAmountCol: 1,
    rightDateCol: 2,
    rightRefCol: 3
  };

  it('handles exact, tolerance, fuzzy, mismatch, and unmatched rows deterministically', () => {
    const bank: SheetTable = {
      name: 'Bank',
      headers: ['Vendor', 'Amount', 'Date', 'Ref'],
      rows: [
        // 1. Exact match after legal suffix & currency normalization
        ['Stripe, Inc.', '$1,200.00', '2026-03-01', 'INV-01'],
        // 2. Tolerance match (0.01 rounding + 2 day settlement lag)
        ['Figma LLC', '$240.01', '2026-03-05', ''],
        // 3. Fuzzy match (typo in vendor name)
        ['Cloudflar', '$89.00', '2026-03-06', ''],
        // 4. Amount mismatch
        ['Datadog Inc', '$500.00', '2026-03-08', ''],
        // 5. Left only
        ['Unknown Coffee Shop', '$14.50', '2026-03-09', '']
      ]
    };

    const ledger: SheetTable = {
      name: 'Ledger',
      headers: ['Supplier', 'Total', 'Posted', 'Invoice'],
      rows: [
        ['stripe', 1200, '2026/03/01', 'INV-01'],
        ['Figma', 240, '2026-03-03', ''],
        ['Cloudflare', 89, '2026-03-06', ''],
        ['Datadog', 450, '2026-03-08', ''],
        ['Notion Labs', 96, '2026-03-10', '']
      ]
    };

    const res = reconcileTables(bank, ledger, mapping, {
      amountTolerance: 0.02,
      dateToleranceDays: 3,
      fuzzyThreshold: 0.82
    });

    expect(res.summary.exactMatchCount).toBe(1);
    expect(res.summary.toleranceMatchCount).toBe(1);
    expect(res.summary.fuzzyMatchCount).toBe(1);
    expect(res.summary.amountMismatchCount).toBe(1);
    expect(res.summary.leftOnlyCount).toBe(1);
    expect(res.summary.rightOnlyCount).toBe(1);
    expect(res.summary.leftTotalAmount).toBe(2043.51);
    expect(res.summary.rightTotalAmount).toBe(2075);
    expect(res.summary.netDiscrepancy).toBe(-31.49);

    const report = buildAuditReport(res);
    expect(report.headers.length).toBe(16);
    expect(report.rows.length).toBe(6);

    const csv = exportReportToCsv(report);
    expect(csv).toContain('EXACT_MATCH');
    expect(csv).toContain('AMOUNT_MISMATCH');
  });

  it('supports sign-flipped bank debits vs ledger credits and custom aliases', () => {
    const bank: SheetTable = {
      name: 'Bank',
      headers: ['Payee', 'Amount'],
      rows: [['AMZN MKTP US', '($199.00)']]
    };
    const ledger: SheetTable = {
      name: 'Ledger',
      headers: ['Vendor', 'Amount'],
      rows: [['Amazon', 199]]
    };

    const res = reconcileTables(
      bank,
      ledger,
      {
        leftEntityCol: 0,
        leftAmountCol: 1,
        rightEntityCol: 0,
        rightAmountCol: 1
      },
      {
        allowSignFlip: true,
        customAliases: { 'amzn mktp us': 'amazon' }
      }
    );

    expect(res.summary.exactMatchCount).toBe(1);
    expect(res.rows[0].status).toBe('EXACT_MATCH');
    expect(res.rows[0].reason).toContain('sign flipped');
  });
});
