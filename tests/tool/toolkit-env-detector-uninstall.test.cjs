'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const RULE_PATH = path.resolve(__dirname, '../../rules/tool/toolkit-env-detector/rule.json');

function collectNodes(value, found = []) {
  if (Array.isArray(value)) {
    value.forEach((entry) => collectNodes(entry, found));
  } else if (value && typeof value === 'object') {
    if (typeof value.id === 'string') found.push(value);
    Object.values(value).forEach((entry) => collectNodes(entry, found));
  }
  return found;
}

function loadRows() {
  const rule = JSON.parse(fs.readFileSync(RULE_PATH, 'utf8'));
  return new Map(collectNodes(rule.pages).map((node) => [node.id, node]));
}

test('环境检测删除入口由 canUninstall 控制并在确认后卸载和重探测', () => {
  const rows = loadRows();
  const expected = [
    ['env_act_uninstall', '${state.probe.canUninstall}', '${route.runtimeId}'],
    ['mag_row_thunder_uninstall', '${state.probe.thunderCanUninstall}', 'thunder'],
    ['mag_row_bt_uninstall', '${state.probe.openBtCanUninstall}', 'magnet'],
  ];

  for (const [id, visibility, runtimeId] of expected) {
    const row = rows.get(id);
    assert.ok(row, `缺少 ${id}`);
    assert.equal(row.visibleWhen, visibility);
    assert.equal(row.onClick.length, 1, `${id} 点击时必须先进入确认框`);

    const [confirm] = row.onClick;
    assert.equal(confirm.type, 'openModal');
    assert.equal(confirm.mode, 'confirm');
    assert.equal(confirm.submitLabel, '确认删除');
    assert.match(confirm.message, /仅|只/);
    assert.match(confirm.message, /系统|外部/);
    assert.equal(confirm.onConfirm[0].pipeline, 'uninstall');
    assert.equal(confirm.onConfirm[0].params.runtimeId, runtimeId);
    assert.equal(confirm.onConfirm[1].pipeline, 'probeRuntime');
    assert.equal(confirm.onConfirm[1].assignTo, 'state.probe');
    assert.equal(confirm.onConfirm[2].type, 'toast');
  }
});
