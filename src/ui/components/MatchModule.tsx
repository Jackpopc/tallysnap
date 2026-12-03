import React, { useState } from 'react';
import { Check, Download, FileSpreadsheet, Play, Sparkles, X } from 'lucide-react';
import {
  autoMapColumns,
  buildAuditReport,
  exportAuditCsv,
  reconcileTables,
  type ColumnMapping,
  type ReconcileResult,
  type SheetTable,
} from '../../core';
import {
  readWorksheet,
  writeAuditToNewSheet,
  type SheetMeta,
} from '../../office/excelAdapter';
import { loadByokSettings, suggestAliasesWithByok } from '../../office/byokAi';
import { DICT, type Lang } from '../i18n';

interface Props {
  lang: Lang;
  sheets: SheetMeta[];
  onRefreshSheets: () => Promise<void>;
}

export const MatchModule: React.FC<Props> = ({ lang, sheets, onRefreshSheets }) => {
  const t = DICT[lang];

  const [leftName, setLeftName] = useState<string>(sheets[0]?.name ?? '');
  const [rightName, setRightName] = useState<string>(sheets[1]?.name ?? sheets[0]?.name ?? '');

  const [leftTable, setLeftTable] = useState<SheetTable | null>(null);
  const [rightTable, setRightTable] = useState<SheetTable | null>(null);

  const [leftKeyCols, setLeftKeyCols] = useState<number[]>([0]);
  const [rightKeyCols, setRightKeyCols] = useState<number[]>([0]);
  const [leftAmountCol, setLeftAmountCol] = useState<number>(-1);
  const [rightAmountCol, setRightAmountCol] = useState<number>(-1);
  const [leftDateCol, setLeftDateCol] = useState<number>(-1);
  const [rightDateCol, setRightDateCol] = useState<number>(-1);
  const [rightLookupCol, setRightLookupCol] = useState<number>(-1);

  const [amountTolerance, setAmountTolerance] = useState<number>(0.01);
  const [fuzzyThreshold, setFuzzyThreshold] = useState<number>(0.82);
  const [allowSignFlip, setAllowSignFlip] = useState<boolean>(false);
  const [customAliases, setCustomAliases] = useState<Record<string, string>>({});

  const [result, setResult] = useState<ReconcileResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectiveLeft = leftName || sheets[0]?.name || '';
  const effectiveRight = rightName || sheets[1]?.name || sheets[0]?.name || '';

  const handleLoadAndMap = async () => {
    if (!effectiveLeft || !effectiveRight) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const [lPayload, rPayload] = await Promise.all([
        readWorksheet(effectiveLeft),
        readWorksheet(effectiveRight),
      ]);
      setLeftTable(lPayload.table);
      setRightTable(rPayload.table);
      const auto = autoMapColumns(lPayload.table, rPayload.table);
      setLeftKeyCols(auto.mapping.leftKeyCols ?? [auto.mapping.leftEntityCol ?? 0]);
      setRightKeyCols(auto.mapping.rightKeyCols ?? [auto.mapping.rightEntityCol ?? 0]);
      setLeftAmountCol(auto.mapping.leftAmountCol ?? -1);
      setRightAmountCol(auto.mapping.rightAmountCol ?? -1);
      setLeftDateCol(auto.mapping.leftDateCol ?? -1);
      setRightDateCol(auto.mapping.rightDateCol ?? -1);
      setResult(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const runReconcileWithAliases = (aliases: Record<string, string>) => {
    if (!leftTable || !rightTable) return;
    const mapping: ColumnMapping = {
      leftEntityCol: leftKeyCols[0] ?? 0,
      rightEntityCol: rightKeyCols[0] ?? 0,
      leftKeyCols,
      rightKeyCols,
      leftAmountCol,
      rightAmountCol,
      leftDateCol: leftDateCol >= 0 ? leftDateCol : null,
      rightDateCol: rightDateCol >= 0 ? rightDateCol : null,
      rightLookupCols: rightLookupCol >= 0 ? [rightLookupCol] : undefined,
    };
    const res = reconcileTables(leftTable, rightTable, mapping, {
      amountTolerance,
      fuzzyThreshold,
      allowSignFlip,
      customAliases: aliases,
    });
    setResult(res);
  };

  const handleRun = () => {
    setErrorMsg(null);
    setStatusMsg(null);
    runReconcileWithAliases(customAliases);
  };

  const handleDecision = (rowId: string, accept: boolean) => {
    if (!result) return;
    const updatedRows = result.rows.map((r) => {
      if (r.id !== rowId) return r;
      if (accept) {
        return {
          ...r,
          status: 'EXACT_MATCH' as const,
          confidence: 100,
          reason: `${r.reason} (Confirmed)`,
        };
      }
      return {
        ...r,
        status: 'LEFT_ONLY' as const,
        confidence: 0,
        reason: 'Rejected by reviewer',
      };
    });
    setResult({ ...result, rows: updatedRows });
  };

  const handleAiSuggest = async () => {
    if (!result) return;
    const settings = loadByokSettings();
    if (!settings.apiKey.trim()) {
      setErrorMsg('Please configure an API Key in AI Settings first.');
      return;
    }
    const leftUnmatched = result.rows
      .filter((r) => r.status === 'LEFT_ONLY' && r.leftEntity)
      .map((r) => r.leftEntity);
    const rightUnmatched = result.rows
      .filter((r) => r.status === 'RIGHT_ONLY' && r.rightEntity)
      .map((r) => r.rightEntity);
    if (leftUnmatched.length === 0 || rightUnmatched.length === 0) return;

    setBusy(true);
    setErrorMsg(null);
    try {
      const suggested = await suggestAliasesWithByok(leftUnmatched, rightUnmatched, settings);
      const merged = { ...customAliases, ...suggested };
      setCustomAliases(merged);
      runReconcileWithAliases(merged);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const lookupHeaders =
    rightTable && rightLookupCol >= 0
      ? [rightTable.headers[rightLookupCol] ?? `Col ${rightLookupCol + 1}`]
      : [];

  const handleWriteSheet = async () => {
    if (!result) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const report = buildAuditReport(result, lookupHeaders);
      const created = await writeAuditToNewSheet(report, result.summary);
      setStatusMsg(`${t.writtenSuccess}${created}`);
      await onRefreshSheets();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    if (!result) return;
    const report = buildAuditReport(result, lookupHeaders);
    const csv = exportAuditCsv(report);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TallySnap_Audit_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const fuzzyRows = result?.rows.filter((r) => r.status === 'FUZZY_MATCH') ?? [];

  return (
    <>
      <div className="card">
        <div className="card-title">{t.selectSheets}</div>
        <div className="field">
          <label className="field-label">{t.leftSheet}</label>
          <select
            className="select"
            value={effectiveLeft}
            onChange={(e) => setLeftName(e.target.value)}
          >
            {sheets.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name} ({Math.max(0, s.rowCount - 1)} rows)
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field-label">{t.rightSheet}</label>
          <select
            className="select"
            value={effectiveRight}
            onChange={(e) => setRightName(e.target.value)}
          >
            {sheets.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name} ({Math.max(0, s.rowCount - 1)} rows)
              </option>
            ))}
          </select>
        </div>
        <button className="btn btn-secondary" disabled={busy || sheets.length === 0} onClick={handleLoadAndMap}>
          {t.loadAndMap}
        </button>
      </div>

      {leftTable && rightTable && (
        <div className="card">
          <div className="card-title">
            <span>{t.keyCols}</span>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setLeftKeyCols((prev) => [...prev, 0]);
                setRightKeyCols((prev) => [...prev, 0]);
              }}
            >
              {t.addCompositeKey}
            </button>
          </div>

          {leftKeyCols.map((lk, idx) => (
            <div className="row-2" key={idx}>
              <select
                className="select"
                value={lk}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setLeftKeyCols((prev) => prev.map((v, i) => (i === idx ? val : v)));
                }}
              >
                {leftTable.headers.map((h, ci) => (
                  <option key={ci} value={ci}>
                    L: {h}
                  </option>
                ))}
              </select>
              <select
                className="select"
                value={rightKeyCols[idx] ?? 0}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setRightKeyCols((prev) => prev.map((v, i) => (i === idx ? val : v)));
                }}
              >
                {rightTable.headers.map((h, ci) => (
                  <option key={ci} value={ci}>
                    R: {h}
                  </option>
                ))}
              </select>
            </div>
          ))}

          <div className="field">
            <label className="field-label">{t.amountCol}</label>
            <div className="row-2">
              <select
                className="select"
                value={leftAmountCol}
                onChange={(e) => setLeftAmountCol(Number(e.target.value))}
              >
                <option value={-1}>{t.noneOption}</option>
                {leftTable.headers.map((h, ci) => (
                  <option key={ci} value={ci}>
                    L: {h}
                  </option>
                ))}
              </select>
              <select
                className="select"
                value={rightAmountCol}
                onChange={(e) => setRightAmountCol(Number(e.target.value))}
              >
                <option value={-1}>{t.noneOption}</option>
                {rightTable.headers.map((h, ci) => (
                  <option key={ci} value={ci}>
                    R: {h}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label className="field-label">{t.dateCol}</label>
            <div className="row-2">
              <select
                className="select"
                value={leftDateCol}
                onChange={(e) => setLeftDateCol(Number(e.target.value))}
              >
                <option value={-1}>{t.noneOption}</option>
                {leftTable.headers.map((h, ci) => (
                  <option key={ci} value={ci}>
                    L: {h}
                  </option>
                ))}
              </select>
              <select
                className="select"
                value={rightDateCol}
                onChange={(e) => setRightDateCol(Number(e.target.value))}
              >
                <option value={-1}>{t.noneOption}</option>
                {rightTable.headers.map((h, ci) => (
                  <option key={ci} value={ci}>
                    R: {h}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label className="field-label">{t.lookupCols}</label>
            <select
              className="select"
              value={rightLookupCol}
              onChange={(e) => setRightLookupCol(Number(e.target.value))}
            >
              <option value={-1}>{t.noneOption}</option>
              {rightTable.headers.map((h, ci) => (
                <option key={ci} value={ci}>
                  R: {h}
                </option>
              ))}
            </select>
          </div>

          <div className="row-2">
            <div className="field">
              <label className="field-label">{t.amountTol}</label>
              <input
                type="number"
                step="0.01"
                className="input"
                value={amountTolerance}
                onChange={(e) => setAmountTolerance(Number(e.target.value) || 0)}
              />
            </div>
            <div className="field">
              <label className="field-label">{t.fuzzyThresh}</label>
              <input
                type="number"
                step="0.02"
                min="0.5"
                max="1"
                className="input"
                value={fuzzyThreshold}
                onChange={(e) => setFuzzyThreshold(Number(e.target.value) || 0.82)}
              />
            </div>
          </div>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={allowSignFlip}
              onChange={(e) => setAllowSignFlip(e.target.checked)}
            />
            <span>{t.allowSignFlip}</span>
          </label>

          <button className="btn btn-primary" disabled={busy} onClick={handleRun}>
            <Play size={14} />
            {t.runReconcile}
          </button>
        </div>
      )}

      {errorMsg && <div className="banner-error">{errorMsg}</div>}
      {statusMsg && <div className="banner-success">{statusMsg}</div>}

      {result && (
        <div className="card">
          <div className="card-title">
            <span>
              {t.matchRate}: {result.summary.matchRatePercent}%
            </span>
            <span style={{ fontSize: 11, color: 'var(--ink-subtle)' }}>
              {result.summary.durationMs}ms
            </span>
          </div>

          <div className="kpi-grid">
            <div className="kpi green">
              <div className="kpi-label">{t.exact}</div>
              <div className="kpi-value">
                {result.summary.exactMatchCount + result.summary.toleranceMatchCount}
              </div>
            </div>
            <div className="kpi yellow">
              <div className="kpi-label">{t.fuzzy}</div>
              <div className="kpi-value">{result.summary.fuzzyMatchCount}</div>
            </div>
            <div className="kpi red">
              <div className="kpi-label">{t.mismatch}</div>
              <div className="kpi-value">{result.summary.amountMismatchCount}</div>
            </div>
            <div className="kpi red">
              <div className="kpi-label">{t.unmatched}</div>
              <div className="kpi-value">
                {result.summary.leftOnlyCount + result.summary.rightOnlyCount}
              </div>
            </div>
          </div>

          {fuzzyRows.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="field-label">{t.fuzzyQueue}</div>
              {fuzzyRows.slice(0, 6).map((row) => (
                <div className="diff-card" key={row.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="pill yellow">{row.confidence}%</span>
                    <span style={{ fontSize: 11, fontWeight: 600 }}>
                      {row.leftAmount ?? '—'} vs {row.rightAmount ?? '—'}
                    </span>
                  </div>
                  <div className="diff-pair">
                    <span>L: {row.leftEntity}</span>
                    <span>R: {row.rightEntity}</span>
                  </div>
                  <div className="row-2">
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleDecision(row.id, true)}
                    >
                      <Check size={12} /> {t.accept}
                    </button>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleDecision(row.id, false)}
                    >
                      <X size={12} /> {t.reject}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {(result.summary.leftOnlyCount > 0 || result.summary.rightOnlyCount > 0) && (
            <button className="btn btn-secondary" disabled={busy} onClick={handleAiSuggest}>
              <Sparkles size={14} />
              {t.aiSuggest}
            </button>
          )}

          <div className="row-2">
            <button className="btn btn-primary" disabled={busy} onClick={handleWriteSheet}>
              <FileSpreadsheet size={14} />
              {t.writeAuditSheet}
            </button>
            <button className="btn btn-secondary" onClick={handleExportCsv}>
              <Download size={14} />
              {t.exportCsv}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
