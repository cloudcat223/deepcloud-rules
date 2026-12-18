'use strict';

const GUIDE_ACTIONS = new Set([
  'open-capability',
  'probe-runtime',
  'open-runtime-settings',
  'import-local-resources',
  'open-market',
]);
const GUIDE_KEYS = new Set(['version', 'title', 'summary', 'steps']);
const STEP_KEYS = new Set(['title', 'description', 'checklist', 'actionId']);

function validateCapabilityOnboardingGuide(meta, rule) {
  if (meta?.capabilityBase !== true) return [];
  const issues = [];
  const app = rule?.kind === 'DeepApp' && rule.app && typeof rule.app === 'object' ? rule.app : null;
  const guide = app?.onboardingGuide;
  if (!guide || typeof guide !== 'object' || Array.isArray(guide)) {
    return ['capabilityBase 包必须在 DeepApp app.onboardingGuide 声明专属向导'];
  }
  checkKeys(guide, GUIDE_KEYS, 'onboardingGuide', issues);
  if (!Number.isInteger(guide.version) || guide.version < 1) issues.push('onboardingGuide.version 必须是正整数');
  checkText(guide.title, 80, 'onboardingGuide.title', issues);
  checkText(guide.summary, 320, 'onboardingGuide.summary', issues);
  if (!Array.isArray(guide.steps) || guide.steps.length < 1 || guide.steps.length > 8) {
    issues.push('onboardingGuide.steps 必须包含 1 至 8 个步骤');
    return issues;
  }
  guide.steps.forEach((step, index) => {
    const label = `onboardingGuide.steps[${index}]`;
    if (!step || typeof step !== 'object' || Array.isArray(step)) {
      issues.push(`${label} 必须是对象`);
      return;
    }
    checkKeys(step, STEP_KEYS, label, issues);
    checkText(step.title, 60, `${label}.title`, issues);
    checkText(step.description, 360, `${label}.description`, issues);
    if (step.checklist !== undefined) {
      if (!Array.isArray(step.checklist) || step.checklist.length > 5) {
        issues.push(`${label}.checklist 最多包含 5 条文字`);
      } else {
        step.checklist.forEach((item, i) => checkText(item, 140, `${label}.checklist[${i}]`, issues));
      }
    }
    if (step.actionId !== undefined && !GUIDE_ACTIONS.has(step.actionId)) {
      issues.push(`${label}.actionId 不在宿主操作白名单中`);
    }
  });
  return issues;
}

function checkKeys(value, allowed, label, issues) {
  Object.keys(value).forEach((key) => {
    if (!allowed.has(key)) issues.push(`${label} 不支持字段 ${key}`);
  });
}

function checkText(value, max, label, issues) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > max) {
    issues.push(`${label} 必须是 1 至 ${max} 个字符的文本`);
    return;
  }
  if (/https?:\/\//i.test(value)) issues.push(`${label} 不允许包含外部 URL`);
}

module.exports = { GUIDE_ACTIONS, validateCapabilityOnboardingGuide };
