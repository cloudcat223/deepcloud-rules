'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '../..');
const CORE_ID = 'toolkit-core-runtime';
const REPLACED_IDS = [
  'toolkit-netdisk-accounts',
  'toolkit-netdisk-resolver',
  'toolkit-tvbox-live-hub',
  'toolkit-catvod-host',
  'toolkit-env-detector',
  'toolkit-python-spider',
];

test('核心运行底座合并 6 个旧底座并收紧 capability 索引', () => {
  const capIndex = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'indexes', 'capability.json'), 'utf8'));
  const capIds = new Set((capIndex.rules || []).map((r) => r.id));

  assert.ok(capIds.has(`tool:${CORE_ID}`), 'capability.json 必须包含 tool:toolkit-core-runtime');
  const coreEntry = (capIndex.rules || []).find((r) => r.id === `tool:${CORE_ID}`);
  assert.deepEqual(coreEntry.replaces, REPLACED_IDS, 'capability.json 应透传 replaces 清单');
  assert.equal(coreEntry.removeReplaced, true, 'capability.json 应透传 removeReplaced 标记');
  for (const oldId of REPLACED_IDS) {
    assert.ok(!capIds.has(`tool:${oldId}`), `capability.json 不应再暴露已收敛旧底座: ${oldId}`);
    const meta = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'rules', 'tool', oldId, 'meta.json'), 'utf8'));
    assert.equal(meta.deprecated, true);
    assert.equal(meta.replacedBy, CORE_ID);
    assert.equal(meta.hiddenInIndex, true);
  }
  assert.equal(capIndex.total, 11, `收敛后 capability 总数应为 11，当前为 ${capIndex.total}`);
});

test('核心运行底座无损保留页面、跨模块导航与碰撞消解后的 pipeline', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'rules', 'tool', CORE_ID, 'rule.json'), 'utf8'));

  assert.equal(pkg.app.id, CORE_ID);
  assert.equal(pkg.app.entryPage, 'home');
  assert.equal(pkg.capabilityBase, true, 'rule.json 顶层必须声明 capabilityBase: true 以支持离线直接导入自动识别');
  assert.equal(pkg.app.capabilityBase, true, 'rule.json app.capabilityBase 必须为 true');
  assert.equal(pkg.app.hiddenInLauncher, true, 'rule.json app.hiddenInLauncher 必须为 true');
  assert.ok(pkg.replaces && typeof pkg.replaces === 'object', 'rule.json 必须声明顶层 replaces 映射以支持纯 DSL 驱动替代');
  for (const oldId of REPLACED_IDS) {
    assert.ok(pkg.replaces[oldId]?.pipelinePrefix, `replaces 缺少 ${oldId}.pipelinePrefix`);
    assert.ok(pkg.replaces[oldId]?.pagePrefix, `replaces 缺少 ${oldId}.pagePrefix`);
  }
  for (const pg of ['home', 'nd_acc_home', 'nd_acc_accountDetail', 'nd_res_home', 'nd_res_detail', 'tvbox_home', 'tvbox_detail', 'catvod_home', 'env_home', 'env_detail', 'env_magnet', 'env_trackers', 'py_home']) {
    assert.ok(pkg.pages[pg], `缺少页面 ${pg}`);
  }

  for (const role of ['stream-resolver', 'searchable-source', 'catalog-provider', 'system-utility']) {
    assert.ok(pkg.roles.includes(role), `缺少角色 ${role}`);
  }

  for (const pipe of [
    'nd_acc_listAccounts',
    'nd_res_resolveSharePlay',
    'tvbox_importSubscription',
    'catvod_importSubscription',
    'env_probeAll',
    'env_uninstall',
    'py_pythonSearch',
    'listAccounts',
    'resolveSharePlay',
    'importSubscription',
    'probeAll',
  ]) {
    assert.ok(pkg.pipelines[pipe] && (Array.isArray(pkg.pipelines[pipe]) || Array.isArray(pkg.pipelines[pipe].steps)), `缺少 pipeline ${pipe}`);
  }

  // 首页功能模块将网盘账号与挂载解析收敛为单一「网盘中心」入口（5 项不重复且带语义色）
  const homeRows = pkg.pages.home.root.children[0].children[0].children;
  assert.equal(homeRows.length, 5, '首页功能模块应收敛为 5 个不重复入口');
  assert.equal(homeRows[0].props.title, '网盘中心');
  assert.equal(homeRows[0].onClick[0].page, 'nd_res_home');
  for (const row of homeRows) {
    assert.ok(row.props.iconColor, `模块 ${row.props.title} 应声明差异化 iconColor`);
  }

  // 单项子模块不应再嵌套多余 SidebarShell 壳
  for (const pg of ['nd_res_home', 'catvod_home', 'env_home', 'py_home']) {
    assert.notEqual(pkg.pages[pg].root.type, 'SidebarShell', `${pg} 不应残留单选项嵌套 SidebarShell`);
  }

  // TVBox 不应再包含与「源管理」重复的「源诊断与书签」页签
  const tvSections = pkg.pages.tvbox_home.root.props.sections[0].items.map((i) => i.value);
  assert.deepEqual(tvSections, ['home', 'lan'], 'tvbox_home 仅保留接入概览与 LAN 协同');

  // 内部跳环境检测应使用单栈 navigate，禁止再开第二个 DeepAppHostPage
  assert.ok(!JSON.stringify(pkg.pages).includes('"target":"toolkitEnvDetector"'), '不应残留 openHost: toolkitEnvDetector');

  // 网盘中心应直接读取同源 nd_acc_* 账号状态
  assert.ok(pkg.pages.nd_res_home.onLoad.some((a) => a.pipeline === 'nd_acc_listAccounts'));

  // 环境检测刷新应采用 parallel 并行执行
  const envStr = JSON.stringify(pkg.pages.env_home.root);
  assert.ok(envStr.includes('"type":"parallel"'), 'env_home 刷新应使用 parallel 并行探测');

  // 网盘解析页到账号详情的跨底座跳转应已重写为内部页面
  const ndResJson = JSON.stringify(pkg.pages.nd_res_home);
  assert.ok(ndResJson.includes('"nd_acc_accountDetail"'), 'nd_res_home 应内部跳转至 nd_acc_accountDetail');
  assert.ok(!ndResJson.includes('"toolkit-netdisk-accounts"'), 'nd_res_home 不应残留旧 app 跳转引用');

  // 导出与贡献 provider 必须全部绑定存在的 pipeline
  for (const prov of pkg.contributes.providers || []) {
    assert.ok(pkg.pipelines[prov.pipeline], `provider ${prov.id} 指向不存在的 pipeline: ${prov.pipeline}`);
  }
  for (const imp of pkg.contributes.resourceImporters || []) {
    if (imp.pipeline) {
      assert.ok(pkg.pipelines[imp.pipeline], `importer ${imp.id} 指向不存在的 pipeline: ${imp.pipeline}`);
    }
  }
  for (const expName of Object.keys(pkg.exports?.pipelines || {})) {
    assert.ok(pkg.pipelines[expName], `export ${expName} 不存在于 pipelines`);
  }
});
