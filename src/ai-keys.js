/*
 * Write_On AI keys
 * Stored AI keys and the relay, as the page uses them on the hosted app (docs/adr/0006, decision 7;
 * slice W6). Signed in there, a person may keep a provider key on Write_On's server, encrypted;
 * the page lists which providers have one (never the key), saves one and deletes one. While a key is
 * kept for the chosen provider, the page's AI calls go through POST /api/ai/relay instead of to the
 * provider: `transport` takes the call the page would have made (src/ai-providers.js, buildProviderHttpCall
 * and fetchProviderModels) and posts { provider, call, model, body } to the relay, which answers
 * { ok, status, text } as the page's own transport does, so the page's parsing is unchanged.
 * The key never comes to the page. The offline page and the desktop app never use this: their keys
 * stay session-only. Pure: the page passes in the API client (WriteOnAccount.client).
 */
(function (root) {
  'use strict';

  var Account = root.WriteOnAccount || (typeof require === 'function' ? require('./account.js') : null);
  var Articles = root.WriteOnArticles || (typeof require === 'function' ? require('./articles.js') : null);
  var Azure = root.WriteOnAzureOpenAI || (typeof require === 'function' ? require('./azure-openai.js') : null);

  var PROVIDERS = ['anthropic', 'azure', 'gemini', 'openai'];
  var NAMES = { anthropic: 'Anthropic', azure: 'Azure OpenAI', gemini: 'Gemini', openai: 'OpenAI' };

  // What the page passes as its key while the server holds the real one. It is never sent: the
  // relay request carries only the provider, the call, the model and the body.
  var STORED = 'stored-on-server';

  // The provider calls the relay makes, by host and path: [provider, call, path pattern].
  var ROUTES = {
    'api.anthropic.com': [['anthropic', 'generate', /^\/v1\/messages$/], ['anthropic', 'models', /^\/v1\/models$/]],
    'api.openai.com': [['openai', 'generate', /^\/v1\/chat\/completions$/], ['openai', 'models', /^\/v1\/models$/]],
    'generativelanguage.googleapis.com': [
      ['gemini', 'generate', /^\/v1beta\/models\/([^/:]+):generateContent$/],
      ['gemini', 'models', /^\/v1beta\/models$/]
    ]
  };

  var KEY_RULE = /^[\x21-\x7e]{8,1000}$/;

  var FAILURES = {
    not_signed_in: 'You’ve been signed out, so the keys on the server can’t be used. Sign in again.',
    not_found: 'There’s no key for that provider on the server.',
    bad_key: 'A key is 8 to 1,000 characters, with no spaces. Check it and try again.',
    bad_provider: 'Only Anthropic, Azure OpenAI, Gemini or OpenAI keys can be kept on the server.',
    bad_endpoint: 'The server didn’t accept that Azure OpenAI endpoint. Use https://your-resource.openai.azure.com.',
    bad_version: 'The server didn’t accept that API version. Use a date, like 2024-10-21.',
    too_many_requests: 'Too many tries. Wait a minute, then try again.',
    no_key: 'No key for this provider is kept on drafti.ng’s server. Keep one in Settings, AI, or choose another provider.',
    provider_unreachable: 'drafti.ng’s server couldn’t reach the provider. Try again in a moment.',
    provider_timeout: 'The provider didn’t answer within a minute. Try again, or with less text.',
    reply_too_large: 'The provider’s reply was too large to pass on.',
    too_large: 'That request is too large to send through drafti.ng’s server.',
    bad_model: 'The server didn’t accept that model name. Choose a model from the list.',
    bad_body: 'The server didn’t accept that request.',
    bad_call: 'The server didn’t accept that request.'
  };

  var OFFLINE = 'Can’t reach drafti.ng’s server.'; // no "try again": the app retries (DR12)

  var failure = Account.failureWith({
    offline: OFFLINE,
    rateLimited: FAILURES.too_many_requests,
    codes: FAILURES,
    other: function (status) { return 'Something went wrong (' + status + '). Try again.'; }
  });

  function expect(field) {
    return Account.expect(field, failure);
  }

  function storable(provider) {
    return PROVIDERS.indexOf(provider) !== -1;
  }

  function list(api) {
    return api.get('/api/ai-keys').then(expect('keys'));
  }

  function refused(text) {
    return Promise.resolve({ ok: false, signedOut: false, message: text });
  }

  /** Azure's endpoint and API version, sent with its key so the server can try it there (HO-15); nothing for the others. */
  function tryAt(provider, azure) {
    var at = azure || {};
    return provider === 'azure' && at.endpoint && at.apiVersion ? { endpoint: at.endpoint, apiVersion: at.apiVersion } : {};
  }

  /**
   * Saves `key` for `provider`, replacing any; a key the server would refuse isn't sent. The server
   * tries a saved key once with its provider (ADR 0050) and answers how that went in `key.tried`.
   */
  function save(api, provider, key, azure) {
    var clean = String(key || '').trim();
    if (!storable(provider)) return refused(FAILURES.bad_provider);
    if (!clean) return refused('Paste a key in the API key box first, then save it to your account.');
    if (!KEY_RULE.test(clean)) return refused(FAILURES.bad_key);
    return api.put('/api/ai-keys', Object.assign({ provider: provider, key: clean }, tryAt(provider, azure))).then(expect('key'));
  }

  function remove(api, provider) {
    return api.del('/api/ai-keys/key?provider=' + encodeURIComponent(provider)).then(expect('deleted'));
  }

  /** The providers whose keys are kept, by name: nothing else of a key. */
  function namesOf(keys) {
    return (keys || []).map(function (k) { return NAMES[k.provider]; });
  }

  function has(keys, provider) {
    return (keys || []).some(function (k) { return k.provider === provider; });
  }

  var PANEL = {
    ready: function (name) {
      return 'Ready: your ' + name + ' key is kept on your account, so AI works on every device you sign in on. Nothing else to do.';
    },
    replace: function (name) {
      return 'Paste the new key above, then save it to your account. Until then, the ' + name + ' key already kept there is used.';
    },
    add: 'Paste a key to use AI. Keep it on your account to use it on every device.'
  };

  // A kept key's line by how its one try went when it was saved (HO-15): "Ready" only for a key its provider took.
  var TRIED = {
    ready: PANEL.ready,
    refused: function (name) {
      return name + ' refused this key, so AI won’t work with it. Replace it with a key that works, or remove it.';
    },
    unreachable: function (name) {
      return 'Saved; could not reach ' + name + ' to try it. The key is kept on your account and is used the next time you ask for AI.';
    },
    untried: function (name) {
      return 'Your ' + name + ' key is kept on your account. It hasn’t been tried yet: it is used the next time you ask for AI.';
    }
  };

  function keyFor(keys, provider) {
    return (keys || []).filter(function (k) { return k.provider === provider; })[0];
  }

  /** How a kept key's try went, in the server's four words; 'untried' for anything else. */
  function triedOf(key) {
    return Object.prototype.hasOwnProperty.call(TRIED, key.tried) ? key.tried : 'untried';
  }

  /** What the toast says once a key is saved, by its try. */
  function savedText(key) {
    if (key.tried === 'ready') return 'Key saved to your account: ' + NAMES[key.provider] + ' accepted it';
    return key.tried === 'refused' ? 'Key saved, but ' + NAMES[key.provider] + ' refused it' : 'Key saved to your account';
  }

  /**
   * What Settings, AI shows for the chosen provider, signed in on the hosted app (W13; the owner's
   * decision of 15 December 2026): `state` is 'ready' while its key is kept on the account (no key
   * box: the key never comes back to the page, so an empty box would look as if none were set),
   * 'replace' after Replace key… (the box, to save a new one), or 'add' while none is kept; `box`
   * says whether the API key box shows, and `status` is the line under it. A kept key also says how
   * its try went (`tried`, HO-15), and has its tick only when its provider took it.
   */
  function panel(keys, provider, replacing) {
    var name = NAMES[provider];
    var key = keyFor(keys, provider);
    if (!key) return { state: 'add', box: true, status: PANEL.add };
    if (replacing) return { state: 'replace', box: true, status: PANEL.replace(name) };
    var tried = triedOf(key);
    return { state: 'ready', box: false, tick: tried === 'ready', tried: tried, status: TRIED[tried](name) };
  }

  /** The question Remove key from your account asks before the key is deleted. */
  function removeQuestion(provider) {
    return 'Remove your ' + NAMES[provider] + ' key from your account? AI stops using it on every device you sign in on, until you save a key again.';
  }

  /** The line naming the providers whose key is kept on the account (empty when none), for a device using none of them. */
  function keptText(keys) {
    var names = namesOf(keys);
    if (!names.length) return '';
    if (names.length === 1) return 'Kept on your account: ' + Articles.withArticle(names[0]) + ' key. Choose ' + names[0] + ' above to use it.';
    var list = names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
    return 'Kept on your account: ' + list + ' keys. Choose one of them above to use its key.';
  }

  function jsonObject(text) {
    try {
      var value = JSON.parse(text);
      return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
    } catch (_) {
      return null;
    }
  }

  /** Azure OpenAI's calls (W15): the writer's resource, read back from a URL the page built. */
  function azureRoute(url) {
    var found = Azure.route(url);
    return found ? Object.assign({ provider: 'azure' }, found) : null;
  }

  function routeFor(url) {
    var azure = azureRoute(url);
    if (azure) return azure;
    var parts = /^https:\/\/([^/?#]+)([^?#]*)/.exec(String(url || ''));
    if (!parts) return null;
    var rules = ROUTES[parts[1]] || [];
    for (var i = 0; i < rules.length; i += 1) {
      var found = rules[i][2].exec(parts[2]);
      if (found) return { provider: rules[i][0], call: rules[i][1], model: found[1] };
    }
    return null;
  }

  /** The relay request for a call the page would make to a provider, or null if it isn't one. */
  function relayRequest(url, options) {
    var route = routeFor(url);
    if (!route) return null;
    var req = { provider: route.provider, call: route.call };
    if (route.endpoint) Object.assign(req, { endpoint: route.endpoint, apiVersion: route.apiVersion });
    if (route.call === 'models') return req;
    var body = jsonObject((options || {}).body);
    if (!body) return null;
    if (route.model) req.model = decodeURIComponent(route.model);
    req.body = body;
    return req;
  }

  function relayed(result) {
    var json = result.json;
    if (result.status === 200 && json && typeof json.status === 'number') {
      return { ok: Boolean(json.ok), status: json.status, text: String(json.text || '') };
    }
    return { ok: false, status: result.status, text: failure(result).message };
  }

  /**
   * A transport for src/core.js's AI calls ((url, options) → { ok, status, text }) that sends each
   * provider call through the relay. `onSignedOut` is called when the server says the session ended.
   */
  function transport(api, onSignedOut) {
    return function (url, options) {
      var req = relayRequest(url, options);
      if (!req) return Promise.resolve({ ok: false, status: 0, text: 'This call can’t go through drafti.ng’s server.' });
      return api.post('/api/ai/relay', req).then(function (result) {
        if (result.status === 401 && onSignedOut) onSignedOut();
        return relayed(result);
      });
    };
  }

  var WriteOnAiKeys = {
    PROVIDERS: PROVIDERS,
    names: namesOf,
    STORED: STORED,
    storable: storable,
    list: list,
    save: save,
    remove: remove,
    has: has,
    panel: panel,
    savedText: savedText,
    removeQuestion: removeQuestion,
    keptText: keptText,
    relayRequest: relayRequest,
    transport: transport
  };

  root.WriteOnAiKeys = WriteOnAiKeys;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnAiKeys;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
