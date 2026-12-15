/*
 * Write_On Azure OpenAI
 * Azure OpenAI as a provider (issue #23, W15; the owner's decision of 15 December 2026). The writer
 * brings their own Azure resource: its endpoint, a deployment's name and an API version. The call is
 * OpenAI's chat completion, sent to <endpoint>/openai/deployments/<deployment>/chat/completions with
 * ?api-version=<v> and the key in an `api-key` header. The endpoint is accepted only in Azure's two
 * forms, https://<name>.openai.azure.com and https://<name>.cognitiveservices.azure.com, the same
 * rule the hosted app's relay holds (server/lib/ai-relay.js), so nothing is sent anywhere else.
 * Pure: src/core.js builds the calls with it, and src/ai-keys.js reads a built URL back for the relay.
 */
(function (root) {
  'use strict';

  // The current generally available API version (Azure OpenAI's data plane); the writer may type another.
  var DEFAULT_API_VERSION = '2024-10-21';
  var HOST = /^[a-z0-9][a-z0-9-]{1,62}\.(?:openai|cognitiveservices)\.azure\.com$/;
  var DEPLOYMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
  var API_VERSION = /^\d{4}-\d{2}-\d{2}(?:-preview)?$/;
  var ROUTE = /^(https:\/\/[^/?#]+)\/openai\/deployments(?:\/([^/?#]+)\/chat\/completions)?\?api-version=([^&#]+)$/;

  var PROBLEMS = {
    endpoint: 'Azure OpenAI needs your resource’s endpoint, like https://your-resource.openai.azure.com, in Settings, AI.',
    apiVersion: 'The API version is a date, like ' + DEFAULT_API_VERSION + ', perhaps with -preview after it.',
    deployment: 'Type your Azure deployment’s name under Deployment in Settings, AI.'
  };

  function text(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  /** The endpoint as https://<host>, or null when it isn't one of Azure OpenAI's. */
  function endpoint(raw) {
    var found = /^https:\/\/([^/?#]+)\/?$/i.exec(text(raw));
    var host = found ? found[1].toLowerCase() : '';
    return HOST.test(host) ? 'https://' + host : null;
  }

  /** The API version: the default when none is typed, null when it isn't a date-like version. */
  function apiVersion(raw) {
    var v = text(raw);
    if (!v) return DEFAULT_API_VERSION;
    return API_VERSION.test(v) ? v : null;
  }

  function deployment(raw) {
    var name = text(raw);
    return DEPLOYMENT.test(name) ? name : null;
  }

  /** What stops a call, in words for Settings, or ''. `listing` asks for the deployments, so needs none. */
  function problem(azure, name, listing) {
    var a = azure || {};
    if (!endpoint(a.endpoint)) return PROBLEMS.endpoint;
    if (!apiVersion(a.apiVersion)) return PROBLEMS.apiVersion;
    if (!listing && !deployment(name)) return PROBLEMS.deployment;
    return '';
  }

  function checked(azure, name, listing) {
    var why = problem(azure, name, listing);
    if (why) throw new Error(why);
    return '?api-version=' + apiVersion(azure.apiVersion);
  }

  /** The chat completion URL for a deployment; throws, in words, when the setup can't make one. */
  function chatUrl(azure, name) {
    var query = checked(azure, name, false);
    return endpoint(azure.endpoint) + '/openai/deployments/' + deployment(name) + '/chat/completions' + query;
  }

  /** The URL that lists the resource's deployments. */
  function modelsUrl(azure) {
    var query = checked(azure, '', true);
    return endpoint(azure.endpoint) + '/openai/deployments' + query;
  }

  function headers(key) {
    return { 'api-key': key };
  }

  /** The deployments in a list's reply, as the model picker shows them: [{ id, label }]. */
  function deployments(json) {
    var data = json && Array.isArray(json.data) ? json.data : [];
    return data
      .filter(function (d) { return d && typeof d.id === 'string'; })
      .map(function (d) { return { id: d.id, label: d.model ? d.id + ' (' + d.model + ')' : d.id }; });
  }

  /** A URL chatUrl or modelsUrl made, read back as { call, model?, endpoint, apiVersion }; null for any other. */
  function route(url) {
    var found = ROUTE.exec(String(url || ''));
    if (!found || endpoint(found[1]) !== found[1]) return null;
    var version = decodeURIComponent(found[3]);
    if (!API_VERSION.test(version)) return null;
    var out = { call: found[2] ? 'generate' : 'models' };
    if (found[2]) out.model = decodeURIComponent(found[2]);
    out.endpoint = found[1];
    out.apiVersion = version;
    return out;
  }

  var WriteOnAzureOpenAI = {
    DEFAULT_API_VERSION: DEFAULT_API_VERSION,
    endpoint: endpoint,
    apiVersion: apiVersion,
    deployment: deployment,
    problem: problem,
    chatUrl: chatUrl,
    modelsUrl: modelsUrl,
    headers: headers,
    deployments: deployments,
    route: route
  };

  root.WriteOnAzureOpenAI = WriteOnAzureOpenAI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnAzureOpenAI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
