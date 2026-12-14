'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DataPipelineExecutor, CapabilityPolicy } = require('@deepcloud/deep-page-dsl');
const cases = require('./fixtures/toolkit-cases.json');

for (const [id, pipeline, response] of cases) test(`P0 repository ${id}.${pipeline} contract and host dispatch`, async () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../rules/tool', id, 'rule.json'), 'utf8'));
  let calls = 0;
  const executor = new DataPipelineExecutor({
    capabilityPolicy: new CapabilityPolicy({ prompt: async () => true }),
    hostQueryAdapter: async () => { calls++; return response; },
  });
  const result = await executor.execute(pkg, pipeline, { params: { keyword: 'query', sourceId: 'source' } });
  assert.ok(calls > 0);
  assert.ok(!JSON.stringify(result).includes('sensitive-value'));
  if (!JSON.stringify(response).includes('sensitive-value')) assert.deepEqual(result.data, response);
});
