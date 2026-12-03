import { useMemo, useState } from 'react';
import {
  buildAuditReport,
  exportReportToCsv,
  type MatchStatus,
  type ReconcileResult
} from '@tallysnap/engine';
import { Download, FileSpreadsheet } from 'lucide-react';
import { TEXT, type Lang } from '../i18n';

interface Step4Props {
  lang: Lang;
  result: ReconcileResult;
  exporting: boolean;
  exportedSheet: string | null;
  onWriteToSheet: () => void;
}

type FilterTab = 'ALL' | 'ISSUES' | 'MATCHED';

function fmtCurrency(n: number | null): string {
  if (n === null) return '—';
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function Step4ReviewExport({
  lang,
  result,
  exporting,
  exportedSheet,
  onWriteToSheet
}: Step4Props) {
  const t = TEXT[lang];
  const [filter, setFilter] = useState<FilterTab>('ALL');
  const { summary, rows } = result;

  const statusBadge: Record<MatchStatus, { label: string; cls: string }> = {
    EXACT_MATCH: { label: t.statusExact, cls: 'pill-exact' },
    TOLERANCE_MATCH: { label: t.statusTolerance, cls: 'pill-tolerance' },
    FUZZY_MATCH: { label: t.statusFuzzy, cls: 'pill-fuzzy' },
    AMOUNT_MISMATCH: { label: t.statusMismatch, cls: 'pill-mismatch' },
    LEFT_ONLY: { label: t.statusLeftOnly, cls: 'pill-unmatched' },
    RIGHT_ONLY: { label: t.statusRightOnly, cls: 'pill-unmatched' }
  };

  const filteredRows = useMemo(() => {
    if (filter === 'ISSUES') {
      return rows.filter(
        (r) =>
          r.status === 'AMOUNT_MISMATCH' ||
          r.status === 'LEFT_ONLY' ||
          r.status === 'RIGHT_ONLY'
      );
    }
    if (filter === 'MATCHED') {
      return rows.filter(
        (r) =>
          r.status === 'EXACT_MATCH' ||
          r.status === 'TOLERANCE_MATCH' ||
          r.status === 'FUZZY_MATCH'
      );
    }
    return rows;
  }, [rows, filter]);

  const handleDownloadCsv = () => {
    const report = buildAuditReport(result);
    const csv = exportReportToCsv(report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tallysnap-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const issueCount =
    summary.amountMismatchCount + summary.leftOnlyCount + summary.rightOnlyCount;

  return (
    <>
      <div className="card">
        <div className="card-title">
          <span>{t.auditSummary}</span>
          <span className="pill pill-exact tabular">
            {summary.matchRatePercent}
            {t.matchedSuffix}
          </span>
        </div>

        <div className="kpi-grid">
          <div className="kpi-box">
            <div className="kpi-label">{t.netDiscrepancy}</div>
            <div
              className="kpi-value"
              style={{ color: summary.netDiscrepancy === 0 ? 'var(--emerald)' : 'var(--rose)' }}
            >
              {fmtCurrency(summary.netDiscrepancy)}
            </div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">{t.exceptions}</div>
            <div
              className="kpi-value"
              style={{ color: issueCount === 0 ? 'var(--emerald)' : 'var(--amber)' }}
            >
              {issueCount} {t.rowsSuffix}
            </div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">{t.exactTol}</div>
            <div className="kpi-value">
              {summary.exactMatchCount} / {summary.toleranceMatchCount}
            </div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">{t.fuzzy}</div>
            <div className="kpi-value">{summary.fuzzyMatchCount}</div>
          </div>
        </div>
      </div>

      {exportedSheet && <div className="banner-success">{t.exportedBanner(exportedSheet)}</div>}

      <div className="card">
        <div className="card-title">
          <span>
            {t.lineItems} ({filteredRows.length})
          </span>
          <div style={{ display: 'flex', gap: 4 }}>
            {(['ALL', 'ISSUES', 'MATCHED'] as FilterTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                className="icon-btn"
                style={{
                  background: filter === tab ? 'var(--primary-soft)' : undefined,
                  color: filter === tab ? 'var(--primary)' : undefined,
                  borderColor: filter === tab ? 'var(--primary)' : undefined
                }}
                onClick={() => setFilter(tab)}
              >
                {tab === 'ALL' ? t.filterAll : tab === 'ISSUES' ? t.filterIssues : t.filterMatched}
              </button>
            ))}
          </div>
        </div>

        <div className="result-list">
          {filteredRows.map((row) => {
            const badge = statusBadge[row.status];
            return (
              <div key={row.id} className="result-item">
                <div className="result-item-head">
                  <span className={`pill ${badge.cls}`}>{badge.label}</span>
                  <span className="tabular" style={{ fontSize: 10, color: 'var(--ink-subtle)' }}>
                    {row.id} · {row.confidence}%
                  </span>
                </div>
                <div className="result-entities">
                  {row.leftEntity || '—'} ↔ {row.rightEntity || '—'}
                </div>
                <div className="result-meta">
                  <span>
                    L: {fmtCurrency(row.leftAmount)} | R: {fmtCurrency(row.rightAmount)}
                  </span>
                  {row.amountDiff !== null && row.amountDiff !== 0 && (
                    <span style={{ color: 'var(--rose)', fontWeight: 600 }}>
                      Δ {fmtCurrency(row.amountDiff)}
                    </span>
                  )}
                </div>
                <div className="result-reason">{row.reason}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <button
          type="button"
          className="btn btn-primary"
          style={{ flex: 2 }}
          onClick={onWriteToSheet}
          disabled={exporting}
        >
          <FileSpreadsheet size={14} />
          {exporting ? t.writingSheet : t.writeAuditTab}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          style={{ flex: 1 }}
          onClick={handleDownloadCsv}
        >
          <Download size={14} /> {t.csvBtn}
        </button>
      </div>
    </>
  );
}
