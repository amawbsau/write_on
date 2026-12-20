'use strict';

// Azure OpenAI as a provider (issue #23, W15): the writer's own resource. The page checks the
// endpoint before anything is sent, in the same forms the server's relay accepts, and builds the
// chat and deployments URLs itself. Every key here is an obvious dummy.
var test = require('node:test');
var assert = require('node:assert/strict');
var Azure = require('../src/azure-openai.js');

var GOOD = { endpoint: 'https://my-resource.openai.azure.com', apiVersion: '2024-10-21' };

test('an endpoint is accepted only as https://<name>.openai.azure.com or .cognitiveservices.azure.com', function () {
  assert.equal(Azure.endpoint('https://my-resource.openai.azure.com'), 'https://my-resource.openai.azure.com');
  assert.equal(Azure.endpoint('  https://My-Resource.OpenAI.Azure.com/  '), 'https://my-resource.openai.azure.com', 'spaces, a trailing slash and capitals are forgiven');
  assert.equal(Azure.endpoint('https://team-2.cognitiveservices.azure.com'), 'https://team-2.cognitiveservices.azure.com');
  [
    'http://my-resource.openai.azure.com', 'https://evil.example', 'https://my-resource.openai.azure.com.evil.example',
    'https://user@my-resource.openai.azure.com', 'https://u:p@my-resource.openai.azure.com', 'https://my-resource.openai.azure.com:8443',
    'https://my-resource.openai.azure.com/openai', 'https://my-resource.openai.azure.com?x=1', 'https://my-resource.openai.azure.com#x',
    'https://a.b.openai.azure.com', 'https://x.openai.azure.com', 'https://-bad.openai.azure.com', 'https://my_res.openai.azure.com',
    'https://' + 'a'.repeat(64) + '.openai.azure.com', 'my-resource.openai.azure.com', 'https://my-resource.azure.com', '', null, undefined, 42
  ].forEach(function (bad) { assert.equal(Azure.endpoint(bad), null, String(bad)); });
});

test('the API version defaults to a current one; a typed one must be a date, perhaps -preview', function () {
  assert.equal(Azure.apiVersion(''), Azure.DEFAULT_API_VERSION);
  assert.equal(Azure.apiVersion(undefined), Azure.DEFAULT_API_VERSION);
  assert.match(Azure.DEFAULT_API_VERSION, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(Azure.apiVersion(' 2025-01-01-preview '), '2025-01-01-preview');
  ['latest', '2024-10-21&x=1', '2024-1-21', '2024-10-21-beta'].forEach(function (bad) { assert.equal(Azure.apiVersion(bad), null, bad); });
});

test('a deployment is a name that can\'t change the path', function () {
  assert.equal(Azure.deployment(' writer-gpt '), 'writer-gpt');
  assert.equal(Azure.deployment('gpt-4o.mini_2'), 'gpt-4o.mini_2');
  ['', '../x', 'a/b', 'a b', 'x?y', 'x'.repeat(65), null].forEach(function (bad) { assert.equal(Azure.deployment(bad), null, String(bad)); });
});

test('the problem with a setup, in words for Settings, or none', function () {
  assert.equal(Azure.problem(GOOD, 'writer'), '');
  assert.match(Azure.problem({ endpoint: '' }, 'writer'), /endpoint.*openai\.azure\.com/);
  assert.match(Azure.problem({ endpoint: 'https://evil.example' }, 'writer'), /endpoint/);
  assert.match(Azure.problem({ endpoint: GOOD.endpoint, apiVersion: 'latest' }, 'writer'), /API version/);
  assert.match(Azure.problem(GOOD, ''), /deployment/i);
  assert.equal(Azure.problem(GOOD, '', true), '', 'listing deployments needs none');
  assert.match(Azure.problem(null, 'writer'), /endpoint/);
});

test('a chat call goes to the deployment\'s chat path with the api-version, and the key in api-key', function () {
  assert.equal(Azure.chatUrl(GOOD, 'writer'), 'https://my-resource.openai.azure.com/openai/deployments/writer/chat/completions?api-version=2024-10-21');
  assert.equal(Azure.modelsUrl({ endpoint: GOOD.endpoint }), 'https://my-resource.openai.azure.com/openai/deployments?api-version=' + Azure.DEFAULT_API_VERSION);
  assert.deepEqual(Azure.headers('DUMMY-KEY'), { 'api-key': 'DUMMY-KEY' });
  assert.throws(function () { Azure.chatUrl({ endpoint: 'https://evil.example' }, 'writer'); }, /endpoint/);
  assert.throws(function () { Azure.chatUrl(GOOD, '../x'); }, /deployment/i);
  assert.throws(function () { Azure.modelsUrl({ endpoint: '' }); }, /endpoint/);
});

test('the deployments listed are the resource\'s, by name with their model', function () {
  var json = { data: [{ id: 'writer', model: 'gpt-4o' }, { id: 'plain' }, { model: 'no-id' }, null] };
  assert.deepEqual(Azure.deployments(json), [{ id: 'writer', label: 'writer (gpt-4o)' }, { id: 'plain', label: 'plain' }]);
  assert.deepEqual(Azure.deployments({}), []);
  assert.deepEqual(Azure.deployments(null), []);
});

test('a URL the page built is read back as the relay\'s request; anything else isn\'t Azure\'s', function () {
  assert.deepEqual(Azure.route(Azure.chatUrl(GOOD, 'writer')), { call: 'generate', model: 'writer', endpoint: GOOD.endpoint, apiVersion: '2024-10-21' });
  assert.deepEqual(Azure.route(Azure.modelsUrl(GOOD)), { call: 'models', endpoint: GOOD.endpoint, apiVersion: '2024-10-21' });
  [
    'https://evil.example/openai/deployments?api-version=2024-10-21',
    'https://my-resource.openai.azure.com/openai/models?api-version=2024-10-21',
    'https://my-resource.openai.azure.com/openai/deployments',
    'https://my-resource.openai.azure.com/openai/deployments?api-version=2024-10-21&x=1',
    'https://u@my-resource.openai.azure.com/openai/deployments?api-version=2024-10-21',
    'https://my-resource.openai.azure.com/openai/deployments/a/b/chat/completions?api-version=2024-10-21',
    'https://api.openai.com/v1/models', '', null
  ].forEach(function (url) { assert.equal(Azure.route(url), null, String(url)); });
});

// The provider in src/ai-providers.js: OpenAI's request and reply, at the writer's resource.
var AiProviders = require('../src/ai-providers.js');

var CFG = { provider: 'azure', apiKey: 'DUMMY-AZURE-KEY', model: 'writer', azure: GOOD };

function fake(replies) {
  var sent = [];
  var transport = async function (url, options) {
    sent.push({ url: url, options: options });
    return replies.shift() || { ok: true, status: 200, text: '{}' };
  };
  return { sent: sent, transport: transport };
}

test('the provider adapters: an Azure call is OpenAI\'s chat request at the deployment, with the key in api-key, never Bearer', function () {
  var spec = AiProviders.buildProviderHttpCall(CFG, 'SYSTEM', 'USER');
  var openai = AiProviders.buildProviderHttpCall({ provider: 'openai', apiKey: 'k', model: 'writer' }, 'SYSTEM', 'USER');
  assert.equal(spec.url, 'https://my-resource.openai.azure.com/openai/deployments/writer/chat/completions?api-version=2024-10-21');
  assert.deepEqual(spec.options.headers, { 'content-type': 'application/json', 'api-key': 'DUMMY-AZURE-KEY' });
  assert.equal(spec.options.method, 'POST');
  assert.deepEqual(JSON.parse(spec.options.body), JSON.parse(openai.options.body), 'the same body as OpenAI\'s');
  assert.equal(spec.resolvedModel, 'writer');
  var reply = { choices: [{ message: { content: 'Better.' }, finish_reason: 'length' }] };
  assert.equal(spec.extractText(reply), 'Better.');
  assert.equal(spec.cutOff(reply), true);
});

test('the provider adapters: with no endpoint or deployment, or one that isn\'t Azure\'s, nothing is sent and Settings is named', async function () {
  var f = fake([]);
  await assert.rejects(AiProviders.requestAiText(Object.assign({}, CFG, { azure: { endpoint: 'https://evil.example' } }), 'S', 'U', f.transport), /endpoint/);
  await assert.rejects(AiProviders.requestAiText(Object.assign({}, CFG, { model: '' }), 'S', 'U', f.transport), /deployment/i);
  await assert.rejects(AiProviders.requestAiText(Object.assign({}, CFG, { azure: undefined }), 'S', 'U', f.transport), /endpoint/);
  assert.deepEqual(f.sent, []);
  assert.equal(await AiProviders.requestAiText(Object.assign({}, CFG, { apiKey: '' }), 'S', 'U', f.transport), '', 'no key, no call');
});

test('the provider adapters: a call through a fake gives back the deployment\'s text; a missing deployment isn\'t swapped for another', async function () {
  var f = fake([{ ok: true, status: 200, text: JSON.stringify({ choices: [{ message: { content: 'Plainer.' } }] }) }]);
  assert.equal(await AiProviders.requestAiText(CFG, 'S', 'U', f.transport), 'Plainer.');
  var missing = fake([{ ok: false, status: 404, text: '{"error":{"code":"DeploymentNotFound"}}' }]);
  await assert.rejects(AiProviders.requestAiText(CFG, 'S', 'U', missing.transport), /404/);
  assert.equal(missing.sent.length, 1, 'no deployments listed, no other deployment tried');
});

test('the provider adapters: Load models lists the resource\'s deployments', async function () {
  var f = fake([{ ok: true, status: 200, text: JSON.stringify({ data: [{ id: 'writer', model: 'gpt-4o' }] }) }]);
  var list = await AiProviders.fetchProviderModels(CFG, f.transport);
  assert.deepEqual(list, [{ id: 'writer', label: 'writer (gpt-4o)' }]);
  assert.equal(f.sent[0].url, 'https://my-resource.openai.azure.com/openai/deployments?api-version=2024-10-21');
  assert.deepEqual(f.sent[0].options, { method: 'GET', headers: { 'api-key': 'DUMMY-AZURE-KEY' } });
  var refused = fake([{ ok: false, status: 404, text: 'Resource not found' }]);
  await assert.rejects(AiProviders.fetchProviderModels(CFG, refused.transport), /type your deployment/i);
  await assert.rejects(AiProviders.fetchProviderModels(Object.assign({}, CFG, { azure: {} }), refused.transport), /endpoint/);
  assert.equal(refused.sent.length, 1);
});
