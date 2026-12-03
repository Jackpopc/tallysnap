import { describe, expect, it } from 'vitest';
import { evaluateRules, generateExcelFormula } from '../../src/core/rules';
import type { BusinessRule, SheetTable } from '../../src/core/types';

describe('Visual Rule Builder', () => {
  const table: SheetTable = {
    name: 'Invoices',
    headers: ['Vendor', 'Amount', 'Status'],
    rows: [
      ['Acme Corp', 15000, 'Pending'],
      ['Beta LLC', 500, 'Approved'],
      ['Gamma Inc', 2000, 'Overdue'],
    ],
  };

  const rules: BusinessRule[] = [
    {
      id: 'r1',
      name: 'High Risk',
      enabled: true,
      logic: 'AND',
      conditions: [
        { id: 'c1', colIndex: 1, operator: 'gt', value: '10000' },
        { id: 'c2', colIndex: 2, operator: 'equals', value: 'Pending' },
      ],
      outputTag: 'High Risk Review',
      highlightColor: 'red',
    },
    {
      id: 'r2',
      name: 'Overdue Alert',
      enabled: true,
      logic: 'OR',
      conditions: [{ id: 'c3', colIndex: 2, operator: 'contains', value: 'Overdue' }],
      outputTag: 'Follow Up',
      highlightColor: 'yellow',
    },
  ];

  it('evaluates AND/OR rules with first-match-wins semantics', () => {
    const res = evaluateRules(table, rules, 'OK');
    expect(res.matchedCount).toBe(2);
    expect(res.unmatchedCount).toBe(1);
    expect(res.rows[0].outputTag).toBe('High Risk Review');
    expect(res.rows[0].highlightColor).toBe('red');
    expect(res.rows[1].outputTag).toBe('OK');
    expect(res.rows[1].highlightColor).toBe('none');
    expect(res.rows[2].outputTag).toBe('Follow Up');
    expect(res.rows[2].highlightColor).toBe('yellow');
  });

  it('generates valid nested Excel IF formula and bilingual explanations', () => {
    const gen = generateExcelFormula(rules, table.headers, 2, 'OK');
    expect(gen.formula).toBe(
      '=IF(AND(B2>10000,C2="Pending"),"High Risk Review",IF(ISNUMBER(SEARCH("Overdue",C2)),"Follow Up","OK"))'
    );
    expect(gen.explanationEn).toContain('[Amount] > "10000"');
    expect(gen.explanationZh).toContain('【Amount】大于「10000」');
  });
});
