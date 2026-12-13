'use strict';

// The AI relay (docs/adr/0006, sections 3 and 7). Served from the app's origin, the page may
// talk only to that origin (connect-src 'self'), so its AI calls come here and the server makes
// them with the person's stored key, which never leaves the server. Only the providers whose keys
// it stores, only to each one's fixed HTTPS host and paths: nothing in a request names a host, a
// path or a header. Ollama is left out: it runs on the author's own machine, at a URL they give,
// which the server neither can nor should reach. A reply comes back as the provider's status and
// text, within a time and a size limit. Only the provider, the call and the outcome are logged,
// never the key, the request's body or the reply.
var HttpError = require('./http.js').HttpError;

// The Anthropic API version the page sends today (src/core.js).
var ANTHROPIC_VERSION = '2023-06-01';
var TIMEOUT_MS = 60000;
var REPLY_LIMIT = 2 * 1024 * 1024;
// A Gemini model name as its API lists them, without "models/": it goes in the path.
var MODEL = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

// Each provider's fixed host, its two calls' paths, and how it takes a key.
var PROVIDERS = {
  anthropic: {
    host: 'api.anthropic.com',
    models: function () { return '/v1/models'; },
    generate: function () { return '/v1/messages'; },
    headers: function (key) { return { 'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION }; }
  },
  gemini: {
    host: 'generativelanguage.googleapis.com',
    needsModel: true,
    models: function () { return '/v1beta/models'; },
    generate: function (model) { return '/v1beta/models/' + model + ':generateContent'; },
    headers: function (key) { return { 'x-goog-api-key': key }; }
  },
  openai: {
    host: 'api.openai.com',
    models: function () { return '/v1/models'; },
    generate: function () { return '/v1/chat/completions'; },
    headers: function (key) { return { authorization: 'Bearer ' + key }; }
  }
};
var CALLS = ['generate', 'models'];

function own(table, name) {
  return typeof name === 'string' && Object.prototype.hasOwnProperty.call(table, name) ? table[name] : null;
}

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** The body to send: an object for generate, none for models. */
function bodyFor(call, body) {
  var wanted = call === 'generate';
  if (wanted !== isObject(body) || (!wanted && body !== undefined)) throw new HttpError(400, 'bad_body');
  return wanted ? JSON.stringify(body) : undefined;
}

function modelFor(provider, call, model) {
  if (!provider.needsModel || call !== 'generate') return '';
  if (typeof model !== 'string' || !MODEL.test(model)) throw new HttpError(400, 'bad_model');
  return model;
}

/** What a request asks for, checked: the provider, the call, the URL and the body. */
function callFor(request) {
  var provider = own(PROVIDERS, request.provider);
  if (!provider) throw new HttpError(400, 'bad_provider');
  if (CALLS.indexOf(request.call) === -1) throw new HttpError(400, 'bad_call');
  var path = provider[request.call](modelFor(provider, request.call, request.model));
  return { name: request.provider, provider: provider, call: request.call, url: 'https://' + provider.host + path, body: bodyFor(request.call, request.body) };
}

function initFor(spec, key) {
  var headers = Object.assign({ accept: 'application/json' }, spec.provider.headers(key));
  if (spec.body !== undefined) headers['content-type'] = 'application/json';
  return { method: spec.body === undefined ? 'GET' : 'POST', headers: headers, body: spec.body };
}

function createRelay(options) {
  var aiKeys = options.aiKeys;
  var send = options.send;
  var log = options.log;

  return {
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

module.exports = { createRelay: createRelay, createSender: createSender, PROVIDERS: PROVIDERS, TIMEOUT_MS: TIMEOUT_MS, REPLY_LIMIT: REPLY_LIMIT };
