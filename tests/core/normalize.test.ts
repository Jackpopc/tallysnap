import { describe, expect, it } from 'vitest';
import {
  buildCompositeKey,
  formatIsoDate,
  normalizeEntityName,
  parseAmount,
  parseDate,
  stripInvisibleChars,
} from '../../src/core/normalize';

describe('normalize & parse', () => {
  it('strips invisible characters and collapses whitespace', () => {
    expect(stripInvisibleChars('  Acme\u200B\u00A0 Corp \uFEFF ')).toBe('Acme Corp');
  });

  it('normalizes entity names and numeric/text keys', () => {
    expect(normalizeEntityName('ＡＣＭＥ　Technologies, Inc.')).toBe('acme technologies');
    expect(normalizeEntityName('上海星辰科技有限公司')).toBe('上海星辰科技');
    expect(normalizeEntityName('00123')).toBe('123');
    expect(normalizeEntityName(123)).toBe('123');
  });

  it('builds normalized composite keys across multiple columns', () => {
    const row = [' INV-001 ', '0042', 'Acme Inc.'];
    const key = buildCompositeKey(row, [0, 1]);
    expect(key.normalized).toBe('inv 001 | 42');
  });

  it('parses dirty currency and accounting negatives', () => {
    expect(parseAmount('$1,234.56')).toBe(1234.56);
    expect(parseAmount('(450.25)')).toBe(-450.25);
    expect(parseAmount('¥ 9,800.00-')).toBe(-9800);
    expect(parseAmount('1.234,56')).toBe(1234.56);
  });

  it('parses ISO, Chinese, and Excel serial dates', () => {
    expect(formatIsoDate(parseDate('2026年3月15日'))).toBe('2026-03-15');
    expect(formatIsoDate(parseDate('03/15/2026'))).toBe('2026-03-15');
    expect(formatIsoDate(parseDate(46096))).toBe('2026-03-15');
  });
});
