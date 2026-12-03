import React, { useState } from 'react';
import { DICT, type Lang } from '../i18n';
import {
  loadByokSettings,
  saveByokSettings,
  type AiProvider,
  type ByokSettings,
} from '../../office/byokAi';

interface Props {
  lang: Lang;
  onClose: () => void;
}

export const SettingsModal: React.FC<Props> = ({ lang, onClose }) => {
  const t = DICT[lang];
  const [settings, setSettings] = useState<ByokSettings>(() => loadByokSettings());

  const handleSave = () => {
    saveByokSettings(settings);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="card-title">{t.byokTitle}</div>
        <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{t.byokDesc}</div>

        <div className="field">
          <label className="field-label">{t.provider}</label>
          <select
            className="select"
            value={settings.provider}
            onChange={(e) => {
              const provider = e.target.value as AiProvider;
              setSettings((s) => ({
                ...s,
                provider,
                model: provider === 'gemini' ? 'gemini-2.0-flash' : 'gpt-4o-mini',
              }));
            }}
          >
            <option value="gemini">Google Gemini</option>
            <option value="openai">OpenAI Compatible</option>
          </select>
        </div>

        <div className="field">
          <label className="field-label">{t.apiKey}</label>
          <input
            type="password"
            className="input"
            placeholder="sk-... / AIza..."
            value={settings.apiKey}
            onChange={(e) => setSettings((s) => ({ ...s, apiKey: e.target.value }))}
          />
        </div>

        <div className="field">
          <label className="field-label">{t.model}</label>
          <input
            className="input"
            value={settings.model}
            onChange={(e) => setSettings((s) => ({ ...s, model: e.target.value }))}
          />
        </div>

        {settings.provider === 'openai' && (
          <div className="field">
            <label className="field-label">{t.baseUrl}</label>
            <input
              className="input"
              placeholder="https://api.openai.com/v1"
              value={settings.baseUrl ?? ''}
              onChange={(e) => setSettings((s) => ({ ...s, baseUrl: e.target.value }))}
            />
          </div>
        )}

        <div className="row-2">
          <button className="btn btn-secondary" onClick={onClose}>
            {t.close}
          </button>
          <button className="btn btn-primary" onClick={handleSave}>
            {t.save}
          </button>
        </div>
      </div>
    </div>
  );
};
