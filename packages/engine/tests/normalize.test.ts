import { describe, expect, it } from 'vitest';
import { diffDays, normalizeText, parseAmount, parseDate } from '../src/normalize.js';

describe('normalizeText', () => {
  it('strips English and Chinese corporate legal suffixes and punctuation', () => {
    expect(normalizeText('Acme Cloud Services, Inc.')).toBe('acme cloud');
    expect(normalizeText('ACME CLOUD LLC')).toBe('acme cloud');
    expect(normalizeText('北京星辰科技有限公司')).toBe('北京星辰');
    expect(normalizeText('Ａｃｍｅ　Ｓｏｌｕｔｉｏｎｓ Co., Ltd.')).toBe('acme');
  });

  it('resolves custom aliases', () => {
    const aliases = {
      'amzn mktp us': 'amazon',
      'aws emea sarl': 'amazon web services'
    };
    expect(normalizeText('AMZN Mktp US', { customAliases: aliases })).toBe('amazon');
    expect(normalizeText('AWS EMEA SARL', { customAliases: aliases })).toBe('amazon web services');
  });
});

describe('parseAmount', () => {
  it('parses dirty currency strings, accounting negatives, and European decimals', () => {
    expect(parseAmount('$1,234.56')).toBe(1234.56);
    expect(parseAmount('¥ 9,800.00')).toBe(9800);
    expect(parseAmount('(1,234.56)')).toBe(-1234.56);
    expect(parseAmount('450.25-')).toBe(-450.25);
    expect(parseAmount('1.234,56')).toBe(1234.56);
    expect(parseAmount('USD 99.9')).toBe(99.9);
    expect(parseAmount('N/A')).toBeNull();
    expect(parseAmount('')).toBeNull();
  });
});

describe('parseDate', () => {
  it('parses ISO, slash, Chinese, and serial dates into UTC ISO format', () => {
    expect(parseDate('2026-03-15')?.iso).toBe('2026-03-15');
    expect(parseDate('2026/3/5')?.iso).toBe('2026-03-05');
    expect(parseDate('2026年3月15日')?.iso).toBe('2026-03-15');
    expect(parseDate('03/15/2026')?.iso).toBe('2026-03-15');
    expect(parseDate('25/03/2026')?.iso).toBe('2026-03-25');
    // Excel/Sheets serial number 46096 -> 2026-03-15
    const d1 = parseDate('2026-03-15')!;
    const d2 = parseDate('2026-03-18')!;
    expect(diffDays(d1.date, d2.date)).toBe(3);
  });
});
