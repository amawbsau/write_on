'use strict';

// Every request the page sends to an AI provider or through publishing's HTTP transport, as main
// sent them before the network edge and the provider adapters left core.js (stream #187,
// core-split step 3). tests/fixtures/transport-golden.json holds what main recorded; the moved
// modules must record exactly the same: each URL, method, header and body, byte for byte, and
// what each call gave back. Keys here are made up for the fixture; none is a real credential.
//
// `api` is { ai, http }: `ai` has the provider calls (executeProviderCall, fetchProviderModels,
// normalizeModelAlias, buildProviderHttpCall, requestAiAlternatives, requestAiTrims,
// requestAiText, requestAiReply, parseJsonArrayFromLlm), `http` is the HTTP transport
// (url, options, customTransport). Run it in a fresh process: the provider adapters remember a
// recovered model, and the scenarios rely on starting with none.

var KEY = 'fixture-key-000000';

var REPLIES = {
  anthropic: { content: [{ type: 'thinking', thinking: 'hm' }, { type: 'text', text: '["crisp", "direct", "plain"]' }], stop_reason: 'end_turn' },
  openai: { choices: [{ message: { content: '["crisp", "direct", "plain"]' }, finish_reason: 'stop' }] },
  azure: { choices: [{ message: { content: '["crisp", "direct", "plain"]' }, finish_reason: 'length' }] },
  gemini: { candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: '["crisp", "direct", "plain"]' }] }, finishReason: 'MAX_TOKENS' }] },
  ollama: { message: { content: '["crisp", "direct", "plain"]' }, done_reason: 'length' }
};

var MODEL_LISTS = {
  anthropic: { data: [{ id: 'claude-opus-4-7', display_name: 'Claude Opus 4.7' }, { id: 'claude-sonnet-4-7' }, { id: 'claude-haiku-4-7', display_name: 'Haiku' }] },
  openai: { data: [{ id: 'gpt-5-mini' }, { id: 'whisper-1' }, { id: 'gpt-4o' }, { id: 'o3' }, { id: 'text-embedding-3' }, { id: 'chatgpt-4o-latest' }, { id: 'gpt-4o-mini-tts' }] },
  gemini: { models: [{ name: 'models/gemini-3-pro', displayName: 'Gemini 3 Pro', supportedGenerationMethods: ['generateContent'] }, { name: 'models/embed', supportedGenerationMethods: ['embedContent'] }, { name: 'models/gemini-3-flash', supportedGenerationMethods: ['generateContent'] }] },
  ollama: { models: [{ name: 'llama3.2' }, { name: 'qwen3' }] },
  azure: { data: [{ id: 'my-gpt', model: 'gpt-4o', status: 'succeeded' }] }
};

var AZURE = { endpoint: 'https://fixture.openai.azure.com', apiVersion: '2024-10-21' };

function providerOf(url) {
  if (url.indexOf('anthropic') !== -1) return 'anthropic';
  if (url.indexOf('openai.azure') !== -1) return 'azure';
  if (url.indexOf('openai') !== -1) return 'openai';
  if (url.indexOf('generativelanguage') !== -1) return 'gemini';
  return 'ollama';
}

function isModelList(url) {
  return /\/models(\?|$)|\/api\/tags$|\/deployments\?/.test(url);
}

/** A fake transport that records each call and answers by provider; `rule` may answer first. */
function recorder(log, rule) {
  return async function (url, options) {
    log.push({ url: url, options: JSON.parse(JSON.stringify(options)) });
    var own = rule ? rule(url, options) : null;
    if (own) return own;
    var prov = providerOf(url);
    var body = isModelList(url) ? MODEL_LISTS[prov] : REPLIES[prov];
    return { ok: true, status: 200, text: JSON.stringify(body) };
  };
}

function plain(result) {
  return result == null ? result : JSON.parse(JSON.stringify(result));
}

async function outcome(fn) {
  try {
    return { value: plain(await fn()) };
  } catch (err) {
    return err.isCorsLikely ? { error: err.message, cors: true } : { error: err.message };
  }
}

async function call(name, args, fn, rule) {
  var log = [];
  var out = await outcome(function () { return fn(recorder(log, rule)); });
  return { name: name, args: args, sent: log, out: out };
}

var ALIASES = [
  ['anthropic', ''], ['anthropic', 'default'], ['anthropic', 'Sonnet'], ['anthropic', 'claude sonnet'], ['anthropic', 'sonnet-4'],
  ['anthropic', 'opus'], ['anthropic', 'claude_opus'], ['anthropic', 'opus-4'], ['anthropic', 'haiku'], ['anthropic', 'claude-haiku'],
  ['anthropic', 'haiku-4'], ['anthropic', ' claude-opus-4-1-20250805 '], ['anthropic', null],
  ['openai', ''], ['openai', 'default'], ['openai', 'mini'], ['openai', '4o-mini'], ['openai', '4o'], ['openai', 'GPT4o'], ['openai', 'gpt-4.1'],
  ['gemini', ''], ['gemini', 'default'], ['gemini', 'flash'], ['gemini', 'PRO'], ['gemini', 'gemini-2.0-flash'],
  ['ollama', ''], ['ollama', 'default'], ['ollama', 'mistral'],
  ['azure', 'my-gpt'], ['azure', ''], ['none', 'x'], [undefined, ' y ']
];

function aliasScenarios(ai) {
  return ALIASES.map(function (pair) {
    return { name: 'alias', args: pair, out: ai.normalizeModelAlias(pair[0], pair[1]) };
  });
}

function params(provider, extra) {
  var p = { provider: provider, apiKey: KEY, model: '' };
  if (provider === 'azure') { p.azure = AZURE; p.model = 'my-gpt'; }
  if (provider === 'ollama') { p.apiKey = ''; p.baseUrl = 'http://localhost:11434/'; }
  return Object.assign(p, extra || {});
}

var PROVIDERS = ['anthropic', 'openai', 'gemini', 'ollama', 'azure'];

async function providerCallScenarios(ai) {
  var out = [];
  for (var i = 0; i < PROVIDERS.length; i += 1) {
    var prov = PROVIDERS[i];
    var p = params(prov, { maxTokens: 900 });
    out.push(await call('execute ' + prov, p, function (t) { return ai.executeProviderCall(p, 'SYSTEM', 'USER "quoted"\nline', t); }));
    out.push(await call('models ' + prov, params(prov), function (t) { return ai.fetchProviderModels(params(prov), t); }));
    out.push({ name: 'build ' + prov, out: plain(ai.buildProviderHttpCall(params(prov), 'S', 'U')) });
  }
  out.push(await call('execute none', {}, function (t) { return ai.executeProviderCall({ provider: 'none' }, 'S', 'U', t); }));
  out.push(await call('execute no params', null, function (t) { return ai.executeProviderCall(null, 'S', 'U', t); }));
  out.push(await call('models none', {}, function (t) { return ai.fetchProviderModels({ provider: 'none' }, t); }));
  out.push(await call('models null cfg', null, function (t) { return ai.fetchProviderModels(null, t); }));
  out.push(await call('models ollama default url', {}, function (t) { return ai.fetchProviderModels({ provider: 'ollama' }, t); }));
  out.push({ name: 'build null', out: plain(ai.buildProviderHttpCall(null, 'S', 'U')) });
  out.push({ name: 'build ollama no base', out: plain(ai.buildProviderHttpCall({ provider: 'ollama', model: 'qwen3' }, 'S', 'U')) });
  out.push({ name: 'build azure bad', out: await outcome(function () { return ai.buildProviderHttpCall({ provider: 'azure', apiKey: KEY, model: '../x', azure: {} }, 'S', 'U'); }) });
  return out;
}

function status(code, text) {
  return function () { return { ok: false, status: code, text: text || '' }; };
}

async function failureScenarios(ai) {
  var out = [];
  var MODELS_FAIL = function (url) { return isModelList(url) ? { ok: false, status: 500, text: 'down' } : null; };
  PROVIDERS.forEach(function (prov) {
    out.push([prov + ' models 401', function (t) { return ai.fetchProviderModels(params(prov), t); }, status(401, 'bad key ' + 'x'.repeat(200))]);
    out.push([prov + ' models no reply', function (t) { return ai.fetchProviderModels(params(prov), t); }, function () { return { ok: false, status: 0 }; }]);
    out.push([prov + ' 500', function (t) { return ai.executeProviderCall(params(prov), 'S', 'U', t); }, status(500, 'boom ' + 'y'.repeat(200))]);
  });
  out.push(['null reply', function (t) { return ai.executeProviderCall(params('openai'), 'S', 'U', t); }, function () { return null; }]);
  out.push(['null reply models', function (t) { return ai.fetchProviderModels(params('openai'), t); }, function () { return null; }]);
  out.push(['openai 404 no text', function (t) { return ai.executeProviderCall(params('openai', { model: 'gpt-9' }), 'S', 'U', t); }, function (url) { return isModelList(url) ? null : { ok: false, status: 404 }; }]);
  // 404 recovery: the live list, then (Claude only) the static fallbacks, else a named error.
  var NOT_FIRST = function (bad) {
    return function (url, options) {
      if (isModelList(url)) return null;
      return JSON.parse(options.body).model === bad || (options.body.indexOf(bad) !== -1 && bad) ? { ok: false, status: 404, text: 'nf' } : null;
    };
  };
  out.push(['anthropic 404 live opus', function (t) { return ai.executeProviderCall(params('anthropic', { model: 'claude-opus-9' }), 'S', 'U', t); }, NOT_FIRST('claude-opus-9')]);
  out.push(['anthropic 404 cached', function (t) { return ai.executeProviderCall(params('anthropic', { model: 'claude-opus-9' }), 'S', 'U', t); }, NOT_FIRST('claude-opus-9')]);
  out.push(['anthropic 404 haiku static', function (t) { return ai.executeProviderCall(params('anthropic', { model: 'haiku' }), 'S', 'U', t); }, function (url, options) {
    if (isModelList(url)) return { ok: false, status: 500, text: 'x' };
    return /claude-haiku-4-5/.test(options.body) ? { ok: false, status: 404 } : null;
  }]);
  out.push(['anthropic 404 sonnet static all fail', function (t) { return ai.executeProviderCall(params('anthropic', { model: 'sonnet', apiKey: 'other-key-111111' }), 'S', 'U', t); }, function (url) {
    return isModelList(url) ? { ok: true, status: 200, text: '{"data":[]}' } : { ok: false, status: 404 };
  }]);
  out.push(['anthropic 404 no keyword', function (t) { return ai.executeProviderCall(params('anthropic', { model: 'claude-x', apiKey: 'third-key-222222' }), 'S', 'U', t); }, function (url) {
    return isModelList(url) ? MODELS_FAIL(url) : { ok: false, status: 404 };
  }]);
  out.push(['gemini 404 pro', function (t) { return ai.executeProviderCall(params('gemini', { model: 'gemini-9-pro' }), 'S', 'U', t); }, NOT_FIRST('gemini-9-pro')]);
  out.push(['gemini 404 flash hint', function (t) { return ai.executeProviderCall(params('gemini', { model: 'flash', apiKey: 'g2-key-333333' }), 'S', 'U', t); }, function (url) {
    if (isModelList(url)) return null;
    return url.indexOf('gemini-2.5-flash') !== -1 ? { ok: false, status: 404 } : null;
  }]);
  out.push(['openai 404 mini', function (t) { return ai.executeProviderCall(params('openai', { model: 'gpt-9-mini' }), 'S', 'U', t); }, NOT_FIRST('gpt-9-mini')]);
  out.push(['openai 404 4o', function (t) { return ai.executeProviderCall(params('openai', { model: 'gpt-4o-2099' }), 'S', 'U', t); }, NOT_FIRST('gpt-4o-2099')]);
  out.push(['openai 404 hint match', function (t) { return ai.executeProviderCall(params('openai', { model: 'o3' , apiKey: 'o-key-444444' }), 'S', 'U', t); }, function (url, options) {
    if (isModelList(url)) return { ok: true, status: 200, text: JSON.stringify({ data: [{ id: 'gpt-4.1' }, { id: 'o3-pro' }, { id: 'o3' }] }) };
    return JSON.parse(options.body).model === 'o3' ? { ok: false, status: 404 } : null;
  }]);
  out.push(['openai 404 all fail', function (t) { return ai.executeProviderCall(params('openai', { model: 'gpt-x', apiKey: 'o2-key-555555' }), 'S', 'U', t); }, function (url) {
    return isModelList(url) ? null : { ok: false, status: 404 };
  }]);
  out.push(['ollama 404', function (t) { return ai.executeProviderCall(params('ollama', { model: 'missing' }), 'S', 'U', t); }, NOT_FIRST('missing')]);
  out.push(['azure 404 kept', function (t) { return ai.executeProviderCall(params('azure'), 'S', 'U', t); }, function () { return { ok: false, status: 404, text: 'DeploymentNotFound' }; }]);
  for (var i = 0; i < out.length; i += 1) {
    out[i] = await call(out[i][0], null, out[i][1], out[i][2]);
  }
  return out;
}

function fixedDoc(Core) {
  var md = [
    '# A title worth keeping',
    '',
    'First paragraph is plain and short.',
    '',
    'The second one has a {~~private ghost~~} and a word to change, clear as day.',
    '',
    ':::ghost',
    'PRIVATE_GHOSTED_BLOCK',
    ':::',
    '',
    '---',
    '',
    'Third paragraph *has* **marks** and [a link](https://example.com).',
    '',
    '<!-- overflow -->',
    '',
    'PRIVATE_OVERFLOW'
  ].join('\n');
  var doc = Core.parseWorkingMarkdown(md);
  doc.blocks.forEach(function (b, i) { b.id = 'b' + i; });
  return doc;
}

function withoutIds(result) {
  var r = plain(result);
  if (r && Array.isArray(r.proposals)) r.proposals.forEach(function (x) { delete x.id; });
  return r;
}

async function requestScenarios(ai, Core) {
  var out = [];
  var doc = fixedDoc(Core);
  var TRIMS = function () {
    return { ok: true, status: 200, text: JSON.stringify({ choices: [{ message: { content: '```json\n[{"blockId":"b2","phrase":"to change","replacement":"","reason":"tighten"},{"blockId":"b4","phrase":"has marks","replacement":"marks"},{"phrase":"no block"},null]\n```' } }] }) };
  };
  var ALT_CASES = [
    ['alternatives word', { provider: 'anthropic', apiKey: KEY, targetText: 'clear', surroundingText: 'a word to <<clear>> as day', level: 'word', steer: 'warmer', blockType: 'p', existingOptions: ['plain', 'Clear', '**lucid**'] }],
    ['alternatives inferred sentence', { provider: 'openai', apiKey: KEY, targetText: 'This is a whole sentence here.', surroundingText: '' }],
    ['alternatives paragraph', { provider: 'gemini', apiKey: KEY, targetText: 'x', level: 'paragraph' }],
    ['alternatives phrase', { provider: 'ollama', targetText: 'quite clear', level: 'phrase', baseUrl: 'http://box:11434' }],
    ['alternatives azure', { provider: 'azure', apiKey: KEY, model: 'my-gpt', azure: AZURE, targetText: 'clear' }],
    ['alternatives offline', { provider: 'none', targetText: 'clear', surroundingText: 'Keep it clear.' }],
    ['alternatives no key', { provider: 'openai', targetText: 'big' }],
    ['alternatives azure unset', { provider: 'azure', apiKey: KEY, model: '', azure: {}, targetText: 'big' }]
  ];
  for (var i = 0; i < ALT_CASES.length; i += 1) {
    var c = ALT_CASES[i];
    out.push(await call(c[0], c[1], function (t) { return ai.requestAiAlternatives(c[1], t); }));
  }
  out.push(await call('alternatives no params', null, function (t) { return ai.requestAiAlternatives(undefined, t); }));
  out.push(await call('trims', null, function (t) { return ai.requestAiTrims({ provider: 'openai', apiKey: KEY, blocks: doc.blocks, targetPercent: 35 }, t).then(withoutIds); }, TRIMS));
  out.push(await call('trims default percent', null, function (t) { return ai.requestAiTrims({ provider: 'ollama', blocks: doc.blocks }, t).then(withoutIds); }));
  out.push(await call('trims offline', null, function (t) { return ai.requestAiTrims({ provider: 'none', blocks: doc.blocks, targetPercent: 30 }, t).then(withoutIds); }));
  out.push(await call('trims no params', null, function (t) { return ai.requestAiTrims(undefined, t).then(withoutIds); }));
  var TEXT_CASES = [
    ['text anthropic', { provider: 'anthropic', apiKey: KEY, model: 'opus', maxTokens: 600 }],
    ['text gemini', { provider: 'gemini', apiKey: KEY }],
    ['text none', { provider: 'none' }],
    ['text no key', { provider: 'anthropic' }],
    ['text ollama', { provider: 'ollama', baseUrl: 'http://box:11434/' }],
    ['text azure unset', { provider: 'azure', apiKey: KEY, azure: {} }]
  ];
  for (var j = 0; j < TEXT_CASES.length; j += 1) {
    var tc = TEXT_CASES[j];
    out.push(await call(tc[0], tc[1], function (t) { return ai.requestAiText(tc[1], 'SYS', 'USR', t); }));
    out.push(await call(tc[0].replace('text', 'reply'), tc[1], function (t) { return ai.requestAiReply(tc[1], 'SYS', 'USR', t); }));
  }
  out.push(await call('reply no params', null, function (t) { return ai.requestAiReply(undefined, 'S', 'U', t); }));
  out.push(await call('reply null content', null, function (t) { return ai.requestAiReply({ provider: 'openai', apiKey: KEY }, 'S', 'U', t); }, function () {
    return { ok: true, status: 200, text: '{"choices":[{"message":{"content":null}}]}' };
  }));
  return out;
}

var LLM_TEXTS = [
  '["a", "b"]', '```json\n["fenced"]\n```', '```\n["bare fence"]\n```', 'Here you go: ["x", "y"] enjoy',
  'Sure, here are options:\n- one\n- "two"\n3. three\n[\n]', '{"not":"array"}', '', null, 'Here are suggestions:\n1) a\n2) b',
  'Alternatives:\n' + Array.from({ length: 14 }, function (_, k) { return '* item ' + k; }).join('\n'), 'oops [not json'
];

function llmScenarios(ai) {
  return LLM_TEXTS.map(function (t) { return { name: 'llm', args: t, out: ai.parseJsonArrayFromLlm(t) }; });
}

/** Runs `fn` with `window`, `fetch` and `location` as the page would have them, then puts Node's back. */
async function withGlobals(globals, fn) {
  var saved = {};
  var names = ['window', 'fetch', 'location'];
  names.forEach(function (n) { saved[n] = Object.getOwnPropertyDescriptor(globalThis, n); });
  names.forEach(function (n) {
    if (n in globals) Object.defineProperty(globalThis, n, { value: globals[n], configurable: true, writable: true });
    else delete globalThis[n];
  });
  try {
    return await fn();
  } finally {
    names.forEach(function (n) {
      if (saved[n]) Object.defineProperty(globalThis, n, saved[n]);
      else delete globalThis[n];
    });
  }
}

function fakeFetch(log, answer) {
  return async function (url, opts) {
    var o = Object.assign({}, opts);
    if (o.body instanceof Uint8Array) o.body = { bytes: Array.from(o.body) };
    log.push({ fetch: url, options: JSON.parse(JSON.stringify(o)) });
    var a = answer(url, opts);
    if (a instanceof Error) throw a;
    return { ok: a.ok, status: a.status, headers: new Map(a.headers || []), text: async function () { return a.text; } };
  };
}

function bridge(log, name, reply) {
  return async function (url, payload) {
    log.push({ bridge: name, url: url, payload: JSON.parse(JSON.stringify(payload)) });
    return reply;
  };
}

async function edgeCall(name, globals, fn) {
  var log = globals.log;
  var g = Object.assign({}, globals);
  delete g.log;
  var out = await withGlobals(g, function () { return outcome(fn); });
  return { name: name, sent: log, out: out };
}

async function aiDefaultTransportScenarios(ai) {
  var out = [];
  var p = params('openai');
  var log1 = [];
  out.push(await edgeCall('ai via electron', { log: log1, window: { electronAPI: { aiRequest: bridge(log1, 'aiRequest', { ok: true, status: 200, text: JSON.stringify(REPLIES.openai) }) } } }, function () {
    return ai.executeProviderCall(p, 'S', 'U');
  }));
  var log2 = [];
  out.push(await edgeCall('ai via fetch', { log: log2, window: { electronAPI: {} }, fetch: fakeFetch(log2, function () { return { ok: true, status: 200, text: JSON.stringify(REPLIES.openai) }; }) }, function () {
    return ai.executeProviderCall(p, 'S', 'U');
  }));
  var log3 = [];
  out.push(await edgeCall('ai via fetch, no window', { log: log3, fetch: fakeFetch(log3, function () { return { ok: false, status: 429, text: 'slow down' }; }) }, function () {
    return ai.executeProviderCall(p, 'S', 'U');
  }));
  var log4 = [];
  out.push(await edgeCall('ai models via fetch', { log: log4, fetch: fakeFetch(log4, function () { return { ok: true, status: 200, text: JSON.stringify(MODEL_LISTS.ollama) }; }) }, function () {
    return ai.fetchProviderModels({ provider: 'ollama' });
  }));
  return out;
}

var BYTES = new Uint8Array([0, 1, 2, 250, 255]);

async function httpScenarios(http) {
  var out = [];
  var log = [];
  out.push({ name: 'http custom', out: await outcome(function () {
    return http('https://blog.example/ghost/api/admin/site/', { method: 'post', headers: { A: '1' }, body: 'b', bodyBytes: BYTES }, async function (url, o) {
      log.push({ url: url, options: { method: o.method, headers: o.headers, body: o.body, bodyBytes: Array.from(o.bodyBytes) } });
      return { ok: 1, status: 201, text: 42, headers: new Map([['X-A', 'v']]) };
    });
  }), sent: log });
  out.push({ name: 'http custom empty', out: await outcome(function () { return http('u', undefined, async function () { return null; }); }) });
  out.push({ name: 'http custom object headers', out: await outcome(function () {
    return http('u', {}, async function () { return { ok: true, status: 200, text: null, headers: { 'Content-Type': 'x', N: 5 } }; });
  }) });
  var BRIDGES = [['electronAPI', 'httpRequest'], ['scriptableAPI', 'httpRequest']];
  for (var i = 0; i < BRIDGES.length; i += 1) {
    var b = BRIDGES[i];
    var bl = [];
    var w = {};
    w[b[0]] = {};
    w[b[0]][b[1]] = bridge(bl, b[0], { ok: true, status: 200, text: 'fine', headers: { 'X-Writeon': 'y' } });
    out.push(await edgeCall('http ' + b[0] + ' bytes', { log: bl, window: w }, function () {
      return http('https://api.linkedin.com/rest/images', { method: 'put', headers: { 'Content-Type': 'image/png' }, bodyBytes: BYTES, proxyUrl: 'http://proxy/' });
    }));
    var bl2 = [];
    var w2 = {};
    w2[b[0]] = {};
    w2[b[0]][b[1]] = bridge(bl2, b[0], null);
    out.push(await edgeCall('http ' + b[0] + ' text, no reply', { log: bl2, window: w2 }, function () {
      return http('https://blog.example/x', { body: '{"a":1}', bodyBytes: new Uint8Array(0) });
    }));
  }
  var OK = function () { return { ok: true, status: 200, text: 'ok', headers: [['Content-Type', 'text/plain']] }; };
  var PROXIES = ['http://localhost:8787/', 'https://relay.example/?url=', 'https://relay.example/fetch=', 'https://relay.example/go/{url}/now', '  '];
  for (var k = 0; k < PROXIES.length; k += 1) {
    var fl = [];
    out.push(await edgeCall('http fetch proxy ' + k, { log: fl, window: {}, fetch: fakeFetch(fl, OK) }, function () {
      return http('https://blog.example/a?b=c d', { method: 'post', body: 'text', proxyUrl: PROXIES[k] });
    }));
  }
  var fb = [];
  out.push(await edgeCall('http fetch bytes', { log: fb, fetch: fakeFetch(fb, OK) }, function () {
    return http('https://blog.example/img', { method: 'POST', bodyBytes: BYTES, body: 'ignored' });
  }));
  var fn = [];
  out.push(await edgeCall('http fetch no body', { log: fn, fetch: fakeFetch(fn, OK) }, function () { return http('https://blog.example/get'); }));
  var RELAY = function (headers) {
    return function (url) {
      if (String(url).indexOf('/__writeon_proxy?url=') === 0) return { ok: true, status: 200, text: '{"relayed":true}', headers: headers };
      return new TypeError('Failed to fetch');
    };
  };
  var protos = [['https:', [['x-writeon-proxy', '1']]], ['http:', [['X-WriteOn-Proxy', '1']]], ['http:', [['content-type', 'text/html']]], ['file:', []], ['', []]];
  for (var m = 0; m < protos.length; m += 1) {
    var rl = [];
    var loc = protos[m][0] ? { protocol: protos[m][0] } : {};
    out.push(await edgeCall('http relay ' + m, { log: rl, location: loc, fetch: fakeFetch(rl, RELAY(protos[m][1])) }, function () {
      return http('https://blog.example/ghost/api/admin/site/', { method: 'GET', headers: { Authorization: 'Ghost t' } });
    }));
  }
  var nl = [];
  out.push(await edgeCall('http no location, error without message', { log: nl, fetch: fakeFetch(nl, function () { return new Error(''); }) }, function () {
    return http('https://blog.example/x', {});
  }));
  var pl = [];
  out.push(await edgeCall('http proxy set, no relay', { log: pl, location: { protocol: 'http:' }, fetch: fakeFetch(pl, function () { return new TypeError('Failed to fetch'); }) }, function () {
    return http('https://blog.example/x', { proxyUrl: 'http://localhost:8787/' });
  }));
  var tl = [];
  out.push(await edgeCall('http relay throws', { log: tl, location: { protocol: 'https:' }, fetch: fakeFetch(tl, function () { return new TypeError('Failed to fetch'); }) }, function () {
    return http('https://blog.example/x', {});
  }));
  return out;
}

async function scenarios(api, Core) {
  var all = [];
  all = all.concat(aliasScenarios(api.ai));
  all = all.concat(await providerCallScenarios(api.ai));
  all = all.concat(await failureScenarios(api.ai));
  all = all.concat(await requestScenarios(api.ai, Core));
  all = all.concat(llmScenarios(api.ai));
  all = all.concat(await aiDefaultTransportScenarios(api.ai));
  all = all.concat(await httpScenarios(api.http));
  return all;
}

module.exports = { scenarios: scenarios };
