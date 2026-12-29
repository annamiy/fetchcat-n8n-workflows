import assert from 'node:assert/strict';
import { readJson, workflowPath } from './lib.mjs';

const slugs = [
  'google-maps-lead-enrichment', 'tiktok-viral-content-opportunities', 'youtube-trending-content-ideas',
  'meta-ads-competitor-monitor', 'amazon-price-stock-monitor', 'google-reviews-response-drafts',
  'zillow-listing-price-monitor', 'google-trends-opportunity-monitor', 'mobile-app-review-monitor',
  'product-hunt-launch-monitor'
];

for (const slug of slugs) {
  const workflow = readJson(workflowPath(slug));
  const metadata = readJson(workflowPath(slug, 'metadata.json'));
  const serialized = JSON.stringify(workflow);
  assert.equal(workflow.active, false, `${slug} must be inactive`);
  assert(workflow.nodes.some((node) => node.type === 'n8n-nodes-base.manualTrigger'), `${slug} needs a manual trigger`);
  assert(workflow.nodes.some((node) => node.type === 'n8n-nodes-base.scheduleTrigger'), `${slug} needs a schedule`);
  assert(workflow.nodes.some((node) => node.type === 'n8n-nodes-base.dataTable' && node.parameters?.operation === 'rowNotExists'), `${slug} needs delivery-state filtering`);
  assert(workflow.nodes.some((node) => node.type === 'n8n-nodes-base.dataTable' && node.parameters?.operation === 'insert'), `${slug} needs post-delivery state commit`);
  assert(serialized.includes(metadata.actorId), `${slug} must call its Actor`);
  assert(!serialized.includes('"credentials"'), `${slug} must not contain credentials`);
  const aiNodes = workflow.nodes.filter((node) => node.type === '@n8n/n8n-nodes-langchain.openAi');
  assert.equal(aiNodes.length, metadata.integrations.includes('OpenAI') ? 1 : 0, `${slug} AI batching mismatch`);
  for (const codeNode of workflow.nodes.filter((node) => node.type === 'n8n-nodes-base.code')) {
    assert.doesNotThrow(() => new Function(codeNode.parameters.jsCode), `${slug}: ${codeNode.name} must contain valid JavaScript`);
  }
}

const amazon = JSON.stringify(readJson(workflowPath('amazon-price-stock-monitor')));
assert(amazon.includes('productTitle'), 'Amazon must use the human-readable product title');
assert(amazon.includes('buyBoxSoldBy'), 'Amazon must support the actual seller field');

const zillow = JSON.stringify(readJson(workflowPath('zillow-listing-price-monitor')));
assert(zillow.includes('unformattedPrice'), 'Zillow must use its numeric price field');
assert(zillow.includes('homeStatus'), 'Zillow must use its actual listing status field');

const appReviews = JSON.stringify(readJson(workflowPath('mobile-app-review-monitor')));
assert(appReviews.includes('perStoreLimit'), 'App review Actors must share the total item allowance');
assert(appReviews.includes('authorName') && appReviews.includes('reviewerName'), 'App reviews must support both store author fields');
assert(appReviews.includes('Priority'), 'Review AI scores must be labelled as priority');

console.log(`Demand workflow tests passed for ${slugs.length} templates.`);

function evalCode(slug, name, rows, dependencies = {}) {
  const workflow = readJson(workflowPath(slug));
  const source = workflow.nodes.find((node) => node.name === name).parameters.jsCode;
  const items = (input) => ({ first: () => ({ json: input[0] }), all: () => input.map((json) => ({ json })) });
  return new Function('$input', '$', source)(items(rows), (dependency) => items(dependencies[dependency]));
}

const settingsNode = 'Validate Settings and Build Actor Input';
const trendSlug = 'google-trends-opportunity-monitor';
const normalize = 'Normalize Public Results';
const [trendSettings] = evalCode(trendSlug, settingsNode, [{ countries: 'gb,US,gb', niche: 'cycling' }]);
assert.deepEqual(trendSettings.json.actorInput, { mode: 'trending_now', geo: 'GB', geos: ['US'], hl: 'en', maxItems: 10 });
assert.throws(() => evalCode(trendSlug, settingsNode, [{ countries: 'US-NY', niche: 'cycling' }]), /country codes/);
const trend = { query: 'Track cycling', geo: 'GB', searchVolumeLabel: '1K+', sourceUrl: 'https://trends.google.com/trending/rss?geo=GB' };
const [firstTrend] = evalCode(trendSlug, normalize, [{ ...trend, scrapedAt: '2026-12-27T09:00:00Z' }]);
const [secondTrend] = evalCode(trendSlug, normalize, [{ ...trend, scrapedAt: '2026-12-28T09:00:00Z' }]);
assert.equal(firstTrend.json.itemKey, secondTrend.json.itemKey);
assert.equal(secondTrend.json.url, trend.sourceUrl);

const launchSlug = 'product-hunt-launch-monitor';
const [launchSettings] = evalCode(launchSlug, settingsNode, [{ topics: 'productivity', maxItems: 3 }]);
assert.equal(launchSettings.json.actorInput.includeLaunchDetails, true);
assert.equal(launchSettings.json.actorInput.includeBuiltWith, false);
const [launch] = evalCode(launchSlug, normalize, [{ productUrl: 'https://www.producthunt.com/products/example', title: 'Published product', votesCount: 48, commentsCount: 0 }]);
assert.equal(launch.json.metric, '48 votes | 0 comments');

const [batch] = evalCode(trendSlug, 'Build One Bounded Batch', [firstTrend.json, secondTrend.json], { [settingsNode]: [trendSettings.json] });
assert.deepEqual(batch.json.itemKeys, [firstTrend.json.itemKey]);
assert.deepEqual(evalCode(trendSlug, 'Build One Bounded Batch', []), []);
assert.deepEqual(evalCode(trendSlug, normalize, []), []);

const appSlug = 'mobile-app-review-monitor';
const [appSettings] = evalCode(appSlug, settingsNode, [{ appUrlsOrIds: 'id284882215', maxItems: 4 }]);
assert.equal(appSettings.json.actorInput.sortBy, 'mostrecent');
const appleReviews = [{ reviewId: 'test-apple', content: 'Example review' }];
const googleReviews = [{ reviewId: 'test-google', reviewText: 'Example review' }];
assert.equal(evalCode(appSlug, normalize, [{}], { 'Download Actor Results': appleReviews })[0].json.itemKey, 'test-apple');
assert.equal(evalCode(appSlug, normalize, googleReviews, { 'Download Actor Results': [{}] })[0].json.itemKey, 'test-google');
assert.deepEqual(evalCode(appSlug, normalize, [{}], { 'Download Actor Results': [{}] }), []);

const mapsSlug = 'google-maps-lead-enrichment';
const place = { title: 'Example shop', googleMapsUrl: 'https://maps.google.com/?cid=123' };
const unlinked = { 'Keep Unseen Places for Enrichment': [place] };
const [enrichment] = evalCode(mapsSlug, 'Build Secondary Actor Input', [place], unlinked);
assert.deepEqual(enrichment.json.actorInput.domains, []);
assert.equal(evalCode(mapsSlug, normalize, [enrichment.json], unlinked)[0].json.status, 'No website');

const telegram = readJson(workflowPath('amazon-price-stock-monitor')).nodes.find((node) => node.type.endsWith('.telegram'));
const render = new Function('$json', 'return (' + telegram.parameters.text.slice(3, -2) + ');');
assert.equal(render({ notification: 'A & B < 10 > 3' }), 'A &amp; B &lt; 10 &gt; 3');
assert.equal(render({ notification: 'a'.repeat(5000) }).length, 3900);
console.log('Schema drift, duplicate states, empty results and Telegram escaping tests passed.');

const linkedSlug = 'linkedin-job-match-digest';
const linkedinConfig = { keywords: 'workflow automation', candidateProfile: 'An experienced workflow engineer.' };
const linkedinRows = [
  { itemKey: '100002003' }, { itemKey: '100002003' }, { itemKey: '100002004' }, { itemKey: 'bad ID' }
];
const linkedinDependencies = { '1. Set Your Job Search': [linkedinConfig] };
const [linkedInput] = evalCode(linkedSlug, 'Build Actor Input', linkedinRows, linkedinDependencies);
assert.deepEqual(linkedInput.json.actorInput.excludeJobIds, ['100002003', '100002004']);
assert.deepEqual(evalCode(linkedSlug, 'Build Actor Input', [{}], linkedinDependencies)[0].json.actorInput.excludeJobIds, []);

const duplicateJob = { jobId: '100002003', title: 'Workflow Engineer', jobUrl: 'https://www.linkedin.com/jobs/view/100002003' };
const newJob = { ...duplicateJob, jobId: '100002006', jobUrl: 'https://www.linkedin.com/jobs/view/100002006' };
const uniqueJobs = evalCode(linkedSlug, 'Normalize and Cap Jobs', Array(10).fill(duplicateJob).concat(newJob));
assert.deepEqual(uniqueJobs.map(({ json }) => json.jobId), [duplicateJob.jobId, newJob.jobId]);
const screenedJobKeys = evalCode(linkedSlug, 'Prepare Delivery Ledger', [{}], {
  'Validate Job Batch': [{ allKeys: [duplicateJob.jobId], qualifiedJobs: [] }]
});
assert.equal(screenedJobKeys[0].json.destination, 'screened-without-match');
const linkedin = readJson(workflowPath(linkedSlug));
assert.equal(linkedin.connections['Has Qualified Jobs'].main[1][0].node, 'Prepare Delivery Ledger');
assert.equal(linkedin.nodes.find(({ name }) => name === 'Commit Delivered Jobs').parameters.operation, 'upsert');

const deliveredPlace = { title: 'Old shop', googleMapsUrl: 'https://maps.google.com/?cid=456', website: 'https://old-shop.example' };
const newPlace = { title: 'New shop', googleMapsUrl: 'https://maps.google.com/?cid=789', website: 'https://new-shop.example' };
const places = [place, deliveredPlace, newPlace, newPlace];
const candidates = evalCode(mapsSlug, 'Prepare Unique Place Keys', places).map(({ json }) => json);
const delivered = new Set([deliveredPlace.googleMapsUrl]);
const unseen = candidates.filter((row) => !delivered.has(row.itemKey));
assert.equal(candidates.length, 3);
assert.deepEqual(unseen.map(({ itemKey }) => itemKey), [place.googleMapsUrl, newPlace.googleMapsUrl]);
assert.deepEqual(evalCode(mapsSlug, 'Build Secondary Actor Input', unseen)[0].json.actorInput.domains, [newPlace.website]);

const contact = {
  domain: 'new-shop.example',
  emails: [{ normalizedEmail: 'info@example.invalid' }, { email: 'info@example.invalid' }],
  phones: [{ phoneE164: '+12025550100' }, { phoneRaw: '202-555-0101' }]
};
const [result] = evalCode(mapsSlug, normalize, [contact], { 'Keep Unseen Places for Enrichment': [newPlace] });
assert.equal(result.json.summary, 'info@example.invalid | +12025550100, 202-555-0101 | https://new-shop.example');
console.log('Replay preserved two unseen places, skipped one already delivered website, and recovered real-shaped contact fields.');
