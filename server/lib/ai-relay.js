'use strict';

// The AI relay (docs/adr/0006, sections 3 and 7). Served from the app's origin, the page may
// talk only to that origin (connect-src 'self'), so its AI calls come here and the server makes
// them with the person's stored key, which never leaves the server. Only the providers whose keys
// it stores, only to each one's fixed HTTPS host and paths: nothing in a request names a host, a
// path or a header. Azure OpenAI (W15) is the one provider without a fixed host, since each writer
// has their own resource: its request names an endpoint, accepted only in Azure's two forms
// (AZURE_ENDPOINT), with the chat and deployments paths and an api-version the relay builds itself. Ollama is left out: it runs on the author's own machine, at a URL they give,
// which the server neither can nor should reach. A reply comes back as the provider's status and
// text, within a time and a size limit. Only the provider, the call and the outcome are logged,
// never the key, the request's body or the reply.
var httpLib = require('./http.js');
var HttpError = httpLib.HttpError;

// The Anthropic API version the page sends today (src/core.js).
var ANTHROPIC_VERSION = '2023-06-01';
var TIMEOUT_MS = 60000;
// A saved key's one try (tryKey, ADR 0050): the writer is waiting on Save, so ten seconds, not a minute.
var TRY_TIMEOUT_MS = 10000;
// The statuses with which a provider refuses a key; Gemini answers a bad key with 400.
var REFUSES = [401, 403];
var REPLY_LIMIT = 2 * 1024 * 1024;
// A Gemini model name as its API lists them, without "models/": it goes in the path.
var MODEL = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
// An Azure OpenAI resource's endpoint, exactly: HTTPS, a resource name, one of Azure's two domains,
// no user-info, port, path, query or fragment.
var AZURE_ENDPOINT = /^https:\/\/[a-z0-9][a-z0-9-]{1,62}\.(?:openai|cognitiveservices)\.azure\.com$/;
// An Azure deployment's name (it goes in the path) and an API version (it is the whole query).
var DEPLOYMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
var API_VERSION = /^\d{4}-\d{2}-\d{2}(?:-preview)?$/;
// A request's fields (src/ai-keys.js relayRequest sends these). All optional, so a missing one keeps
// its own code (bad_provider, bad_call, bad_model, bad_body…); any other field is 400 bad_relay
// (stream #186, owner decision Q2).
var BODIES = { relay: { optional: ['provider', 'call', 'model', 'endpoint', 'apiVersion', 'body'] } };

function fixed(host) {
  return function () { return 'https://' + host; };
}

function noQuery() {
  return '';
}

function azureBase(request) {
  if (typeof request.endpoint !== 'string' || !AZURE_ENDPOINT.test(request.endpoint)) throw new HttpError(400, 'bad_endpoint');
  return request.endpoint;
}

function azureQuery(request) {
  if (typeof request.apiVersion !== 'string' || !API_VERSION.test(request.apiVersion)) throw new HttpError(400, 'bad_version');
  return '?api-version=' + request.apiVersion;
}

// Each provider's host (fixed, or Azure's checked endpoint), its two calls' paths and query, and
// how it takes a key.
var PROVIDERS = {
  anthropic: {
    base: fixed('api.anthropic.com'),
    query: noQuery,
    models: function () { return '/v1/models'; },
    generate: function () { return '/v1/messages'; },
    headers: function (key) { return { 'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION }; }
  },
  gemini: {
    base: fixed('generativelanguage.googleapis.com'),
    query: noQuery,
    needsModel: MODEL,
    refuses: [400, 401, 403],
    models: function () { return '/v1beta/models'; },
    generate: function (model) { return '/v1beta/models/' + model + ':generateContent'; },
    headers: function (key) { return { 'x-goog-api-key': key }; }
  },
  openai: {
    base: fixed('api.openai.com'),
    query: noQuery,
    models: function () { return '/v1/models'; },
    generate: function () { return '/v1/chat/completions'; },
    headers: function (key) { return { authorization: 'Bearer ' + key }; }
  },
  azure: {
    base: azureBase,
    query: azureQuery,
    needsModel: DEPLOYMENT,
    models: function () { return '/openai/deployments'; },
    generate: function (deployment) { return '/openai/deployments/' + deployment + '/chat/completions'; },
    headers: function (key) { return { 'api-key': key }; }
  }
};
var CALLS = ['generate', 'models'];

function own(table, name) {
  return typeof name === 'string' && Object.prototype.hasOwnProperty.call(table, name) ? table[name] : null;
}

/** The body to send: an object for generate, none for models. */
function bodyFor(call, body) {
  var wanted = call === 'generate';
  if (wanted !== httpLib.isObject(body) || (!wanted && body !== undefined)) throw new HttpError(400, 'bad_body');
  return wanted ? JSON.stringify(body) : undefined;
}

function modelFor(provider, call, model) {
  if (!provider.needsModel || call !== 'generate') return '';
  if (typeof model !== 'string' || !provider.needsModel.test(model)) throw new HttpError(400, 'bad_model');
  return model;
}

/** What a request asks for, checked: the provider, the call, the URL and the body. */
function callFor(request) {
  httpLib.fields(request, BODIES.relay, 'bad_relay');
  var provider = own(PROVIDERS, request.provider);
  if (!provider) throw new HttpError(400, 'bad_provider');
  if (CALLS.indexOf(request.call) === -1) throw new HttpError(400, 'bad_call');
  var path = provider[request.call](modelFor(provider, request.call, request.model));
  var url = provider.base(request) + path + provider.query(request);
  return { name: request.provider, provider: provider, call: request.call, url: url, body: bodyFor(request.call, request.body) };
}

function initFor(spec, key) {
  var headers = Object.assign({ accept: 'application/json' }, spec.provider.headers(key));
  if (spec.body !== undefined) headers['content-type'] = 'application/json';
  return { method: spec.body === undefined ? 'GET' : 'POST', headers: headers, body: spec.body };
}

/** The models call that tries a saved key, from the save's own fields; null when it can't be made (Azure without its endpoint). */
function tryFor(request) {
  var asked = { provider: request.provider, call: 'models' };
  if (request.endpoint !== undefined) asked.endpoint = request.endpoint;
  if (request.apiVersion !== undefined) asked.apiVersion = request.apiVersion;
  try {
    return callFor(asked);
  } catch (err) {
    return null;
  }
}

/** What a provider's answer to the try says of the key. */
function outcomeOf(provider, status) {
  if (status >= 200 && status < 300) return 'ready';
  return (provider.refuses || REFUSES).indexOf(status) !== -1 ? 'refused' : 'unreachable';
}

function createRelay(options) {
  var aiKeys = options.aiKeys;
  var send = options.send;
  var trySend = options.trySend;
  var log = options.log;

  async function tried(userId, request) {
    var spec = tryFor(request);
    if (!spec) return 'untried';
    try {
      return outcomeOf(spec.provider, (await trySend(spec.url, initFor(spec, aiKeys.key(userId, spec.name)))).status);
    } catch (err) {
      return 'unreachable';
    }
  }

  return {
    /**
     * Tries a person's just-saved key once by listing its provider's models (HO-15, ADR 0050):
     * 'ready', 'refused' (the provider said no to the key), 'unreachable' (no answer, or one that
     * says nothing of the key) or 'untried' (the call can't be made). Never throws; only the
     * provider and the outcome are logged, and the reply is dropped.
     */
    tryKey: async function (userId, request) {
      var outcome = await tried(userId, request);
      log.info('ai key tried', { userId: userId, provider: request.provider, outcome: outcome });
      return outcome;
    },
    /** Makes a person's call with their stored key: { ok, status, text } from the provider. */
    relay: async function (userId, request) {
      var spec = callFor(request);
      var key = aiKeys.key(userId, spec.name);
      if (!key) throw new HttpError(409, 'no_key');
      var fields = { userId: userId, provider: spec.name, call: spec.call };
      var reply;
      try {
        reply = await send(spec.url, initFor(spec, key));
      } catch (err) {
        log.info('ai relay failed', Object.assign(fields, { error: err.code }));
        throw err;
      }
      log.info('ai relayed', Object.assign(fields, { status: reply.status }));
      return { ok: reply.status >= 200 && reply.status < 300, status: reply.status, text: reply.text };
    }
  };
}

/** A reply's body as text, refused once it passes `limit` bytes. */
async function readLimited(body, limit) {
  if (!body) return '';
  var reader = body.getReader();
  var chunks = [];
  var size = 0;
  for (;;) {
    var part = await reader.read();
    if (part.done) return Buffer.concat(chunks).toString('utf8');
    size += part.value.length;
    if (size > limit) {
      reader.cancel().catch(function () {});
      throw new HttpError(502, 'reply_too_large');
    }
    chunks.push(part.value);
  }
}

/** Sends one request with Node's fetch (or `options.fetch`): { status, text }, or an HttpError. */
function createSender(options) {
  var doFetch = options.fetch || globalThis.fetch;
  var timeoutMs = options.timeoutMs || TIMEOUT_MS;
  var replyLimit = options.replyLimit || REPLY_LIMIT;

  return async function send(url, init) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, timeoutMs);
    try {
      var res = await doFetch(url, Object.assign({}, init, { redirect: 'error', signal: controller.signal }));
      return { status: res.status, text: await readLimited(res.body, replyLimit) };
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw controller.signal.aborted ? new HttpError(504, 'provider_timeout') : new HttpError(502, 'provider_unreachable');
    } finally {
      clearTimeout(timer);
    }
  };
}

module.exports = { BODIES: BODIES, createRelay: createRelay, createSender: createSender, PROVIDERS: PROVIDERS, AZURE_ENDPOINT: AZURE_ENDPOINT, API_VERSION: API_VERSION, TIMEOUT_MS: TIMEOUT_MS, TRY_TIMEOUT_MS: TRY_TIMEOUT_MS, REPLY_LIMIT: REPLY_LIMIT };
