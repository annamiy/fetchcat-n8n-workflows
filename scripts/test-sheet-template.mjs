import assert from 'node:assert/strict';
import { readJson, workflowPath } from './lib.mjs';
import { buildToolWorkflow } from './sheet-template.mjs';

const slug = 'youtube-niche-breakout-finder';
const spec = readJson(workflowPath(slug, 'assets/sheet-template.json'));
const folder = 'test_public_folder';
const tool = buildToolWorkflow(spec, 'test', slug, folder);
const run = (name, data, refs = {}, workflow = tool) => {
  const node = workflow.nodes.find((n) => n.name === name);
  assert.ok(node?.parameters.jsCode, `missing validation step ${name}`);
  const result = new Function('$input', '$', node.parameters.jsCode)({ first: () => ({ json: data }) }, (key) => ({ first: () => ({ json: refs[key] }) }));
  return result[0].json;
};
const folderInfo = { id: folder, mimeType: 'application/vnd.google-apps.folder', trashed: false, ownedByMe: true };
assert.deepEqual(run('Folder Id', folderInfo), { folderId: folder });
for (const change of [{ id: 'other' }, { mimeType: 'file' }, { trashed: true }, { ownedByMe: false }]) {
  assert.throws(() => run('Folder Id', { ...folderInfo, ...change }), /folder/);
}
const file = { id: 'test_sheet', parents: [folder], name: spec.title, appProperties: { fetchcatTemplate: slug } };
const check = (response) => run('Verify Match', response);
assert.deepEqual(check({ files: [] }), { files: [] });
assert.deepEqual(check({ files: [file] }), { files: [file] });
for (const bad of [
  {}, { files: [file, file] }, { files: [], nextPageToken: 'more' }, { files: [], incompleteSearch: true },
  { files: [{ ...file, parents: ['elsewhere'] }] }, { files: [{ ...file, name: 'other' }] },
  { files: [{ ...file, appProperties: {} }] }, { files: [{ ...file, appProperties: { fetchcatTemplate: 'other' } }] },
]) assert.throws(() => check(bad), /sheet/i);
const legacy = buildToolWorkflow(spec, 'test', slug, folder, file.id);
const existing = { ...file, appProperties: {} };
assert.equal(run('Verify Match', { files: [existing] }, {}, legacy).files[0].id, file.id);
assert.throws(() => run('Verify Match', { files: [] }, {}, legacy), /sheet/i);
assert.throws(() => run('Verify Match', { files: [{ ...file, id: 'wrong' }] }, {}, legacy), /sheet/i);
const refs = { 'Sheet Id': { spreadsheetId: file.id } };
assert.equal(run('Verify Placement', file, refs).id, file.id);
for (const change of [{ id: 'wrong' }, { parents: ['wrong'] }, { appProperties: {} }]) {
  assert.throws(() => run('Verify Placement', { ...file, ...change }, refs), /sheet/i);
}
const next = (from) => tool.connections[from].main[0].map((e) => e.node);
assert.deepEqual(next('Find Sheet'), ['Verify Match']);
assert.deepEqual(next('Verify Match'), ['Sheet Exists?']);
assert.deepEqual(next('Ensure In Folder'), ['Verify Placement']);
assert.deepEqual(next('Verify Placement'), ['Read Sheet Layout']);
assert.deepEqual(next('Apply House Style'), ['Share Anyone Viewer']);
assert.deepEqual(next('Share Anyone Viewer'), ['Result']);
assert.equal(tool.active, false);
const patch = tool.nodes.find((n) => n.name === 'Ensure In Folder').parameters;
assert.deepEqual(JSON.parse(patch.jsonBody), { appProperties: { fetchcatTemplate: slug } });
const target = (created) => new Function('$json', '$', 'return ' + patch.url.slice(3, -2))(
  { id: file.id, parents: ['old'] }, () => ({ first: () => ({ json: { created, folderId: folder } }) }),
);
assert.match(target(true), /addParents=test_public_folder&removeParents=old/);
assert.doesNotMatch(target(false), /addParents|removeParents/);
assert.ok(run('Build House Style', { sheets: [] }).requests.length);
const result = run('Result', {}, {
  ...refs, 'Folder Id': { folderId: folder }, 'Ensure In Folder': file,
  'Apply House Style': { replies: [] }, 'Share Anyone Viewer': { type: 'anyone', role: 'reader' },
});
assert.ok(result.shared && result.styled && result.inFolder);
console.log('sheet-template safety tests passed');
