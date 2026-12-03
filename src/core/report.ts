import type { AuditReportExport, CellValue, ReconcileResult } from './types';

export function buildAuditReport(
  result: ReconcileResult,
  lookupHeaders: string[] = []
): AuditReportExport {
  const baseHeaders = [
    'Status',
    'Confidence (%)',
    'Left Row',
    'Right Row',
    `Key (${result.summary.leftTableName})`,
    `Key (${result.summary.rightTableName})`,
    `Amount (${result.summary.leftTableName})`,
    `Amount (${result.summary.rightTableName})`,
    'Amount Diff',
    `Date (${result.summary.leftTableName})`,
    `Date (${result.summary.rightTableName})`,
    'Date Diff (Days)',
    'Left Ref',
    'Right Ref',
    'Match Reason',
  ];

  const headers = [...baseHeaders, ...lookupHeaders];

  const rows: CellValue[][] = result.rows.map((r) => [
    r.status,
    r.confidence,
    r.leftRowIndex !== null ? r.leftRowIndex + 2 : '',
    r.rightRowIndex !== null ? r.rightRowIndex + 2 : '',
    r.leftEntity,
    r.rightEntity,
    r.leftAmount ?? '',
    r.rightAmount ?? '',
    r.amountDiff ?? '',
    r.leftDate ?? '',
    r.rightDate ?? '',
    r.dateDiffDays ?? '',
    r.leftRef,
    r.rightRef,
    r.reason,
    ...lookupHeaders.map((h) => r.lookupValues?.[h] ?? ''),
  ]);

  return { headers, rows };
}

function escapeCsvCell(value: CellValue): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportAuditCsv(report: AuditReportExport): string {
  const lines: string[] = [];
  lines.push(report.headers.map(escapeCsvCell).join(','));
  for (const row of report.rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return lines.join('\r\n');
}
