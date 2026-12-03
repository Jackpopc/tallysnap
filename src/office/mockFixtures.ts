import type { MergedRangeInfo, SheetTable } from '../core/types';

export const MOCK_SHEETS: Record<string, SheetTable> = {
  Bank_Statement: {
    name: 'Bank_Statement',
    headers: ['Date', 'Vendor / Payee', 'Amount', 'Reference'],
    rows: [
      ['2026-03-01', '  Acme\u200B Corp., Inc. ', '$1,250.00', 'TXN-8801'],
      ['2026-03-03', 'Cloud Nine Technologies', '840.50', 'TXN-8802'],
      ['2026-03-05', '上海星辰科技有限公司', '¥3,600.00', 'TXN-8803'],
      ['2026-03-07', 'Delta Logistics LLC', '(450.00)', 'TXN-8804'],
      ['2026-03-09', 'Stripe Payout #44', '$2,100.00', 'TXN-8805'],
      ['2026-03-11', 'Northstar Consulting', '$950.00', 'TXN-8806'],
    ],
  },
  ERP_Ledger: {
    name: 'ERP_Ledger',
    headers: ['CostCenter', 'Counterparty', 'Net Amount', 'Posting Date', 'Voucher'],
    rows: [
      ['CC-101', 'ACME CORP', 1250, '2026/03/01', 'V-101'],
      ['CC-102', 'CloudNine Tech Ltd', 840.51, '2026-03-04', 'V-102'],
      ['CC-103', '上海星辰科技', 3600, '2026年3月5日', 'V-103'],
      ['CC-104', 'Delta Logistics', -420, '2026-03-07', 'V-104'],
      ['CC-105', 'Northstar Group', 950, '2026-03-11', 'V-105'],
      ['CC-106', 'Office Depot', 185.2, '2026-03-12', 'V-106'],
    ],
  },
  Raw_Expense_Export: {
    name: 'Raw_Expense_Export',
    headers: ['Department\u200B', 'EmpID', 'Expense Date', 'Amount'],
    rows: [
      ['Finance', '00123', '2026年3月1日', '$1,250.50'],
      ['', '00124', '03/02/2026', '(300.00)'],
      ['', '', '', ''],
      ['小计', '', '', '$950.50'],
      ['Engineering', '00125', '2026/03/05', '  2,400.00  '],
      ['', '00126', '2026-03-06', '¥680.00'],
      ['Grand Total', '', '', '$4,030.50'],
    ],
  },
  Vendor_Invoices: {
    name: 'Vendor_Invoices',
    headers: ['Vendor', 'Amount', 'Status', 'Days Overdue'],
    rows: [
      ['Acme Corp', 15000, 'Pending', 12],
      ['Beta LLC', 480, 'Approved', 0],
      ['Gamma Inc', 3200, 'Overdue', 35],
      ['Delta Logistics', 8900, 'Pending', 45],
      ['Omega Cloud', 1200, 'Paid', 0],
    ],
  },
};

export const MOCK_MERGED_RANGES: Record<string, MergedRangeInfo[]> = {
  Raw_Expense_Export: [
    { startRow: 0, endRow: 1, startCol: 0, endCol: 0 },
    { startRow: 4, endRow: 5, startCol: 0, endCol: 0 },
  ],
};
