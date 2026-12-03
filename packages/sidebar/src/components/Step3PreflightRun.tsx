import type { ReconcileOptions, SheetTable } from '@tallysnap/engine';
import { SlidersHorizontal } from 'lucide-react';
import { TEXT, type Lang } from '../i18n';

interface Step3Props {
  lang: Lang;
  leftTable: SheetTable;
  rightTable: SheetTable;
  options: ReconcileOptions;
  aiAliasCount: number;
  onChangeOptions: (next: ReconcileOptions) => void;
}

export function Step3PreflightRun({
  lang,
  leftTable,
  rightTable,
  options,
  aiAliasCount,
  onChangeOptions
}: Step3Props) {
  const t = TEXT[lang];

  return (
    <>
      <div className="card">
        <div className="card-title">
          <span>{t.preflightSummary}</span>
        </div>
        <div className="kpi-grid">
          <div className="kpi-box">
            <div className="kpi-label">{leftTable.name}</div>
            <div className="kpi-value">
              {leftTable.rows.length} {t.rowsSuffix}
            </div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">{rightTable.name}</div>
            <div className="kpi-value">
              {rightTable.rows.length} {t.rowsSuffix}
            </div>
          </div>
        </div>
        {aiAliasCount > 0 && (
          <div className="banner-success">{t.activeAliasesBanner(aiAliasCount)}</div>
        )}
      </div>

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <SlidersHorizontal size={13} /> {t.matchingTolerances}
          </span>
        </div>

        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor="amt-tol">
              {t.amountTol}
            </label>
            <input
              id="amt-tol"
              type="number"
              step="0.01"
              min="0"
              className="input tabular"
              value={options.amountTolerance ?? 0.01}
              onChange={(e) =>
                onChangeOptions({ ...options, amountTolerance: Math.max(0, Number(e.target.value)) })
              }
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="date-tol">
              {t.dateLag}
            </label>
            <input
              id="date-tol"
              type="number"
              step="1"
              min="0"
              className="input tabular"
              value={options.dateToleranceDays ?? 3}
              onChange={(e) =>
                onChangeOptions({
                  ...options,
                  dateToleranceDays: Math.max(0, Math.floor(Number(e.target.value)))
                })
              }
            />
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="fuzzy-slider">
            <span>{t.fuzzyThreshold}</span>
            <span className="tabular">{Math.round((options.fuzzyThreshold ?? 0.82) * 100)}%</span>
          </label>
          <input
            id="fuzzy-slider"
            type="range"
            min="0.65"
            max="0.98"
            step="0.01"
            value={options.fuzzyThreshold ?? 0.82}
            onChange={(e) =>
              onChangeOptions({ ...options, fuzzyThreshold: Number(e.target.value) })
            }
          />
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={options.stripLegalSuffixes ?? true}
            onChange={(e) =>
              onChangeOptions({ ...options, stripLegalSuffixes: e.target.checked })
            }
          />
          <span>{t.stripLegalSuffixes}</span>
        </label>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={options.allowSignFlip ?? false}
            onChange={(e) => onChangeOptions({ ...options, allowSignFlip: e.target.checked })}
          />
          <span>{t.allowSignFlip}</span>
        </label>
      </div>
    </>
  );
}
