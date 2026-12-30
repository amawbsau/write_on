'use strict';

// The AI provider adapters (src/ai-providers.js; stream #187, core-split step 3): each provider's
// request, how its reply and model list are read, its short model names, the retry when a model is
// gone, and the page's calls. Only active, unghosted prose is sent. Every key here is a dummy.
// tests/transport-golden.test.js proves every request byte for byte against main's.
var test = require('node:test');
var assert = require('node:assert/strict');

var Core = require('../src/core.js');
var OfflineTakes = require('../src/offline-takes.js');
var AiProviders = require('../src/ai-providers.js');
var AiKeys = require('../src/ai-keys.js');

test('Offline ?? suggestions and BYOK AI adapters never transmit overflow or ghosted content', async function () {
  var offline = OfflineTakes.suggestOfflineAlternatives('clear', 'Keep the prose clear.', '');
  assert.equal(offline.source, 'offline');
  assert.equal(offline.alternatives.length, 3);

  var capturedPayloads = [];
  async function mockOkTransport(url, opts) {
    capturedPayloads.push({ url: url, body: opts.body });
    if (url.indexOf('anthropic') !== -1) {
      return { ok: true, status: 200, text: JSON.stringify({ content: [{ text: '["crisp", "direct", "plain"]' }] }) };
    }
    if (url.indexOf('openai') !== -1) {
      return { ok: true, status: 200, text: JSON.stringify({ choices: [{ message: { content: '["crisp", "direct", "plain"]' } }] }) };
    }
    if (url.indexOf('generativelanguage') !== -1) {
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({ candidates: [{ content: { parts: [{ text: '["crisp", "direct", "plain"]' }] } }] })
      };
    }
    return { ok: true, status: 200, text: JSON.stringify({ message: { content: '["crisp", "direct", "plain"]' } }) };
  }

  for (const prov of ['anthropic', 'openai', 'gemini', 'ollama']) {
    var altRes = await AiProviders.requestAiAlternatives(
      {
        provider: prov,
        apiKey: 'test-key',
        targetText: 'clear',
        surroundingText: 'Make it clear.',
        level: 'word'
      },
      mockOkTransport
    );
    assert.equal(altRes.source, prov);
    assert.deepEqual(altRes.alternatives, ['crisp', 'direct', 'plain']);
  }

  // Test Lab AI Trim privacy invariant
  var doc = Core.parseWorkingMarkdown([
    'Visible active sentence to review.',
    '',
    ':::ghost',
    'PRIVATE_GHOST_SECRET',
    ':::',
    '',
    '<!-- overflow -->',
    '',
    'PRIVATE_OVERFLOW_SECRET'
  ].join('\n'));

  capturedPayloads = [];
  await AiProviders.requestAiTrims(
    {
      provider: 'openai',
      apiKey: 'test-key',
      blocks: doc.blocks,
      targetPercent: 20
    },
    async function (url, opts) {
      capturedPayloads.push(opts.body);
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({
          choices: [{ message: { content: '[{"blockId":"' + doc.blocks[0].id + '","phrase":"to review","replacement":"","reason":"tighten"}]' } }]
        })
      };
    }
  );

  assert.equal(capturedPayloads.length, 1);
  assert.ok(capturedPayloads[0].includes('Visible active sentence'));
  assert.ok(!capturedPayloads[0].includes('PRIVATE_GHOST_SECRET'));
  assert.ok(!capturedPayloads[0].includes('PRIVATE_OVERFLOW_SECRET'));
});

test('Model alias resolution, live /v1/models parsing, and 404 auto-recovery', async function () {
  assert.equal(AiProviders.normalizeModelAlias('anthropic', 'opus'), 'claude-opus-4-6');
  assert.equal(AiProviders.normalizeModelAlias('anthropic', 'sonnet'), 'claude-sonnet-4-6');
  assert.equal(AiProviders.normalizeModelAlias('anthropic', 'haiku'), 'claude-haiku-4-5');
  assert.equal(AiProviders.normalizeModelAlias('anthropic', ''), 'claude-sonnet-4-6');
  assert.equal(AiProviders.normalizeModelAlias('anthropic', 'claude-opus-4-20250514'), 'claude-opus-4-20250514');
  assert.equal(AiProviders.normalizeModelAlias('openai', 'mini'), 'gpt-4o-mini');
  assert.equal(AiProviders.normalizeModelAlias('gemini', 'pro'), 'gemini-2.5-pro');
  assert.equal(AiProviders.normalizeModelAlias('ollama', ''), 'llama3.2');

  // Verify fetchProviderModels across all 4 providers
  var anthList = await AiProviders.fetchProviderModels(
    { provider: 'anthropic', apiKey: 'sk-ant-test' },
    async function (url) {
      assert.equal(url, 'https://api.anthropic.com/v1/models');
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({
          data: [
            { id: 'claude-sonnet-4-6', display_name: 'Claude Sonnet 4.6' },
            { id: 'claude-opus-4-8', display_name: 'Claude Opus 4.8' }
          ]
        })
      };
    }
  );
  assert.equal(anthList.length, 2);
  assert.equal(anthList[1].id, 'claude-opus-4-8');

  var oaList = await AiProviders.fetchProviderModels(
    { provider: 'openai', apiKey: 'sk-oa-test' },
    async function () {
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({
          data: [{ id: 'gpt-4o-mini' }, { id: 'whisper-1' }, { id: 'gpt-4.1' }]
        })
      };
    }
  );
  assert.deepEqual(
    oaList.map(function (m) { return m.id; }),
    ['gpt-4.1', 'gpt-4o-mini']
  );

  var gemList = await AiProviders.fetchProviderModels(
    { provider: 'gemini', apiKey: 'gm-test' },
    async function () {
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({
          models: [
            { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'] }
          ]
        })
      };
    }
  );
  assert.equal(gemList.length, 1);
  assert.equal(gemList[0].id, 'gemini-2.5-flash');

  var olList = await AiProviders.fetchProviderModels(
    { provider: 'ollama', baseUrl: 'http://localhost:11434' },
    async function (url) {
      assert.equal(url, 'http://localhost:11434/api/tags');
      return { ok: true, status: 200, text: JSON.stringify({ models: [{ name: 'llama3.2:latest' }] }) };
    }
  );
  assert.equal(olList[0].id, 'llama3.2:latest');

  // Verify 404 Auto-Recovery: 'opus' -> claude-opus-4-6 (404) -> GET /v1/models -> claude-opus-4-8 -> 200
  var trace = [];
  async function recoveryTransport(url, opts) {
    trace.push({ url: url, method: (opts && opts.method) || 'GET', body: opts && opts.body });
    if (url === 'https://api.anthropic.com/v1/models') {
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({
          data: [
            { id: 'claude-sonnet-4-6', display_name: 'Claude Sonnet 4.6' },
            { id: 'claude-opus-4-8', display_name: 'Claude Opus 4.8' }
          ]
        })
      };
    }
    var body = JSON.parse(opts.body);
    if (body.model === 'claude-opus-4-6') {
      return {
        ok: false,
        status: 404,
        text: '{"type":"error","error":{"type":"not_found_error","message":"model: claude-opus-4-6"}}'
      };
    }
    if (body.model === 'claude-opus-4-8') {
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({ content: [{ text: '["lucid", "sharp", "plain"]' }] })
      };
    }
    return { ok: false, status: 400, text: 'Unexpected model ' + body.model };
  }

  var recovered = await AiProviders.requestAiAlternatives(
    {
      provider: 'anthropic',
      apiKey: 'sk-ant-recover-123456',
      model: 'opus',
      targetText: 'clear',
      surroundingText: 'Make it clear.',
      level: 'word'
    },
    recoveryTransport
  );

  assert.equal(recovered.source, 'anthropic');
  assert.equal(recovered.model, 'claude-opus-4-8');
  assert.deepEqual(recovered.alternatives, ['lucid', 'sharp', 'plain']);
  assert.equal(trace.length, 3);
  assert.equal(trace[1].url, 'https://api.anthropic.com/v1/models');

  // Subsequent call uses cached recovered model directly in 1 request
  trace = [];
  var cachedCall = await AiProviders.requestAiAlternatives(
    {
      provider: 'anthropic',
      apiKey: 'sk-ant-recover-123456',
      model: 'opus',
      targetText: 'clear',
      surroundingText: 'Make it clear.',
      level: 'word'
    },
    recoveryTransport
  );
  assert.equal(cachedCall.model, 'claude-opus-4-8');
  assert.equal(trace.length, 1);
});

test('model aliases: every provider keeps an exact model id, and knows its short names', function () {
  assert.equal(AiProviders.normalizeModelAlias('openai', '4o'), 'gpt-4o');
  assert.equal(AiProviders.normalizeModelAlias('openai', 'GPT4o'), 'gpt-4o');
  assert.equal(AiProviders.normalizeModelAlias('openai', 'gpt-4.1'), 'gpt-4.1');
  assert.equal(AiProviders.normalizeModelAlias('gemini', 'gemini-2.0-flash'), 'gemini-2.0-flash');
  assert.equal(AiProviders.normalizeModelAlias('ollama', 'mistral'), 'mistral');
  assert.equal(AiProviders.normalizeModelAlias('none', ' raw '), 'raw');
});

test('requestAiText asks the provider with the given prompts and gives back its text; with no key it sends nothing', async function () {
  var sent = [];
  async function transport(url, opts) {
    sent.push({ url: url, body: JSON.parse(opts.body) });
    return { ok: true, status: 200, text: JSON.stringify({ choices: [{ message: { content: '[{"title":"T"}]' } }] }) };
  }
  var text = await AiProviders.requestAiText({ provider: 'openai', apiKey: 'test-key', model: '' }, 'SYSTEM', 'USER', transport);
  assert.equal(text, '[{"title":"T"}]');
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].body.messages.map(function (m) { return m.content; }), ['SYSTEM', 'USER']);

  sent = [];
  assert.equal(await AiProviders.requestAiText({ provider: 'openai', apiKey: '' }, 'S', 'U', transport), '');
  assert.equal(await AiProviders.requestAiText({ provider: 'none', apiKey: 'k' }, 'S', 'U', transport), '');
  assert.equal(await AiProviders.requestAiText(null, 'S', 'U', transport), '');
  assert.equal(await AiProviders.requestAiText({ provider: 'mystery', apiKey: 'k' }, 'S', 'U', transport), '', 'an unknown provider has no call');
  assert.deepEqual(sent, []);
});

test('an Anthropic call asks for 512 tokens unless the caller asks for more (the reader’s report)', function () {
  var cfg = { provider: 'anthropic', apiKey: 'k', model: 'claude-x' };
  assert.equal(JSON.parse(AiProviders.buildProviderHttpCall(cfg, 's', 'u').options.body).max_tokens, 512);
  var more = Object.assign({ maxTokens: 1500 }, cfg);
  assert.equal(JSON.parse(AiProviders.buildProviderHttpCall(more, 's', 'u').options.body).max_tokens, 1500);
});

// WH12b: a recorded Anthropic Messages reply from a current Claude model. With no `thinking` in the
// request, the model thinks when the task asks for it: a `thinking` block (its text omitted) comes
// before the text block, and the thinking counts against max_tokens. No key is real.
var CLAUDE_THINKING_FIRST = {
  id: 'msg_recorded',
  type: 'message',
  role: 'assistant',
  model: 'claude-opus-5-5',
  content: [
    { type: 'thinking', thinking: '', signature: 'recorded-signature' },
    { type: 'text', text: '{"saying":"Timber outlasts brick.","comments":[]}' }
  ],
  stop_reason: 'end_turn',
  stop_details: null,
  usage: { input_tokens: 120, output_tokens: 640 }
};

function recorded(reply) {
  var sent = [];
  async function transport(url, opts) {
    sent.push({ url: url, body: JSON.parse(opts.body) });
    return { ok: true, status: 200, text: JSON.stringify(reply) };
  }
  return { sent: sent, transport: transport };
}

var CLAUDE = { provider: 'anthropic', apiKey: 'test-key-not-real', model: 'claude-opus-5-5', maxTokens: 8000 };

test('a Claude reply whose first block is thinking is read from its first text block (WH12b)', async function () {
  var r = recorded(CLAUDE_THINKING_FIRST);
  assert.equal(await AiProviders.requestAiText(CLAUDE, 'S', 'U', r.transport), '{"saying":"Timber outlasts brick.","comments":[]}');
  var reply = await AiProviders.requestAiReply(CLAUDE, 'S', 'U', r.transport);
  assert.deepEqual(reply, { text: '{"saying":"Timber outlasts brick.","comments":[]}', cutOff: false });
  var spec = AiProviders.buildProviderHttpCall(CLAUDE, 's', 'u');
  assert.equal(spec.extractText({ content: [{ type: 'redacted_thinking', data: 'x' }, { type: 'text', text: 'B' }, { type: 'text', text: 'C' }] }), 'B');
  assert.equal(spec.extractText({ content: [{ text: 'untyped, as older recordings are' }] }), 'untyped, as older recordings are');
  assert.equal(spec.extractText({ content: [{ type: 'thinking', thinking: 'only thought' }] }), '');
  assert.equal(spec.extractText({ content: 'not a list' }), '');
  assert.equal(spec.extractText(null), '');
});

test('?? alternatives read a thinking-first Claude reply too (WH12b)', async function () {
  var reply = Object.assign({}, CLAUDE_THINKING_FIRST, {
    content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '["lucid","crisp","plain"]' }]
  });
  var r = recorded(reply);
  var res = await AiProviders.requestAiAlternatives({
    provider: 'anthropic', apiKey: 'test-key-not-real', model: 'claude-opus-5-5',
    targetText: 'clear', surroundingText: 'A clear day.', existingOptions: ['clear']
  }, r.transport);
  assert.deepEqual(res.alternatives, ['lucid', 'crisp', 'plain']);
});

test('a reply cut off at its token limit says so, for every provider (WH12b)', async function () {
  var cut = Object.assign({}, CLAUDE_THINKING_FIRST, {
    content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"saying":"Timber out' }],
    stop_reason: 'max_tokens'
  });
  assert.deepEqual(await AiProviders.requestAiReply(CLAUDE, 'S', 'U', recorded(cut).transport), { text: '{"saying":"Timber out', cutOff: true });
  var others = [
    [{ provider: 'openai', apiKey: 'k' }, { choices: [{ message: { content: '{"a' }, finish_reason: 'length' }] }],
    [{ provider: 'gemini', apiKey: 'k', model: 'gemini-x' }, { candidates: [{ content: { parts: [{ text: '{"a' }] }, finishReason: 'MAX_TOKENS' }] }],
    [{ provider: 'ollama', model: 'llama' }, { message: { content: '{"a' }, done_reason: 'length' }]
  ];
  for (var i = 0; i < others.length; i += 1) {
    var got = await AiProviders.requestAiReply(others[i][0], 'S', 'U', recorded(others[i][1]).transport);
    assert.deepEqual(got, { text: '{"a', cutOff: true }, others[i][0].provider);
  }
  var whole = await AiProviders.requestAiReply({ provider: 'openai', apiKey: 'k' }, 'S', 'U',
    recorded({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] }).transport);
  assert.deepEqual(whole, { text: 'ok', cutOff: false });
  assert.deepEqual(await AiProviders.requestAiReply({ provider: 'none' }, 'S', 'U', recorded({}).transport), { text: '', cutOff: false });
});

test('a Gemini reply skips thought parts and reads its first text part (WH12b)', function () {
  var spec = AiProviders.buildProviderHttpCall({ provider: 'gemini', apiKey: 'k', model: 'gemini-x' }, 's', 'u');
  var json = { candidates: [{ content: { parts: [{ thought: true, text: 'thinking aloud' }, { text: 'the answer' }] } }] };
  assert.equal(spec.extractText(json), 'the answer');
  assert.equal(spec.extractText({ candidates: [] }), '');
});

test('through the hosted app’s relay, a thinking-first Claude reply is read the same way (WH12b)', async function () {
  var AiKeys = require('../src/ai-keys.js');
  var posted = [];
  var api = {
    post: async function (path, body) {
      posted.push({ path: path, body: body });
      return { status: 200, json: { ok: true, status: 200, text: JSON.stringify(CLAUDE_THINKING_FIRST) } };
    }
  };
  var params = Object.assign({}, CLAUDE, { apiKey: AiKeys.STORED });
  var reply = await AiProviders.requestAiReply(params, 'S', 'U', AiKeys.transport(api));
  assert.deepEqual(reply, { text: '{"saying":"Timber outlasts brick.","comments":[]}', cutOff: false });
  assert.equal(posted[0].path, '/api/ai/relay');
  assert.equal(posted[0].body.provider, 'anthropic');
  assert.equal(posted[0].body.body.max_tokens, 8000);
  assert.equal(JSON.stringify(posted).indexOf(AiKeys.STORED), -1, 'the stand-in key is never sent');
});

test('Gemini\'s key goes in its header, never in the address, and the hosted relay reads the calls as before', async function () {
  var call = AiProviders.buildProviderHttpCall({ provider: 'gemini', apiKey: 'key-for-a-test', model: 'gemini-2.5-flash' }, 's', 'u');
  assert.equal(call.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
  assert.equal(call.options.headers['x-goog-api-key'], 'key-for-a-test');
  assert.equal(AiKeys.relayRequest(call.url, call.options).call, 'generate');

  var asked;
  await AiProviders.fetchProviderModels({ provider: 'gemini', apiKey: 'key-for-a-test' }, async function (url, options) {
    asked = { url: url, options: options };
    return { ok: true, status: 200, text: '{"models":[]}' };
  });
  assert.equal(asked.url, 'https://generativelanguage.googleapis.com/v1beta/models');
  assert.equal(asked.options.headers['x-goog-api-key'], 'key-for-a-test');
  assert.deepEqual(AiKeys.relayRequest(asked.url, asked.options), { provider: 'gemini', call: 'models' });
});
