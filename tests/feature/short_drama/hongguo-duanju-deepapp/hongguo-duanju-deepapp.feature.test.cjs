'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { validateDeepPagePackage } = require('@deepcloud/deep-page-dsl');
const { DataPipelineExecutor } = require('@deepcloud/deep-page-dsl/src/runtime/pipeline-executor');
const { CapabilityPolicy } = require('@deepcloud/deep-page-dsl/src/runtime/capability-policy');

const RULE_DIR = path.resolve(__dirname, '../../../../rules/short_drama/hongguo-duanju-deepapp');
const rule = JSON.parse(fs.readFileSync(path.join(RULE_DIR, 'rule.json'), 'utf8'));
const matrix = fs.readFileSync(path.join(RULE_DIR, 'behavior-matrix.md'), 'utf8');

test('作为独立 DeepApp 使用 v3 契约，且频道映射由 DSL 规则提供', () => {
  assert.equal(rule.kind, 'DeepApp');
  assert.equal(rule.engine, 'deep-dsl-v1');
  assert.equal(rule.dslContract, 'v3');
  assert.equal(rule.app.id, 'hongguo-duanju-deepapp');
  assert.equal(rule.app.entryPage, 'home');
  assert.equal(rule.pipelines.fetchCategories.steps[0].fn, 'listChannels');
  assert.equal(rule.pipelines.fetchHome.steps[0].fn, 'requestRedfruit');
  assert.equal(rule.pipelines.fetchHome.steps[0].params.action, 'feed');
  assert.equal(rule.pipelines.fetchHome.steps[1].op, 'http');
  assert.equal(rule.pipelines.fetchHome.steps[1].url, '${response.data.url}');
  assert.equal(rule.pipelines.fetchHome.steps[2].fn, 'mapRedfruitResponse');
  assert.doesNotMatch(rule.functions.requestRedfruit.code, /\bhost\s*\.\s*http\s*\(/);
  for (const channel of ['真人剧', '漫剧', 'AI剧', '漫画', '小说', '听书']) assert.ok(matrix.includes(channel));
});

test('规则仓锁定的完整 DSL 校验器可接受本 DeepApp', () => {
  assert.deepEqual(validateDeepPagePackage(rule).errors, []);
});

test('首页直接请求红果看剧接口，并按稳定 ID 去重', () => {
  const home = rule.pipelines.fetchHome.steps;
  assert.equal(home[0].op, 'callFunction');
  assert.equal(home[0].fn, 'requestRedfruit');
  assert.deepEqual(home[0].params, { action: 'feed', category: '${state.category}', page: '${params.page}' });
  assert.equal(home[1].op, 'http');
  assert.equal(home[2].op, 'callFunction');
  assert.equal(home[2].fn, 'mapRedfruitResponse');
  assert.equal(rule.pages.home.pagination.pipeline, 'fetchHome');
});

test('从红果响应映射出实际的漫剧卡片字段', async () => {
  const grants = new Map();
  const executor = new DataPipelineExecutor({
    capabilityPolicy: new CapabilityPolicy({
      read: id => grants.get(id) || [],
      write: (id, value) => grants.set(id, value),
      prompt: async () => true,
    }),
    httpAdapter: async () => ({
      status: 200,
      body: JSON.stringify({
        code: 0,
        data: { tab_item: [{ tab_type: 8, cell_data: [{ cell_data: [{ video_data: [{
          vid: 'video-1', series_id: 'series-1', content_type: 1004, title: '真实漫剧记录',
          cover: 'https://img.example/cover.jpg', video_desc: '接口返回的简介', episode_cnt: 80, rec_text: '4231万热度',
        }] }] }] }] },
      }),
    }),
  });
  const result = await executor.execute(rule, 'fetchHome', {
    state: { category: 'drama-anime' }, route: {}, params: { page: 1 }, form: {}, env: {},
  }, { bypassCache: true });
  assert.equal(result.data.length, 1);
  assert.deepEqual({ id: result.data[0].id, title: result.data[0].title, badge: result.data[0].badge, cover: result.data[0].cover }, {
    id: 'series-1', title: '真实漫剧记录', badge: '全80集', cover: 'https://img.example/cover.jpg',
  });
});

test('首页与搜索具备可见的加载、空态提示、重试和分页入口', () => {
  const home = rule.pages.home;
  const search = rule.pages.search;
  const homeChannel = home.root.children.find(node => node.id === 'home-channels');
  const homeRetry = home.root.children.find(node => node.id === 'home-retry');
  const sheet = search.root.children.find(node => node.id === 'search-sheet');
  const searchInput = sheet.children.find(node => node.id === 'search-sheet-input');
  const searchRetry = sheet.children.find(node => node.id === 'search-retry');
  assert.equal(home.state.loading, false);
  assert.equal(search.state.loading, false);
  assert.equal(home.root.children.find(node => node.id === 'home-loading').type, 'If');
  assert.equal(sheet.children.find(node => node.id === 'search-loading').type, 'If');
  assert.ok(home.root.children.some(node => node.id === 'home-empty-hint'));
  assert.ok(search.root.children.some(node => node.id === 'search-empty-hint'));
  assert.equal(home.root.children.find(node => node.id === 'home-error').props.text, '${state.error.message || state.error}');
  assert.equal(sheet.children.find(node => node.id === 'search-error').props.text, '${state.error.message || state.error}');
  assert.equal(homeChannel.props.options, '${state.categories}');
  assert.equal(sheet.children.find(node => node.id === 'search-results').bind, '${state.results}');
  assert.ok(homeChannel.onChange.some(action => action.type === 'fetchPipeline' && action.pipeline === 'fetchHome'));
  assert.ok(homeRetry.onClick.some(action => action.type === 'fetchPipeline' && action.errorTo === 'state.error'));
  assert.equal(searchInput.props.showSuggestions, true);
  assert.ok(searchInput.onSubmit.some(action => action.type === 'fetchPipeline' && action.pipeline === 'search' && action.assignTo === 'state.results'));
  assert.ok(searchRetry.onClick.some(action => action.type === 'fetchPipeline' && action.errorTo === 'state.error'));
  assert.equal(home.pagination.mode, 'page');
  assert.equal(search.pagination.mode, 'page');
  assert.equal(search.root.children.some(node => node.type === 'FacetFilterSheet'), false);
});

test('详情与媒体动作走红果直连接口', () => {
  const detail = rule.pages.detail;
  const branches = rule.pages.detail.root.children.find(node => node.type === 'Match').cases;
  const detailFetch = detail.onLoad.find(action => action.pipeline === 'fetchDetail');
  assert.equal(detailFetch.assignTo, 'state.detail');
  assert.equal(rule.pipelines.fetchDetail.steps[0].fn, 'requestRedfruit');
  assert.equal(rule.pipelines.fetchDetail.steps[0].params.action, 'detail');
  for (const channel of ['真人剧', '漫剧', 'AI剧']) {
    const picker = branches[channel];
    assert.equal(picker.type, 'SeasonEpisodePicker');
    assert.equal(picker.onClick[0].type, 'playMedia');
    assert.equal(picker.onClick[0].resolvePlayPipeline, 'resolvePlay');
    assert.equal(picker.onClick[0].mediaType, 'video');
    assert.equal(picker.props.preserveEpisodeById, true);
  }
  assert.ok(branches.小说);
  assert.ok(branches.漫画);
  assert.ok(branches.听书);
  assert.equal(rule.pipelines.resolvePlay.steps[0].fn, 'requestRedfruit');
  assert.equal(rule.pipelines.resolvePlay.steps[0].params.action, 'resolvePlay');
});

test('小说、漫画与听书入口使用红果直连接口，音频选集交给宿主', () => {
  const pages = Object.fromEntries(Object.entries(rule.pipelines).map(([name, pipe]) => [name, pipe.steps[0]]));
  for (const [name, action] of [['fetchNovelCatalog', 'novelCatalog'], ['fetchNovelText', 'novelText'], ['fetchComicCatalog', 'comicCatalog'], ['fetchComicPages', 'comicPages'], ['fetchAudioQueue', 'audioQueue']]) {
    assert.equal(pages[name].fn, 'requestRedfruit');
    assert.equal(pages[name].params.action, action);
  }
  const audioPage = rule.pages.audioQueue.root.children.find(node => node.type === 'DataList');
  assert.equal(audioPage.itemTemplate.onClick[0].mediaType, 'audio');
  assert.equal(audioPage.itemTemplate.onClick[0].resolvePlayPipeline, 'resolvePlay');
});

test('收藏与历史限定在本 DeepApp 的本地宿主作用域', () => {
  assert.equal(rule.pipelines.toggleFavorite.steps[0].target, 'favorites');
  assert.equal(rule.pipelines.toggleFavorite.steps[0].currentAppOnly, true);
  assert.equal(rule.pipelines.loadFavorites.steps[0].currentAppOnly, true);
  assert.equal(rule.pipelines.loadHistory.steps[0].target, 'history');
  assert.equal(rule.pipelines.loadHistory.steps[0].currentAppOnly, true);
});

test('DeepApp 数据管道不调用旧海阔规则或 mediaCatalog', () => {
  const source = JSON.stringify(rule.pipelines);
  assert.doesNotMatch(source, /callHikerRule|mediaCatalog|sourceId/);
});

test('外置规则只包含直连数据端点，不包含账号凭据或硬编码作品样例', () => {
  const source = fs.readFileSync(path.join(RULE_DIR, 'rule.json'), 'utf8');
  assert.match(source, /https:\/\/api5-normal-sinfonlineb\.fqnovel\.com/);
  assert.doesNotMatch(source, /https?:\/\/(?!api5-normal-sinfonlineb\.fqnovel\.com|novel\.snssdk\.com)/i);
  assert.doesNotMatch(source, /optionalScript|access[_-]?token|password|cookie/i);
  assert.deepEqual(rule.pages.home.state.items, []);
  assert.deepEqual(rule.pages.search.state.results, []);
});

test('同一响应无论是否已解析，生成的频道和详情路由一致', () => {
  const map = Function('params', 'input', rule.functions.mapRedfruitResponse.code);
  const row = { title: '样例', series_id: '9007199254740993', content_type: 1004 };
  const data = { code: 0, data: { tab_item: [{ tab_type: 8, cell_data: [{ video_data: [row, row] }] }] } };
  for (const input of [data, JSON.stringify(data), { body: JSON.stringify(data) }]) {
    const items = map({ action: 'feed', category: 'drama-anime' }, input);
    assert.deepEqual(items.map(item => [item.id, item.channel]), [[row.series_id, '漫剧']]);
    assert.ok(rule.pages.detail.root.children.find(node => node.type === 'Match').cases[items[0].channel]);
    assert.deepEqual(map({ action: 'feed', category: 'drama-ai' }, input), []);
  }
});

test('按片名只查本频道已载入的推荐，播放请求区分不同集', () => {
  const filter = Function('params', rule.functions.filterRecommendationTitles.code);
  const items = [{ id: '1', title: '作品甲' }, { id: '2', title: '作品乙' }];
  assert.deepEqual(filter({ items, keyword: '  乙' }), [items[1]]);
  const build = Function('params', rule.functions.requestRedfruit.code);
  assert.match(new URL(build({ action: 'resolvePlay', episodeId: 'ep2' }).url).pathname, /ep2\/$/);
  assert.throws(() => build({ action: 'resolvePlay' }), /请选择/);
});
