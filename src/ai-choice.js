/*
 * Write_On AI choice
 * The AI choice follows the account (issue #23, W11; docs/adr/0016). Signed in on the hosted app,
 * the provider and model chosen in Settings, AI are kept with the account (GET and PUT
 * /api/settings/ai), and every device signed in to it follows them: at sign-in the account's choice
 * is applied here, or, when the account has none yet, this device's is sent up; a change made here
 * is sent. So a key kept on the server (src/ai-keys.js) is used on every device without choosing
 * the provider again. Never a key: only the provider and the model leave the page. The offline page,
 * the desktop app and the iPad builds never use this. Pure: the page passes in the API client
 * (WriteOnAccount.client).
 */
(function (root) {
  'use strict';

  var Azure = root.WriteOnAzureOpenAI || (typeof require === 'function' ? require('./azure-openai.js') : null);

  // The providers the hosted page offers: no Ollama there (the owner's decision of 13 December 2026).
  var PROVIDERS = ['none', 'anthropic', 'gemini', 'openai', 'azure'];
  var MODEL_MAX = 200;
  var ROUTE = '/api/settings/ai';

  var OFFLINE = 'Can’t reach Write_On’s server, so your AI choice wasn’t kept with your account. It’s kept on this device.';
  var SIGNED_OUT = 'You’ve been signed out, so your AI choice wasn’t kept with your account. Sign in again.';
  var FAILED = 'Your AI choice couldn’t be kept with your account just now. It’s kept on this device.';

  function failure(result) {
    if (result.status === 401) return { ok: false, signedOut: true, message: SIGNED_OUT };
    return { ok: false, signedOut: false, message: result.status === 0 ? OFFLINE : FAILED };
  }

  /**
   * Azure OpenAI's own settings (W15) travel with an Azure choice: the endpoint and API version, each
   * only in a form the server accepts ('' otherwise, as while one is half typed). The model is the
   * deployment's name.
   */
  function withAzure(choice, endpoint, apiVersion) {
    if (choice.provider !== 'azure') return choice;
    var version = String(apiVersion || '').trim();
    choice.endpoint = Azure.endpoint(endpoint) || '';
    choice.apiVersion = version && Azure.apiVersion(version) ? version : '';
    return choice;
  }

  /** The choice in `settings` ({ provider, model }, with Azure's endpoint and version), or null when it isn't one the account can keep. */
  function of(settings) {
    var s = settings || {};
    var model = String(s.model || '').trim();
    if (PROVIDERS.indexOf(s.provider) === -1 || model.length > MODEL_MAX) return null;
    return withAzure({ provider: s.provider, model: model }, s.azureEndpoint, s.azureApiVersion);
  }

  function same(a, b) {
    return Boolean(a && b) && a.provider === b.provider && a.model === b.model && a.endpoint === b.endpoint && a.apiVersion === b.apiVersion;
  }

  /** What to do at sign-in: apply the account's choice here, or send this device's when the account has none. */
  function atSignIn(accountChoice, here) {
    var c = accountChoice || {};
    var kept = of({ provider: c.provider, model: c.model, azureEndpoint: c.endpoint, azureApiVersion: c.apiVersion });
    if (kept) return same(kept, here) ? {} : { apply: kept };
    return here ? { send: here } : {};
  }

  /** The account's answer as { ok: true, choice } (null when it has none), or a failure. */
  function answer(result) {
    var json = result.json;
    if (result.status !== 200 || !json || !('provider' in json)) return failure(result);
    if (json.provider === null) return { ok: true, choice: null };
    return { ok: true, choice: withAzure({ provider: json.provider, model: json.model }, json.endpoint, json.apiVersion) };
  }

  function read(api) {
    return api.get(ROUTE).then(answer);
  }

  function save(api, choice) {
    return api.put(ROUTE, withAzure({ provider: choice.provider, model: choice.model }, choice.endpoint, choice.apiVersion)).then(answer);
  }

  var WriteOnAiChoice = {
    PROVIDERS: PROVIDERS,
    of: of,
    same: same,
    atSignIn: atSignIn,
    read: read,
    save: save
  };

  root.WriteOnAiChoice = WriteOnAiChoice;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnAiChoice;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
