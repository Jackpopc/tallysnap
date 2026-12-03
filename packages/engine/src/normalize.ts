import type { CellValue, ReconcileOptions } from './types.js';

const LEGAL_SUFFIX_PATTERNS: RegExp[] = [
  // English corporate suffixes (ordered longest/most specific first)
  /\b(incorporated|corporation|company|limited|holdings?|enterprises?|technologies|solutions|services|international|group)\b/gi,
  /\b(co\.?\s*,?\s*ltd\.?|inc\.?|corp\.?|llc|l\.l\.c\.|llp|l\.l\.p\.|ltd\.?|plc|gmbh|ag|sa|bv|nv|pty\.?\s*ltd\.?)\b/gi,
  // Chinese corporate suffixes
  /(股份有限公司|有限责任公司|集团有限公司|科技有限公司|信息技术有限公司|有限公司|集团|公司)$/g
];

const CURRENCY_PREFIX_PATTERN = /^(US\$|HK\$|NT\$|S\$|A\$|C\$|RMB|CNY|USD|EUR|GBP|JPY|HKD|SGD|AUD|CAD|[\$€£¥₹₩])/i;

/**
 * Normalize text for deterministic cross-sheet entity matching:
 * - Full-width ASCII -> half-width ASCII
 * - Optional case folding
 * - Optional legal suffix stripping (Inc., LLC, Ltd., 有限公司, etc.)
 * - Optional punctuation removal
 * - Whitespace collapsing
 * - Optional custom alias resolution
 */
export function normalizeText(
  value: CellValue,
  options: Pick<
    ReconcileOptions,
    'ignoreCase' | 'stripLegalSuffixes' | 'stripPunctuation' | 'normalizeWhitespace' | 'customAliases'
  > = {}
): string {
  if (value === null || value === undefined) return '';
  let text = String(value).trim();
  if (!text) return '';

  // Convert full-width ASCII characters (FF01..FF5E) and full-width space (3000) to half-width
  text = text
    .replace(/\u3000/g, ' ')
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));

  const ignoreCase = options.ignoreCase ?? true;
  const stripLegalSuffixes = options.stripLegalSuffixes ?? true;
  const stripPunctuation = options.stripPunctuation ?? true;
  const normalizeWhitespace = options.normalizeWhitespace ?? true;

  // Check raw alias before heavy stripping — return canonical name directly
  if (options.customAliases) {
    const directAlias = options.customAliases[text] ?? options.customAliases[text.toLowerCase()];
    if (directAlias !== undefined) {
      return ignoreCase ? directAlias.toLowerCase().trim() : directAlias.trim();
    }
  }

  if (ignoreCase) {
    text = text.toLowerCase();
  }

  if (stripLegalSuffixes) {
    // Strip repeatedly in case of chained suffixes like "Tech Solutions Co., Ltd."
    for (let pass = 0; pass < 2; pass++) {
      for (const pattern of LEGAL_SUFFIX_PATTERNS) {
        text = text.replace(pattern, ' ');
      }
    }
  }

  if (stripPunctuation) {
    // Keep unicode letters, digits, and spaces
    text = text.replace(/[^\p{L}\p{N}\s]/gu, ' ');
  }

  if (normalizeWhitespace) {
    text = text.replace(/\s+/g, ' ').trim();
  }

  // Check normalized alias as well
  if (options.customAliases) {
    const normAlias = options.customAliases[text];
    if (normAlias !== undefined) {
      return normAlias.toLowerCase().trim();
    }
  }

  return text;
}

/**
 * Parse dirty financial amount values into a clean number.
 * Handles:
 * - "$1,234.56", "¥ 9,800.00", "USD 1,000"
 * - Accounting negatives: "(1,234.56)" -> -1234.56
 * - Trailing minus: "1,234.56-" -> -1234.56
 * - European decimal format when unambiguous: "1.234,56" -> 1234.56
 * - Whitespace and non-breaking spaces
 */
export function parseAmount(value: CellValue): number | null {
  if (value === null || value === undefined || typeof value === 'boolean') {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? roundCurrency(value) : null;
  }

  let raw = String(value).replace(/[\u00A0\u200B\s]/g, '');
  if (!raw || raw === '-' || raw === '--' || raw.toLowerCase() === 'n/a') {
    return null;
  }

  let isNegative = false;

  // Accounting parentheses: (123.45)
  if (raw.startsWith('(') && raw.endsWith(')')) {
    isNegative = true;
    raw = raw.slice(1, -1);
  }

  // Trailing minus: 123.45-
  if (raw.endsWith('-')) {
    isNegative = true;
    raw = raw.slice(0, -1);
  }

  // Leading sign
  if (raw.startsWith('-')) {
    isNegative = true;
    raw = raw.slice(1);
  } else if (raw.startsWith('+')) {
    raw = raw.slice(1);
  }

  // Strip currency symbols/codes
  raw = raw.replace(CURRENCY_PREFIX_PATTERN, '');
  // Also strip trailing currency codes like "123.45USD"
  raw = raw.replace(/(USD|CNY|RMB|EUR|GBP|JPY|HKD|SGD|AUD|CAD)$/i, '');

  if (!raw) return null;

  // Detect European format (e.g. 1.234,56 or 123,45) vs US format (1,234.56)
  const hasComma = raw.includes(',');
  const hasDot = raw.includes('.');

  if (hasComma && hasDot) {
    const lastComma = raw.lastIndexOf(',');
    const lastDot = raw.lastIndexOf('.');
    if (lastComma > lastDot) {
      // European: 1.234,56
      raw = raw.replace(/\./g, '').replace(',', '.');
    } else {
      // US/CN: 1,234.56
      raw = raw.replace(/,/g, '');
    }
  } else if (hasComma) {
    // Only commas: check if it looks like decimal separator (exactly 1 comma and 1-2 digits after)
    const parts = raw.split(',');
    if (parts.length === 2 && parts[1].length > 0 && parts[1].length <= 2) {
      raw = raw.replace(',', '.');
    } else {
      raw = raw.replace(/,/g, '');
    }
  }

  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    return null;
  }

  const signed = isNegative ? -parsed : parsed;
  return roundCurrency(signed);
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Parse various date formats into UTC midnight Date and ISO string (YYYY-MM-DD).
 * Supports:
 * - Date objects
 * - Excel/Sheets serial numbers (e.g. 45321)
 * - ISO: 2026-03-15, 2026/03/15, 2026.03.15
 * - Chinese: 2026年3月15日
 * - US/Common: 03/15/2026 or 15/03/2026 (prefers MM/DD/YYYY when ambiguous unless day > 12)
 */
export function parseDate(value: CellValue): { date: Date; iso: string } | null {
  if (value === null || value === undefined || typeof value === 'boolean') {
    return null;
  }

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const utc = new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()));
    return { date: utc, iso: formatIsoDate(utc) };
  }

  if (typeof value === 'number') {
    // Google Sheets / Excel serial date (epoch 1899-12-30)
    if (value > 20000 && value < 80000) {
      const epochMs = Date.UTC(1899, 11, 30);
      const utc = new Date(epochMs + Math.floor(value) * 86400000);
      return { date: utc, iso: formatIsoDate(utc) };
    }
    return null;
  }

  const raw = String(value).trim();
  if (!raw) return null;

  // YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD (with optional time)
  const ymd = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (ymd) {
    return buildUtcDate(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]));
  }

  // Chinese date: 2026年3月15日
  const cn = raw.match(/^(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日?$/);
  if (cn) {
    return buildUtcDate(Number(cn[1]), Number(cn[2]), Number(cn[3]));
  }

  // MM/DD/YYYY or DD/MM/YYYY
  const slash = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (slash) {
    const first = Number(slash[1]);
    const second = Number(slash[2]);
    const year = Number(slash[3]);
    if (first > 12) {
      // Must be DD/MM/YYYY
      return buildUtcDate(year, second, first);
    }
    // Default MM/DD/YYYY
    return buildUtcDate(year, first, second);
  }

  // Fallback native Date.parse for formats like "Mar 15, 2026"
  const parsedMs = Date.parse(raw);
  if (!Number.isNaN(parsedMs)) {
    const d = new Date(parsedMs);
    const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    return { date: utc, iso: formatIsoDate(utc) };
  }

  return null;
}

function buildUtcDate(year: number, month: number, day: number): { date: Date; iso: string } | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }
  return { date: utc, iso: formatIsoDate(utc) };
}

function formatIsoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function diffDays(a: Date, b: Date): number {
  return Math.round(Math.abs(a.getTime() - b.getTime()) / 86400000);
}
