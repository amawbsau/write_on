'use strict';

// The brief, the marketing checks and the AI sceptic and persona readers are cut (stream #420, removal
// 13; docs/CUT.md), in jsdom: the Lab keeps a plain switch for the clear writing checks, which reads and
// writes the same meta.clearWriting. A draft with a stored brief opens with the kept checks working and
// asks what a draft without one is asked; its brief, readers and backed claims, and the glossary in the
// settings, are carried untouched through editing, the switch, a sync and a conflict's copy; and no AI
// request carries any of it.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var byId = appDom.byId;
var shown = appDom.shown;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
// As stored before the cut, with a field, a role and a length the app never knew.
var LEFT = {
  brief: {
    audience: 'own', audienceOwn: 'THE-AUDIENCE', awareness: 'problem', problem: 'THE-PROBLEM', oneThing: 'THE-ONE-THING. In two sentences.',
    proof: 'THE-PROOF ' + 'x'.repeat(700), callToAction: 'THE-CALL', tone: 'THE-TONE', later: { a: 1 }
  },
  readers: [{ role: 'blocks', who: 'THE-READER', cares: 'THE-CARE', later: 1 }, { role: 'audits', who: 'Auditor' }],
  backedClaims: ['the best', 'zero carbon']
};
var MARK = /THE-(AUDIENCE|PROBLEM|ONE-THING|PROOF|CALL|TONE|READER|CARE)/;

// Every kept check has something to ask here, and so had every cut one.
var TEXT = [
  ['h1', 'Warm homes'],
  ['p', 'We are delighted to tell you that our excellent team can now deliver the best zero carbon homes with MVHR to a lot of people in Wales. We love it.'],
  ['h2', 'The team'],
  ['p', 'We listen to what people want and work with them from the start to the end of the project, with care and attention to all the details that matter to them.'],
  ['p', 'If you have any questions, don’t hesitate to get in touch.']
];
var KEPT = [
  'point: ¶ 1“We are delighted”: a slow start. Could you open with the point instead?',
  'vague: ¶ 1“excellent”, “a lot of”: how much, how many, or what exactly? Give the number or the telling detail.',
  'end: ¶ 3“any questions”, “don’t hesitate”, “get in touch”: a weak ending. What is the next step for the reader, and when? The last thing they read is what they remember.',
  'buzzwords: ¶ 1“deliver”: would “make” or “create” do?',
  'stick: ¶ 1No example, no number and no story anywhere in this piece. Could you add one, so it sticks?',
  'opening: ¶ 1The first sentence runs to 27 words. Its one job is to get the second read: could it be shorter?'
];
var KEPT_LENSES = ['point', 'vague', 'end', 'buzzwords', 'stick', 'opening'];
var CUT_LENSES = ['claims', 'benefits', 'jargon', 'compare'];

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function draft(id, meta) {
  return {
    id: id, title: 'Warm homes', updatedAt: id === 'doc-a' ? 2 : 1, overflow: [], meta: clone(meta || {}),
    blocks: TEXT.map(function (t, i) { return { id: id + '-b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
}

function open(docs, options) {
  var opts = options || {};
  var ctx = appDom.open({
    drafts: { activeDocId: docs[0].id, docs: docs }, settings: opts.settings,
    beforeParse: opts.server ? function (win) { win.fetch = opts.server.fetch; } : undefined
  });
  ctx.App.toggleLabDrawer(true);
  return ctx;
}

async function run(docs, options, body) {
  var ctx = open(docs, options);
  try {
    await body(ctx);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

function left(meta) {
  return clone({ brief: meta.brief, readers: meta.readers, backedClaims: meta.backedClaims });
}

async function storedDocs(ctx) {
  await appDom.settle(ctx);
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs;
}

function lenses(ctx) {
  return Array.from(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens]'), function (c) { return c.getAttribute('data-lens'); });
}

/** What the clear writing checks ask, as the cards say it. */
function asked(ctx) {
  return Array.from(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens]')).filter(function (c) { return KEPT_LENSES.indexOf(c.getAttribute('data-lens')) !== -1; })
    .map(function (c) { return c.getAttribute('data-lens') + ': ' + c.querySelector('.wo-finding-place').textContent + c.querySelector('.wo-card-text').textContent; }).sort();
}

function flip(ctx) {
  byId(ctx, 'labClearWritingToggle').click();
}

/** Everything a reader of the page can be shown: its text, and the names its controls carry. */
function words(ctx) {
  var page = ctx.doc.body.cloneNode(true);
  Array.from(page.querySelectorAll('script, style')).forEach(function (n) { n.remove(); });
  var named = Array.from(page.querySelectorAll('*'), function (n) {
    return ['title', 'aria-label', 'placeholder', 'value'].map(function (a) { return n.getAttribute(a) || ''; }).join(' ');
  });
  return page.textContent + ' ' + named.join(' ');
}

/** An edit in Source view, which makes the draft again from its text. */
function editInSource(ctx, from, to) {
  byId(ctx, 'sourceToggleBtn').click();
  var source = byId(ctx, 'sourceTextarea');
  assert.doesNotMatch(source.value, MARK, 'none of it is in the text');
  source.value = source.value.replace(from, to);
  source.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  byId(ctx, 'sourceToggleBtn').click();
}

test('nothing of the brief, the marketing checks or the AI readers is in the app, though the draft holds all of it', async function () {
  await run([draft('doc-a', Object.assign({ clearWriting: true }, LEFT))], { settings: { skimView: true, jargonGlossary: [{ term: 'THE-TERM', gloss: 'x' }] } }, async function (ctx) {
    ['Brief', 'Readers', 'BriefReadersUi', 'Jargon'].forEach(function (name) { assert.equal(ctx.win['WriteOn' + name], undefined, name); });
    assert.equal(ctx.doc.querySelector('[id^="brief"], [id^="labBrief"], [id^="aiReaders"], [id^="aiPersona"], [id^="aiSceptic"], [id^="labYouWe"], #labMarketing, #labBackedClaims, #settingJargonGlossary'), null);
    assert.deepEqual(lenses(ctx).filter(function (l) { return CUT_LENSES.indexOf(l) !== -1; }), []);
    byId(ctx, 'settingsBtn').click();
    byId(ctx, 'closeSettingsBtn').click();
    byId(ctx, 'labIdeasBtn').click();
    var gone = /\bbrief\b|marketing checks|sceptic’s objections|read as:|you vs we|jargon|your glossary|\bgloss\b|call to action|your one thing|compared with what|so what\?|who else says so|backed in this draft|backed:|claims? that need|THE-TERM/i;
    ['cards', 'scaffolds', 'headlines', 'ladder'].forEach(function (tab) {
      ctx.doc.querySelector('[data-ideas-tab="' + tab + '"]').click();
      var said = words(ctx);
      assert.equal((said.match(gone) || [''])[0], '', tab);
      assert.doesNotMatch(said, MARK, tab);
    });
    ctx.App.setViewMode('skim');
    assert.doesNotMatch(byId(ctx, 'skimView').textContent, MARK);
    ctx.win.WriteOnCommands.COMMANDS.forEach(function (c) { assert.doesNotMatch(c.label + ' ' + (c.words || ''), /\bbrief\b|sceptic|persona|jargon|glossar|claims/i, c.id); });
  });
});

test('the kept checks ask what they asked before the cut, and nothing more for a stored brief', async function () {
  await run([draft('doc-a', { clearWriting: true })], {}, async function (ctx) {
    assert.deepEqual(asked(ctx), KEPT.slice().sort());
  });
  await run([draft('doc-a', Object.assign({ clearWriting: true }, LEFT))], {}, async function (ctx) {
    assert.deepEqual(asked(ctx), KEPT.slice().sort());
  });
});

test('the switch is each draft’s own: on, its checks ask, count and are named; off, they go at once', async function () {
  await run([draft('doc-a', LEFT), draft('doc-b')], {}, async function (ctx) {
    var box = byId(ctx, 'labClearWritingToggle');
    var badge = function () { return Number(byId(ctx, 'labBadge').textContent); };
    var named = function () { return Boolean(byId(ctx, 'labLensLegend').querySelector('[data-lens="vague"]')); };
    assert.equal(box.closest('label').textContent, 'Clear writing checks');
    assert.deepEqual([box.checked, asked(ctx).length, named(), shown(ctx, 'labIdeasBtn')], [false, 0, false, false], 'a brief alone turns nothing on');
    var before = badge();
    flip(ctx);
    assert.deepEqual([box.checked, asked(ctx).length, named(), shown(ctx, 'labIdeasBtn')], [true, 6, true, true]);
    assert.equal(badge(), before + 6, 'the Lab’s count has them');
    ctx.App.switchDraft('doc-b');
    assert.deepEqual([box.checked, asked(ctx).length, badge(), shown(ctx, 'labIdeasBtn')], [false, 0, before, false], 'the other draft stays off');
    ctx.App.createNewDraft();
    assert.equal(box.checked, false, 'a new draft starts with them off');
    ctx.App.switchDraft('doc-a');
    assert.equal(box.checked, true);
    var docs = await storedDocs(ctx);
    assert.deepEqual(docs.map(function (d) { return [d.id === 'doc-a', d.meta.clearWriting]; }).filter(function (p) { return p[1] !== undefined; }), [[true, true]]);
    flip(ctx);
    assert.deepEqual([box.checked, asked(ctx).length, named(), badge()], [false, 0, false, before]);
    assert.equal((await storedDocs(ctx)).some(function (d) { return 'clearWriting' in d.meta; }), false, 'off stores nothing');
  });
});

[true, false].forEach(function (on) {
  test('with its checks ' + (on ? 'on' : 'off') + ', a draft’s stored brief, readers and backed claims are the same after editing, the switch, a tick and a reload', async function () {
    var meta = Object.assign(on ? { clearWriting: true } : {}, LEFT);
    var kept;
    await run([draft('doc-a', meta)], {}, async function (ctx) {
      assert.equal(byId(ctx, 'labClearWritingToggle').checked, on);
      assert.equal(asked(ctx).length, on ? 6 : 0);
      editInSource(ctx, 'We love it.', 'We like it.');
      assert.deepEqual(left(ctx.App.getDoc().meta), LEFT);
      flip(ctx);
      flip(ctx);
      // A thing to verify ticked and unticked again: its words join the claims ticked before, and leave them.
      var tick = function () { return byId(ctx, 'labVerifyList').querySelector('[data-verify-key="name:wales"] input'); };
      tick().click();
      assert.deepEqual(clone(ctx.App.getDoc().meta.backedClaims), LEFT.backedClaims.concat('wales'));
      tick().click();
      byId(ctx, 'backupDraftsBtn').click();
      kept = await storedDocs(ctx);
      assert.match(JSON.stringify(kept[0].blocks), /We like it/);
      assert.deepEqual(left(kept[0].meta), LEFT);
      assert.equal(kept[0].meta.clearWriting, on ? true : undefined);
    });
    await run(kept, {}, async function (ctx) {
      assert.deepEqual(left(ctx.App.getDoc().meta), LEFT);
      assert.equal(byId(ctx, 'labClearWritingToggle').checked, on);
      assert.equal(asked(ctx).length, on ? 6 : 0);
    });
  });
});

test('a brief that was never one is carried as it is, and a switch that isn’t true reads as off', async function () {
  await run([draft('doc-a', { brief: 'not a brief', readers: 7, clearWriting: 'yes' })], {}, async function (ctx) {
    assert.equal(byId(ctx, 'labClearWritingToggle').checked, false);
    editInSource(ctx, 'We love it.', 'We like it.');
    flip(ctx);
    assert.deepEqual((await storedDocs(ctx))[0].meta, Object.assign({}, (await storedDocs(ctx))[0].meta, { brief: 'not a brief', readers: 7, clearWriting: true }));
  });
});

test('on the hosted app the brief goes to the account and comes back as it was, the switch and edits with it, and a conflict’s copy has it too', async function () {
  var server = fakeServer(WRITER);
  await run([draft('doc-a', Object.assign({ clearWriting: true }, LEFT))], { server: server }, async function (ctx) {
    await ctx.App.getState().accountReady;
    await ctx.App.syncNow();
    var there = function () { return Object.values(server.drafts); };
    assert.equal(there().length, 1);
    assert.deepEqual(left(there()[0].meta), LEFT);
    assert.equal(there()[0].meta.clearWriting, true);

    flip(ctx);
    await appDom.settle(ctx);
    await ctx.App.syncNow();
    assert.deepEqual(left(there()[0].meta), LEFT);
    assert.equal('clearWriting' in there()[0].meta, false, 'the switch goes to the account');

    // Another device turns the checks on again and edits; this one shows it, the brief untouched.
    var d = there()[0];
    server.save({ id: d.id, base: d.head, title: d.title, text: d.text.replace('We love it.', 'We like it.'), meta: Object.assign({}, d.meta, { clearWriting: true }) });
    await ctx.App.syncNow();
    assert.equal(byId(ctx, 'labClearWritingToggle').checked, true);
    assert.equal(asked(ctx).length, 6);
    assert.deepEqual(left(ctx.App.getDoc().meta), LEFT);

    // Both change it before either syncs: both versions are kept, each with the brief.
    d = there()[0];
    server.save({ id: d.id, base: d.head, title: d.title, text: d.text.replace('We like it.', 'We loathe it.'), meta: d.meta });
    editInSource(ctx, 'We like it.', 'We adore it.');
    await appDom.settle(ctx);
    await ctx.App.syncNow();
    await ctx.App.syncNow();
    assert.equal(there().length, 2);
    there().concat(await storedDocs(ctx)).forEach(function (x) { assert.deepEqual(left(x.meta), LEFT); });
  });
});

test('no AI request carries a brief or its readers: the reader’s report, the headline takes and the style review', async function () {
  await run([draft('doc-a', Object.assign({ clearWriting: true }, LEFT))], { settings: { jargonGlossary: [{ term: 'THE-TERM', gloss: 'x' }] } }, async function (ctx) {
    var sent = [];
    Object.assign(ctx.App.getState().settings, { provider: 'openai', apiKey: 'stand-in-not-a-key', model: 'gpt-test' });
    ctx.win.fetch = async function (url, init) {
      sent.push(init.body);
      var reply = JSON.stringify({ saying: 'Hm.', comments: [], takes: ['Warm at last'], findings: [] });
      return { ok: true, status: 200, text: async function () { return JSON.stringify({ choices: [{ message: { content: reply } }] }); } };
    };
    assert.equal(ctx.App.askAiReader, undefined, 'the sceptic and the persona have no way in');
    await ctx.App.askReadersReport();
    byId(ctx, 'labIdeasBtn').click();
    ctx.doc.querySelector('[data-ideas-tab="headlines"]').click();
    await ctx.App.askAiTakes();
    assert.equal(sent.length, 2);
    byId(ctx, 'aiStyleReviewBtn').click();
    await appDom.settle(ctx);
    sent.forEach(function (body) {
      assert.doesNotMatch(body, MARK);
      assert.doesNotMatch(body, /(the|its|this) brief\b|THE-TERM/i);
      assert.match(body, /We are delighted to tell you/);
    });
  });
});

test('the glossary stays in the settings as it was, entries and all, through a change of another setting', async function () {
  var terms = [{ term: 'MVHR', gloss: 'fresh air', later: 1 }, { term: 'mvhr', gloss: 'again' }, 'a line'];
  await run([draft('doc-a')], { settings: { jargonGlossary: terms } }, async function (ctx) {
    byId(ctx, 'settingAiFeedbackOnly').click();
    await appDom.settle(ctx);
    var stored = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings));
    assert.equal(stored.aiFeedbackOnly, true, 'the settings were written');
    assert.deepEqual(stored.jargonGlossary, terms);
  });
  await run([draft('doc-a')], { settings: { jargonGlossary: 'not a list' } }, async function (ctx) {
    assert.deepEqual(clone(ctx.App.getState().settings.jargonGlossary), [], 'what is no list is none, as before');
  });
});
