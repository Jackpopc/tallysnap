import { RefreshCw, Table2 } from 'lucide-react';
import type { SheetMetadata } from '../bridge/gasBridge';
import { TEXT, type Lang } from '../i18n';

interface Step1Props {
  lang: Lang;
  sheets: SheetMetadata[];
  leftSheetName: string;
  rightSheetName: string;
  loading: boolean;
  onRefresh: () => void;
  onChangeLeft: (name: string) => void;
  onChangeRight: (name: string) => void;
}

export function Step1SelectSheets({
  lang,
  sheets,
  leftSheetName,
  rightSheetName,
  loading,
  onRefresh,
  onChangeLeft,
  onChangeRight
}: Step1Props) {
  const t = TEXT[lang];
  const leftMeta = sheets.find((s) => s.name === leftSheetName);
  const rightMeta = sheets.find((s) => s.name === rightSheetName);

  return (
    <>
      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Table2 size={14} /> {t.selectSourceSheets}
          </span>
          <button type="button" className="icon-btn" onClick={onRefresh} disabled={loading}>
            <RefreshCw size={11} /> {t.refresh}
          </button>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="left-sheet">
            <span>{t.leftSheetLabel}</span>
            {leftMeta && (
              <span className="tabular">
                {leftMeta.rowCount - 1} {t.rowsSuffix}
              </span>
            )}
          </label>
          <select
            id="left-sheet"
            className="select"
            value={leftSheetName}
            onChange={(e) => onChangeLeft(e.target.value)}
          >
            {sheets.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name} ({s.rowCount - 1} {t.rowsSuffix})
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="right-sheet">
            <span>{t.rightSheetLabel}</span>
            {rightMeta && (
              <span className="tabular">
                {rightMeta.rowCount - 1} {t.rowsSuffix}
              </span>
            )}
          </label>
          <select
            id="right-sheet"
            className="select"
            value={rightSheetName}
            onChange={(e) => onChangeRight(e.target.value)}
          >
            {sheets.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name} ({s.rowCount - 1} {t.rowsSuffix})
              </option>
            ))}
          </select>
        </div>
      </div>

      {leftSheetName && leftSheetName === rightSheetName && (
        <div className="banner-warn">{t.sameSheetWarn}</div>
      )}

      <div className="banner-info">{t.nonDestructiveInfo}</div>
    </>
  );
}
