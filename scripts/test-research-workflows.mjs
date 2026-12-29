import assert from 'node:assert/strict';
import { readJson, workflowPath } from './lib.mjs';

const slugs = ['builtin-remote-compensation-shortlist', 'aliexpress-shipping-cost-comparison', 'instagram-post-format-comparison'];
const [jobs, offers, posts] = slugs.map((slug) => {
  const workflow = readJson(workflowPath(slug));
  const fixture = readJson(workflowPath(slug, 'fixtures/input.json'));
  const expected = Object.fromEntries(readJson(workflowPath(slug, 'fixtures/expected-output.json')).assertions.map(({ field, value }) => [field, value]));
  const settings = workflow.nodes.find((node) => /^1\. /.test(node.name));
  const defaults = Object.fromEntries(settings.parameters.assignments.assignments.map(({ name, value }) => [name, value]));
  const validate = workflow.nodes.find((node) => node.name === 'Validate research settings');
  const analysis = workflow.nodes.find((node) => node.type === 'n8n-nodes-base.code' && node !== validate);
  const inputCode = new Function('$input', validate.parameters.jsCode);
  const reportCode = new Function('$input', '$', analysis.parameters.jsCode);
  const input = (rows) => ({ first: () => ({ json: rows[0] }), all: () => rows.map((json) => ({ json })) });
  const actorInput = (patch = {}) => inputCode(input([{ ...defaults, ...patch }]))[0].json;
  const report = (rows = fixture.items) => reportCode(input(rows), (name) => {
    assert.equal(name, validate.name);
    return input([actorInput()]);
  }).map(({ json }) => json);
  const actor = workflow.nodes.find((node) => node.type === '@apify/n8n-nodes-apify.apify');
  assert.equal(actor.parameters.operation, 'Run actor and get dataset');
  assert.equal(actor.parameters.maxTotalChargeUsd, '={{ $json.maxCostUsd }}');
  assert.equal(actor.alwaysOutputData, true);
  assert.throws(() => actorInput({ maxItems: 0 }), /result limit/);
  assert.throws(() => actorInput({ maxItems: 11 }), /result limit/);
  assert.throws(() => actorInput({ maxCostUsd: 0 }), /cost cap/);
  assert.equal(workflow.active, false);
  return { actorInput, fixture, expected, report };
});

const jobReport = jobs.report();
assert.equal(jobReport.length, jobs.expected.rows);
assert.equal(jobReport[0].Role, jobs.expected.title);
assert.equal(jobReport[0]['Minimum annual USD'], jobs.expected.minimum);
assert.match(jobs.report([{}])[0].Status, /No qualifying listings/);
assert.throws(() => jobs.actorInput({ minimumSalary: -500 }), /salary floor/);
assert.equal(jobs.actorInput().actorInput.remotePreference, 'remote');

const [priceReport] = offers.report();
assert.equal(priceReport.comparableOffers, offers.expected.comparableOffers);
assert.equal(priceReport.unknownOffers, offers.expected.unknownOffers);
const totals = offers.expected.totals.map((total) => priceReport.digest.indexOf(total));
assert.ok(totals[0] >= 0 && totals[1] > totals[0]);
assert.doesNotMatch(priceReport.digest, /Shipping unknown/);
assert.match(priceReport.digest, /AliExpress comparison/);
assert.match(offers.report([{}])[0].digest, /No offers had comparable USD prices/);
assert.match(offers.report(offers.fixture.items.slice(0, 1))[0].digest, /Cable &lt;3/);
assert.throws(() => offers.actorInput({ shipToCountry: 'United States' }), /two-letter/);

const [{ report: markdown }] = posts.report();
for (const row of posts.expected.formatRows) assert.ok(markdown.includes(row), row);
assert.match(posts.report([{}])[0].report, /No usable unpinned posts/);
assert.match(posts.report([{ username: 'creators', isError: true }])[0].report, /comparison withheld/);
assert.throws(() => posts.report([{ isError: true }]), /without a recognized profile/);
assert.throws(() => posts.actorInput({ handles: '@creators, CREATORS' }), /two different/);
assert.equal(posts.actorInput().actorInput.maxPostsPerProfile, 5);

if (process.argv.includes('--preview-data')) {
  console.log(JSON.stringify({ jobReport, priceReport, markdown }));
} else {
  console.log('Three research templates passed saved-shape, empty, duplicate, error and spend-cap checks.');
}
