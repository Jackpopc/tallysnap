import type { ColumnMapping, SheetTable } from '@tallysnap/engine';
import { Sparkles, Wand2 } from 'lucide-react';
import { TEXT, type Lang } from '../i18n';

interface Step2Props {
  lang: Lang;
  leftTable: SheetTable;
  rightTable: SheetTable;
  mapping: ColumnMapping;
  autoConfidence: number;
  hasByok: boolean;
  aiLoading: boolean;
  aiAliasCount: number;
  onChangeMapping: (next: ColumnMapping) => void;
  onAutoDetect: () => void;
  onRunByokAliases: () => void;
}

export function Step2SmartMapping({
  lang,
  leftTable,
  rightTable,
  mapping,
  autoConfidence,
  hasByok,
  aiLoading,
  aiAliasCount,
  onChangeMapping,
  onAutoDetect,
  onRunByokAliases
}: Step2Props) {
  const t = TEXT[lang];

  const renderColSelect = (
    id: string,
    headers: string[],
    value: number | null | undefined,
    allowNone: boolean,
    onChange: (idx: number | null) => void
  ) => (
    <select
      id={id}
      className="select"
      value={value ?? -1}
      onChange={(e) => {
        const val = Number(e.target.value);
        onChange(val < 0 ? null : val);
      }}
    >
      {allowNone && <option value={-1}>{t.noneOption}</option>}
      {headers.map((h, idx) => (
        <option key={idx} value={idx}>
          {h || `Col ${idx + 1}`}
        </option>
      ))}
    </select>
  );

  return (
    <>
      <div className="card">
        <div className="card-title">
          <span>{t.columnMapping}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="brand-badge">
              {autoConfidence}
              {t.autoSuffix}
            </span>
            <button type="button" className="icon-btn" onClick={onAutoDetect}>
              <Wand2 size={11} /> {t.reDetect}
            </button>
          </span>
        </div>

        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor="l-entity">
              {t.leftEntity}
            </label>
            {renderColSelect('l-entity', leftTable.headers, mapping.leftEntityCol, false, (v) =>
              onChangeMapping({ ...mapping, leftEntityCol: v ?? 0 })
            )}
          </div>
          <div className="field">
            <label className="field-label" htmlFor="r-entity">
              {t.rightEntity}
            </label>
            {renderColSelect('r-entity', rightTable.headers, mapping.rightEntityCol, false, (v) =>
              onChangeMapping({ ...mapping, rightEntityCol: v ?? 0 })
            )}
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor="l-amount">
              {t.leftAmount}
            </label>
            {renderColSelect('l-amount', leftTable.headers, mapping.leftAmountCol, false, (v) =>
              onChangeMapping({ ...mapping, leftAmountCol: v ?? 0 })
            )}
          </div>
          <div className="field">
            <label className="field-label" htmlFor="r-amount">
              {t.rightAmount}
            </label>
            {renderColSelect('r-amount', rightTable.headers, mapping.rightAmountCol, false, (v) =>
              onChangeMapping({ ...mapping, rightAmountCol: v ?? 0 })
            )}
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor="l-date">
              {t.leftDate}
            </label>
            {renderColSelect('l-date', leftTable.headers, mapping.leftDateCol, true, (v) =>
              onChangeMapping({ ...mapping, leftDateCol: v })
            )}
          </div>
          <div className="field">
            <label className="field-label" htmlFor="r-date">
              {t.rightDate}
            </label>
            {renderColSelect('r-date', rightTable.headers, mapping.rightDateCol, true, (v) =>
              onChangeMapping({ ...mapping, rightDateCol: v })
            )}
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor="l-ref">
              {t.leftRef}
            </label>
            {renderColSelect('l-ref', leftTable.headers, mapping.leftRefCol, true, (v) =>
              onChangeMapping({ ...mapping, leftRefCol: v })
            )}
          </div>
          <div className="field">
            <label className="field-label" htmlFor="r-ref">
              {t.rightRef}
            </label>
            {renderColSelect('r-ref', rightTable.headers, mapping.rightRefCol, true, (v) =>
              onChangeMapping({ ...mapping, rightRefCol: v })
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Sparkles size={13} /> {t.semanticBoostTitle}
          </span>
          {aiAliasCount > 0 && (
            <span className="pill pill-exact">
              {aiAliasCount} {t.aliasesBadge}
            </span>
          )}
        </div>
        <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
          {hasByok ? t.semanticBoostDescHasKey : t.semanticBoostDescNoKey}
        </div>
        {hasByok && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onRunByokAliases}
            disabled={aiLoading}
          >
            <Sparkles size={13} />
            {aiLoading ? t.discoveringAliases : t.discoverAliases}
          </button>
        )}
      </div>
    </>
  );
}
