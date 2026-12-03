import type { AuditReportExport, ReconcileResult } from './types.js';

/**
 * Convert a ReconcileResult into flat 2D arrays ready for Google Sheets, Excel, or CSV export.
 */
export function buildAuditReport(result: ReconcileResult): AuditReportExport {
  const { summary, rows } = result;

  const summaryRows: (string | number)[][] = [
    ['TallySnap Reconciliation Audit Report', '', 'Generated At', new Date().toISOString()],
    ['Left Sheet', summary.leftTableName, 'Right Sheet', summary.rightTableName],
    ['Left Rows', summary.leftTotalRows, 'Right Rows', summary.rightTotalRows],
    ['Left Total Amount', summary.leftTotalAmount, 'Right Total Amount', summary.rightTotalAmount],
    ['Net Discrepancy', summary.netDiscrepancy, 'Match Rate (%)', summary.matchRatePercent],
    [
      'Exact Matches',
      summary.exactMatchCount,
      'Tolerance Matches',
      summary.toleranceMatchCount
    ],
    ['Fuzzy Matches', summary.fuzzyMatchCount, 'Amount Mismatches', summary.amountMismatchCount],
    ['Left Only', summary.leftOnlyCount, 'Right Only', summary.rightOnlyCount]
  ];

  const headers = [
    'Match ID',
    'Status',
    'Confidence (%)',
    `${summary.leftTableName} Row`,
    `${summary.rightTableName} Row`,
    `${summary.leftTableName} Entity`,
    `${summary.rightTableName} Entity`,
    `${summary.leftTableName} Amount`,
    `${summary.rightTableName} Amount`,
    'Amount Diff',
    `${summary.leftTableName} Date`,
    `${summary.rightTableName} Date`,
    'Date Diff (Days)',
    'Left Ref',
    'Right Ref',
    'Audit Reason'
  ];

  const exportRows: (string | number | null)[][] = rows.map((r) => [
    r.id,
    r.status,
    r.confidence,
    r.leftRowIndex !== null ? r.leftRowIndex + 2 : null, // +2 accounts for 1-based Sheets & header row
    r.rightRowIndex !== null ? r.rightRowIndex + 2 : null,
    r.leftEntity,
    r.rightEntity,
    r.leftAmount,
    r.rightAmount,
    r.amountDiff,
    r.leftDate,
    r.rightDate,
    r.dateDiffDays,
    r.leftRef,
    r.rightRef,
    r.reason
  ]);

  return {
    headers,
    rows: exportRows,
    summaryRows
  };
}

/**
 * Serialize an AuditReportExport to RFC-4180 CSV string.
 */
export function exportReportToCsv(report: AuditReportExport): string {
  const escapeCsv = (val: string | number | null | undefined): string => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines: string[] = [];
  lines.push(report.headers.map(escapeCsv).join(','));
  for (const row of report.rows) {
    lines.push(row.map(escapeCsv).join(','));
  }
  return lines.join('\r\n');
}
