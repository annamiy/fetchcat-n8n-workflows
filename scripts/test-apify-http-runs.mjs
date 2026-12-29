import assert from 'node:assert/strict';
import { readJson, workflowPath, workflowSlugs } from './lib.mjs';

let affected = 0;
for (const slug of workflowSlugs()) {
  const { nodes, connections } = readJson(workflowPath(slug));
  const starts = nodes.filter(({ parameters }) => parameters.method === 'POST'
    && parameters.url?.startsWith('https://api.apify.com/v2/acts/') && parameters.url.endsWith('/runs'));
  affected += starts.length > 0;
  for (const start of starts) {
    const next = (node, branch = 0) => {
      const edges = connections[node.name].main[branch];
      assert.equal(edges.length, 1, slug);
      return nodes.find(({ name }) => name === edges[0].node);
    };
    const queries = Object.fromEntries(start.parameters.queryParameters.parameters.map(({ name, value }) => [name, value]));
    assert.equal(queries.waitForFinish, '60');
    assert.equal(queries.timeout, '300');
    assert.ok(!start.retryOnFail, `${slug}: must never retry a paid POST`);

    const batch = slug === 'vinted-new-listing-alerts' ? next(start) : null;
    const check = batch ? next(batch, 1) : next(start);
    const branch = next(check);
    const poll = next(branch, 1);
    const dataset = batch ? next(batch) : next(branch);
    if (batch) {
      assert.equal(next(branch), batch);
      assert.equal(dataset.alwaysOutputData, true);
    }
    assert.equal(next(poll), check);
    assert.equal(poll.parameters.method, 'GET');
    assert.match(poll.parameters.url, /actor-runs.*data\.id/);
    assert.equal(poll.retryOnFail, true);
    assert.equal(poll.maxTries, 3);
    assert.equal(dataset.parameters.method, 'GET');
    assert.match(dataset.parameters.url, /defaultDatasetId/);
    assert.equal(dataset.retryOnFail, true);
    assert.equal(branch.parameters.conditions.conditions[0].rightValue, 'SUCCEEDED');

    const evaluate = new Function('$input', check.parameters.jsCode);
    const recent = new Date(Date.now() - 15000).toISOString();
    const expired = new Date(Date.now() - 301000).toISOString();
    function checkStatus(status, fields = {}) {
      const item = { json: { data: { id: 'publicRun123', defaultDatasetId: 'data456', status, startedAt: recent, ...fields } } };
      return evaluate({ first: () => item, all: () => [item] });
    }
    assert.equal(checkStatus('RUNNING')[0].json.data.status, 'RUNNING');
    assert.equal(checkStatus('READY')[0].json.data.status, 'READY');
    assert.equal(checkStatus('SUCCEEDED')[0].json.data.defaultDatasetId, 'data456');
    assert.equal(checkStatus('SUCCEEDED', { statusMessage: 'No matching RSS trends were found.' })[0].json.data.status, 'SUCCEEDED');
    for (const statusMessage of [
      'Run time budget reached while saving GB rows; saved rows are kept.',
      'Stopped at your $0.01 maximum cost per run before the first place.',
      'Stopped at your max cost limit after 3 results',
      'Stopped before your run timeout after 3 results'
    ]) {
      assert.throws(() => checkStatus('SUCCEEDED', { statusMessage }), /time or cost limit/);
    }
    for (const status of ['FAILED', 'TIMED-OUT', 'ABORTED', 'unknown']) {
      assert.throws(() => checkStatus(status), new RegExp(status));
    }
    assert.throws(() => checkStatus('SUCCEEDED', { defaultDatasetId: null }), /dataset ID/);
    assert.throws(() => checkStatus('RUNNING', { startedAt: expired }), /five minutes/);
  }
}
assert.equal(affected, 16);
console.log(`Run completion checks passed for ${affected} workflows.`);
