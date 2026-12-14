'use strict';

// The reader's report (writing help item 12), in jsdom. A Lab fold asks the author's chosen AI
// provider what the draft is saying, with up to five comments pinned to phrases it quotes; each
// comment has Show me. Whatever the provider answers, comments whose words aren't in the draft
// go and no replacement wording is shown. Nothing is sent without a provider; no journey reaches
// a real one (the provider is a stand-in fetch).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var ESSAY = '# Houses\n\nTimber houses last longer than brick houses. Here is why.\n\n' +
  'This matters because damp rots walls.\n\n{~~A ghosted aside about slate.~~}\n';

function settle(ms) {
  return new Promise(function (r) { setTimeout(r, ms || 200); });
}

async function open() {
  var dom = appDom.openApp({ storage: {}, beforeParse: function (win) { appDom.stubBrowserServices(win); } });
  var win = dom.window;
  var ctx = { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
  await ctx.App.getState().recoveryReady;
  var essay = ctx.Core.parseWorkingMarkdown(ESSAY, { title: 'Houses' });
  ctx.App.getState().docs.unshift(essay);
  ctx.App.switchDraft(essay.id);
  await settle();
  return ctx;
}

async function close(ctx) {
  await settle();
  ctx.dom.window.close();
}

function texts(nodes) {
  return Array.prototype.map.call(nodes, function (n) { return n.textContent.replace(/\s+/g, ' ').trim(); });
}

function toasts(ctx) {
  return texts(ctx.doc.querySelectorAll('#toastContainer .wo-toast'));
}

function aiAnswer(ctx, content) {
  var asked = [];
  var s = ctx.App.getState().settings;
  s.provider = 'openai';
  s.apiKey = 'sk-test';
  s.model = 'gpt-test';
  ctx.win.fetch = async function (url, init) {
    asked.push({ url: String(url), body: JSON.parse(init.body) });
    return { ok: true, status: 200, text: async function () { return JSON.stringify({ choices: [{ message: { content: content } }] }); } };
  };
  return asked;
}

var ANSWER = JSON.stringify({
  saying: 'Timber houses outlast brick ones because damp rots walls. A better title: "Timber Wins".',
  comments: [
    { quote: 'Here is why', comment: 'A reader expects the reason next. Is it the damp?', suggestion: 'Here is the reason' },
    { quote: 'damp rots walls', comment: 'Which walls: brick or timber?', rewrite: 'Damp rots brick walls.' },
    { quote: 'stone lasts forever', comment: 'Not in this draft.' },
    { quote: 'Timber houses', comment: 'Try: "Wooden homes".' }
  ]
});

function openFold(ctx) {
  ctx.App.toggleLabDrawer(true);
  var fold = ctx.doc.getElementById('labReader');
  fold.open = true;
  return fold;
}

test('the Lab folds a reader’s report away; it says it sends the draft to the AI provider', async function () {
  var ctx = await open();
  var fold = openFold(ctx);
  assert.equal(fold.querySelector('summary').textContent.trim(), 'Reader’s report');
  assert.match(fold.textContent, /sends this draft to your AI provider/i);
  assert.match(fold.textContent, /no wording/i);
  assert.ok(ctx.doc.getElementById('readerReportBody').classList.contains('wo-hidden'));
  await close(ctx);
});

test('without an AI provider nothing is sent: it says where to choose one', async function () {
  var ctx = await open();
  var sent = 0;
  ctx.win.fetch = async function () { sent += 1; return { ok: false, status: 500, text: async function () { return ''; } }; };
  openFold(ctx);
  ctx.doc.getElementById('readerReportBtn').click();
  await settle();
  assert.equal(sent, 0);
  assert.match(ctx.doc.getElementById('readerReportStatus').textContent, /Settings/);
  await close(ctx);
});

test('asking sends the active draft, ghosted words left out, and shows what it says and the pinned comments', async function () {
  var ctx = await open();
  var asked = aiAnswer(ctx, ANSWER);
  openFold(ctx);
  ctx.doc.getElementById('readerReportBtn').click();
  await settle();
  assert.equal(asked.length, 1);
  var sent = asked[0].body.messages.map(function (m) { return m.content; }).join('\n');
  assert.match(sent, /what is this piece saying/i);
  assert.match(sent, /Timber houses last longer than brick houses\. Here is why\./);
  assert.doesNotMatch(sent, /slate/, 'ghosted words are not sent');

  assert.ok(!ctx.doc.getElementById('readerReportBody').classList.contains('wo-hidden'));
  assert.equal(ctx.doc.getElementById('readerReportSaying').textContent,
    'Timber houses outlast brick ones because damp rots walls.');
  var items = ctx.doc.querySelectorAll('#readerReportList .wo-reader-item');
  assert.deepEqual(texts(Array.prototype.map.call(items, function (li) { return li.querySelector('.wo-reader-quote'); })),
    ['Here is why', 'damp rots walls']);
  assert.deepEqual(texts(Array.prototype.map.call(items, function (li) { return li.querySelector('.wo-reader-comment'); })),
    ['A reader expects the reason next. Is it the damp?', 'Which walls: brick or timber?']);
  var page = ctx.doc.getElementById('readerReportBody').textContent;
  ['Here is the reason', 'Damp rots brick walls', 'Wooden homes', 'Timber Wins', 'stone'].forEach(function (w) {
    assert.ok(page.indexOf(w) === -1, w + ' is wording or not in the draft, so not shown');
  });
  var toast = toasts(ctx).join(' | ');
  assert.match(toast, /Reader’s report: 2 comments/);
  assert.match(toast, /1 left out: their words aren’t in this draft/);
  assert.match(toast, /suggested wordings? cut/);
  await close(ctx);
});

test('Show me goes to the comment’s paragraph; a comment whose words are edited away goes', async function () {
  var ctx = await open();
  aiAnswer(ctx, ANSWER);
  openFold(ctx);
  await ctx.App.askReadersReport();
  var doc = ctx.App.getState().docs[0];
  var target = doc.blocks.filter(function (b) { return /damp/.test(b.variants[0]); })[0];
  var blk = ctx.doc.querySelector('.wo-block[data-block-id="' + target.id + '"]');
  var show = ctx.doc.querySelectorAll('#readerReportList .wo-reader-item button')[1];
  assert.match(show.getAttribute('aria-label'), /Show me .*damp rots walls/);
  show.click();
  assert.ok(blk.classList.contains('is-pulse'));

  target.variants[0] = 'This matters because wet ruins walls.';
  ctx.App.renderReadersReport();
  assert.equal(ctx.doc.querySelectorAll('#readerReportList .wo-reader-item').length, 1);
  assert.match(ctx.doc.getElementById('readerReportStatus').textContent, /1 comment no longer matches/);
  await close(ctx);
});

test('the report belongs to its draft; an answer that isn’t a report says so and shows nothing', async function () {
  var ctx = await open();
  aiAnswer(ctx, ANSWER);
  openFold(ctx);
  await ctx.App.askReadersReport();
  var other = ctx.Core.parseWorkingMarkdown('# Other\n\nSomething else.\n', { title: 'Other' });
  ctx.App.getState().docs.unshift(other);
  ctx.App.switchDraft(other.id);
  await settle();
  ctx.App.renderReadersReport();
  assert.ok(ctx.doc.getElementById('readerReportBody').classList.contains('wo-hidden'));

  aiAnswer(ctx, 'I cannot help with that.');
  await ctx.App.askReadersReport();
  assert.ok(ctx.doc.getElementById('readerReportBody').classList.contains('wo-hidden'));
  assert.match(toasts(ctx).join(' | '), /no report/);
  await close(ctx);
});

test('a provider that fails leaves the report as it was and says so', async function () {
  var ctx = await open();
  aiAnswer(ctx, ANSWER);
  openFold(ctx);
  ctx.win.fetch = async function () { throw new Error('offline'); };
  await ctx.App.askReadersReport();
  assert.ok(ctx.doc.getElementById('readerReportBody').classList.contains('wo-hidden'));
  assert.match(toasts(ctx).join(' | '), /didn’t answer/);
  assert.equal(ctx.doc.getElementById('readerReportBtn').disabled, false);
  await close(ctx);
});

test('the palette asks for a reader’s report: it opens the Lab at the fold', async function () {
  var ctx = await open();
  var asked = aiAnswer(ctx, ANSWER);
  var cmd = ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'tools.readersReport'; })[0];
  ctx.App.runCommand(cmd);
  await settle();
  assert.ok(ctx.App.getState().labOpen);
  assert.ok(ctx.doc.getElementById('labReader').open);
  assert.equal(asked.length, 1);
  await close(ctx);
});

// WH12b: the owner's case. A recorded Anthropic Messages reply from a current Claude model, as it
// comes when the request leaves `thinking` out: a thinking block first, then the text. The key is a
// stand-in; nothing reaches Anthropic.
function claudeAnswer(ctx, text, stopReason) {
  var asked = [];
  var s = ctx.App.getState().settings;
  s.provider = 'anthropic';
  s.apiKey = 'stand-in-not-a-key';
  s.model = 'claude-opus-5-5';
  var reply = {
    id: 'msg_recorded', type: 'message', role: 'assistant', model: 'claude-opus-5-5',
    content: [{ type: 'thinking', thinking: '', signature: 'recorded' }, { type: 'text', text: text }],
    stop_reason: stopReason || 'end_turn', stop_details: null,
    usage: { input_tokens: 300, output_tokens: 1200 }
  };
  ctx.win.fetch = async function (url, init) {
    asked.push({ url: String(url), body: JSON.parse(init.body) });
    return { ok: true, status: 200, text: async function () { return JSON.stringify(reply); } };
  };
  return asked;
}

test('a Claude reply with a thinking block first shows the report (WH12b)', async function () {
  var ctx = await open();
  var asked = claudeAnswer(ctx, '```json\n' + ANSWER + '\n```');
  openFold(ctx);
  ctx.doc.getElementById('readerReportBtn').click();
  await settle();
  assert.equal(asked.length, 1);
  assert.equal(asked[0].url, 'https://api.anthropic.com/v1/messages');
  assert.equal(asked[0].body.max_tokens, 8000, 'room for the thinking and the report (WH12c)');
  assert.ok(!ctx.doc.getElementById('readerReportBody').classList.contains('wo-hidden'));
  assert.equal(ctx.doc.getElementById('readerReportSaying').textContent,
    'Timber houses outlast brick ones because damp rots walls.');
  assert.equal(ctx.doc.querySelectorAll('#readerReportList .wo-reader-item').length, 2);
  assert.match(toasts(ctx).join(' | '), /Reader’s report: 2 comments/);
  await close(ctx);
});

test('a Claude reply cut off at its token limit says so and leaves the report as it was (WH12b)', async function () {
  var ctx = await open();
  claudeAnswer(ctx, ANSWER.slice(0, 60), 'max_tokens');
  openFold(ctx);
  var report = await ctx.App.askReadersReport();
  assert.equal(report, null);
  assert.ok(ctx.doc.getElementById('readerReportBody').classList.contains('wo-hidden'));
  var toast = toasts(ctx).join(' | ');
  assert.match(toast, /cut off before it finished/);
  assert.doesNotMatch(toast, /didn’t answer/);
  assert.equal(ctx.doc.getElementById('readerReportBtn').disabled, false);

  claudeAnswer(ctx, '');
  await ctx.App.askReadersReport();
  assert.match(toasts(ctx).join(' | '), /no text in it/);
  await close(ctx);
});
