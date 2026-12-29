/*
 * Write_On storage words
 * Where drafts and keys are kept, said truly for each way the app runs (slice DR3, issue #21;
 * the design review's findings 1 and 10). Opened as a file, as the iPad's build or in the desktop
 * app, drafts stay on the device and keys in the tab. On the hosted app (ADR 0006), signed in,
 * drafts sync to the account, and a key may be kept on the server, encrypted, and used from there
 * (decision 7). The desktop app has no tab and no browser: there the words name Write_On itself
 * (EL-14, ADR 0051). Pure: the page passes in { hosted, signedIn, keptKey, provider, desktop } and
 * shows the words.
 */
(function (root) {
  'use strict';

  var DRAFTS = {
    device: 'Drafts are saved as you write, on this device only.',
    signedOut: 'Drafts are saved as you write, on this device. Sign in to keep them on your account too.',
    signedIn: 'Drafts are saved as you write, on this device and on your account, and sync between your devices.'
  };

  var OFFLINE = {
    alone: 'Works 100% offline with built-in rules by default.',
    withProvider: 'The built-in rules work offline. With a provider chosen below, what you ask the AI about is sent to it.'
  };

  var KEYS = {
    tab: 'Optional API and publishing credentials are kept in memory for this tab only and are not written to browser storage.',
    app: 'Optional API and publishing credentials are kept in memory until you close drafti.ng and are never written to this device.',
    server: 'A key you type is kept for this tab only, unless you choose Save to your account: then it is kept there, encrypted, and used from the server, never sent back to this page.',
    kept: 'Keys kept on your account are encrypted on drafti.ng’s server and never sent back to this page: AI calls go through the server with them.'
  };

  var CREDENTIALS = {
    tab: 'Credentials are session-only. Closing this tab forgets API, Ghost and LinkedIn secrets.',
    app: 'Credentials are session-only. Closing drafti.ng forgets API, Ghost and LinkedIn secrets.',
    server: 'Closing this tab forgets the API, Ghost and LinkedIn secrets typed here. A key kept on the server stays there until you delete it.',
    kept: 'Closing this tab forgets the Ghost and LinkedIn secrets and any key typed here. Your key kept on the server stays there, encrypted, until you delete it.'
  };

  function credentials(ctx) {
    return ctx.keptKey ? CREDENTIALS.kept : CREDENTIALS.server;
  }

  function keys(ctx) {
    return ctx.keptKey ? KEYS.kept : KEYS.server;
  }

  /** { drafts, keys, credentials }: the Drafts tab's line, the AI tab's opening note and its note on secrets. */
  function words(context) {
    var ctx = context || {};
    var account = Boolean(ctx.hosted && ctx.signedIn);
    var drafts = DRAFTS.device;
    if (ctx.hosted) drafts = account ? DRAFTS.signedIn : DRAFTS.signedOut;
    var own = ctx.desktop ? 'app' : 'tab';
    var offline = ctx.provider && ctx.provider !== 'none' ? OFFLINE.withProvider : OFFLINE.alone;
    return {
      drafts: drafts,
      keys: offline + ' ' + (account ? keys(ctx) : KEYS[own]),
      credentials: account ? credentials(ctx) : CREDENTIALS[own]
    };
  }

  var WriteOnStorageWords = { words: words };

  root.WriteOnStorageWords = WriteOnStorageWords;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnStorageWords;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
