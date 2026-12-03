import React, { useCallback, useEffect, useState } from 'react';
import {
  GitCompare,
  RefreshCw,
  Settings,
  Sliders,
  Sparkles,
} from 'lucide-react';
import {
  initOffice,
  listWorksheets,
  type SheetMeta,
} from '../office/excelAdapter';
import { DICT, type Lang } from './i18n';
import { MatchModule } from './components/MatchModule';
import { CleanModule } from './components/CleanModule';
import { RulesModule } from './components/RulesModule';
import { SettingsModal } from './components/SettingsModal';

type ActiveTab = 'match' | 'clean' | 'rules';

export const App: React.FC = () => {
  const [lang, setLang] = useState<Lang>('zh');
  const [tab, setTab] = useState<ActiveTab>('match');
  const [connected, setConnected] = useState(false);
  const [sheets, setSheets] = useState<SheetMeta[]>([]);
  const [showSettings, setShowSettings] = useState(false);

  const t = DICT[lang];

  const refreshSheets = useCallback(async () => {
    const inExcel = await initOffice();
    setConnected(inExcel);
    const list = await listWorksheets();
    setSheets(list);
  }, []);

  useEffect(() => {
    void refreshSheets();
  }, [refreshSheets]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">TS</div>
          <div>
            <div className="brand-title">{t.appTitle}</div>
          </div>
          <span className={`brand-badge ${connected ? 'connected' : ''}`}>
            {connected ? t.excelBadge : t.previewBadge}
          </span>
        </div>

        <div className="topbar-actions">
          <button
            className="icon-btn"
            title={t.refresh}
            onClick={() => void refreshSheets()}
          >
            <RefreshCw size={12} />
          </button>
          <button
            className="icon-btn"
            onClick={() => setLang((l) => (l === 'zh' ? 'en' : 'zh'))}
          >
            {lang === 'zh' ? 'EN' : '中'}
          </button>
          <button
            className="icon-btn"
            title={t.settings}
            onClick={() => setShowSettings(true)}
          >
            <Settings size={12} />
          </button>
        </div>
      </header>

      <nav className="module-tabs">
        <button
          className={`module-tab ${tab === 'match' ? 'active' : ''}`}
          onClick={() => setTab('match')}
        >
          <GitCompare size={13} />
          {t.tabMatch}
        </button>
        <button
          className={`module-tab ${tab === 'clean' ? 'active' : ''}`}
          onClick={() => setTab('clean')}
        >
          <Sparkles size={13} />
          {t.tabClean}
        </button>
        <button
          className={`module-tab ${tab === 'rules' ? 'active' : ''}`}
          onClick={() => setTab('rules')}
        >
          <Sliders size={13} />
          {t.tabRules}
        </button>
      </nav>

      <main className="content">
        {tab === 'match' && (
          <MatchModule lang={lang} sheets={sheets} onRefreshSheets={refreshSheets} />
        )}
        {tab === 'clean' && (
          <CleanModule lang={lang} sheets={sheets} onRefreshSheets={refreshSheets} />
        )}
        {tab === 'rules' && <RulesModule lang={lang} sheets={sheets} />}
      </main>

      {showSettings && (
        <SettingsModal lang={lang} onClose={() => setShowSettings(false)} />
      )}
    </div>
  );
};
