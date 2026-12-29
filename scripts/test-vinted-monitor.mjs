import assert from 'node:assert/strict';
import fs from 'node:fs';

const workflow = JSON.parse(fs.readFileSync(new URL('../workflows/vinted-new-listing-alerts/workflow.json', import.meta.url)));
const code = (name) => workflow.nodes.find((entry) => entry.name === name)?.parameters?.jsCode;
const runCode = (source, input, lookup = () => { throw new Error('Unexpected node lookup'); }, json = {}) => new Function('$input', '$', '$json', source)(input, lookup, json);

for (const entry of workflow.nodes.filter((node) => node.type === 'n8n-nodes-base.code')) {
  assert.doesNotThrow(() => new Function('$input', '$', '$json', entry.parameters.jsCode), `${entry.name} must compile`);
}

const configured = runCode(code('Validate Search Settings'), {
  first: () => ({ json: {
    searchText: 'cycling jersey', audience: 'Women', domain: 'www.vinted.fr',
    minimumPrice: 0, maximumPrice: 50, allowedBrands: 'Rápha',
    allowedSizes: 'M', allowedColors: 'blue, navy', brandIds: '10, 20',
    catalogIds: '1904', maxResults: 10
  } })
})[0].json;

assert.equal(configured.actorSearchText, 'cycling jersey women');
assert.equal(configured.actorInputs.length, 1);
assert.deepEqual(configured.actorInputs[0].brandIds, [10, 20]);
assert.deepEqual(configured.actorInputs[0].catalogIds, [1904]);
assert.deepEqual(configured.allowedBrands, ['rapha']);
assert.deepEqual(configured.allowedColors, ['blue', 'navy']);
assert.equal('sendFirstRunAlerts' in configured, false);
const brandNameConfig = runCode(code('Validate Search Settings'), {
  first: () => ({ json: {
    searchText: 'cycling jersey', audience: 'Women', domain: 'www.vinted.pt',
    minimumPrice: 0, maximumPrice: 200, allowedBrands: 'MAAP, Pas Normal Studios, PNS',
    allowedSizes: 'S, XS', allowedColors: '', brandIds: '', catalogIds: '',
    maxResults: 10
  } })
})[0].json;
assert.equal(brandNameConfig.actorInputs.length, 3);
assert.equal(brandNameConfig.itemsPerSearch, 4);
assert.deepEqual(brandNameConfig.actorInputs.map((input) => input.searchText), [
  'maap cycling jersey women',
  'pas normal studios cycling jersey women',
  'pns cycling jersey women'
]);
assert.deepEqual(brandNameConfig.actorInputs.map((input) => input.maxItems), [4, 4, 4]);
const expandedSearches = runCode(code('Build Brand Search Queries'), { first: () => ({ json: {} }) }, (name) => {
  assert.equal(name, 'Validate Search Settings');
  return { first: () => ({ json: brandNameConfig }) };
});
assert.equal(expandedSearches.length, 3);
assert.equal(expandedSearches[0].json.searchCount, 3);
const mensConfig = runCode(code('Validate Search Settings'), {
  first: () => ({ json: { searchText: 'women cycling jersey', audience: 'Men', domain: 'www.vinted.fr', minimumPrice: 0, maximumPrice: 50, maxResults: 10 } })
})[0].json;
assert.equal(mensConfig.actorSearchText, 'women cycling jersey men');
assert.throws(() => runCode(code('Validate Search Settings'), {
  first: () => ({ json: { searchText: 'jersey', audience: 'Adults', domain: 'www.vinted.fr', minimumPrice: 0, maximumPrice: 50, maxResults: 10 } })
}), /Audience must be/);

const fixture = JSON.parse(fs.readFileSync(new URL('../workflows/vinted-new-listing-alerts/fixtures/input.json', import.meta.url)));
const normalizeLookup = (name) => {
  if (name === 'Validate Search Settings') return { first: () => ({ json: configured }) };
  throw new Error(`Unexpected node lookup: ${name}`);
};
const matches = runCode(code('Normalize and Filter Listings'), {
  all: () => fixture.items.map((json) => ({ json }))
}, normalizeLookup);
assert.equal(matches.length, 1);
assert.equal(matches[0].json.listingId, '100000001');
assert.equal(matches[0].json.size, 'M / 38 / 10');
assert.deepEqual(matches[0].json.matchedColors, ['blue']);

const unavailableViewsListing = { ...fixture.items[0], viewCount: 0, favoriteCount: 51 };
const unavailableViews = runCode(code('Normalize and Filter Listings'), {
  all: () => [{ json: unavailableViewsListing }]
}, normalizeLookup);
assert.equal(unavailableViews[0].json.viewCount, null);
assert.equal(unavailableViews[0].json.favoriteCount, 51);

const relaxedColorConfig = { ...configured, allowedColors: ['purple'] };
const relaxedColorMatches = runCode(code('Normalize and Filter Listings'), {
  all: () => [{ json: fixture.items[0] }]
}, (name) => name === 'Validate Search Settings'
  ? { first: () => ({ json: relaxedColorConfig }) }
  : (() => { throw new Error(`Unexpected node lookup: ${name}`); })());
assert.equal(relaxedColorMatches.length, 1);

const noMatchConfig = { ...configured, allowedBrands: ['maap'] };
const noMatches = runCode(code('Normalize and Filter Listings'), {
  all: () => fixture.items.map((json) => ({ json }))
}, (name) => name === 'Validate Search Settings'
  ? { first: () => ({ json: noMatchConfig }) }
  : (() => { throw new Error(`Unexpected node lookup: ${name}`); })());
assert.equal(noMatches.length, 1);
assert.equal(noMatches[0].json.noMatches, true);
assert.equal(noMatches[0].json.blockedAt, 'brand');
assert.equal(noMatches[0].json.returnedCount, 2);
assert.ok(noMatches[0].json.returnedBrands.includes('Rapha'));
assert.match(noMatches[0].json.suggestion, /blocking filter/);

for (const size of ['38', '10', 'M / 38 / 10']) {
  const normalizedSize = size.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const sizeConfig = { ...configured, allowedSizes: [normalizedSize] };
  const result = runCode(code('Normalize and Filter Listings'), {
    all: () => [{ json: fixture.items[0] }]
  }, (name) => name === 'Validate Search Settings'
    ? { first: () => ({ json: sizeConfig }) }
    : (() => { throw new Error(`Unexpected node lookup: ${name}`); })());
  assert.equal(result.length, 1, `${size} must match the combined Vinted size`);
}

const alert = runCode(code('Format Telegram Messages'), {
  first: () => ({ json: {} })
}, (name) => {
  if (name === 'Validate Search Settings') return { first: () => ({ json: configured }) };
  throw new Error(`Unexpected node lookup: ${name}`);
}, { listings: unavailableViews.map((item) => item.json) });
assert.equal(alert.length, 1);
assert.match(alert[0].json.telegramMessage, /Search:<\/b> cycling jersey/);
assert.match(alert[0].json.telegramMessage, /Audience:<\/b> Women/);
assert.match(alert[0].json.telegramMessage, /Color:<\/b> blue/);
assert.match(alert[0].json.telegramMessage, /Size:<\/b> M \/ 38 \/ 10/);
assert.match(alert[0].json.telegramMessage, /51 favorites/);
assert.doesNotMatch(alert[0].json.telegramMessage, /0 views/);

const alertBatch = runCode(code('Build Telegram Alert Batch'), {
  all: () => unavailableViews
});
assert.deepEqual(alertBatch[0].json.listings, unavailableViews.map((item) => item.json));

const sixListings = Array.from({ length: 6 }, (_, index) => ({
  ...unavailableViews[0].json,
  itemKey: `fixture-${index}`
}));
const alerts = runCode(code('Format Telegram Messages'), {}, normalizeLookup, { listings: sixListings });
assert.deepEqual(alerts.map(({ json }) => json.itemKeys), [
  sixListings.slice(0, 5).map(({ itemKey }) => itemKey), ['fixture-5']
]);
const firstDelivery = runCode(code('Prepare Delivery Records'), {}, (name) => {
  assert.equal(name, 'Send One Alert at a Time');
  return { itemMatching: () => alerts[0] };
});
assert.deepEqual(firstDelivery.map(({ json }) => json.itemKey), alerts[0].json.itemKeys);
assert.equal(workflow.connections['Send One Alert at a Time'].main[1][0].node, 'Send New Listings to Telegram');
assert.equal(workflow.connections['Record Delivered Listings'].main[0][0].node, 'Send One Alert at a Time');
assert.equal(workflow.nodes.find(({ name }) => name === 'Record Delivered Listings').parameters.operation, 'upsert');

for (const removedNode of ['Ensure Vinted Monitor State', 'Load Monitor State', 'First Run Baseline?', 'Prepare Baseline Ledger', 'Store Baseline Listings', 'Mark Monitor Initialized']) {
  assert.equal(workflow.nodes.some((node) => node.name === removedNode), false, `${removedNode} must be removed`);
}

console.log('Vinted monitor passed immediate first-run alert, audience, marketplace ID, brand, combined-size, and color-label tests.');
