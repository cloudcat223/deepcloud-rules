/* eslint-disable no-console */
/**
 * 确定性构建统一核心运行底座规则包: deepcloud-rules/rules/tool/toolkit-core-runtime/{meta.json,rule.json}
 *
 * 将 6 个高重叠能力底座无损收敛为单个多页面 DeepApp：
 * - toolkit-netdisk-accounts  (前缀: nd_acc_)
 * - toolkit-netdisk-resolver  (前缀: nd_res_)
 * - toolkit-tvbox-live-hub    (前缀: tvbox_)
 * - toolkit-catvod-host       (前缀: catvod_)
 * - toolkit-env-detector      (前缀: env_)
 * - toolkit-python-spider     (前缀: py_)
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');
const TOOL_DIR = path.join(ROOT_DIR, 'rules', 'tool');
const OUT_DIR = path.join(TOOL_DIR, 'toolkit-core-runtime');
const CORE_ID = 'toolkit-core-runtime';

const SOURCES = [
  { id: 'toolkit-netdisk-accounts', prefix: 'nd_acc_', title: '网盘账号', icon: 'cloud_done', entry: 'home', desc: '管理八大网盘扫码与网页登录状态' },
  { id: 'toolkit-netdisk-resolver', prefix: 'nd_res_', title: '网盘挂载与解析', icon: 'cloud_queue', entry: 'home', desc: '浏览挂载目录并解析网盘分享直链' },
  { id: 'toolkit-tvbox-live-hub', prefix: 'tvbox_', title: 'TVBox 与直播', icon: 'layers', entry: 'home', desc: '单/多仓订阅拆解、直播列表与局域网协同' },
  { id: 'toolkit-catvod-host', prefix: 'catvod_', title: 'CatVod 猫源', icon: 'pets', entry: 'home', desc: '导入与运行 CatVod 猫源聚合包' },
  { id: 'toolkit-env-detector', prefix: 'env_', title: '运行环境检测', icon: 'tune', entry: 'home', desc: '探测与配置 Python / Node / Java / 磁力环境' },
  { id: 'toolkit-python-spider', prefix: 'py_', title: 'Python 爬虫', icon: 'code', entry: 'home', desc: '执行 Python 爬虫脚本与静态依赖检查' },
];

// 13 个跨底座同名 pipeline 的显式无前缀兼容赢家
const COLLISION_WINNERS = {
  getAccountStatuses: 'toolkit-netdisk-accounts',
  listAccounts: 'toolkit-netdisk-accounts',
  resolveSharePlay: 'toolkit-netdisk-resolver',
  importSubscription: 'toolkit-tvbox-live-hub',
  resolveCatalogStage: 'toolkit-tvbox-live-hub',
  fetchCategories: 'toolkit-tvbox-live-hub',
  fetchHome: 'toolkit-tvbox-live-hub',
  search: 'toolkit-tvbox-live-hub',
  fetchDetail: 'toolkit-tvbox-live-hub',
  checkJarRuntime: 'toolkit-tvbox-live-hub',
  loadSources: 'toolkit-tvbox-live-hub',
  pythonDetail: 'toolkit-tvbox-live-hub',
  pythonPlay: 'toolkit-tvbox-live-hub',
};

const SOURCE_PREFIX_MAP = new Map(SOURCES.map((s) => [s.id, s.prefix]));

function cloneJson(v) {
  return JSON.parse(JSON.stringify(v));
}

function rewriteAst(node, src, pageSet, pipeSet, isPipelineTree) {
  if (Array.isArray(node)) {
    return node.map((item) => rewriteAst(item, src, pageSet, pipeSet, isPipelineTree));
  }
  if (!node || typeof node !== 'object') return node;

  const out = {};
  for (const [k, v] of Object.entries(node)) {
    out[k] = rewriteAst(v, src, pageSet, pipeSet, isPipelineTree);
  }

  // 重写页面内 navigate（含跨旧底座跳转到网盘账号详情）
  if (out.type === 'navigate' && typeof out.page === 'string') {
    if (out.app && SOURCE_PREFIX_MAP.has(out.app)) {
      const targetPrefix = SOURCE_PREFIX_MAP.get(out.app);
      delete out.app;
      out.page = `${targetPrefix}${out.page}`;
    } else if (!out.app && pageSet.has(out.page)) {
      out.page = `${src.prefix}${out.page}`;
    }
  }

  // 重写自调用 callProvider / appId / openHost: toolkitEnvDetector -> 核心运行底座内部页面
  if (out.op === 'callProvider' && typeof out.app === 'string' && SOURCE_PREFIX_MAP.has(out.app)) {
    const targetPrefix = SOURCE_PREFIX_MAP.get(out.app);
    out.app = CORE_ID;
    if (typeof out.pipeline === 'string') {
      out.pipeline = `${targetPrefix}${out.pipeline}`;
    }
  }
  if (out.type === 'openHost' && out.target === 'toolkitEnvDetector') {
    const nextPage = out.page ? `env_${out.page}` : 'env_home';
    return out.params
      ? { type: 'navigate', page: nextPage, params: out.params }
      : { type: 'navigate', page: nextPage };
  }
  if (typeof out.appId === 'string' && SOURCE_PREFIX_MAP.has(out.appId)) {
    out.appId = CORE_ID;
  }

  // 重写 UI 动作对当前源 pipeline 的引用（不触碰 callRole）
  if (!isPipelineTree && typeof out.pipeline === 'string' && pipeSet.has(out.pipeline)) {
    if (out.op !== 'callRole' && out.op !== 'callProvider') {
      out.pipeline = `${src.prefix}${out.pipeline}`;
    }
  }

  return out;
}

const HOME_MODULES = [
  { key: 'netdisk', title: '网盘中心', icon: 'cloud', iconColor: 'blue', page: 'nd_res_home', desc: '管理八大网盘登录账号、挂载目录与分享直链解析' },
  { key: 'tvbox', title: 'TVBox 与直播', icon: 'layers', iconColor: 'teal', page: 'tvbox_home', desc: '单/多仓订阅拆解、直播列表与局域网协同' },
  { key: 'catvod', title: 'CatVod 猫源', icon: 'cube', iconColor: 'purple', page: 'catvod_home', desc: '导入与运行 CatVod 猫源聚合包' },
  { key: 'env', title: '运行环境检测', icon: 'radar', iconColor: 'amber', page: 'env_home', desc: '探测与配置 Python / Node / Java / 磁力环境' },
  { key: 'python', title: 'Python 爬虫', icon: 'bolt', iconColor: 'emerald', page: 'py_home', desc: '执行 Python 爬虫脚本与静态依赖检查' },
];

function unwrapSingleTabSidebar(pageDef) {
  const root = pageDef && pageDef.root;
  if (!root || root.type !== 'SidebarShell') return pageDef;
  const sections = (root.props && Array.isArray(root.props.sections)) ? root.props.sections : [];
  const totalItems = sections.reduce((sum, sec) => sum + ((sec && Array.isArray(sec.items)) ? sec.items.length : 0), 0);
  if (totalItems > 1) return pageDef;
  const children = Array.isArray(root.children) ? root.children : [];
  if (children.length !== 1) return pageDef;
  return { ...pageDef, root: children[0] };
}

function optimizeCorePages(pages) {
  const titleOverrides = {
    nd_res_home: '网盘中心',
    tvbox_home: 'TVBox 与直播',
    catvod_home: 'CatVod 猫源',
    env_home: '运行环境检测',
    py_home: 'Python 爬虫',
  };
  for (const [pgKey, pgDef] of Object.entries(pages)) {
    if (pgKey === 'home') continue;
    pages[pgKey] = unwrapSingleTabSidebar(pgDef);
    if (titleOverrides[pgKey]) pages[pgKey].title = titleOverrides[pgKey];
  }

  // 网盘中心直接读取 nd_acc_* 同源账号状态，避免跨角色多余绕跳
  if (pages.nd_res_home && Array.isArray(pages.nd_res_home.onLoad)) {
    pages.nd_res_home.onLoad = pages.nd_res_home.onLoad.map((act) => {
      if (act && act.type === 'fetchPipeline' && act.pipeline === 'nd_res_listAccounts') {
        return { ...act, pipeline: 'nd_acc_listAccounts' };
      }
      if (act && act.type === 'fetchPipeline' && act.pipeline === 'nd_res_getAccountStatuses') {
        return { ...act, pipeline: 'nd_acc_getAccountStatuses' };
      }
      return act;
    });
  }

  // 环境检测「重新检测全部环境」改为并行探测，消除移动端逐项串行卡顿
  const parallelizeRefresh = (node) => {
    if (Array.isArray(node)) { node.forEach(parallelizeRefresh); return; }
    if (!node || typeof node !== 'object') return;
    if (node.id === 'env_row_refresh' && Array.isArray(node.onClick)) {
      const fetches = node.onClick.filter((a) => a && a.type === 'fetchPipeline');
      const others = node.onClick.filter((a) => !a || a.type !== 'fetchPipeline');
      if (fetches.length > 1) {
        node.onClick = [{ type: 'parallel', actions: fetches }, ...others];
      }
    }
    Object.values(node).forEach(parallelizeRefresh);
  };
  if (pages.env_home) parallelizeRefresh(pages.env_home.root);

  // TVBox 移除与「源管理」重复的「源诊断与书签」页签与入口，并仅在 Android 端启动局域网服务
  if (pages.tvbox_home) {
    const tvRoot = pages.tvbox_home.root;
    if (tvRoot && tvRoot.props && Array.isArray(tvRoot.props.sections)) {
      for (const sec of tvRoot.props.sections) {
        if (sec && Array.isArray(sec.items)) {
          sec.items = sec.items.filter((it) => it && it.value !== 'sources');
        }
      }
    }
    const stripSourcesView = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node.children)) {
        node.children = node.children.filter(
          (c) => c && c.id !== 'tv_row_probe_view' && c.id !== 'tv_view_sources' && !(c.props && c.props.viewKey === 'sources'),
        );
        node.children.forEach(stripSourcesView);
      }
    };
    stripSourcesView(tvRoot);
    if (Array.isArray(pages.tvbox_home.onLoad)) {
      const dropPipes = new Set(['tvbox_probeSources', 'tvbox_loadRepoBookmarks']);
      pages.tvbox_home.onLoad = pages.tvbox_home.onLoad
        .filter((a) => !a || !dropPipes.has(a.pipeline))
        .map((a) => (a && a.type === 'parallel' && Array.isArray(a.actions)
          ? { ...a, actions: a.actions.filter((sub) => !sub || !dropPipes.has(sub.pipeline)) }
          : a));
      const startIdx = pages.tvbox_home.onLoad.findIndex((a) => a && a.pipeline === 'tvbox_startLanRpcServer');
      if (startIdx >= 0) {
        pages.tvbox_home.onLoad = pages.tvbox_home.onLoad.filter(
          (a, i) => !(i > startIdx && a && a.pipeline === 'tvbox_checkLanRpc'),
        );
        pages.tvbox_home.onLoad[startIdx] = {
          ...pages.tvbox_home.onLoad[startIdx],
          when: { value: '${state.lanStatus.isAndroid}', eq: true },
        };
      }
    }
  }
}

function buildHomePage() {
  return {
    title: '核心运行底座',
    state: {},
    onLoad: [],
    root: {
      id: 'core_runtime_root',
      type: 'Page',
      props: { title: '核心运行底座', subtitle: '统一管理网盘、TVBox 与直播、猫源、环境检测及 Python 爬虫能力' },
      children: [
        {
          id: 'core_runtime_section',
          type: 'Section',
          props: { title: '功能模块' },
          children: [
            {
              id: 'core_runtime_modules',
              type: 'ListGroup',
              children: HOME_MODULES.map((mod) => ({
                id: `core_nav_${mod.key}_entry`,
                type: 'ListRow',
                props: {
                  icon: mod.icon,
                  iconColor: mod.iconColor,
                  title: mod.title,
                  subtitle: mod.desc,
                  showChevron: true,
                },
                onClick: [
                  { type: 'navigate', page: mod.page },
                ],
              })),
            },
          ],
        },
      ],
    },
  };
}

function buildOnboardingGuide() {
  return {
    version: 1,
    title: '核心运行底座快速开始',
    summary: '一次安装即可获得网盘账号与解析、TVBox 与直播、猫源、运行环境检测和 Python 爬虫能力。',
    steps: [
      {
        title: '检查运行环境',
        description: '按需探测本机 Python、Node.js、Java 与磁力解析能力。',
        checklist: ['仅在需要对应片源引擎时按需安装'],
        actionId: 'probe-runtime',
      },
      {
        title: '配置路径与镜像',
        description: '如设备已安装运行时，可在设置中填写自定义路径。',
        actionId: 'open-runtime-settings',
      },
      {
        title: '导入账号或订阅',
        description: '进入网盘、TVBox 或猫源模块，按需登录账号或导入外部订阅。',
        checklist: ['登录凭据与订阅仅保存在本机'],
      },
      {
        title: '开始使用',
        description: '完成所需模块准备后，即可在各宿主小程序中直接调用。',
        actionId: 'open-capability',
      },
    ],
  };
}

function buildCoreRuntime() {
  const loaded = SOURCES.map((src) => ({
    src,
    pkg: JSON.parse(fs.readFileSync(path.join(TOOL_DIR, src.id, 'rule.json'), 'utf8')),
  }));

  const rolesSet = new Set();
  const functions = {};
  const pipelines = {};
  const exportsPipelines = {};
  const pages = { home: buildHomePage() };
  const providers = [];
  const resourceImporters = [];
  const pipeOwners = new Map();

  for (const { pkg, src } of loaded) {
    for (const pName of Object.keys(pkg.pipelines || {})) {
      if (!pipeOwners.has(pName)) pipeOwners.set(pName, []);
      pipeOwners.get(pName).push(src.id);
    }
  }

  for (const { src, pkg } of loaded) {
    for (const role of pkg.roles || []) rolesSet.add(role);

    for (const [fnName, fnDef] of Object.entries(pkg.functions || {})) {
      if (functions[fnName]) {
        throw new Error(`发现函数重名冲突: ${fnName} (${src.id})`);
      }
      functions[fnName] = cloneJson(fnDef);
    }

    const pageSet = new Set(Object.keys(pkg.pages || {}));
    const pipeSet = new Set(Object.keys(pkg.pipelines || {}));
    const origExports = (pkg.exports && pkg.exports.pipelines) || {};

    for (const [pName, pSteps] of Object.entries(pkg.pipelines || {})) {
      const prefixed = `${src.prefix}${pName}`;
      pipelines[prefixed] = rewriteAst(pSteps, src, pageSet, pipeSet, true);
      if (origExports[pName]) {
        exportsPipelines[prefixed] = cloneJson(origExports[pName]);
      }

      const owners = pipeOwners.get(pName) || [];
      const isWinner = owners.length === 1 || COLLISION_WINNERS[pName] === src.id;
      if (isWinner) {
        pipelines[pName] = cloneJson(pipelines[prefixed]);
        if (origExports[pName]) {
          exportsPipelines[pName] = cloneJson(origExports[pName]);
        }
      }
    }

    for (const [pgName, pgDef] of Object.entries(pkg.pages || {})) {
      pages[`${src.prefix}${pgName}`] = rewriteAst(pgDef, src, pageSet, pipeSet, false);
    }

    const contrib = pkg.contributes || {};
    for (const prov of contrib.providers || []) {
      const nextProv = cloneJson(prov);
      if (typeof nextProv.pipeline === 'string' && pipeSet.has(nextProv.pipeline)) {
        nextProv.pipeline = `${src.prefix}${nextProv.pipeline}`;
      }
      providers.push(nextProv);
    }
    for (const imp of contrib.resourceImporters || []) {
      const nextImp = cloneJson(imp);
      if (typeof nextImp.pipeline === 'string' && pipeSet.has(nextImp.pipeline)) {
        nextImp.pipeline = `${src.prefix}${nextImp.pipeline}`;
      }
      resourceImporters.push(nextImp);
    }
  }

  optimizeCorePages(pages);

  const replaces = {};
  for (const src of SOURCES) {
    replaces[src.id] = {
      pipelinePrefix: src.prefix,
      pagePrefix: src.prefix,
    };
  }

  const tvboxPkg = loaded.find((x) => x.src.id === 'toolkit-tvbox-live-hub').pkg;
  const coreRule = {
    kind: 'DeepApp',
    schemaVersion: '1.0',
    engine: 'deep-dsl-v1',
    capabilityBase: true,
    replaces,
    app: {
      id: CORE_ID,
      name: '核心运行底座',
      version: 1,
      entryPage: 'home',
      capabilityBase: true,
      hiddenInLauncher: true,
      description: '统一收敛网盘服务与解析、TVBox 与直播、CatVod 猫源、运行环境检测及 Python 爬虫能力底座。',
      author: 'DeepCloud Community',
      onboardingGuide: buildOnboardingGuide(),
    },
    styleRecipe: cloneJson(tvboxPkg.styleRecipe || {}),
    roles: [...rolesSet],
    contributes: {
      providers,
      resourceImporters,
    },
    exports: {
      pipelines: exportsPipelines,
    },
    functions,
    pipelines,
    pages,
  };

  const today = new Date().toISOString().split('T')[0];
  const coreMeta = {
    id: CORE_ID,
    name: '核心运行底座',
    title: '核心运行底座',
    category: 'capability',
    engine: 'deep-dsl-v1',
    version: 1,
    author: 'DeepCloud Community',
    description: '统一收敛网盘服务与解析、TVBox 与直播、CatVod 猫源、运行环境检测及 Python 爬虫能力，一包管理全栈运行时。',
    tags: ['能力底座', '核心运行底座', '网盘', 'TVBox', 'CatVod', '环境检测', 'Python', 'DeepDSL'],
    updatedAt: today,
    recommendTier: 'core',
    sortOrder: 20,
    capabilityBase: true,
    replaces: SOURCES.map((s) => s.id),
    removeReplaced: true,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'rule.json'), JSON.stringify(coreRule, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, 'meta.json'), JSON.stringify(coreMeta, null, 2) + '\n', 'utf8');

  console.log(
    `✔ [BuildCoreRuntime] 已生成 ${CORE_ID}: pages=${Object.keys(pages).length}, pipelines=${Object.keys(pipelines).length}, functions=${Object.keys(functions).length}, providers=${providers.length}, importers=${resourceImporters.length}`,
  );
}

buildCoreRuntime();
