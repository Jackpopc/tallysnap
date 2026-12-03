import type {
  BusinessRule,
  CellValue,
  GeneratedFormulaResult,
  RuleCondition,
  RuleEvalResult,
  RuleEvalRowResult,
  RuleOperator,
  SheetTable,
} from './types';
import { parseAmount, stripInvisibleChars } from './normalize';

function colIndexToLetter(index: number): string {
  let n = index;
  let letters = '';
  while (n >= 0) {
    letters = String.fromCharCode((n % 26) + 65) + letters;
    n = Math.floor(n / 26) - 1;
  }
  return letters;
}

function evaluateCondition(row: CellValue[], cond: RuleCondition): boolean {
  const raw = row[cond.colIndex];
  const text = raw === null || raw === undefined ? '' : stripInvisibleChars(String(raw), true);
  const target = cond.value.trim();

  switch (cond.operator) {
    case 'is_empty':
      return text === '';
    case 'is_not_empty':
      return text !== '';
    case 'equals': {
      const nA = parseAmount(raw);
      const nB = parseAmount(target);
      if (nA !== null && nB !== null) return nA === nB;
      return text.toLowerCase() === target.toLowerCase();
    }
    case 'not_equals': {
      const nA = parseAmount(raw);
      const nB = parseAmount(target);
      if (nA !== null && nB !== null) return nA !== nB;
      return text.toLowerCase() !== target.toLowerCase();
    }
    case 'contains':
      return text.toLowerCase().includes(target.toLowerCase());
    case 'not_contains':
      return !text.toLowerCase().includes(target.toLowerCase());
    case 'starts_with':
      return text.toLowerCase().startsWith(target.toLowerCase());
    case 'gt': {
      const nA = parseAmount(raw);
      const nB = parseAmount(target);
      return nA !== null && nB !== null && nA > nB;
    }
    case 'gte': {
      const nA = parseAmount(raw);
      const nB = parseAmount(target);
      return nA !== null && nB !== null && nA >= nB;
    }
    case 'lt': {
      const nA = parseAmount(raw);
      const nB = parseAmount(target);
      return nA !== null && nB !== null && nA < nB;
    }
    case 'lte': {
      const nA = parseAmount(raw);
      const nB = parseAmount(target);
      return nA !== null && nB !== null && nA <= nB;
    }
    default:
      return false;
  }
}

export function evaluateRules(
  table: SheetTable,
  rules: BusinessRule[],
  defaultTag = ''
): RuleEvalResult {
  const activeRules = rules.filter((r) => r.enabled && r.conditions.length > 0);
  const rows: RuleEvalRowResult[] = [];
  let matchedCount = 0;

  for (let i = 0; i < table.rows.length; i++) {
    const row = table.rows[i];
    let matchedRule: BusinessRule | null = null;

    for (const rule of activeRules) {
      const hit =
        rule.logic === 'AND'
          ? rule.conditions.every((c) => evaluateCondition(row, c))
          : rule.conditions.some((c) => evaluateCondition(row, c));
      if (hit) {
        matchedRule = rule;
        break;
      }
    }

    if (matchedRule) {
      matchedCount++;
      rows.push({
        rowIndex: i,
        matchedRuleId: matchedRule.id,
        matchedRuleName: matchedRule.name,
        outputTag: matchedRule.outputTag,
        highlightColor: matchedRule.highlightColor,
      });
    } else {
      rows.push({
        rowIndex: i,
        matchedRuleId: null,
        matchedRuleName: null,
        outputTag: defaultTag,
        highlightColor: 'none',
      });
    }
  }

  return {
    rows,
    matchedCount,
    unmatchedCount: table.rows.length - matchedCount,
    defaultTag,
  };
}

function escapeExcelString(val: string): string {
  return `"${val.replace(/"/g, '""')}"`;
}

function formatExcelLiteral(val: string): string {
  const trimmed = val.trim();
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return trimmed;
  return escapeExcelString(trimmed);
}

function conditionToExcelExpr(cond: RuleCondition, rowNum: number): string {
  const cellRef = `${colIndexToLetter(cond.colIndex)}${rowNum}`;
  const lit = formatExcelLiteral(cond.value);
  const strLit = escapeExcelString(cond.value.trim());

  switch (cond.operator) {
    case 'is_empty':
      return `TRIM(${cellRef})=""`;
    case 'is_not_empty':
      return `TRIM(${cellRef})<>""`;
    case 'equals':
      return `${cellRef}=${lit}`;
    case 'not_equals':
      return `${cellRef}<>${lit}`;
    case 'contains':
      return `ISNUMBER(SEARCH(${strLit},${cellRef}))`;
    case 'not_contains':
      return `ISERROR(SEARCH(${strLit},${cellRef}))`;
    case 'starts_with':
      return `LEFT(${cellRef},${cond.value.trim().length})=${strLit}`;
    case 'gt':
      return `${cellRef}>${lit}`;
    case 'gte':
      return `${cellRef}>=${lit}`;
    case 'lt':
      return `${cellRef}<${lit}`;
    case 'lte':
      return `${cellRef}<=${lit}`;
  }
}

const OP_LABEL_EN: Record<RuleOperator, string> = {
  equals: 'equals',
  not_equals: 'does not equal',
  contains: 'contains',
  not_contains: 'does not contain',
  starts_with: 'starts with',
  gt: '>',
  gte: '>=',
  lt: '<',
  lte: '<=',
  is_empty: 'is empty',
  is_not_empty: 'is not empty',
};

const OP_LABEL_ZH: Record<RuleOperator, string> = {
  equals: '等于',
  not_equals: '不等于',
  contains: '包含',
  not_contains: '不包含',
  starts_with: '开头是',
  gt: '大于',
  gte: '大于等于',
  lt: '小于',
  lte: '小于等于',
  is_empty: '为空',
  is_not_empty: '不为空',
};

export function generateExcelFormula(
  rules: BusinessRule[],
  headers: string[],
  startRow = 2,
  defaultTag = ''
): GeneratedFormulaResult {
  const activeRules = rules.filter((r) => r.enabled && r.conditions.length > 0);
  if (activeRules.length === 0) {
    return {
      formula: `=${escapeExcelString(defaultTag)}`,
      explanationEn: 'No active rules; outputs default tag.',
      explanationZh: '暂无启用规则，输出默认标签。',
    };
  }

  let expr = escapeExcelString(defaultTag);
  for (let i = activeRules.length - 1; i >= 0; i--) {
    const rule = activeRules[i];
    const condExprs = rule.conditions.map((c) => conditionToExcelExpr(c, startRow));
    const joined =
      condExprs.length === 1
        ? condExprs[0]
        : `${rule.logic}(${condExprs.join(',')})`;
    expr = `IF(${joined},${escapeExcelString(rule.outputTag)},${expr})`;
  }

  const enParts = activeRules.map((r) => {
    const joiner = r.logic === 'AND' ? ' AND ' : ' OR ';
    const condText = r.conditions
      .map((c) => {
        const h = headers[c.colIndex] ?? `Col ${c.colIndex + 1}`;
        const val = c.operator === 'is_empty' || c.operator === 'is_not_empty' ? '' : ` "${c.value}"`;
        return `[${h}] ${OP_LABEL_EN[c.operator]}${val}`;
      })
      .join(joiner);
    return `If ${condText} → "${r.outputTag}"`;
  });

  const zhParts = activeRules.map((r) => {
    const joiner = r.logic === 'AND' ? ' 且 ' : ' 或 ';
    const condText = r.conditions
      .map((c) => {
        const h = headers[c.colIndex] ?? `第${c.colIndex + 1}列`;
        const val = c.operator === 'is_empty' || c.operator === 'is_not_empty' ? '' : `「${c.value}」`;
        return `【${h}】${OP_LABEL_ZH[c.operator]}${val}`;
      })
      .join(joiner);
    return `如果 ${condText} → 打标「${r.outputTag}」`;
  });

  return {
    formula: `=${expr}`,
    explanationEn: enParts.join('; otherwise ') + (defaultTag ? `; else "${defaultTag}".` : '.'),
    explanationZh: zhParts.join('；否则 ') + (defaultTag ? `；其余输出「${defaultTag}」。` : '。'),
  };
}
