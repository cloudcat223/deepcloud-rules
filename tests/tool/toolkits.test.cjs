'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '../..');
const TOOL_SLUGS = [
  'toolkit-core-runtime',
  'toolkit-media-server',
  'toolkit-tmdb-scraper',
  'toolkit-widget-hub',
  'toolkit-series-tracker',
  'toolkit-video-enhancer',
  'toolkit-magnet-player',
  'biecuile-shell-template',
  'utility-toolbox-hub',
];

test('一起听看能力底座保留 capability 分类并进入能力索引', () => {
  const dir = path.join(ROOT_DIR, 'rules', 'tool', 'together-room');
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
  const index = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'rules-index.json'), 'utf8'));
  const indexed = (index.rules || []).find((rule) => rule.id === 'tool:together-room');

  assert.equal(meta.category, 'capability');
  assert.equal(indexed?.category, 'capability');
  assert.equal(indexed?.capabilityBase, true);
});

test('墨海浏览器作为 capability 能力底座进入索引并声明 browser-provider', () => {
  const dir = path.join(ROOT_DIR, 'rules', 'tool', 'browser-workbench-v3');
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'rule.json'), 'utf8'));
  const capIndex = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'indexes', 'capability.json'), 'utf8'));
  const indexed = (capIndex.rules || []).find((rule) => rule.id === 'tool:browser-workbench-v3');

  assert.equal(meta.category, 'capability');
  assert.equal(meta.capabilityBase, true);
  assert.equal(pkg.capabilityBase, true);
  assert.deepEqual(pkg.roles, ['browser-provider']);
  assert.ok(indexed, 'capability.json 必须包含 tool:browser-workbench-v3');
  assert.equal(indexed.capabilityBase, true);
  assert.deepEqual(indexed.roles, ['browser-provider']);
});

test('工具与能力底座 DeepPage DSL v1 模板格式完备且零预置商业域名', () => {
  const index = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'rules-index.json'), 'utf8'));
  const indexMap = new Map((index.rules || []).map((r) => [r.id, r]));

  for (const slug of TOOL_SLUGS) {
    const dir = path.join(ROOT_DIR, 'rules', 'tool', slug);
    const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'rule.json'), 'utf8'));
    const expectedCategory = slug.startsWith('toolkit-') ? 'capability' : 'tool';

    assert.equal(meta.id, slug);
    assert.equal(meta.category, expectedCategory);
    assert.equal(meta.engine, 'deep-dsl-v1');
    assert.equal(pkg.kind, 'DeepApp');
    assert.equal(pkg.schemaVersion, '1.0');
    assert.equal(pkg.engine, 'deep-dsl-v1');
    assert.ok(pkg.app && pkg.app.name && pkg.pages && pkg.pages[pkg.app.entryPage]);

    // 严禁内置任何真实第三方商业 HTTP/HTTPS 网址；
    // 仅允许 RFC 2606 占位域名 (.example/.invalid)、仓库源域名、官方开源运行时分发源 / Tracker 节点，以及刮削底座的官方元数据 API
    const allowedRuntimeHost = /^https:\/\/(?:github\.com|ghfast\.top|gh-proxy\.com|nodejs\.org|www\.python\.org|pypi\.tuna\.tsinghua\.edu\.cn|cf\.trackerslist\.com)$/i;
    const allowedMetadataHost = /^https:\/\/(?:(?:www|api|image)\.themoviedb\.org|image\.tmdb\.org|api\.trakt\.tv|api\.(?:the)?introdb\.(?:org|app))$/i;
    const isRuntimeBase = slug === 'toolkit-core-runtime' || slug === 'toolkit-env-detector';
    const isMetadataBase = slug === 'toolkit-tmdb-scraper';
    const rawStr = isRuntimeBase
      ? JSON.stringify(pkg).replace(/https?:\/\/[^\s"']+\/announce\b/gi, '')
      : JSON.stringify(pkg);
    const urls = (rawStr.match(/https?:\/\/[a-z0-9.-]+\.[a-z]{2,}/gi) || [])
      .filter((u) => {
        if (/\.(?:example|invalid)$/i.test(u)) return false;
        if (/^https:\/\/(?:raw\.githubusercontent\.com|(?:cdn|fastly|gcore)\.jsdelivr\.net)$/i.test(u)) return false;
        if (isRuntimeBase && allowedRuntimeHost.test(u)) return false;
        if (isMetadataBase && allowedMetadataHost.test(u)) return false;
        return true;
      });
    assert.deepEqual(urls, [], `${slug} 不得硬编码外部域名: ${urls.join(', ')}`);

    // 确认 rules-index.json 已正确收录并标记引擎版本
    const indexed = indexMap.get(`tool:${slug}`);
    assert.ok(indexed, `rules-index.json 缺少 tool:${slug}`);
    assert.equal(indexed.engine, 'deep-dsl-v1');
    assert.equal(indexed.assetKind, 'deep_app');
    assert.equal(indexed.category, expectedCategory);
  }
});

test('只有运行环境检测底座声明环境探测与路径配置操作', () => {
  const runtimeActionIds = new Set(['probe-runtime', 'open-runtime-settings']);
  const declaringBases = [];

  const capabilitySlugs = [
    ...TOOL_SLUGS.filter((item) => item.startsWith('toolkit-')),
    'together-room',
  ];
  for (const slug of capabilitySlugs) {
    const rulePath = path.join(ROOT_DIR, 'rules', 'tool', slug, 'rule.json');
    const pkg = JSON.parse(fs.readFileSync(rulePath, 'utf8'));
    const actionIds = (pkg.app.onboardingGuide?.steps || [])
      .map((step) => step.actionId)
      .filter((actionId) => runtimeActionIds.has(actionId));
    if (actionIds.length > 0) declaringBases.push(slug);
  }

  assert.deepEqual(declaringBases, ['toolkit-core-runtime']);
});

test('通用组件库提供媒体体验控件、五类页面积木与中立预览', () => {
  const dir = path.join(ROOT_DIR, 'rules', 'tool', 'toolkit-ui-kit');
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'rule.json'), 'utf8'));
  const blockIds = new Set((pkg.pages.home.state.blocks || []).map((block) => block.id));
  const viewNodes = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    viewNodes.push(node.type);
    for (const child of node.children || []) walk(child);
    if (node.itemTemplate) walk(node.itemTemplate);
  };
  walk(pkg.pages.home.root);

  assert.ok(pkg.app.version >= 9, `通用组件库版本应 >= 9，当前为 ${pkg.app.version}`);
  for (const id of ['split-poster-hero', 'immersive-hero', 'poster-grid', 'clean-poster-section', 'landscape-poster-rail']) {
    assert.ok(blockIds.has(id), `缺少可复用海报积木 ${id}`);
  }
  for (const id of ['media-discovery-home', 'media-search', 'media-detail-seasons', 'media-library', 'media-preferences']) {
    assert.ok(blockIds.has(id), `缺少媒体页面积木 ${id}`);
  }
  for (const type of ['PosterMarquee', 'FacetFilterSheet', 'SeasonEpisodePicker']) {
    assert.ok(viewNodes.includes(type), `媒体体验预览未渲染 ${type}`);
  }
  const raw = JSON.stringify(pkg.pages.home.state.blocks.filter((block) => block.category === 'media'));
  const externalUrls = (raw.match(/https?:\/\/[a-z0-9.-]+\.[a-z]{2,}/gi) || [])
    .filter((url) => !/\.(?:example|invalid)$/i.test(url));
  assert.deepEqual(externalUrls, []);
  assert.doesNotMatch(raw, /cookie|signature|token|hongguo|红果|🍓/i);
});
