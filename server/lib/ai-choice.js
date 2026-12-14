'use strict';

// The AI choice (issue #23, W11; docs/adr/0016): the provider and model a signed-in person chose,
// kept with their account so every device they sign in on follows it, and a key kept on the
// server (ai-keys.js) is used everywhere without choosing the provider again. Never a key: a save
// holds only `provider` and `model`, and anything else is refused. Not secret, so not sealed. One
// row per person, deleted with them (db.js, ON DELETE CASCADE), in the account export.
var HttpError = require('./http.js').HttpError;

// The providers the hosted page offers: no Ollama there (the owner's decision of 13 December 2026).
var PROVIDERS = ['none', 'anthropic', 'gemini', 'openai'];
var FIELDS = ['provider', 'model'];
var MODEL_MAX = 200;

var SQL = {
  read: 'SELECT provider, model, updated_at FROM ai_choice WHERE user_id = ?',
  save: 'INSERT INTO ai_choice (user_id, provider, model, updated_at) VALUES (?, ?, ?, ?) ' +
    'ON CONFLICT (user_id) DO UPDATE SET provider = excluded.provider, model = excluded.model, updated_at = excluded.updated_at'
};

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** A save's choice, checked: only `provider` (one of PROVIDERS) and `model` (a string, '' for the default). */
function choiceOf(value) {
  if (!isObject(value) || !Object.keys(value).every(function (f) { return FIELDS.indexOf(f) !== -1; })) {
    throw new HttpError(400, 'bad_choice');
  }
  if (PROVIDERS.indexOf(value.provider) === -1) throw new HttpError(400, 'bad_provider');
  if (typeof value.model !== 'string' || value.model.length > MODEL_MAX) throw new HttpError(400, 'bad_model');
  return { provider: value.provider, model: value.model };
}

function createAiChoice(options) {
  var db = options.db;
  var clock = options.clock || Date.now;
  var q = {};
  Object.keys(SQL).forEach(function (name) { q[name] = db.prepare(SQL[name]); });

  function read(userId) {
    var row = q.read.get(userId);
    if (!row) return { provider: null, model: null, updatedAt: null };
    return { provider: row.provider, model: row.model, updatedAt: row.updated_at };
  }

  return {
    /** The person's choice ({ provider, model, updatedAt }); all null when none is kept. */
    read: read,
    /** Keeps `request`'s provider and model as the person's choice, replacing any; answers it as read does. */
    save: function (userId, request) {
      var choice = choiceOf(request);
      q.save.run(userId, choice.provider, choice.model, clock());
      return read(userId);
    }
  };
}

module.exports = { createAiChoice: createAiChoice, PROVIDERS: PROVIDERS, MODEL_MAX: MODEL_MAX };
