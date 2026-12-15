'use strict';

// True words about where drafts and keys are kept (slice DR3, issue #21; the design review's
// findings 1 and 10), in jsdom against the stand-in server: opened as a file, Settings says drafts
// stay on this device and keys in the tab, as before; on the hosted app, signed out, that signing
// in keeps drafts on the account too; signed in, that they sync, and that a key may be kept on the
// server (ADR 0006, decision 7). The Account tab leads with who is signed in and when the drafts
// last synced; signing out says it leaves the drafts here; offline it says so in one line; dates
// read as the save status writes them; a person's own settings come before Invitations. The words
// are read as a person sees them: hidden parts left out.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };

function open(server, url) {
  var dom = appDom.openApp({
    url: url || 'http://localhost/',
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      if (server) win.fetch = server.fetch;
    }
  });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

function settle() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }
async function ready(ctx) { await ctx.App.getState().accountReady; await settle(); }
function $(ctx, id) { return ctx.doc.getElementById(id); }
async function click(ctx, id) { $(ctx, id).click(); await settle(); }

/** The text a person sees in `node`: hidden elements left out, white space as one space. */
function seen(node) {
  if (node.nodeType === 3) return node.textContent;
  if (node.nodeType !== 1 || node.classList.contains('wo-hidden') || node.hidden) return '';
  if (/^(SCRIPT|STYLE|TEMPLATE|SELECT|OPTION)$/.test(node.tagName)) return '';
  var text = Array.prototype.map.call(node.childNodes, seen).join('');
  return /^(P|DIV|SECTION|H3|H4|LI|BUTTON|LABEL|DETAILS|SUMMARY)$/.test(node.tagName) ? ' ' + text + ' ' : text;
}
function words(ctx, id) { return seen($(ctx, id)).replace(/\s+/g, ' ').trim(); }

async function openTab(ctx, tab) {
  await click(ctx, 'settingsBtn');
  await click(ctx, 'settingsTab-' + tab);
}

test('opened as a file, drafts stay on this device and keys in the tab, as before', async function () {
  var ctx = open(null, 'file:///write_on.html');
  await ready(ctx);
  await openTab(ctx, 'drafts');
  assert.match(words(ctx, 'settingsPanel-drafts'), /^Drafts are saved as you write, on this device only\. A backup is/);
  await openTab(ctx, 'ai');
  var ai = words(ctx, 'settingsPanel-ai');
  assert.match(ai, /Works 100% offline with built-in rules by default\. Optional API and publishing credentials are kept in memory for this tab only/);
  assert.match(ai, /Credentials are session-only\. Closing this tab forgets API, Ghost and LinkedIn secrets\./);
  assert.doesNotMatch(ai, /Save to your account/);
  await appDom.closeApp(ctx.dom);
});

test('with a provider chosen, Settings never says "100% offline"', async function () {
  var ctx = open(null, 'file:///write_on.html');
  await ready(ctx);
  await openTab(ctx, 'ai');
  var select = $(ctx, 'settingProvider');
  select.value = 'openai';
  select.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  await settle();
  var ai = words(ctx, 'settingsPanel-ai');
  assert.doesNotMatch(ai, /100%/);
  assert.match(ai, /With a provider chosen below, what you ask the AI about is sent to it\./);
  await appDom.closeApp(ctx.dom);
});

test('hosted and signed out: drafts are on this device, and signing in keeps them on the account too', async function () {
  var ctx = open(fakeServer(null));
  await ready(ctx);
  await openTab(ctx, 'drafts');
  assert.match(words(ctx, 'settingsPanel-drafts'), /^Drafts are saved as you write, on this device\. Sign in to keep them on your account too\./);
  await openTab(ctx, 'account');
  var account = words(ctx, 'settingsPanel-account');
  assert.match(account, /^No one is signed in on this device\. Sign in with the passkey/, 'the tab leads with what it is');
  assert.doesNotMatch(account, /stay on this device as well/);
  await appDom.closeApp(ctx.dom);
});

test('hosted and signed in: drafts sync, a key may be kept on the server, and nothing says session-only', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  await ctx.App.syncNow();
  await openTab(ctx, 'drafts');
  assert.match(words(ctx, 'settingsPanel-drafts'), /^Drafts are saved as you write, on this device and on your account, and sync between your devices\./);
  await openTab(ctx, 'ai');
  var select = $(ctx, 'settingProvider');
  select.value = 'anthropic';
  select.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  await settle();
  var ai = words(ctx, 'settingsPanel-ai');
  assert.match(ai, /A key you type is kept for this tab only, unless you choose Save to your account: then it is kept there, encrypted, and used from the server, never sent back to this page\./);
  assert.match(ai, /Save to your account/);
  assert.doesNotMatch(ai, /session-only|not written to browser storage|100%/);
  assert.match(ai, /A key kept on the server stays there until you delete it\./);

  $(ctx, 'settingApiKey').value = 'sk-ant-kept-key-123';
  $(ctx, 'settingApiKey').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  await click(ctx, 'aiStoreKeyBtn');
  var kept = words(ctx, 'settingsPanel-ai');
  assert.match(kept, /Your key kept on the server stays there, encrypted, until you delete it\./);
  assert.match(kept, /Keys kept on your account are encrypted on Write_On’s server and never sent back to this page/);
  await appDom.closeApp(ctx.dom);
});

test('signed in, the Account tab leads with who and when the drafts synced; signing out says it leaves them here', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  await ctx.App.syncNow();
  await openTab(ctx, 'account');
  var account = words(ctx, 'settingsPanel-account');
  assert.match(account, /^Signed in as Writer · synced at \d\d:\d\d Sign out Signing out leaves your drafts on this device\./);
  assert.doesNotMatch(account, /No one is signed in|stay on this device as well|Drafts synced at/);
  await appDom.closeApp(ctx.dom);
});

test('offline, the Account tab says so in one line, with no "try again"', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  await ctx.App.syncNow();
  server.down = true;
  await ctx.App.syncNow();
  await openTab(ctx, 'account');
  var account = words(ctx, 'settingsPanel-account');
  assert.equal(account.split('Offline').length - 1, 1, 'one line about it: ' + account);
  assert.match(account, /Offline\. Changes are saved here and will sync when you’re back\./);
  assert.doesNotMatch(account, /try again|Can’t reach/i);
  server.down = false;
  await ctx.App.syncNow();
  assert.doesNotMatch(words(ctx, 'settingsPanel-account'), /Offline/, 'back online, the line goes');
  await appDom.closeApp(ctx.dom);
});

test('an invitation leads with its welcome, not "No one is signed in"', async function () {
  var ctx = open(fakeServer(null), 'http://localhost/#invite=abcdefghijklmnopqrstuvwx');
  await ready(ctx);
  var account = words(ctx, 'settingsPanel-account');
  assert.match(account, /^You’ve been invited to Write_On\./);
  assert.doesNotMatch(account, /No one is signed in/);
  await appDom.closeApp(ctx.dom);
});

test('passkeys\' dates read as the save status writes them, and a person\'s own settings come before Invitations', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  await openTab(ctx, 'account');
  await settle();
  var passkeys = words(ctx, 'accountPasskeys');
  assert.match(passkeys, /made \d{1,2} [A-Z][a-z]{2} \d{4}; last used \d{1,2} [A-Z][a-z]{2} \d{4}/);
  assert.doesNotMatch(passkeys, /\d{4}-\d\d-\d\d/);
  var settings = ctx.doc.querySelector('[data-account-with="signedIn"]');
  var admin = $(ctx, 'accountAdmin');
  assert.ok(settings.compareDocumentPosition(admin) & ctx.win.Node.DOCUMENT_POSITION_FOLLOWING, 'Invitations come after the account settings');
  await appDom.closeApp(ctx.dom);
});
