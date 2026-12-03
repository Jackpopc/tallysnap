import React, { useState } from 'react';
import { FileSpreadsheet, Sparkles } from 'lucide-react';
import { cleanTable, type CleanOptions, type CleanResult } from '../../core';
import {
  readWorksheet,
  writeCleanedToNewSheet,
  type SheetMeta,
} from '../../office/excelAdapter';
import { DICT, type Lang } from '../i18n';

interface Props {
  lang: Lang;
  sheets: SheetMeta[];
  onRefreshSheets: () => Promise<void>;
}

export const CleanModule: React.FC<Props> = ({ lang, sheets, onRefreshSheets }) => {
  const t = DICT[lang];
  const defaultSheet =
    sheets.find((s) => s.name.toLowerCase().includes('raw'))?.name ?? sheets[0]?.name ?? '';
  const [sheetName, setSheetName] = useState<string>(defaultSheet);
  const [options, setOptions] = useState<Required<CleanOptions>>({
    unmergeAndFillDown: true,
    trimAndStripInvisible: true,
    normalizeNumbers: true,
    normalizeDates: true,
    removeEmptyRows: true,
    removeSubtotalRows: true,
  });

  const [preview, setPreview] = useState<CleanResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectiveSheet = sheetName || defaultSheet;

  const handlePreview = async () => {
    if (!effectiveSheet) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const payload = await readWorksheet(effectiveSheet);
      const res = cleanTable(payload.table, options, payload.mergedRanges);
      setPreview(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleWriteClean = async () => {
    if (!effectiveSheet) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      let current = preview;
      if (!current) {
        const payload = await readWorksheet(effectiveSheet);
        current = cleanTable(payload.table, options, payload.mergedRanges);
        setPreview(current);
      }
      const created = await writeCleanedToNewSheet(current.table, effectiveSheet);
      setStatusMsg(`${t.writtenSuccess}${created}`);
      await onRefreshSheets();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const toggle = (key: keyof Required<CleanOptions>) => {
    setOptions((prev) => ({ ...prev, [key]: !prev[key] }));
    setPreview(null);
  };

  return (
    <>
      <div className="card">
        <div className="card-title">{t.cleanTarget}</div>
        <select
          className="select"
          value={effectiveSheet}
          onChange={(e) => {
            setSheetName(e.target.value);
            setPreview(null);
          }}
        >
          {sheets.map((s) => (
            <option key={s.name} value={s.name}>
              {s.name} ({Math.max(0, s.rowCount - 1)} rows)
            </option>
          ))}
        </select>

        <div className="field-label" style={{ marginTop: 4 }}>
          {t.cleanOptions}
        </div>
        {(
          [
            ['unmergeAndFillDown', t.optUnmerge],
            ['trimAndStripInvisible', t.optWhitespace],
            ['normalizeNumbers', t.optNumbers],
            ['normalizeDates', t.optDates],
            ['removeEmptyRows', t.optEmpty],
            ['removeSubtotalRows', t.optSubtotal],
          ] as Array<[keyof Required<CleanOptions>, string]>
        ).map(([key, label]) => (
          <label className="checkbox-row" key={key}>
            <input type="checkbox" checked={options[key]} onChange={() => toggle(key)} />
            <span>{label}</span>
          </label>
        ))}

        <div className="row-2">
          <button className="btn btn-secondary" disabled={busy || !effectiveSheet} onClick={handlePreview}>
            <Sparkles size={14} />
            {t.previewClean}
          </button>
          <button className="btn btn-primary" disabled={busy || !effectiveSheet} onClick={handleWriteClean}>
            <FileSpreadsheet size={14} />
            {t.writeCleanSheet}
          </button>
        </div>
      </div>

      {errorMsg && <div className="banner-error">{errorMsg}</div>}
      {statusMsg && <div className="banner-success">{statusMsg}</div>}

      {preview && (
        <div className="card">
          <div className="card-title">
            <span>
              {t.rowsKept}: {preview.summary.outputRows} / {preview.summary.inputRows}
            </span>
            <span style={{ fontSize: 11, color: 'var(--ink-subtle)' }}>
              {preview.summary.durationMs}ms
            </span>
          </div>

          <div className="kpi-grid">
            <div className="kpi green">
              <div className="kpi-label">{t.unmergedCount}</div>
              <div className="kpi-value">{preview.summary.unmergedCellsFilled}</div>
            </div>
            <div className="kpi green">
              <div className="kpi-label">{t.numFixed}</div>
              <div className="kpi-value">{preview.summary.numbersNormalized}</div>
            </div>
            <div className="kpi green">
              <div className="kpi-label">{t.dateFixed}</div>
              <div className="kpi-value">{preview.summary.datesNormalized}</div>
            </div>
            <div className="kpi yellow">
              <div className="kpi-label">{t.removedRows}</div>
              <div className="kpi-value">
                {preview.summary.emptyRowsRemoved + preview.summary.subtotalRowsRemoved}
              </div>
            </div>
          </div>

          {preview.samples.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="field-label">{t.cleanBeforeAfter}</div>
              {preview.samples.slice(0, 5).map((s, idx) => (
                <div className="diff-card" key={idx}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="pill blue">{s.kind}</span>
                    <span style={{ fontSize: 11, color: 'var(--ink-subtle)' }}>{s.header}</span>
                  </div>
                  <div className="diff-pair">
                    <span style={{ color: 'var(--rose)' }}>− {String(s.before ?? '(empty)')}</span>
                    <span style={{ color: 'var(--emerald)' }}>+ {String(s.after)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
};
