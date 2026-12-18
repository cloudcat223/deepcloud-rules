'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const RULE_PATH = path.resolve(__dirname, '../../../rules/tool/biecuile-shell-template/rule.json');
const rule = JSON.parse(fs.readFileSync(RULE_PATH, 'utf8'));
const project = new Function('input', 'params', rule.functions.collapseTvboxSubscriptions.code);
const filterLiveSources = new Function('input', 'params', rule.functions.filterLiveSources.code);
const selectLiveSource = new Function('input', 'params', rule.functions.selectLiveSource.code);
const mergeHomeSourceOptions = new Function('input', 'params', rule.functions.mergeHomeSourceOptions.code);
const resolveHomeSourceSelection = new Function('input', 'params', rule.functions.resolveHomeSourceSelection.code);
const deriveLiveView = new Function('input', 'params', rule.functions.prepareLiveView.code);
const pickAdjacent = new Function('input', 'params', rule.functions.pickAdjacentLiveChannel.code);
const toggleLiveFavorite = new Function('input', 'params', rule.functions.toggleLiveFavorite.code);
const removeLiveRecord = new Function('input', 'params', rule.functions.removeLiveRecord.code);

test('影客资源投影保留同组直播源的独立身份', () => {
  const cards = project([
    { id: 'live_a', kind: 'live_playlist', title: '源 A', group: '订阅', metricRight: '23 频道' },
    { id: 'live_b', kind: 'live_playlist', title: '源 B', group: '订阅', metricRight: '9 频道' },
  ], {});

  assert.deepEqual(cards.map((item) => item.id), ['live_a', 'live_b']);
  assert.deepEqual(cards.map((item) => item.targetView), ['live', 'live']);
  assert.deepEqual(cards.map((item) => item.metricLeft), ['23 个频道', '9 个频道']);
});

test('直播频道数未知时显示待加载状态', () => {
  const [card] = project([
    { id: 'live_remote', kind: 'live_playlist', title: '远端源', group: '直播频道' },
  ], {});

  assert.equal(card.id, 'live_remote');
  assert.equal(card.statusText, '频道待加载');
  assert.equal(card.metricLeft, '频道待加载');
});

test('直播源选择器归一化条目并从失效当前源回退', () => {
  const sources = filterLiveSources([
    { sourceId: 'live_playlist_a', type: 'live', name: '央视源', group: '直播' },
    { value: 'live_playlist_b', capabilityTag: 'live', label: '央视源', group: '直播' },
    { id: 'live_playlist_c', badge: '直播源', title: '其他源' },
    { id: 'vod_a', kind: 'tvbox_cms', title: '影视源' },
  ]);

  assert.deepEqual(sources.map((row) => row.id), ['live_playlist_a', 'live_playlist_b', 'live_playlist_c']);
  assert.deepEqual(sources.map((row) => row.value), ['live_playlist_a', 'live_playlist_b', 'live_playlist_c']);
  assert.equal(sources[0].label, '央视源');
  assert.equal(sources[1].title, '央视源');
  assert.equal(sources[0].group, '直播');
  assert.equal(selectLiveSource({
    liveSources: sources,
    activeLiveSourceId: 'removed',
    liveState: { selectedSourceId: 'live_playlist_b' },
  }, {}), 'live_playlist_b');
  assert.equal(selectLiveSource({
    liveSources: sources,
    activeLiveSourceId: 'removed',
    liveState: { selectedSourceId: 'also-removed' },
  }, {}), 'live_playlist_a');
  assert.equal(selectLiveSource({ liveSources: [], liveState: {} }, {}), '');
});

test('首页资源选择器合并影视和直播源，按稳定 ID 去重并恢复目标模式', () => {
  const options = mergeHomeSourceOptions({
    sources: [
      { id: 'vod_a', kind: 'tvbox_cms', name: '影视站 A', url: 'https://vod.example/a' },
      { id: 'live_playlist_same', kind: 'live_playlist', title: '直播重复项' },
      { id: 'vod_b', badge: '电影', title: '影视站 B' },
    ],
    liveSources: [
      { id: 'live_playlist_same', title: '央视直播', url: 'https://live.example/list.m3u' },
      { sourceId: 'live_playlist_two', label: '地方台' },
    ],
  }, {});

  assert.deepEqual(options.map((row) => row.id), ['vod_a', 'vod_b', 'live_playlist_same', 'live_playlist_two']);
  assert.deepEqual(options.map((row) => row.targetView), ['vod', 'vod', 'live', 'live']);
  assert.equal(options[0].value, 'vod_a');
  assert.equal(options[0].label, '影视站 A');
  assert.equal(options[2].label, '央视直播');
  assert.equal(options[2].url, 'https://live.example/list.m3u');
  assert.equal(resolveHomeSourceSelection({ homeSourceOptions: options }, { sourceId: 'live_playlist_same' }).targetView, 'live');
  assert.equal(resolveHomeSourceSelection({ homeSourceOptions: options }, { sourceId: 'vod_a' }).targetView, 'vod');
  assert.deepEqual(resolveHomeSourceSelection({ homeSourceOptions: options }, { sourceId: 'missing' }), {});
});

test('资源页频道计数只读取本地资源投影，不触发远端列表请求', () => {
  const steps = rule.pipelines.loadSourceCards.steps;
  assert.deepEqual(steps.map((step) => step.op), ['hostQuery', 'callFunction']);
  assert.equal(steps[0].target, 'installedRules');
  assert.equal(steps.some((step) => step.op === 'http'), false);
});

test('普通 TVBox 影视源仍聚合且不吸收直播源', () => {
  const cards = project([
    { id: 'cms_a', kind: 'tvbox_cms', title: '站点 A', group: '常用订阅', url: 'https://vod.example/a' },
    { id: 'cms_b', kind: 'tvbox_cms', title: '站点 B', group: '常用订阅', url: 'https://vod.example/b' },
    { id: 'live_a', kind: 'live_playlist', title: '直播 A', group: '常用订阅' },
  ], {});

  assert.equal(cards.filter((item) => item.badge === 'TVBOX 订阅').length, 1);
  const vodCard = cards.find((item) => item.badge === 'TVBOX 订阅');
  assert.equal(vodCard.metricLeft, '2 影视');
  assert.equal(vodCard.targetView, 'vod');
  assert.deepEqual(cards.filter((item) => item.kind === 'live_playlist').map((item) => item.id), ['live_a']);
});

test('影客直播页按频道名称与分组筛选，并保持当前频道信息', () => {
  const view = deriveLiveView({
    activeLiveSourceId: 'source-a',
    liveGroup: '新闻',
    liveKeyword: '新闻综合',
    liveKeyword: '综合',
    liveCurrentChannelKey: 'source-a-current',
    liveAllChannels: [
      { channelKey: 'source-a-current', sourceId: 'source-a', title: '新闻综合', group: '新闻', url: 'https://play.example/a' },
      { channelKey: 'source-a-next', sourceId: 'source-a', title: '新闻财经', group: '新闻', url: 'https://play.example/b' },
      { channelKey: 'source-a-sports', sourceId: 'source-a', title: '体育综合', group: '体育', url: 'https://play.example/c' },
    ],
  }, {});

  assert.deepEqual(view.channels.map((item) => item.channelKey), ['source-a-current']);
  assert.equal(view.channels[0].badge, '当前频道');
  assert.equal(view.channels[0].statusText, '正在播放');
  assert.equal(view.channels[0].logoIcon, 'live');
  assert.deepEqual(view.channelQueue.map((item) => item.channelKey), [
    'source-a-current', 'source-a-next', 'source-a-sports',
  ]);
  assert.equal(view.currentTitle, '新闻综合');
  assert.equal(view.canPrevious, false);
  assert.equal(view.canNext, true);
  assert.deepEqual(view.groups.map((item) => item.value), ['', '新闻', '体育']);
});

test('上一台和下一台只在当前分组内按原顺序换台', () => {
  const state = {
    activeLiveSourceId: 'source-a',
    liveGroup: '新闻',
    liveCurrentChannelKey: 'news-1',
    liveAllChannels: [
      { channelKey: 'news-1', sourceId: 'source-a', group: '新闻' },
      { channelKey: 'news-2', sourceId: 'source-a', group: '新闻' },
      { channelKey: 'sport-1', sourceId: 'source-a', group: '体育' },
      { channelKey: 'other-source', sourceId: 'source-b', group: '新闻' },
    ],
  };

  assert.equal(pickAdjacent(state, { direction: 'next' }).channelKey, 'news-2');
  assert.deepEqual(pickAdjacent(state, { direction: 'previous' }), {});
  assert.deepEqual(pickAdjacent({ ...state, liveCurrentChannelKey: 'news-2' }, { direction: 'next' }), {});
});

test('影客直播收藏使用源和频道稳定键，可收藏、取消且不保存播放凭据', () => {
  const channel = {
    sourceId: 'source-a', channelKey: 'source-a:cctv-1', title: 'CCTV-1', group: '央视',
    url: 'https://play.example/live.m3u8', headers: { Authorization: 'secret' },
  };
  const state = {
    liveSources: [{ id: 'source-a', title: '电视直播' }],
    liveAllChannels: [channel],
    liveState: { version: 1, sources: {}, favorites: [], recent: [] },
  };
  const params = { sourceId: channel.sourceId, channelKey: channel.channelKey, title: channel.title };
  const added = toggleLiveFavorite(state, params);

  assert.equal(added.favorites.length, 1);
  assert.equal(added.favorites[0].sourceTitle, '电视直播');
  assert.equal(added.favorites[0].channelKey, channel.channelKey);
  assert.equal(JSON.stringify(added).includes('play.example'), false);
  assert.equal(JSON.stringify(added).includes('Authorization'), false);
  assert.equal(toggleLiveFavorite({ ...state, liveState: added }, params).favorites.length, 0);
});

test('收藏和最近观看按源与频道键匹配，失效记录仍可识别和清理', () => {
  const saved = [
    { sourceId: 'source-a', channelKey: 'removed-channel', title: '已删除频道', group: '新闻' },
    { sourceId: 'deleted-source', channelKey: 'orphan-channel', title: '失效频道', group: '新闻' },
  ];
  const base = {
    activeLiveSourceId: 'source-a', liveStatus: 'ready', liveTab: 'favorites',
    liveSources: [{ id: 'source-a', title: '源 A' }], liveAllChannels: [],
    liveState: { favorites: saved, recent: saved, sources: {} },
  };
  const favorites = deriveLiveView(base, {});
  assert.equal(favorites.channels[0].unavailable, true);
  assert.equal(favorites.channels[0].unavailableReason, '频道已从直播源移除');
  assert.equal(favorites.channels[1].unavailableReason, '直播源已删除');

  const recent = deriveLiveView({ ...base, liveTab: 'recent' }, {});
  assert.equal(recent.channels.length, 2);
  assert.equal(recent.channels.every((item) => item.unavailable), true);

  const removed = removeLiveRecord({ liveState: base.liveState }, {
    collection: 'favorites', sourceId: 'deleted-source', channelKey: 'orphan-channel',
  });
  assert.equal(removed.favorites.length, 1);
  assert.equal(removed.favorites[0].sourceId, 'source-a');

  const switchSource = deriveLiveView({
    ...base,
    liveSources: [...base.liveSources, { id: 'source-b', title: '源 B' }],
    liveState: { favorites: [{ sourceId: 'source-b', channelKey: 'channel-b', title: '频道 B' }], recent: [] },
  }, {});
  assert.equal(switchSource.channels[0].needsLoad, true);
  assert.equal(switchSource.channels[0].unavailable, false);

  const playable = deriveLiveView({
    ...base,
    liveAllChannels: [{
      sourceId: 'source-a', channelKey: 'removed-channel', title: '频道回归', group: '新闻',
      url: 'https://play.example/restored.m3u8',
    }],
  }, {});
  assert.equal(playable.channels[0].canPlay, true);
  assert.equal(playable.channels[0].url, 'https://play.example/restored.m3u8');
});

test('影客首页按资源类型切换布局，直播频道卡经统一播放管线起播', () => {
  const root = rule.pages.home.root;
  const shellViews = root.children[0];
  const home = shellViews.children.find((view) => view.props?.viewKey === 'home');
  const homeContent = home.children.find((node) => node.id === 'home_content_views');
  const liveView = homeContent.children.find((view) => view.props?.viewKey === 'live');
  const vodView = homeContent.children.find((view) => view.props?.viewKey === 'vod');
  const homePicker = home.children[0].children.find((node) => node.id === 'pill_source_picker');
  const sidebarHasLive = root.props.sections.some((section) =>
    section.items.some((item) => item.value === 'live'),
  );
  const sourceCard = shellViews.children.find((view) => view.props?.viewKey === 'sources')
    .children.find((node) => node.id === 'sources_grid').itemTemplate;
  const nodes = [];
  const walk = (value) => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) return value.forEach(walk);
    if (value.type) nodes.push(value);
    Object.values(value).forEach(walk);
  };
  walk(liveView);
  const playAction = nodes.find((node) => node.id === 'live_channel_card').onClick.find((action) => action.type === 'playMedia');

  assert.ok(liveView);
  assert.equal(sidebarHasLive, false);
  assert.equal(shellViews.children.some((view) => view.props?.viewKey === 'live'), false);
  assert.ok(vodView.children.some((node) => node.id === 'home_hero_split'));
  assert.equal(homePicker.props.options, '${state.homeSourceOptions}');
  assert.equal(homePicker.props.sheetTitle, '选择影视或直播源');
  assert.equal(homePicker.onChange[0].type, 'setState');
  assert.equal(homePicker.onChange[0].patch.homeContentMode, '${event.targetView}');
  assert.equal(homePicker.onChange[0].patch.activeSourceId, '${event.value}');
  assert.ok(homePicker.onChange.some((action) =>
    action.type === 'setState' && action.patch?.activeLiveSourceId === '${event.value}' && action.when?.value === '${event.targetView}' && action.when?.eq === 'live',
  ));
  assert.ok(homePicker.onChange.some((action) => action.pipeline === 'fetchHome' && action.when?.eq === 'vod'));
  assert.ok(homePicker.onChange.some((action) => action.pipeline === 'fetchHomeSections' && action.when?.eq === 'vod'));
  assert.ok(homePicker.onChange.some((action) => action.pipeline === 'loadLiveSnapshot' && action.when?.value === '${event.targetView}' && action.when?.eq === 'live'));
  assert.equal(home.children[0].props.floatingTop, '${state.homeVodActive}');
  assert.equal(home.children[0].children.find((node) => node.id === 'home_more_btn'), undefined);
  assert.equal(rule.pages.home.state.homeContentMode, 'vod');
  assert.deepEqual(rule.pages.home.onLoad.find((action) => action.fn === 'mergeHomeSourceOptions'), {
    type: 'runFunction', fn: 'mergeHomeSourceOptions', assignTo: 'state.homeSourceOptions',
  });
  assert.ok(nodes.every((node) => node.id !== 'live_source_picker'));
  assert.ok(nodes.some((node) => node.type === 'FilterBar' && node.id === 'live_tab_filter'));
  assert.ok(nodes.some((node) => node.type === 'FilterBar' && node.id === 'live_group_filter'));
  assert.ok(nodes.some((node) => node.type === 'SearchBar' && node.id === 'live_search'));
  assert.ok(nodes.some((node) => node.id === 'live_status' && node.props.text === '${state.liveStatusText}'));
  assert.equal(nodes.find((node) => node.id === 'live_previous').props.disabled, '${state.liveView.previousDisabled}');
  assert.equal(nodes.find((node) => node.id === 'live_next').props.disabled, '${state.liveView.nextDisabled}');
  assert.equal(playAction.resolvePlayPipeline, 'resolvePlay');
  assert.equal(playAction.params.sourceId, '${state.liveTargetChannel.sourceId}');
  assert.equal(playAction.params.url, '${state.liveTargetChannel.url}');
  assert.equal(rule.pipelines.resolvePlay.steps[0].sourceId, '${params.sourceId}');
  const vodCardRoute = sourceCard.onClick.find((action) => action.type === 'setState' && action.when?.neq === 'live');
  const liveCardRoute = sourceCard.onClick.find((action) => action.type === 'setState' && action.when?.eq === 'live');
  assert.equal(vodCardRoute.patch.activeView, 'home');
  assert.equal(vodCardRoute.patch.homeContentMode, 'vod');
  assert.equal(liveCardRoute.patch.activeView, 'home');
  assert.equal(liveCardRoute.patch.homeContentMode, 'live');
  assert.equal(liveCardRoute.patch.activeLiveSourceId, '${item.id}');
  assert.equal(rule.pipelines.loadLiveSnapshot.steps[0].sourceId, '${state.activeLiveSourceId}');
  const refresh = nodes.find((node) => node.id === 'live_refresh');
  assert.ok(refresh.onClick.some((action) => action.pipeline === 'loadLiveSnapshot'));
  assert.ok(refresh.onClick.some((action) => action.type === 'runFunction' && action.fn === 'prepareLiveView'));
  const savedTemplate = nodes.find((node) => node.id === 'live_saved_grid').itemTemplate;
  assert.ok(nodes.some((node) => node.id === 'live_toggle_favorite'));
  assert.ok(savedTemplate.onRemove.some((action) => action.fn === 'removeLiveRecord'));
  assert.ok(savedTemplate.onClick.some((action) => action.fn === 'findSavedLiveChannel'));
  assert.ok(savedTemplate.onClick.some((action) => action.type === 'playMedia' && action.resolvePlayPipeline === 'resolvePlay'));
});

test('直播频道和收藏记录使用紧凑可聚焦行，播放器动作传递当前源完整目录', () => {
  const home = rule.pages.home.root.children[0].children.find((view) => view.props?.viewKey === 'home');
  const live = home.children.find((node) => node.id === 'home_content_views').children.find((view) => view.props?.viewKey === 'live');
  const nodes = [];
  const walk = (value) => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) return value.forEach(walk);
    if (value.id) nodes.push(value);
    Object.values(value).forEach(walk);
  };
  walk(live);
  const channelGrid = nodes.find((node) => node.id === 'live_channel_grid');
  const savedGrid = nodes.find((node) => node.id === 'live_saved_grid');
  const playActions = nodes.flatMap((node) => node.onClick || []).filter((action) => action.type === 'playMedia');

  assert.equal(channelGrid.itemTemplate.type, 'ListRow');
  assert.equal(savedGrid.itemTemplate.type, 'ListRow');
  assert.deepEqual(channelGrid.props.columns, { desktop: 2, tv: 2, mobile: 1 });
  assert.equal(channelGrid.itemTemplate.props.icon, '${item.logoIcon}');
  assert.equal(channelGrid.itemTemplate.props.subtitle, '${item.group}');
  assert.ok(savedGrid.itemTemplate.onRemove.length > 0);
  assert.ok(playActions.every((action) => action.liveChannelQueue === true));
  assert.ok(playActions.every((action) => action.episodes === '${state.liveView.channelQueue}'));
});

test('影客 v18 采用沉浸式封面、悬浮胶囊外壳、全分类平铺与独立分页分类页', () => {
  const root = rule.pages.home.root;
  const shellViews = root.children[0];
  const home = shellViews.children.find((view) => view.props?.viewKey === 'home');
  const vodView = home.children.find((node) => node.id === 'home_content_views').children.find((view) => view.props?.viewKey === 'vod');
  const hero = vodView.children.find((node) => node.id === 'home_hero_split');
  const vodBody = vodView.children.find((node) => node.id === 'home_vod_body');
  const pills = vodBody.children.find((node) => node.id === 'home_cat_quick_pills');
  const recommendSec = vodBody.children.find((node) => node.id === 'home_recommend_sec');
  const catRepeat = vodBody.children.find((node) => node.id === 'home_category_sections_repeat');

  assert.equal(rule.app.version, 18);
  assert.equal(root.variant, 'floating-capsule');
  assert.equal(rule.styleRecipe.heroVariant, 'immersive-backdrop');
  assert.equal(rule.styleRecipe.cardVariant, 'clean-poster');
  assert.equal(rule.styleRecipe.sectionHeaderVariant, 'category-more-row');
  assert.equal(hero.type, 'HeroBanner');
  assert.equal(hero.variant, 'immersive-backdrop');
  assert.equal(pills.type, 'FilterBar');
  assert.equal(pills.onChange[0].type, 'navigate');
  assert.equal(pills.onChange[0].page, 'category');
  assert.equal(recommendSec.variant, 'category-more-row');
  assert.equal(catRepeat.type, 'Repeat');
  assert.equal(catRepeat.bind, '${state.categorySections}');
  assert.equal(catRepeat.itemTemplate.variant, 'category-more-row');
  assert.equal(catRepeat.itemTemplate.children[0].props.maxItems, 6);
  assert.equal(catRepeat.itemTemplate.children[0].itemTemplate.variant, 'clean-poster');
  assert.ok(rule.pipelines.fetchHomeSections);
  assert.equal(rule.pipelines.fetchHomeSections.steps[0].stage, 'homeSections');
  assert.ok(rule.functions.normalizeHomeCategoryPills);
  assert.ok(rule.pages.category);
  assert.equal(rule.pages.category.root.type, 'Page');
});

test('SidebarShell.onChange 与 home.onLoad 按标签页作用域并行隔离', () => {
  const onChange = rule.pages.home.root.onChange;
  assert.equal(onChange[0].type, 'setState');
  const sourcesBlock = onChange.find(
    (act) => act.type === 'parallel' && act.when?.eq === 'sources' && act.when?.value === '${event.value}',
  );
  assert.ok(sourcesBlock, 'sources 视图应使用独立并行块');
  const sourcePipelines = sourcesBlock.actions.map((act) => act.pipeline);
  assert.ok(sourcePipelines.includes('loadSourceCards'));
  assert.ok(sourcePipelines.includes('loadSources'));
  for (const heavy of ['loadFavorites', 'loadTracking', 'loadHistory', 'loadNetdiskRows']) {
    assert.ok(!sourcePipelines.includes(heavy), `sources 视图不应串行阻塞于 ${heavy}`);
  }
  const onLoadBatch1 = rule.pages.home.onLoad[0];
  assert.equal(onLoadBatch1.type, 'parallel');
  const batch1Pipelines = onLoadBatch1.actions.map((act) => act.pipeline);
  for (const deferred of ['loadFavorites', 'loadTracking', 'loadHistory', 'loadNetdiskAccounts', 'loadCapabilityProviders']) {
    assert.ok(!batch1Pipelines.includes(deferred), `首屏 onLoad 不应阻塞于 ${deferred}`);
  }
});

test('独立 Python 源逐条保留文件名身份且不聚合为本地 Python 源', () => {
  const cards = project([
    { id: 'py_alpha', kind: 'tvbox_py', badge: 'TVBox/Py', title: 'alpha_spider', group: 'TVBox / 爬虫' },
    { id: 'py_beta', kind: 'tvbox_py', badge: 'TVBox/Py', title: 'beta_spider', group: 'TVBox / 爬虫', subGroup: '本地 Python 源' },
    { id: 'pack_py', kind: 'tvbox_py', badge: 'TVBox/Py', title: '包内Py站', group: 'TVBox / 爬虫', subGroup: '豆瓣订阅', packId: 'pack_1' },
    { id: 'pack_cms', kind: 'tvbox_cms', title: '包内CMS', group: 'TVBox / 爬虫', subGroup: '豆瓣订阅', packId: 'pack_1' },
  ], {});

  const standalone = cards.filter((c) => c.id === 'py_alpha' || c.id === 'py_beta');
  assert.equal(standalone.length, 2);
  assert.deepEqual(standalone.map((c) => c.title), ['alpha_spider', 'beta_spider']);
  assert.deepEqual(standalone.map((c) => c.targetView), ['vod', 'vod']);
  assert.equal(cards.some((c) => c.title === '本地 Python 源'), false);

  const subCard = cards.find((c) => c.badge === 'TVBOX 订阅');
  assert.ok(subCard);
  assert.equal(subCard.title, '豆瓣订阅');
  assert.equal(subCard.metricLeft, '2 影视');
});
