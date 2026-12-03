import { useCallback, useEffect, useState } from 'react';
import {
  autoMapColumns,
  buildAuditReport,
  reconcileTables,
  type ColumnMapping,
  type ReconcileOptions,
  type ReconcileResult,
  type SheetTable
} from '@tallysnap/engine';
import { ArrowLeft, ArrowRight, Globe, KeyRound, Play } from 'lucide-react';
import {
  loadByokConfigAsync,
  loadByokConfigLocal,
  saveByokConfig,
  suggestSemanticAliases,
  type ByokConfig
} from './bridge/byokAi';
import {
  getHostEnvironment,
  getSheetsMetadata,
  readSheetTable,
  writeAuditSheet,
  type SheetMetadata
} from './bridge/gasBridge';
import { SettingsModal } from './components/SettingsModal';
import { Step1SelectSheets } from './components/Step1SelectSheets';
import { Step2SmartMapping } from './components/Step2SmartMapping';
import { Step3PreflightRun } from './components/Step3PreflightRun';
import { Step4ReviewExport } from './components/Step4ReviewExport';
import { StepIndicator } from './components/StepIndicator';
import { loadLang, saveLang, TEXT, type Lang } from './i18n';

export function App() {
  const [lang, setLang] = useState<Lang>(() => loadLang());
  const t = TEXT[lang];

  const [step, setStep] = useState(1);
  const [sheets, setSheets] = useState<SheetMetadata[]>([]);
  const [leftSheetName, setLeftSheetName] = useState('');
  const [rightSheetName, setRightSheetName] = useState('');
  const [leftTable, setLeftTable] = useState<SheetTable | null>(null);
  const [rightTable, setRightTable] = useState<SheetTable | null>(null);

  const [mapping, setMapping] = useState<ColumnMapping>({
    leftEntityCol: 0,
    leftAmountCol: 1,
    rightEntityCol: 0,
    rightAmountCol: 1
  });
  const [autoConfidence, setAutoConfidence] = useState(0);

  const [options, setOptions] = useState<ReconcileOptions>({
    amountTolerance: 0.01,
    dateToleranceDays: 3,
    fuzzyThreshold: 0.82,
    stripLegalSuffixes: true,
    allowSignFlip: false,
    customAliases: {}
  });

  const [byok, setByok] = useState<ByokConfig | null>(() => loadByokConfigLocal());
  const [showSettings, setShowSettings] = useState(false);

  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportedSheet, setExportedSheet] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ReconcileResult | null>(null);

  const toggleLang = () => {
    const next: Lang = lang === 'en' ? 'zh' : 'en';
    setLang(next);
    saveLang(next);
  };

  const refreshSheets = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await getSheetsMetadata();
      setSheets(list);
      if (list.length >= 2) {
        setLeftSheetName((prev) => prev || list[0].name);
        setRightSheetName((prev) => prev || list[1].name);
      } else if (list.length === 1) {
        setLeftSheetName((prev) => prev || list[0].name);
        setRightSheetName((prev) => prev || list[0].name);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load sheets');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSheets();
    void loadByokConfigAsync().then((cfg) => {
      if (cfg) setByok(cfg);
    });
  }, [refreshSheets]);

  const runAutoDetect = useCallback((l: SheetTable, r: SheetTable) => {
    const auto = autoMapColumns(l, r);
    setMapping({
      leftEntityCol: auto.mapping.leftEntityCol ?? 0,
      rightEntityCol: auto.mapping.rightEntityCol ?? 0,
      leftAmountCol: auto.mapping.leftAmountCol ?? 1,
      rightAmountCol: auto.mapping.rightAmountCol ?? 1,
      leftDateCol: auto.mapping.leftDateCol ?? null,
      rightDateCol: auto.mapping.rightDateCol ?? null,
      leftRefCol: auto.mapping.leftRefCol ?? null,
      rightRefCol: auto.mapping.rightRefCol ?? null
    });
    setAutoConfidence(auto.confidence);
  }, []);

  const handleLoadAndMap = async () => {
    if (!leftSheetName || !rightSheetName) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [l, r] = await Promise.all([
        readSheetTable(leftSheetName),
        readSheetTable(rightSheetName)
      ]);
      setLeftTable(l);
      setRightTable(r);
      runAutoDetect(l, r);
      setStep(2);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to read sheet data');
    } finally {
      setLoading(false);
    }
  };

  const handleRunByokAliases = async () => {
    if (!byok || !leftTable || !rightTable) return;
    setAiLoading(true);
    setErrorMsg(null);
    try {
      const leftSamples = leftTable.rows.map((r) => String(r[mapping.leftEntityCol] ?? '').trim());
      const rightSamples = rightTable.rows.map((r) => String(r[mapping.rightEntityCol] ?? '').trim());
      const aliases = await suggestSemanticAliases(byok, leftSamples, rightSamples);
      setOptions((prev) => ({
        ...prev,
        customAliases: { ...(prev.customAliases ?? {}), ...aliases }
      }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI alias lookup failed');
    } finally {
      setAiLoading(false);
    }
  };

  const handleExecuteReconcile = () => {
    if (!leftTable || !rightTable) return;
    setErrorMsg(null);
    setExportedSheet(null);
    const res = reconcileTables(leftTable, rightTable, mapping, options);
    setResult(res);
    setStep(4);
  };

  const handleWriteToSheet = async () => {
    if (!result) return;
    setExporting(true);
    setErrorMsg(null);
    try {
      const report = buildAuditReport(result);
      const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
      const targetName = `TallySnap_Audit_${stamp}`;
      const res = await writeAuditSheet({
        sheetName: targetName,
        summaryRows: report.summaryRows,
        headers: report.headers,
        rows: report.rows
      });
      setExportedSheet(res.sheetName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to write audit sheet');
    } finally {
      setExporting(false);
    }
  };

  const aliasCount = Object.keys(options.customAliases ?? {}).length;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">T</div>
          <div className="brand-title">TallySnap</div>
          <span className="brand-badge">
            {getHostEnvironment() === 'gas'
              ? t.brandBadgeGas
              : getHostEnvironment() === 'excel'
                ? t.brandBadgeExcel
                : t.brandBadgePreview}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="icon-btn"
            onClick={toggleLang}
            title="Switch Language / 切换语言"
          >
            <Globe size={12} />
            {lang === 'en' ? '中文' : 'EN'}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setShowSettings(true)}
            title={t.modalTitle}
          >
            <KeyRound size={12} />
            {byok ? t.byokOn : t.byokOff}
          </button>
        </div>
      </header>

      <StepIndicator lang={lang} currentStep={step} onSelectStep={setStep} />

      <main className="content">
        {errorMsg && <div className="banner-warn">{errorMsg}</div>}

        {step === 1 && (
          <Step1SelectSheets
            lang={lang}
            sheets={sheets}
            leftSheetName={leftSheetName}
            rightSheetName={rightSheetName}
            loading={loading}
            onRefresh={() => void refreshSheets()}
            onChangeLeft={setLeftSheetName}
            onChangeRight={setRightSheetName}
          />
        )}

        {step === 2 && leftTable && rightTable && (
          <Step2SmartMapping
            lang={lang}
            leftTable={leftTable}
            rightTable={rightTable}
            mapping={mapping}
            autoConfidence={autoConfidence}
            hasByok={Boolean(byok)}
            aiLoading={aiLoading}
            aiAliasCount={aliasCount}
            onChangeMapping={setMapping}
            onAutoDetect={() => runAutoDetect(leftTable, rightTable)}
            onRunByokAliases={() => void handleRunByokAliases()}
          />
        )}

        {step === 3 && leftTable && rightTable && (
          <Step3PreflightRun
            lang={lang}
            leftTable={leftTable}
            rightTable={rightTable}
            options={options}
            aiAliasCount={aliasCount}
            onChangeOptions={setOptions}
          />
        )}

        {step === 4 && result && (
          <Step4ReviewExport
            lang={lang}
            result={result}
            exporting={exporting}
            exportedSheet={exportedSheet}
            onWriteToSheet={() => void handleWriteToSheet()}
          />
        )}
      </main>

      <footer className="footer-actions">
        {step > 1 && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setStep((s) => Math.max(1, s - 1))}
          >
            <ArrowLeft size={14} /> {t.back}
          </button>
        )}

        {step === 1 && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void handleLoadAndMap()}
            disabled={loading || !leftSheetName || !rightSheetName}
          >
            {loading ? t.loading : t.nextMapColumns} <ArrowRight size={14} />
          </button>
        )}

        {step === 2 && (
          <button type="button" className="btn btn-primary" onClick={() => setStep(3)}>
            {t.nextTolerances} <ArrowRight size={14} />
          </button>
        )}

        {step === 3 && (
          <button type="button" className="btn btn-primary" onClick={handleExecuteReconcile}>
            <Play size={14} /> {t.runReconciliation}
          </button>
        )}

        {step === 4 && (
          <button type="button" className="btn btn-secondary" onClick={() => setStep(1)}>
            {t.newRun}
          </button>
        )}
      </footer>

      {showSettings && (
        <SettingsModal
          lang={lang}
          initialConfig={byok}
          onSave={async (cfg) => {
            await saveByokConfig(cfg);
            setByok(cfg);
          }}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
