export type AiProvider = 'gemini' | 'openai';

export interface ByokSettings {
  provider: AiProvider;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

const STORAGE_KEY = 'tallysnap_excel_byok_v1';

export function loadByokSettings(): ByokSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ByokSettings>;
      return {
        provider: parsed.provider === 'openai' ? 'openai' : 'gemini',
        apiKey: parsed.apiKey ?? '',
        model:
          parsed.model ??
          (parsed.provider === 'openai' ? 'gpt-4o-mini' : 'gemini-2.0-flash'),
        baseUrl: parsed.baseUrl ?? '',
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    provider: 'gemini',
    apiKey: '',
    model: 'gemini-2.0-flash',
    baseUrl: '',
  };
}

export function saveByokSettings(settings: ByokSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export async function suggestAliasesWithByok(
  leftEntities: string[],
  rightEntities: string[],
  settings: ByokSettings
): Promise<Record<string, string>> {
  if (!settings.apiKey.trim()) {
    throw new Error('API Key is required for AI alias suggestions.');
  }

  const prompt = [
    'You are a financial reconciliation assistant.',
    'Given two lists of unmatched vendor/entity names, return ONLY a JSON object mapping left-side names (exact string) to their matching right-side canonical name.',
    'Only include pairs you are highly confident refer to the same real-world entity. If none match, return {}.',
    `Left names: ${JSON.stringify(leftEntities.slice(0, 25))}`,
    `Right names: ${JSON.stringify(rightEntities.slice(0, 25))}`,
  ].join('\n');

  let text = '';

  if (settings.provider === 'gemini') {
    const model = settings.model.trim() || 'gemini-2.0-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(settings.apiKey.trim())}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
      }),
    });
    if (!res.ok) {
      throw new Error(`Gemini API error (${res.status})`);
    }
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    text = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
  } else {
    const base = (settings.baseUrl?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const model = settings.model.trim() || 'gpt-4o-mini';
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!res.ok) {
      throw new Error(`OpenAI-compatible API error (${res.status})`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    text = json.choices?.[0]?.message?.content ?? '{}';
  }

  const cleaned = text.replace(/```json|```/gi, '').trim();
  const parsed = JSON.parse(cleaned) as Record<string, unknown>;
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (typeof v === 'string' && v.trim()) {
      result[k] = v.trim();
    }
  }
  return result;
}
