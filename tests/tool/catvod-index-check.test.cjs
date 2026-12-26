'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '../..');

function loadPkg(appId) {
  return JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'rules', 'tool', appId, 'rule.json'), 'utf8'));
}

function makeAssertFn(pkg) {
  const code = pkg.functions.assertCatVodIndex.code;
  return new Function('params', 'input', code);
}

function findReadIndexStep(pkg, pipelineName) {
  const pipe = pkg.pipelines[pipelineName];
  const steps = Array.isArray(pipe) ? pipe : pipe.steps;
  return steps.find(
    (s) => s.op === 'hostQuery' && s.target === 'sandboxFile' && s.action === 'readText' && s.fileName === 'index.js',
  );
}

function sampleHeadTail(text, maxChars) {
  if (text.length <= maxChars) return text;
  const half = Math.floor(maxChars / 2);
  return `${text.slice(0, half)}\n${text.slice(text.length - (maxChars - half))}`;
}

for (const [appId, pipeName] of [
  ['toolkit-catvod-host', 'importSubscription'],
  ['toolkit-core-runtime', 'catvod_importSubscription'],
]) {
  const rulePath = path.join(ROOT_DIR, 'rules', 'tool', appId, 'rule.json');
  if (appId === 'toolkit-core-runtime' && !fs.existsSync(rulePath)) continue;
  test(`${appId}: assertCatVodIndex 与 maxChars 兼容混淆大文件导出`, () => {
    const pkg = loadPkg(appId);
    const readStep = findReadIndexStep(pkg, pipeName);
    assert.ok(readStep, `${appId}.${pipeName} 必须读取 index.js`);
    assert.ok(
      readStep.maxChars >= 65536,
      `${appId}.${pipeName} 的 maxChars 至少应为 65536，当前为 ${readStep.maxChars}`,
    );

    const assertFn = makeAssertFn(pkg);

    // 1. 标准写法
    assert.equal(assertFn({ text: 'export async function start(cfg) {}', dirPath: '/tmp/a' }).ok, true);
    assert.equal(assertFn({ text: 'exports.start = async () => {}', dirPath: '/tmp/a' }).ok, true);
    assert.equal(assertFn({ text: 'global.catServerFactory = () => {}', dirPath: '/tmp/a' }).ok, true);
    assert.equal(assertFn({ text: "module['exports'] = { foo: 1 }", dirPath: '/tmp/a' }).ok, true);

    // 2. 混淆 CommonJS 导出（无 start( 调用出现在末尾窗口）
    const obfuscatedTailOnly =
      "module[_0xb91e4c(0x38b)]={'start':start,'stop':stop,'PAN_LIST':PAN_LIST};";
    assert.equal(assertFn({ text: obfuscatedTailOnly, dirPath: '/tmp/b' }).ok, true);

    // 3. 模拟 5MB 大文件，async function start( 距末尾 4112 字符的临界回归场景
    const head = "'use strict';const _0x1=1;".padEnd(20000, 'a');
    const middle = 'x'.repeat(200000);
    const tail =
      'async function start(_0x5c){return 1;}' +
      'y'.repeat(4074 - obfuscatedTailOnly.length) +
      obfuscatedTailOnly;
    const sampled = sampleHeadTail(head + middle + tail, readStep.maxChars);
    assert.equal(assertFn({ text: sampled, dirPath: '/tmp/c' }).ok, true);

    // 4. 仍须拦截空内容、HTML 错误页与无关脚本
    assert.throws(() => assertFn({ text: '   ', dirPath: '/tmp/d' }), /未读取到 index\.js/);
    assert.throws(() => assertFn({ text: '<!doctype html><html>503</html>', dirPath: '/tmp/d' }), /HTML 网页/);
    assert.throws(() => assertFn({ text: 'const x = 1; console.log(x);', dirPath: '/tmp/d' }), /不包含标准 CatVod 导出结构/);
  });
}
