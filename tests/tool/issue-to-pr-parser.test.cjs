'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  ALLOWED_CATEGORIES,
  buildSafeRuleSlug,
  isAllowedPayloadUrl,
  parseIssueSubmission,
} = require('../../scripts/issue-to-pr-parser.cjs');

test('支持全部 8 个标准分类且中文标题生成 SHA-256 防撞车 slug', () => {
  assert.ok(ALLOWED_CATEGORIES.includes('short_drama'));
  assert.ok(ALLOWED_CATEGORIES.includes('audiobook'));
  assert.ok(ALLOWED_CATEGORIES.includes('capability'));

  const slugA = buildSafeRuleSlug('video', '测试影视甲', '张三');
  const slugB = buildSafeRuleSlug('video', '测试影视乙', '张三');
  assert.notEqual(slugA, slugB);
  assert.match(slugA, /^[a-z0-9-]+$/);
});

test('包含 shell 元字符的标题被安全净化且生成固定分支 bot/issue-<num>', async () => {
  const res = await parseIssueSubmission({
    number: 42,
    user: { login: 'alice' },
    body: [
      '- **规则名称**: `$(id)`"; rm -rf /',
      '- **分类**: short_drama',
      '- **版本**: v12',
      '- **作者/贡献者**: alice',
      '- **更新说明**: 修复播放',
      '```json',
      '{"title":"Demo","find_rule":"js:[]"}',
      '```',
    ].join('\n'),
  });
  assert.equal(res.ok, true);
  assert.equal(res.category, 'short_drama');
  assert.equal(res.version, '12');
  assert.equal(res.ruleData.version, 12);
  assert.equal(res.branchName, 'bot/issue-42');
  assert.ok(!res.ruleTitle.includes('`'));
  assert.ok(!res.ruleTitle.includes('"'));
});

test('支持从受信任载荷 URL 拉取长规则并拒绝非白名单域名', async () => {
  assert.equal(isAllowedPayloadUrl('https://pasteme.tyrantg.com/api/getContent/abc'), true);
  assert.equal(isAllowedPayloadUrl('https://evil.example.com/payload.json'), false);

  const res = await parseIssueSubmission(
    {
      number: 7,
      user: { login: 'bob' },
      body: [
        '- **规则名称**: BigRule',
        '- **分类**: video',
        '- **版本**: 1.2.3',
        '- **规则载荷来源**: https://pasteme.tyrantg.com/api/getContent/abc',
      ].join('\n'),
    },
    {
      fetchImpl: async () => ({
        ok: true,
        text: async () =>
          JSON.stringify({
            result_code: 'SUCCESS',
            data: { content: JSON.stringify({ title: 'BigRule', version: '1.2.3', url: 'https://example.com' }) },
          }),
      }),
    }
  );
  assert.equal(res.ok, true);
  assert.equal(res.ruleTitle, 'BigRule');
  assert.equal(res.version, '1.2.3');
});

test('拒绝空对象 {} 与非法版本号', async () => {
  const emptyRes = await parseIssueSubmission({
    number: 8,
    user: { login: 'bob' },
    body: '```json\n{}\n```',
  });
  assert.equal(emptyRes.ok, false);

  const badVer = await parseIssueSubmission({
    number: 9,
    user: { login: 'bob' },
    body: '- **版本**: 1.2.bad\n```json\n{"title":"X"}\n```',
  });
  assert.equal(badVer.ok, false);
});
