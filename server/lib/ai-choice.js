'use strict';

// The AI choice (issue #23, W11; docs/adr/0016): the provider and model a signed-in person chose,
// kept with their account so every device they sign in on follows it, and a key kept on the
// server (ai-keys.js) is used everywhere without choosing the provider again. Never a key: a save
// holds only `provider` and `model`, and anything else is refused. Not secret, so not sealed. One
// row per person, deleted with them (db.js, ON DELETE CASCADE), in the account export.
//
// Azure OpenAI (W15) adds the writer's resource endpoint and API version, settings like the model
// (the deployment's name): '' for every other provider, and only in the forms the relay accepts.
var HttpError = require('./http.js').HttpError;
var relay = require('./ai-relay.js');

// The providers the hosted page offers: no Ollama there (the owner's decision of 13 December 2026).
var PROVIDERS = ['none', 'anthropic', 'gemini', 'openai', 'azure'];
var FIELDS = ['provider', 'model', 'endpoint', 'apiVersion'];
var MODEL_MAX = 200;

var SQL = {
  read: 'SELECT provider, model, endpoint, api_version, updated_at FROM ai_choice WHERE user_id = ?',
  save: 'INSERT INTO ai_choice (user_id, provider, model, endpoint, api_version, updated_at) VALUES (?, ?, ?, ?, ?, ?) ' +
    'ON CONFLICT (user_id) DO UPDATE SET provider = excluded.provider, model = excluded.model, endpoint = excluded.endpoint, ' +
    'api_version = excluded.api_version, updated_at = excluded.updated_at'
};

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** An optional setting: '' when absent, else a string `rule` accepts, else 400 `code`. */
function optional(value, rule, code) {
  if (value === undefined || value === '') return '';
  if (typeof value !== 'string' || !rule.test(value)) throw new HttpError(400, code);
  return value;
}

/**
 * A save's choice, checked: only `provider` (one of PROVIDERS), `model` (a string, '' for the
 * default), and Azure's `endpoint` and `apiVersion` ('' or absent when unused).
 */
function choiceOf(value) {
  if (!isObject(value) || !Object.keys(value).every(function (f) { return FIELDS.indexOf(f) !== -1; })) {
    throw new HttpError(400, 'bad_choice');
  }
  if (PROVIDERS.indexOf(value.provider) === -1) throw new HttpError(400, 'bad_provider');
  if (typeof value.model !== 'string' || value.model.length > MODEL_MAX) throw new HttpError(400, 'bad_model');
  return {
    provider: value.provider,
    model: value.model,
    endpoint: optional(value.endpoint, relay.AZURE_ENDPOINT, 'bad_endpoint'),
    apiVersion: optional(value.apiVersion, relay.API_VERSION, 'bad_version')
  };
}

function createAiChoice(options) {
  var db = options.db;
  var clock = options.clock || Date.now;
  var q = {};
  Object.keys(SQL).forEach(function (name) { q[name] = db.prepare(SQL[name]); });

  function read(userId) {
    var row = q.read.get(userId);
    if (!row) return { provider: null, model: null, endpoint: null, apiVersion: null, updatedAt: null };
    return { provider: row.provider, model: row.model, endpoint: row.endpoint, apiVersion: row.api_version, updatedAt: row.updated_at };
  }

  return {
    /** The person's choice ({ provider, model, updatedAt }); all null when none is kept. */
    read: read,
    /** Keeps `request`'s provider and model as the person's choice, replacing any; answers it as read does. */
    save: function (userId, request) {
      var choice = choiceOf(request);
      q.save.run(userId, choice.provider, choice.model, choice.endpoint, choice.apiVersion, clock());
      return read(userId);
    }
  };
}

module.exports = { createAiChoice: createAiChoice, PROVIDERS: PROVIDERS, MODEL_MAX: MODEL_MAX };
