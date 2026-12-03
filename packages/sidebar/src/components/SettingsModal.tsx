import { useState } from 'react';
import { X } from 'lucide-react';
import type { AiProvider, ByokConfig } from '../bridge/byokAi';
import { isGasEnvironment } from '../bridge/gasBridge';
import { TEXT, type Lang } from '../i18n';

interface SettingsModalProps {
  lang: Lang;
  initialConfig: ByokConfig | null;
  onSave: (config: ByokConfig | null) => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({ lang, initialConfig, onSave, onClose }: SettingsModalProps) {
  const t = TEXT[lang];
  const [provider, setProvider] = useState<AiProvider>(initialConfig?.provider ?? 'gemini');
  const [baseUrl, setBaseUrl] = useState(initialConfig?.baseUrl ?? '');
  const [apiKey, setApiKey] = useState(initialConfig?.apiKey ?? '');
  const [model, setModel] = useState(initialConfig?.model ?? '');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      if (!apiKey.trim()) {
        await onSave(null);
      } else {
        await onSave({
          provider,
          apiKey: apiKey.trim(),
          model: model.trim() || undefined,
          baseUrl: provider === 'custom' ? baseUrl.trim() || undefined : undefined
        });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    try {
      await onSave(null);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={t.modalTitle}>
      <div className="modal-card">
        <div className="card-title">
          <span>{t.modalTitle}</span>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={12} />
          </button>
        </div>

        <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
          {isGasEnvironment() ? t.modalDescGas : t.modalDescLocal}
        </div>

        <div className="field">
          <label className="field-label" htmlFor="ai-provider">
            {t.providerLabel}
          </label>
          <select
            id="ai-provider"
            className="select"
            value={provider}
            onChange={(e) => setProvider(e.target.value as AiProvider)}
          >
            <option value="gemini">{t.providerGemini}</option>
            <option value="openai">{t.providerOpenai}</option>
            <option value="custom">{t.providerCustom}</option>
          </select>
        </div>

        {provider === 'custom' && (
          <div className="field">
            <label className="field-label" htmlFor="ai-base-url">
              {t.baseUrlLabel}
            </label>
            <input
              id="ai-base-url"
              type="url"
              className="input"
              placeholder={t.baseUrlPlaceholder}
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
            />
          </div>
        )}

        <div className="field">
          <label className="field-label" htmlFor="ai-key">
            {t.apiKeyLabel}
          </label>
          <input
            id="ai-key"
            type="password"
            className="input"
            placeholder={provider === 'gemini' ? 'AIza...' : 'sk-...'}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="ai-model">
            {t.modelLabel} {provider !== 'custom' && t.modelOptionalSuffix}
          </label>
          <input
            id="ai-model"
            type="text"
            className="input"
            placeholder={
              provider === 'gemini'
                ? 'gemini-2.5-flash'
                : provider === 'openai'
                  ? 'gpt-4o-mini'
                  : 'deepseek-chat / qwen-plus'
            }
            value={model}
            onChange={(e) => setModel(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          {initialConfig && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void handleClear()}
              disabled={saving}
            >
              {t.clearKey}
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            style={{ flex: 1 }}
            onClick={onClose}
            disabled={saving}
          >
            {t.cancel}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1 }}
            onClick={() => void handleSave()}
            disabled={saving || (provider === 'custom' && Boolean(apiKey.trim()) && !baseUrl.trim())}
          >
            {t.saveKey}
          </button>
        </div>
      </div>
    </div>
  );
}
