import type { CellValue, ReconcileOptions } from './types';

const LEGAL_SUFFIXES = [
  'incorporated',
  'inc',
  'limited',
  'ltd',
  'llc',
  'llp',
  'corp',
  'corporation',
  'company',
  'co',
  'plc',
  'gmbh',
  'ag',
  'sa',
  'sarl',
  'bv',
  'nv',
  'pte',
  'pty',
  'sdn',
  'bhd',
  'kk',
  '股份有限公司',
  '有限责任公司',
  '有限公司',
  '集团',
  '公司',
];

const LEGAL_SUFFIX_REGEX = new RegExp(
  `(?:^|\\s)(?:${LEGAL_SUFFIXES.join('|')})(?=\\s|$)`,
  'gi'
);

const ZH_SUFFIX_REGEX = /(?:股份有限公司|有限责任公司|有限公司|集团有限公司|集团|公司)$/g;

/**
 * Strip zero-width spaces, NBSP, BOM, and control characters,
 * then optionally collapse consecutive whitespace.
 */
export function stripInvisibleChars(raw: string, collapseSpaces = true): string {
  let text = raw
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/[\x00-\x1F\x7F]/g, ' ');
  if (collapseSpaces) {
    text = text.replace(/\s+/g, ' ').trim();
  }
  return text;
}

/**
 * Convert full-width ASCII characters (e.g. １２３, ＡＢＣ, （）) to half-width.
 */
export function toHalfWidth(input: string): string {
  return input
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ');
}

/**
 * Normalize an entity / vendor / customer / key string deterministically.
 */
export function normalizeEntityName(
  raw: CellValue,
  options: Pick<
    ReconcileOptions,
    | 'ignoreCase'
    | 'stripLegalSuffixes'
    | 'stripPunctuation'
    | 'normalizeWhitespace'
    | 'normalizeNumericKeys'
    | 'customAliases'
  > = {}
): string {
  if (raw === null || raw === undefined) return '';

  const {
    ignoreCase = true,
    stripLegalSuffixes = true,
    stripPunctuation = true,
    normalizeWhitespace = true,
    normalizeNumericKeys = true,
    customAliases,
  } = options;

  let text = stripInvisibleChars(toHalfWidth(String(raw)), normalizeWhitespace);
  if (!text) return '';

  // Handle numeric/text mixing like "00123" vs 123 or "100.00" vs 100
  if (normalizeNumericKeys && /^[+-]?\d+(?:\.0+)?$/.test(text)) {
    const asNum = Number(text);
    if (Number.isFinite(asNum)) {
      text = String(asNum);
    }
  }

  if (ignoreCase) {
    text = text.toLowerCase();
  }

  if (customAliases) {
    const aliasHit = customAliases[text] ?? customAliases[String(raw).trim()];
    if (aliasHit) {
      text = stripInvisibleChars(toHalfWidth(aliasHit), normalizeWhitespace);
      if (ignoreCase) text = text.toLowerCase();
    }
  }

  if (stripPunctuation) {
    text = text.replace(/[^\p{L}\p{N}\s]/gu, ' ');
  }

  if (stripLegalSuffixes) {
    text = text.replace(ZH_SUFFIX_REGEX, ' ');
    let prev: string;
    do {
      prev = text;
      text = text.replace(LEGAL_SUFFIX_REGEX, ' ');
    } while (text !== prev);
  }

  if (normalizeWhitespace) {
    text = text.replace(/\s+/g, ' ').trim();
  }

  if (customAliases && customAliases[text]) {
    const mapped = stripInvisibleChars(toHalfWidth(customAliases[text]), normalizeWhitespace);
    text = ignoreCase ? mapped.toLowerCase() : mapped;
  }

  return text;
}

/**
 * Build a normalized composite key from one or more columns.
 */
export function buildCompositeKey(
  row: CellValue[],
  colIndices: number[],
  options: Pick<
    ReconcileOptions,
    | 'ignoreCase'
    | 'stripLegalSuffixes'
    | 'stripPunctuation'
    | 'normalizeWhitespace'
    | 'normalizeNumericKeys'
    | 'customAliases'
  > = {}
): { raw: string; normalized: string } {
  const rawParts: string[] = [];
  const normParts: string[] = [];
  for (const col of colIndices) {
    const cell = row[col];
    rawParts.push(cell === null || cell === undefined ? '' : String(cell).trim());
    normParts.push(normalizeEntityName(cell, options));
  }
  return {
    raw: rawParts.join(' | '),
    normalized: normParts.join(' | '),
  };
}

/**
 * Parse dirty financial amounts:
 *  - "$1,234.56", "¥ 9,800.00", "USD 1200.5"
 *  - Accounting negatives: "(450.25)" -> -450.25
 *  - Trailing minus: "450.25-" -> -450.25
 *  - European decimal comma: "1.234,56" -> 1234.56
 */
export function parseAmount(raw: CellValue): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === 'boolean') return null;

  let str = stripInvisibleChars(toHalfWidth(String(raw)), true);
  if (!str) return null;

  let negative = false;
  if (str.startsWith('(') && str.endsWith(')')) {
    negative = true;
    str = str.slice(1, -1).trim();
  } else if (str.endsWith('-') && !str.startsWith('-')) {
    negative = true;
    str = str.slice(0, -1).trim();
  }

  str = str.replace(/[$¥€£₹₩฿₫]|[A-Z]{3}\s*/gi, '').replace(/\s+/g, '');
  if (!str) return null;

  if (str.startsWith('-')) {
    negative = !negative;
    str = str.slice(1);
  } else if (str.startsWith('+')) {
    str = str.slice(1);
  }

  const hasComma = str.includes(',');
  const hasDot = str.includes('.');
  if (hasComma && hasDot) {
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (hasComma && !hasDot) {
    const parts = str.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      str = `${parts[0]}.${parts[1]}`;
    } else {
      str = str.replace(/,/g, '');
    }
  }

  if (!/^\d+(?:\.\d+)?$/.test(str)) return null;
  const num = Number(str);
  if (!Number.isFinite(num)) return null;
  return negative ? -num : num;
}

/**
 * Parse dates from Date objects, Excel serial numbers, ISO strings,
 * US/EU slashes, or Chinese dates (e.g. "2026年3月15日").
 */
export function parseDate(raw: CellValue): Date | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : new Date(Date.UTC(raw.getFullYear(), raw.getMonth(), raw.getDate()));
  }

  if (typeof raw === 'number') {
    if (raw > 20000 && raw < 80000) {
      const utcMs = Math.round((raw - 25569) * 86400 * 1000);
      const d = new Date(utcMs);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    return null;
  }

  const str = stripInvisibleChars(toHalfWidth(String(raw)), true);
  if (!str) return null;

  // Numeric string representing Excel serial
  if (/^\d{5}(?:\.\d+)?$/.test(str)) {
    const serial = Number(str);
    if (serial > 20000 && serial < 80000) {
      const utcMs = Math.round((serial - 25569) * 86400 * 1000);
      const d = new Date(utcMs);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }

  const zhMatch = str.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日?$/);
  if (zhMatch) {
    const [, y, m, d] = zhMatch;
    return makeUtcDate(Number(y), Number(m), Number(d));
  }

  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return makeUtcDate(Number(y), Number(m), Number(d));
  }

  const slashMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (slashMatch) {
    const p1 = Number(slashMatch[1]);
    const p2 = Number(slashMatch[2]);
    let year = Number(slashMatch[3]);
    if (year < 100) year += 2000;
    if (p1 > 12) {
      return makeUtcDate(year, p2, p1);
    }
    return makeUtcDate(year, p1, p2);
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return makeUtcDate(parsed.getUTCFullYear(), parsed.getUTCMonth() + 1, parsed.getUTCDate());
  }

  return null;
}

function makeUtcDate(year: number, month: number, day: number): Date | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return null;
  }
  return d;
}

export function formatIsoDate(d: Date | null): string | null {
  if (!d) return null;
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function diffDays(a: Date | null, b: Date | null): number | null {
  if (!a || !b) return null;
  const ms = Math.abs(a.getTime() - b.getTime());
  return Math.round(ms / 86400000);
}
