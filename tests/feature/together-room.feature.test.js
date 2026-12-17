'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const RULE_DIR = path.resolve(__dirname, '../../rules/tool/together-room');
const rule = JSON.parse(fs.readFileSync(path.join(RULE_DIR, 'rule.json'), 'utf8'));
const meta = JSON.parse(fs.readFileSync(path.join(RULE_DIR, 'meta.json'), 'utf8'));

function findNode(root, id) {
  if (!root || typeof root !== 'object') return null;
  if (root.id === id) return root;
  for (const value of Object.values(root)) {
    for (const child of Array.isArray(value) ? value : [value]) {
      const found = findNode(child, id);
      if (found) return found;
    }
  }
  return null;
}

test('一起听看 DSL 只保留一个按当前媒体创建固定房的入口', () => {
  const mediaEntries = rule.contributes.slots.filter((slot) => slot.id === 'together_media_entry');
  assert.equal(mediaEntries.length, 1);
  assert.equal(mediaEntries[0].label, '一起听看');
  assert.equal(rule.contributes.slots.some((slot) => slot.id === 'together_listen_entry'), false);

  const create = findNode(rule.pages.sidebar_room.root, 'tr_create_together_btn');
  assert.equal(create.props.label, '发起一起听看');
  assert.equal(create.onClick[0].pipeline, 'ensureDefault');
  assert.equal(rule.pipelines.createPersistentAudioRoom, undefined);
  assert.equal(rule.pipelines.createPersistentVideoRoom, undefined);
});

test('房间列表标题行含口令入口，控播和 SyncPlay 节点集中在设置页', () => {
  const title = findNode(rule.pages.sidebar_room.root, 'tr_shares_title');
  assert.equal(title.type, 'Row');
  assert.equal(title.children[0].props.text, '房间列表');
  assert.equal(title.children[1].props.label, '口令加房');

  const settings = rule.pages.together_settings;
  assert.ok(findNode(settings.root, 'ts_control_mode_row'));
  assert.ok(findNode(settings.root, 'ts_relay_endpoint_row'));
  assert.equal(findNode(rule.pages.sidebar_room.root, 'tr_control_mode_btn'), null);
  assert.equal(findNode(rule.pages.quick_invite_modal.root, 'qi_ctrl_toggle_btn'), null);

  const gear = findNode(rule.pages.sidebar_room.root, 'tr_relay_cfg_btn');
  assert.deepEqual(gear.onClick, [{ type: 'navigate', page: 'together_settings' }]);
  assert.equal(rule.pipelines.setDefaultControlMode.steps[0].controlMode, '${state.pendingControlMode}');
});

test('规则版本同步递增并保留侧栏 DeepApp 契约', () => {
  assert.equal(rule.kind, 'DeepApp');
  assert.equal(rule.app.id, 'together-room');
  assert.equal(rule.app.version, meta.version);
  assert.equal(meta.version, 4);
});
