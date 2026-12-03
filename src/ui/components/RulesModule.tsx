import React, { useMemo, useState } from 'react';
import { Copy, Plus, Trash2, Wand2 } from 'lucide-react';
import {
  evaluateRules,
  generateExcelFormula,
  type BusinessRule,
  type HighlightColor,
  type RuleOperator,
  type SheetTable,
} from '../../core';
import {
  applyRuleResultsToSheet,
  readWorksheet,
  type SheetMeta,
} from '../../office/excelAdapter';
import { DICT, type Lang } from '../i18n';

interface Props {
  lang: Lang;
  sheets: SheetMeta[];
}

const OPERATORS: Array<{ value: RuleOperator; labelZh: string; labelEn: string }> = [
  { value: 'gt', labelZh: '大于 (>)', labelEn: '>' },
  { value: 'gte', labelZh: '大于等于 (>=)', labelEn: '>=' },
  { value: 'lt', labelZh: '小于 (<)', labelEn: '<' },
  { value: 'lte', labelZh: '小于等于 (<=)', labelEn: '<=' },
  { value: 'equals', labelZh: '等于 (=)', labelEn: 'equals' },
  { value: 'not_equals', labelZh: '不等于 (!=)', labelEn: 'not equals' },
  { value: 'contains', labelZh: '包含', labelEn: 'contains' },
  { value: 'not_contains', labelZh: '不包含', labelEn: 'not contains' },
  { value: 'starts_with', labelZh: '开头是', labelEn: 'starts with' },
  { value: 'is_empty', labelZh: '为空', labelEn: 'is empty' },
  { value: 'is_not_empty', labelZh: '不为空', labelEn: 'is not empty' },
];

export const RulesModule: React.FC<Props> = ({ lang, sheets }) => {
  const t = DICT[lang];
  const defaultSheet =
    sheets.find((s) => s.name.toLowerCase().includes('invoice'))?.name ?? sheets[0]?.name ?? '';
  const [sheetName, setSheetName] = useState<string>(defaultSheet);
  const [table, setTable] = useState<SheetTable | null>(null);
  const [outputColName, setOutputColName] = useState<string>('TallySnap_Tag');
  const [rules, setRules] = useState<BusinessRule[]>([
    {
      id: 'rule-1',
      name: 'High Risk',
      enabled: true,
      logic: 'AND',
      conditions: [
        { id: 'c1', colIndex: 1, operator: 'gt', value: '10000' },
        { id: 'c2', colIndex: 2, operator: 'equals', value: 'Pending' },
      ],
      outputTag: 'High Risk Review',
      highlightColor: 'red',
    },
    {
      id: 'rule-2',
      name: 'Overdue',
      enabled: true,
      logic: 'OR',
      conditions: [{ id: 'c3', colIndex: 2, operator: 'contains', value: 'Overdue' }],
      outputTag: 'Follow Up',
      highlightColor: 'yellow',
    },
  ]);

  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectiveSheet = sheetName || defaultSheet;

  const handleLoadSheet = async () => {
    if (!effectiveSheet) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const payload = await readWorksheet(effectiveSheet);
      setTable(payload.table);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const headers = table?.headers ?? ['Col A', 'Col B', 'Col C', 'Col D'];
  const evalPreview = useMemo(
    () => (table ? evaluateRules(table, rules, 'Normal') : null),
    [table, rules]
  );
  const formulaInfo = useMemo(
    () => generateExcelFormula(rules, headers, 2, 'Normal'),
    [rules, headers]
  );

  const addRule = () => {
    const id = `rule-${Date.now()}`;
    setRules((prev) => [
      ...prev,
      {
        id,
        name: `Rule ${prev.length + 1}`,
        enabled: true,
        logic: 'AND',
        conditions: [{ id: `c-${Date.now()}`, colIndex: 0, operator: 'contains', value: '' }],
        outputTag: 'Flagged',
        highlightColor: 'blue',
      },
    ]);
  };

  const handleApply = async (mode: 'values' | 'formula') => {
    if (!effectiveSheet) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      let currentTable = table;
      if (!currentTable) {
        const payload = await readWorksheet(effectiveSheet);
        currentTable = payload.table;
        setTable(currentTable);
      }
      const res = evaluateRules(currentTable, rules, 'Normal');
      const gen = generateExcelFormula(rules, currentTable.headers, 2, 'Normal');
      await applyRuleResultsToSheet(
        effectiveSheet,
        outputColName.trim() || 'TallySnap_Tag',
        res,
        gen.formula,
        mode
      );
      setStatusMsg(t.appliedSuccess);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="card">
        <div className="card-title">{t.ruleSheet}</div>
        <div className="row-2">
          <select
            className="select"
            value={effectiveSheet}
            onChange={(e) => {
              setSheetName(e.target.value);
              setTable(null);
            }}
          >
            {sheets.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
          <button className="btn btn-secondary" disabled={busy || !effectiveSheet} onClick={handleLoadSheet}>
            {t.loadAndMap}
          </button>
        </div>

        <div className="field">
          <label className="field-label">{t.outputColName}</label>
          <input
            className="input"
            value={outputColName}
            onChange={(e) => setOutputColName(e.target.value)}
          />
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span>
            {evalPreview ? `${t.matchedRows}: ${evalPreview.matchedCount}/${table?.rows.length ?? 0}` : 'Rules'}
          </span>
          <button className="btn btn-secondary btn-sm" onClick={addRule}>
            <Plus size={12} /> {t.addRule}
          </button>
        </div>

        {rules.map((rule, rIdx) => (
          <div className="diff-card" key={rule.id}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <select
                className="select"
                style={{ width: 'auto', padding: '3px 6px' }}
                value={rule.logic}
                onChange={(e) => {
                  const logic = e.target.value as 'AND' | 'OR';
                  setRules((prev) => prev.map((r, i) => (i === rIdx ? { ...r, logic } : r)));
                }}
              >
                <option value="AND">{t.logicAnd}</option>
                <option value="OR">{t.logicOr}</option>
              </select>
              <button
                className="icon-btn"
                onClick={() => setRules((prev) => prev.filter((_, i) => i !== rIdx))}
              >
                <Trash2 size={12} />
              </button>
            </div>

            {rule.conditions.map((cond, cIdx) => (
              <div key={cond.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div className="row-2">
                  <select
                    className="select"
                    value={cond.colIndex}
                    onChange={(e) => {
                      const colIndex = Number(e.target.value);
                      setRules((prev) =>
                        prev.map((r, i) =>
                          i === rIdx
                            ? {
                                ...r,
                                conditions: r.conditions.map((c, j) =>
                                  j === cIdx ? { ...c, colIndex } : c
                                ),
                              }
                            : r
                        )
                      );
                    }}
                  >
                    {headers.map((h, hi) => (
                      <option key={hi} value={hi}>
                        {h}
                      </option>
                    ))}
                  </select>
                  <select
                    className="select"
                    value={cond.operator}
                    onChange={(e) => {
                      const operator = e.target.value as RuleOperator;
                      setRules((prev) =>
                        prev.map((r, i) =>
                          i === rIdx
                            ? {
                                ...r,
                                conditions: r.conditions.map((c, j) =>
                                  j === cIdx ? { ...c, operator } : c
                                ),
                              }
                            : r
                        )
                      );
                    }}
                  >
                    {OPERATORS.map((op) => (
                      <option key={op.value} value={op.value}>
                        {lang === 'zh' ? op.labelZh : op.labelEn}
                      </option>
                    ))}
                  </select>
                </div>
                {cond.operator !== 'is_empty' && cond.operator !== 'is_not_empty' && (
                  <input
                    className="input"
                    placeholder="Value..."
                    value={cond.value}
                    onChange={(e) => {
                      const value = e.target.value;
                      setRules((prev) =>
                        prev.map((r, i) =>
                          i === rIdx
                            ? {
                                ...r,
                                conditions: r.conditions.map((c, j) =>
                                  j === cIdx ? { ...c, value } : c
                                ),
                              }
                            : r
                        )
                      );
                    }}
                  />
                )}
              </div>
            ))}

            <button
              className="btn btn-secondary btn-sm"
              onClick={() =>
                setRules((prev) =>
                  prev.map((r, i) =>
                    i === rIdx
                      ? {
                          ...r,
                          conditions: [
                            ...r.conditions,
                            { id: `c-${Date.now()}`, colIndex: 0, operator: 'equals', value: '' },
                          ],
                        }
                      : r
                  )
                )
              }
            >
              {t.addCond}
            </button>

            <div className="row-2">
              <div className="field">
                <label className="field-label">{t.outputTag}</label>
                <input
                  className="input"
                  value={rule.outputTag}
                  onChange={(e) => {
                    const outputTag = e.target.value;
                    setRules((prev) => prev.map((r, i) => (i === rIdx ? { ...r, outputTag } : r)));
                  }}
                />
              </div>
              <div className="field">
                <label className="field-label">{t.highlight}</label>
                <select
                  className="select"
                  value={rule.highlightColor}
                  onChange={(e) => {
                    const highlightColor = e.target.value as HighlightColor;
                    setRules((prev) =>
                      prev.map((r, i) => (i === rIdx ? { ...r, highlightColor } : r))
                    );
                  }}
                >
                  <option value="none">None</option>
                  <option value="red">Red</option>
                  <option value="yellow">Yellow</option>
                  <option value="green">Green</option>
                  <option value="blue">Blue</option>
                </select>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="card-title">
          <span>{t.formulaPreview}</span>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => {
              navigator.clipboard?.writeText(formulaInfo.formula);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            <Copy size={12} /> {copied ? t.copied : t.copyFormula}
          </button>
        </div>
        <div className="formula-box">{formulaInfo.formula}</div>
        <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
          {lang === 'zh' ? formulaInfo.explanationZh : formulaInfo.explanationEn}
        </div>
        <div className="row-2">
          <button className="btn btn-secondary" disabled={busy} onClick={() => handleApply('values')}>
            <Wand2 size={14} /> {t.applyValues}
          </button>
          <button className="btn btn-primary" disabled={busy} onClick={() => handleApply('formula')}>
            <Wand2 size={14} /> {t.applyFormula}
          </button>
        </div>
      </div>

      {errorMsg && <div className="banner-error">{errorMsg}</div>}
      {statusMsg && <div className="banner-success">{statusMsg}</div>}
    </>
  );
};
