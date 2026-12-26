'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const RULE_PATH = path.resolve(__dirname, '../../../rules/tool/biecuile-shell-template/rule.json');
const rule = JSON.parse(fs.readFileSync(RULE_PATH, 'utf8'));
const resolveSearchScopeMeta = new Function('input', 'params', rule.functions.resolveSearchScopeMeta.code);

test('影客搜索在有 packId 时默认资源包聚合，无 packId 时回退当前源并隐藏资源包选项', () => {
  const withPack = resolveSearchScopeMeta({
    activeSourceId: 'vod_a1',
    searchScope: 'pack',
    sources: [
      { id: 'vod_a1', title: '站点A1', packId: 'pack_a' },
      { id: 'vod_a2', title: '站点A2', packId: 'pack_a' },
    ],
    searchResults: [],
  }, {});
  assert.equal(withPack.hasPack, true);
  assert.equal(withPack.activePackId, 'pack_a');
  assert.equal(withPack.effectiveScope, 'pack');
  assert.deepEqual(withPack.scopeOptions.map((o) => o.value), ['source', 'pack', 'all']);

  const withoutPack = resolveSearchScopeMeta({
    activeSourceId: 'vod_solo',
    searchScope: 'pack',
    sources: [{ id: 'vod_solo', title: '独立源' }],
    searchResults: [],
  }, {});
  assert.equal(withoutPack.hasPack, false);
  assert.equal(withoutPack.effectiveScope, 'source');
  assert.deepEqual(withoutPack.scopeOptions.map((o) => o.value), ['source', 'all']);
});

test('影客搜索结果派生命中来源筛选胶囊并保留跨源卡片归属信息', () => {
  const meta = resolveSearchScopeMeta({
    activeSourceId: 'vod_a1',
    searchScope: 'pack',
    searchSourceFilter: 'vod_a2',
    sources: [
      { id: 'vod_a1', title: '站点A1', packId: 'pack_a' },
      { id: 'vod_a2', title: '站点A2', packId: 'pack_a' },
    ],
    searchResults: [
      { id: '1', title: '光阴之外', sourceId: 'vod_a1', sourceType: 'tvbox_cms', sourceTitle: '站点A1' },
      { id: '2', title: '光阴之外', sourceId: 'vod_a2', sourceType: 'tvbox_cat', sourceTitle: '站点A2' },
    ],
  }, {});
  assert.equal(meta.showSourceFilters, true);
  assert.deepEqual(meta.sourceFilterOptions.map((o) => o.value), ['', 'vod_a1', 'vod_a2']);
  assert.equal(meta.filteredResults.length, 1);
  assert.equal(meta.filteredResults[0].sourceId, 'vod_a2');
  assert.equal(meta.filteredResults[0].searchSourceLabel, '站点A2');
  assert.equal(meta.statusText, '共 2 条 · 来自 2 个源');
});

test('影客 searchMedia 管道透传 scope 与 packId，且保持结果卡片透传自身 sourceId', () => {
  const step = rule.pipelines.searchMedia.steps[0];
  assert.equal(step.scope, '${state.searchScope}');
  assert.equal(step.packId, '${state.searchMeta.activePackId}');

  const searchView = rule.pages.home.root.children
    .flatMap((n) => n.children || [])
    .find((n) => n.id === 'view_search');
  assert.ok(searchView, 'view_search should exist');
  const grid = searchView.children.find((n) => n.id === 'shell_search_grid');
  assert.equal(grid.bind, '${state.searchFilteredResults}');
  assert.equal(grid.itemTemplate.onClick[0].params.sourceId, '${item.sourceId}');
  assert.equal(grid.itemTemplate.onClick[0].params.sourceType, '${item.sourceType}');
});
