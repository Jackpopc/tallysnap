import { fetchGasByokConfig, isGasEnvironment, persistGasByokConfig } from './gasBridge';

export type AiProvider = 'gemini' | 'openai' | 'custom';

export interface ByokConfig {
  provider: AiProvider;
  apiKey: string;
  model?: string;
  baseUrl?: string;
}

const STORAGE_KEY = 'tallysnap_byok_config_v1';

export function loadByokConfigLocal(): ByokConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ByokConfig;
    if (!parsed.apiKey) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function loadByokConfigAsync(): Promise<ByokConfig | null> {
  if (isGasEnvironment()) {
    try {
      const raw = await fetchGasByokConfig();
      if (raw) {
        const parsed = JSON.parse(raw) as ByokConfig;
        if (parsed.apiKey) {
          try {
            localStorage.setItem(STORAGE_KEY, raw);
          } catch {
            // ignore
          }
          return parsed;
        }
      }
    } catch {
      // Fallback to localStorage
    }
  }
  return loadByokConfigLocal();
}

export async function saveByokConfig(config: ByokConfig | null): Promise<void> {
  const serialized = config && config.apiKey.trim() ? JSON.stringify(config) : null;
  try {
    if (!serialized) {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, serialized);
    }
  } catch {
    // Ignore storage quota errors
  }

  if (isGasEnvironment()) {
    await persistGasByokConfig(serialized);
  }
}

function extractJsonObject(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(candidate) as Record<string, unknown>;
}

/**
 * Optional BYOK enhancement: ask Gemini, OpenAI, or a Custom OpenAI-compatible endpoint
 * to map dirty/abbreviated vendor names to canonical names in the right-hand ledger.
 */
export async function suggestSemanticAliases(
  config: ByokConfig,
  leftSamples: string[],
  rightSamples: string[]
): Promise<Record<string, string>> {
  const uniqueLeft = Array.from(new Set(leftSamples.filter(Boolean))).slice(0, 35);
  const uniqueRight = Array.from(new Set(rightSamples.filter(Boolean))).slice(0, 35);

  if (uniqueLeft.length === 0 || uniqueRight.length === 0) {
    return {};
  }

  const prompt = [
    'You are a financial reconciliation assistant.',
    'Match abbreviated or messy entity names from List A to their canonical counterpart in List B.',
    'Return ONLY a valid JSON object mapping exact lowercase strings from List A to exact canonical strings from List B.',
    'Only include pairs you are highly confident refer to the same company/entity. If none match, return {}.',
    `List A: ${JSON.stringify(uniqueLeft)}`,
    `List B: ${JSON.stringify(uniqueRight)}`
  ].join('\n');

  let rawText = '';

  if (config.provider === 'gemini') {
    const model = config.model || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey.trim())}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0 }
      })
    });
    if (!res.ok) {
      throw new Error(`Gemini API error (${res.status})`);
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
  } else {
    const isCustom = config.provider === 'custom';
    let endpoint = 'https://api.openai.com/v1/chat/completions';
    if (isCustom) {
      const base = (config.baseUrl ?? '').trim().replace(/\/+$/, '');
      if (!base) {
        throw new Error('Custom Base URL is required');
      }
      endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
    }

    const model = config.model || (isCustom ? 'deepseek-chat' : 'gpt-4o-mini');
    const body: Record<string, unknown> = {
      model,
      temperature: 0,
      messages: [{ role: 'user', content: prompt }]
    };
    if (!isCustom) {
      body.response_format = { type: 'json_object' };
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey.trim()}`
      },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      throw new Error(`${isCustom ? 'Custom' : 'OpenAI'} API error (${res.status})`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    rawText = data.choices?.[0]?.message?.content ?? '{}';
  }

  const parsed = extractJsonObject(rawText);
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (typeof v === 'string' && v.trim()) {
      clean[k.toLowerCase().trim()] = v.trim();
    }
  }
  return clean;
}
