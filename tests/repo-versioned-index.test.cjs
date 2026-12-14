'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

test('rules-index.json 结构去重、推荐分级、分分类索引及静态历史快照完整', () => {
  const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'rules-index.json'), 'utf8'));
  assert.ok(Array.isArray(index.rules) && index.rules.length > 0);
  assert.equal(index.total, index.rules.length);

  // 不应存在已下线的聚阅 v12 与重复星集Media
  assert.ok(!index.rules.some((r) => r.id === 'video:rule-deepcloud'));
  assert.ok(!index.rules.some((r) => r.id === 'video:media-admin'));

  const seenTitles = new Map();
  for (const r of index.rules) {
    assert.ok(!seenTitles.has(r.title), `存在重复标题: ${r.title} (${seenTitles.get(r.title)} vs ${r.id})`);
    seenTitles.set(r.title, r.id);
    assert.ok(['core', 'recommended', 'standard'].includes(r.recommendTier), `${r.id} 非法 recommendTier`);
    assert.ok(typeof r.sortOrder === 'number', `${r.id} 缺少 sortOrder`);
    assert.ok(r.contentHash && r.contentHash.length === 12, `${r.id} 缺少 contentHash`);
    assert.ok(r.description && !['1', '首次提交', '初次提交', '初次提交通用', '音乐提交说明给'].includes(r.description.trim()),
      `${r.id} 描述仍为占位文本: ${r.description}`);
    assert.ok(Array.isArray(r.versions) && r.versions.length >= 1, `${r.id} 缺少 versions 历史清单`);
    const latest = r.versions[0];
    assert.equal(latest.version, String(r.version));
    assert.equal(latest.contentHash, r.contentHash);
    const marker = '/history/';
    const rel = latest.ruleUrl.slice(latest.ruleUrl.indexOf(marker) + 1);
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `${r.id} 历史快照文件不存在: ${rel}`);
  }

  assert.ok(index.rules.some((r) => r.id === 'short_drama:hongguo-duanju' && r.category === 'short_drama' && r.title === '红果短剧'));

  for (const cat of ['audio', 'audiobook', 'capability', 'comic', 'crawler', 'short_drama', 'tool', 'video']) {
    const catJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'indexes', `${cat}.json`), 'utf8'));
    const expectedCount = index.rules.filter((r) => r.category === cat).length;
    assert.equal(catJson.total, expectedCount, `indexes/${cat}.json total 不一致`);
  }
});
