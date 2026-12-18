'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateCapabilityOnboardingGuide } = require('../../scripts/capability-onboarding-contract.cjs');

const meta = { capabilityBase: true };
const guide = {
  version: 1,
  title: '环境检测快速开始',
  summary: '按需检查并配置运行环境。',
  steps: [
    {
      title: '检查环境',
      description: '先查看当前设备支持的运行能力。',
      checklist: ['选择需要的环境'],
      actionId: 'probe-runtime',
    },
  ],
};
const rule = { kind: 'DeepApp', app: { name: '运行环境检测', onboardingGuide: guide } };

test('官方能力底座接受有效的声明式向导', () => {
  assert.deepEqual(validateCapabilityOnboardingGuide(meta, rule), []);
});

test('普通规则不需要声明能力底座向导', () => {
  assert.deepEqual(validateCapabilityOnboardingGuide({}, { kind: 'Hiker' }), []);
});

test('拒绝缺失向导、无效操作、未知脚本字段和外部 URL', () => {
  assert.match(validateCapabilityOnboardingGuide(meta, { kind: 'DeepApp', app: {} }).join('\n'), /必须.*声明专属向导/);
  const invalid = {
    ...guide,
    steps: [{ ...guide.steps[0], actionId: 'delete-runtime', script: 'dangerous()', description: '访问 https://example.org' }],
  };
  const issues = validateCapabilityOnboardingGuide(meta, { ...rule, app: { ...rule.app, onboardingGuide: invalid } });
  assert.match(issues.join('\n'), /actionId 不在宿主操作白名单/);
  assert.match(issues.join('\n'), /不支持字段 script/);
  assert.match(issues.join('\n'), /不允许包含外部 URL/);
});

test('拒绝无步骤、超限步骤数与过长标题', () => {
  assert.ok(validateCapabilityOnboardingGuide(meta, { ...rule, app: { ...rule.app, onboardingGuide: { ...guide, steps: [] } } }).length > 0);
  assert.ok(validateCapabilityOnboardingGuide(meta, { ...rule, app: { ...rule.app, onboardingGuide: { ...guide, steps: Array(9).fill(guide.steps[0]) } } }).length > 0);
  assert.ok(validateCapabilityOnboardingGuide(meta, { ...rule, app: { ...rule.app, onboardingGuide: { ...guide, title: 'a'.repeat(81) } } }).length > 0);
});
