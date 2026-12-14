'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const { validateDeepPagePackage } = require('@deepcloud/deep-page-dsl');

test('P0 all discovered DeepApps pass complete DSL validation', () => {
  const failures = [];
  for (const category of fs.readdirSync(path.join(root, 'rules'))) {
    const dir = path.join(root, 'rules', category);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const slug of fs.readdirSync(dir)) {
      const file = path.join(dir, slug, 'rule.json');
      if (!fs.existsSync(file)) continue;
      const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (pkg.kind !== 'DeepApp') continue;
      for (const error of validateDeepPagePackage(pkg, { requireExportContracts: category === 'tool' }).errors) failures.push(`${category}/${slug} ${error.path} ${error.code}`);
    }
  }
  assert.deepEqual(failures, []);
});

test('P0 PR head code never receives write permissions or automatic approval', () => {
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/pr-verify.yml'), 'utf8');
  assert.match(workflow, /pull_request:/);
  assert.doesNotMatch(workflow, /pull_request_target|contents:\s*write|pull-requests:\s*write|createReview|pulls\.merge/);
  assert.match(workflow, /persist-credentials:\s*false/);
  assert.match(workflow, /npm ci --ignore-scripts/);
  assert.match(workflow, /npm test/);
});

test('P0 distribution validates before writing index', () => {
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/release-index.yml'), 'utf8');
  assert.ok(workflow.indexOf('npm run validate') < workflow.indexOf('node scripts/build-index.cjs'));
  assert.ok(workflow.indexOf('npm test') < workflow.indexOf('node scripts/build-index.cjs'));
});
