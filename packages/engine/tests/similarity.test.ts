import { describe, expect, it } from 'vitest';
import { entitySimilarity, jaroWinkler, tokenSetSimilarity } from '../src/similarity.js';

describe('similarity', () => {
  it('scores identical strings as 1', () => {
    expect(jaroWinkler('stripe', 'stripe')).toBe(1);
    expect(tokenSetSimilarity('acme cloud', 'acme cloud')).toBe(1);
    expect(entitySimilarity('acme cloud', 'acme cloud')).toBe(1);
  });

  it('handles typos with Jaro-Winkler', () => {
    const score = entitySimilarity('cloudflare', 'cloudflar');
    expect(score).toBeGreaterThan(0.9);
  });

  it('handles reordered words with token-set similarity', () => {
    const score = entitySimilarity('acme cloud billing', 'billing cloud acme');
    expect(score).toBe(1);
  });

  it('handles containment for abbreviated vendor names', () => {
    const score = entitySimilarity('snowflake', 'snowflake computing');
    expect(score).toBeGreaterThan(0.85);
  });

  it('scores unrelated strings low', () => {
    expect(entitySimilarity('microsoft', 'datadog')).toBeLessThan(0.6);
  });
});
