export type Lang = 'en' | 'zh';

const LANG_KEY = 'tallysnap_lang_v1';

export function loadLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'en' || saved === 'zh') return saved;
  } catch {
    // ignore
  }
  if (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('zh')) {
    return 'zh';
  }
  return 'en';
}

export function saveLang(lang: Lang): void {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // ignore
  }
}

export const TEXT = {
  en: {
    brandBadgeGas: 'Sheets',
    brandBadgeExcel: 'Excel',
    brandBadgePreview: 'Preview',
    byokOn: 'BYOK On',
    byokOff: 'BYOK',
    steps: ['Sheets', 'Mapping', 'Run', 'Audit'],
    selectSourceSheets: 'Select Source Sheets',
    refresh: 'Refresh',
    leftSheetLabel: 'Left Sheet (e.g. Bank / Payout)',
    rightSheetLabel: 'Right Sheet (e.g. ERP / Ledger)',
    rowsSuffix: 'rows',
    sameSheetWarn:
      'Left and Right point to the same sheet. Pick two different tabs for cross-sheet reconciliation.',
    nonDestructiveInfo:
      'Non-destructive: TallySnap never modifies your source tabs. Results are written to a new audit tab.',
    nextMapColumns: 'Next: Map Columns',
    loading: 'Loading...',
    columnMapping: 'Column Mapping',
    autoSuffix: '% auto',
    reDetect: 'Re-detect',
    leftEntity: 'Left Entity *',
    rightEntity: 'Right Entity *',
    leftAmount: 'Left Amount *',
    rightAmount: 'Right Amount *',
    leftDate: 'Left Date',
    rightDate: 'Right Date',
    leftRef: 'Left Ref ID',
    rightRef: 'Right Ref ID',
    noneOption: '(None)',
    semanticBoostTitle: 'Semantic Alias Boost (BYOK)',
    aliasesBadge: 'aliases',
    semanticBoostDescHasKey:
      'Optional: use your AI key to resolve abbreviated merchant names (e.g. AMZN MKTP → Amazon).',
    semanticBoostDescNoKey:
      'Deterministic engine runs 100% offline. Add an optional Gemini, OpenAI, or Custom key in BYOK Settings.',
    discoveringAliases: 'Discovering Aliases...',
    discoverAliases: 'Discover Semantic Aliases',
    nextTolerances: 'Next: Tolerances',
    back: 'Back',
    preflightSummary: 'Pre-flight Summary',
    activeAliasesBanner: (n: number) => `${n} semantic alias rules active for this run.`,
    matchingTolerances: 'Matching Tolerances',
    amountTol: 'Amount Tol ($)',
    dateLag: 'Date Lag (Days)',
    fuzzyThreshold: 'Fuzzy Entity Threshold',
    stripLegalSuffixes: 'Strip legal suffixes (Inc, LLC, 有限公司)',
    allowSignFlip: 'Allow sign-flipped amounts (debit vs credit)',
    runReconciliation: 'Run Reconciliation',
    auditSummary: 'Audit Summary',
    matchedSuffix: '% matched',
    netDiscrepancy: 'Net Discrepancy',
    exceptions: 'Exceptions',
    exactTol: 'Exact / Tol',
    fuzzy: 'Fuzzy',
    exportedBanner: (name: string) =>
      `Audit tab ${name} created in your spreadsheet with semantic color coding.`,
    lineItems: 'Line Items',
    filterAll: 'All',
    filterIssues: 'Issues',
    filterMatched: 'Matched',
    writeAuditTab: 'Write Audit Tab',
    writingSheet: 'Writing Sheet...',
    csvBtn: 'CSV',
    newRun: 'New Run',
    statusExact: 'Exact',
    statusTolerance: 'Tolerance',
    statusFuzzy: 'Fuzzy',
    statusMismatch: 'Amt Diff',
    statusLeftOnly: 'Left Only',
    statusRightOnly: 'Right Only',
    modalTitle: 'AI Key Settings (BYOK)',
    modalDescGas:
      'Stored in your Google account UserProperties (persists across sessions). Sent only to your chosen provider when you click "Discover Semantic Aliases".',
    modalDescLocal:
      'Stored locally in this browser. Sent only to your chosen provider when you click "Discover Semantic Aliases".',
    providerLabel: 'Provider',
    providerGemini: 'Google Gemini',
    providerOpenai: 'OpenAI',
    providerCustom: 'Custom (OpenAI-compatible)',
    baseUrlLabel: 'Base URL',
    baseUrlPlaceholder: 'https://api.deepseek.com/v1',
    apiKeyLabel: 'API Key',
    modelLabel: 'Model',
    modelOptionalSuffix: '(Optional)',
    cancel: 'Cancel',
    saveKey: 'Save Key',
    clearKey: 'Clear'
  },
  zh: {
    brandBadgeGas: 'Sheets',
    brandBadgeExcel: 'Excel',
    brandBadgePreview: '本地预览',
    byokOn: 'AI 已配置',
    byokOff: 'BYOK',
    steps: ['选表', '映射', '预检', '审核'],
    selectSourceSheets: '选择待对账工作表',
    refresh: '刷新',
    leftSheetLabel: '左表（如：银行流水 / 渠道账单）',
    rightSheetLabel: '右表（如：ERP 台账 / 内部明细）',
    rowsSuffix: '行',
    sameSheetWarn: '左表与右表指向同一张表，建议选择两张不同的工作表进行跨表对账。',
    nonDestructiveInfo: '非破坏性写入：TallySnap 绝不修改原始数据表，结果将写入新建的审计工作表。',
    nextMapColumns: '下一步：智能映射',
    loading: '加载中...',
    columnMapping: '字段列映射',
    autoSuffix: '% 自动',
    reDetect: '重新识别',
    leftEntity: '左表主体/商户 *',
    rightEntity: '右表主体/商户 *',
    leftAmount: '左表金额 *',
    rightAmount: '右表金额 *',
    leftDate: '左表日期',
    rightDate: '右表日期',
    leftRef: '左表参考单号',
    rightRef: '右表参考单号',
    noneOption: '（无）',
    semanticBoostTitle: '语义别名增强 (BYOK)',
    aliasesBadge: '条别名',
    semanticBoostDescHasKey:
      '可选：使用你配置的 AI Key 识别缩写或别名商户（如 AMZN MKTP → Amazon）。',
    semanticBoostDescNoKey:
      '确定性引擎 100% 本地离线运行。如需语义别名识别，可在右上角 BYOK 配置 Gemini / OpenAI / 自定义接口。',
    discoveringAliases: '正在识别别名...',
    discoverAliases: '识别语义别名',
    nextTolerances: '下一步：容差配置',
    back: '上一步',
    preflightSummary: '对账前预检',
    activeAliasesBanner: (n: number) => `本次对账已启用 ${n} 条语义别名规则。`,
    matchingTolerances: '匹配容差与规则',
    amountTol: '金额容差 ($)',
    dateLag: '日期容差 (天)',
    fuzzyThreshold: '模糊匹配阈值',
    stripLegalSuffixes: '自动剥离企业后缀（Inc, LLC, 有限公司）',
    allowSignFlip: '允许正负号翻转（如借方负数 vs 贷方正数）',
    runReconciliation: '开始对账',
    auditSummary: '审计汇总',
    matchedSuffix: '% 匹配率',
    netDiscrepancy: '净差异金额',
    exceptions: '异常条目',
    exactTol: '精确 / 容差',
    fuzzy: '模糊匹配',
    exportedBanner: (name: string) => `已新建审计表 ${name} 并应用语义条件格式配色。`,
    lineItems: '对账明细',
    filterAll: '全部',
    filterIssues: '仅异常',
    filterMatched: '已匹配',
    writeAuditTab: '写入审计表',
    writingSheet: '写入中...',
    csvBtn: '导出 CSV',
    newRun: '重新对账',
    statusExact: '精确匹配',
    statusTolerance: '容差匹配',
    statusFuzzy: '模糊匹配',
    statusMismatch: '金额差异',
    statusLeftOnly: '仅左表',
    statusRightOnly: '仅右表',
    modalTitle: 'AI 密钥配置 (BYOK)',
    modalDescGas:
      '密钥保存在你的 Google 账号 UserProperties 中（跨设备/刷新持久有效），仅在你点击“识别语义别名”时直连你选择的模型服务商。',
    modalDescLocal:
      '密钥仅保存在当前浏览器 localStorage 中，仅在你点击“识别语义别名”时直连你选择的模型服务商。',
    providerLabel: '服务商',
    providerGemini: 'Google Gemini',
    providerOpenai: 'OpenAI',
    providerCustom: '自定义 (OpenAI 兼容接口)',
    baseUrlLabel: '接口 Base URL',
    baseUrlPlaceholder: 'https://api.deepseek.com/v1',
    apiKeyLabel: 'API Key',
    modelLabel: '模型名称',
    modelOptionalSuffix: '（可选）',
    cancel: '取消',
    saveKey: '保存配置',
    clearKey: '清除'
  }
} as const;
