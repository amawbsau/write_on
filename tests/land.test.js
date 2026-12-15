'use strict';

// The `land` commit status (scripts/land.js, .github/workflows/land.yml, docs/adr/0018): advice to
// the orchestrator that a pull request has been handed on, never a merge gate.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var Land = require('../scripts/land.js');

var HANDOVER = [
  '## Handover',
  '',
  '### Done',
  'Proved merged with main.',
  '',
  '### What a user can now do',
  'Nothing new on the page.',
  '',
  '### Next slice',
  'Q3: something.',
  '',
  '### Open questions',
  'None.'
].join('\n');

function pr(overrides) {
  return Object.assign({
    draft: false,
    labels: [{ name: 'slice:design' }],
    title: 'Q2: prove merged with main',
    body: 'Slice Q2 of the Faster checks stream (#55).\n\n' + HANDOVER + '\n',
    head: { sha: 'f'.repeat(40) }
  }, overrides);
}

test('a draft is pending: its session hands it on by marking it ready', function () {
  var v = Land.verdict(pr({ draft: true }));
  assert.equal(v.state, 'pending');
  assert.match(v.description, /draft/);
});

test('a pull request asking the owner (needs-owner) is pending', function () {
  var v = Land.verdict(pr({ labels: [{ name: 'needs-owner' }] }));
  assert.equal(v.state, 'pending');
  assert.match(v.description, /needs-owner/);
});

test('no handover, or one missing a heading or with an empty part, is a failure naming it', function () {
  assert.match(Land.verdict(pr({ body: 'Stream #55.' })).description, /no "## Handover" section/);
  var missing = Land.verdict(pr({ body: 'Stream #55.\n\n' + HANDOVER.replace('### What a user can now do\n', '') }));
  assert.equal(missing.state, 'failure');
  assert.match(missing.description, /What a user can now do/);
  var empty = Land.verdict(pr({ body: 'Stream #55.\n\n' + HANDOVER.replace('Q3: something.\n', '') }));
  assert.equal(empty.state, 'failure');
  assert.match(empty.description, /"### Next slice" is empty/);
});

test('a heading after the handover section does not count for it', function () {
  var body = 'Stream #55.\n\n## Handover\n\n### Done\nx\n\n## Other\n\n### What a user can now do\nx\n### Next slice\nx\n### Open questions\nx\n';
  assert.equal(Land.verdict(pr({ body: body })).state, 'failure');
});

test('a pull request that names no stream issue is a failure', function () {
  var v = Land.verdict(pr({ title: 'Q2', body: HANDOVER }));
  assert.equal(v.state, 'failure');
  assert.match(v.description, /names no stream issue/);
});

test('a stream is named as "stream #N", "stream (#N)" or "Stream: #N", in the title or the body', function () {
  assert.equal(Land.streamOf('X (stream #55)', ''), 55);
  assert.equal(Land.streamOf('', 'of the Design review stream (#21), narrowed'), 21);
  assert.equal(Land.streamOf('', 'Stream: #23'), 23);
  assert.equal(Land.streamOf('Fix #12', 'closes #12'), null);
});

test('a ready pull request with a full handover and a stream is success, under 140 characters', function () {
  var v = Land.verdict(pr());
  assert.equal(v.state, 'success');
  assert.ok(v.description.length <= 140);
});

test('the status goes on the head commit as context "land", with the run linked', function () {
  var s = Land.status(pr(), 'https://github.com/o/r/actions/runs/1');
  assert.equal(s.sha, 'f'.repeat(40));
  assert.deepEqual(s.body, { state: 'success', context: 'land', description: Land.verdict(pr()).description, target_url: 'https://github.com/o/r/actions/runs/1' });
});

test('main posts the status for the event, and fails the job when GitHub refuses it', async function () {
  var calls = [];
  function fetchOk(url, init) { calls.push({ url: url, init: init }); return Promise.resolve({ ok: true, status: 201, text: function () { return Promise.resolve(''); } }); }
  var env = { GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't', GITHUB_API_URL: 'https://api.github.com' };
  var code = await Land.run({ pull_request: pr() }, env, fetchOk);
  assert.equal(code, 0);
  assert.equal(calls[0].url, 'https://api.github.com/repos/o/r/statuses/' + 'f'.repeat(40));
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer t');
  assert.equal(JSON.parse(calls[0].init.body).context, 'land');
  function fetchNo() { return Promise.resolve({ ok: false, status: 403, text: function () { return Promise.resolve('no'); } }); }
  assert.equal(await Land.run({ pull_request: pr() }, env, fetchNo), 1);
  assert.equal(await Land.run({}, env, fetchOk), 1, 'an event without a pull request');
});

test('land.yml runs the default branch\'s copy of the script with only the permissions it needs', function () {
  var yml = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'land.yml'), 'utf8');
  assert.match(yml, /ref: \$\{\{ github\.event\.repository\.default_branch \}\}/);
  assert.match(yml, /permissions:\n {2}contents: read\n {2}pull-requests: read\n {2}statuses: write\n\n/);
  assert.doesNotMatch(yml, /pull_request_target/, 'no privileged trigger');
  assert.doesNotMatch(yml, /^\s+land:/m, 'the job is not named land: a cancelled run would show as land');
});
