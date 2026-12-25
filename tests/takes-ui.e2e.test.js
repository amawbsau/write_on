'use strict';

// What a writer does with the open take (src/takes-ui.js, ADR 0037), in jsdom: adding takes, asking
// for more, clearing the suggested ones, linking choices, the Word and Sentence tabs, blind A/B,
// removing and keeping a take, and the guards for when there is no take to act on. The popover's own
// drawing is in tests/alternatives.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;
var shown = appDom.shown;

function block(id, takes, active) {
  return { id: id, type: 'p', variants: takes, activeVariant: active || 0 };
}

async function using(blocks, run, settings) {
  var ctx = appDom.open({
    width: 1400,
    drafts: [{ id: 'doc-a', title: 'Boats', updatedAt: 2, overflow: [], meta: {}, blocks: blocks }],
    settings: settings
  });
  try {
    await run(ctx);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

function draft(ctx) {
  var state = ctx.App.getState();
  return state.docs.filter(function (d) { return d.id === state.activeDocId; })[0];
}

function raw(ctx, i) {
  var blk = draft(ctx).blocks[i || 0];
  return blk.variants[blk.activeVariant];
}

function stashed(ctx) {
  return Array.from(draft(ctx).overflow, function (card) { return card.text; });
}

function toasts(ctx) {
  return byId(ctx, 'toastContainer').textContent;
}

/** Open the first word's takes in the first paragraph. */
function openWord(ctx) {
  ctx.doc.querySelector('.wo-alt').click();
  return ctx.App.getState().altTarget;
}

var WORD = 'The {old || >new} boat sails.';

test('every action on a take does nothing while no take is open', async function () {
  await using([block('b0', ['A boat.'])], async function (ctx) {
    var App = ctx.App;
    assert.deepEqual(Array.from(App.appendAltOptions(['x'])), []);
    assert.equal(App.clearBotAlternatives(), false);
    assert.equal(App.linkInlineChords(), false);
    App.switchAltGranularityTab('word');
    assert.equal(App.startBlindSettle(), false);
    assert.equal(App.chooseBlindCandidate('left'), false);
    assert.equal(App.settleActiveAlt(false), false);
    assert.deepEqual(Array.from(await App.triggerSuggestForCurrentAlt('')), []);
    assert.equal(raw(ctx), 'A boat.');
  });
});

test('and nothing when the take it names has gone from the draft', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    var App = ctx.App;
    var targets = [{ mode: 'inline', blockId: 'gone', altId: 'x' }, { mode: 'block', blockId: 'gone' }];
    for (var i = 0; i < targets.length; i += 1) {
      App.getState().altTarget = targets[i];
      assert.deepEqual(Array.from(App.appendAltOptions(['x'])), []);
      assert.equal(App.clearBotAlternatives(), false);
      assert.equal(App.linkInlineChords(), false);
      assert.equal(App.startBlindSettle(), false);
      assert.equal(App.settleActiveAlt(false), false);
      assert.deepEqual(Array.from(await App.triggerSuggestForCurrentAlt('')), []);
    }
    assert.equal(raw(ctx), WORD);
  });
});

test('typed takes are added once each, in place of an untouched pair, and repeats are refused', async function () {
  await using([block('b0', ['The {old || >old} boat.']), block('b1', ['One.', 'One.']), block('b2', ['Two.', 'Three.'])], async function (ctx) {
    var App = ctx.App;
    openWord(ctx);
    assert.deepEqual(Array.from(App.appendAltOptions(['old', ' grey ', 'grey', ''], true)), ['grey']);
    assert.match(raw(ctx, 0), /\{old \|\| >grey\}/);
    App.openBlockAltPopover('b1');
    assert.deepEqual(Array.from(App.appendAltOptions(['Uno.'], true)), ['Uno.']);
    assert.deepEqual(Array.from(draft(ctx).blocks[1].variants), ['One.', 'Uno.']);
    assert.equal(draft(ctx).blocks[1].activeVariant, 1);
    App.openBlockAltPopover('b2');
    assert.deepEqual(Array.from(App.appendAltOptions(['two.'], true)), []);
    App.appendAltOptions(['Four.'], false);
    assert.equal(draft(ctx).blocks[2].activeVariant, 0);
  });
});

test('Clear suggestions leaves the writer\'s takes, and closes the list when one is left', async function () {
  await using([block('b0', [WORD]), block('b1', ['Mine.', 'Also mine.'])], async function (ctx) {
    var App = ctx.App;
    openWord(ctx);
    App.appendAltOptions(['ancient'], false, 'offline');
    assert.equal(App.clearBotAlternatives(), true);
    assert.match(raw(ctx, 0), /\{old \|\| new\}/);
    assert.match(toasts(ctx), /Cleared AI suggestions/);
    var meta = draft(ctx).meta;
    meta.botOptions.new = 'ai';
    openWord(ctx);
    App.clearBotAlternatives();
    assert.equal(raw(ctx, 0), 'The old boat sails.');
    assert.ok(!shown(ctx, 'altPopover'));

    App.openBlockAltPopover('b1');
    App.appendAltOptions(['Theirs.'], true, true);
    App.clearBotAlternatives();
    assert.deepEqual(Array.from(draft(ctx).blocks[1].variants), ['Mine.', 'Also mine.']);
    assert.ok(shown(ctx, 'altPopover'));
    meta.botOptions['Mine.'] = 'ai';
    meta.botOptions['Also mine.'] = 'ai';
    App.clearBotAlternatives();
    assert.deepEqual(Array.from(draft(ctx).blocks[1].variants), ['Mine.']);
    assert.ok(!shown(ctx, 'altPopover'));
  });
});

test('linked choices switch together, and linking again unlinks', async function () {
  await using([block('b0', ['A {b || c} and a {d || e}.'])], async function (ctx) {
    var App = ctx.App;
    openWord(ctx);
    assert.equal(App.linkInlineChords(), true);
    assert.match(toasts(ctx), /Linked chord #1/);
    var linked = raw(ctx);
    assert.equal(App.linkInlineChords(), true);
    assert.match(toasts(ctx), /Unlinked chord/);
    assert.notEqual(raw(ctx), linked);
    assert.equal(App.linkInlineChords('2'), true);
    assert.match(toasts(ctx), /Linked chord #2/);
    App.getState().altTarget = { mode: 'block', blockId: 'b0' };
    assert.equal(App.linkInlineChords(), false);
  });
});

test('the tabs move between a word, its sentence and its paragraph', async function () {
  await using([block('b0', ['No. The {old || new} boat sails! Then.']), block('b1', ['Plain.'])], async function (ctx) {
    var App = ctx.App;
    openWord(ctx);
    App.switchAltGranularityTab('sentence');
    assert.ok(byId(ctx, 'altTabSentence').classList.contains('is-active'));
    App.switchAltGranularityTab('sentence');
    App.switchAltGranularityTab('word');
    assert.ok(byId(ctx, 'altTabWord').classList.contains('is-active'));
    App.switchAltGranularityTab('paragraph');
    assert.equal(App.getState().altTarget.mode, 'block');
    App.switchAltGranularityTab('word');
    assert.equal(App.getState().altTarget.mode, 'inline');
    App.switchAltGranularityTab('paragraph');
    App.switchAltGranularityTab('sentence');
    assert.equal(App.getState().altTarget.mode, 'block');
    App.switchAltGranularityTab('elsewhere');
    App.openBlockAltPopover('b1');
    App.switchAltGranularityTab('word');
    assert.match(toasts(ctx), /Select any word and press \+ Take/);
  });
});

test('another take on the Sentence tab makes the sentence the take, with the words around it kept', async function () {
  await using([block('b0', ['No. The {old || >new} boat sails! Then {a || b}.'])], async function (ctx) {
    openWord(ctx);
    ctx.App.switchAltGranularityTab('sentence');
    byId(ctx, 'altAnotherBtn').click();
    assert.match(raw(ctx), /^No\. \{The old boat sails! \|\| >The new boat sails!\}/);
    assert.match(raw(ctx), / Then \{a \|\| b\}\.$/, 'a take in another sentence is left as it was');
    assert.deepEqual(stashed(ctx), []);
    assert.doesNotMatch(toasts(ctx), /Overflow/);
  });
});

/** Open the nth word's takes, choose the Sentence tab and press "Write another take". */
function makeSentence(ctx, n) {
  ctx.doc.querySelectorAll('.wo-alt')[n || 0].click();
  ctx.App.switchAltGranularityTab('sentence');
  byId(ctx, 'altAnotherBtn').click();
}

async function sentenceMade(paragraph, n, check) {
  await using([block('b0', [paragraph])], async function (ctx) {
    makeSentence(ctx, n);
    await check(ctx);
  });
}

test('a sentence made a take leaves the takes, links, ghosted text, notes and bold around it as they were', async function () {
  var before = 'First {one || >two} here, {#1:red || >blue}.^[Aside.] {~~Out.~~} **Loud** {p || q}. ';
  var after = ' Then {#1:a || >b}, {~~a secret note~~}and {third || fourth || >fifth}. *Soft* [end]{.marginnote}.';
  await sentenceMade(before + 'The {old || >new} boat sails!' + after, 3, function (ctx) {
    assert.equal(raw(ctx), before + '{The old boat sails! || >The new boat sails!}' + after);
    assert.deepEqual(stashed(ctx), []);
    var open = Array.from(ctx.doc.querySelectorAll('#altOptionsList .wo-alt-option-input'), function (i) { return i.value; });
    assert.deepEqual(open, ['The old boat sails!', 'The new boat sails!'], 'the list is the sentence\'s own');
  });
});

test('what a sentence\'s take can\'t hold goes to Overflow once each, and one Undo brings it all back', async function () {
  var paragraph = 'No. A {red || >blue || green} boat {~~quite slowly~~}and the {#1:old || >new || grey || green} {tug || >ship}^[A side note.] sail. Then {#1:a || >b}.';
  await using([block('b0', [paragraph])], async function (ctx) {
    ctx.doc.querySelectorAll('.wo-alt')[1].click();
    ctx.App.switchAltGranularityTab('sentence');
    assert.equal(raw(ctx), paragraph, 'opening the tab changes nothing');
    assert.deepEqual(stashed(ctx), []);
    assert.equal(byId(ctx, 'altOptionsList').textContent, 'A blue boat and the new ship sail.');
    byId(ctx, 'altAnotherBtn').click();
    assert.equal(raw(ctx), 'No. {A blue boat and the old ship sail. || >A blue boat and the new ship sail.} Then {#1:a || >b}.');
    assert.deepEqual(stashed(ctx).sort(), ['A side note.', 'green', 'grey', 'quite slowly', 'red', 'tug']);
    assert.match(toasts(ctx), /This sentence’s other takes, ghosted text and notes moved to Overflow/);
    assert.equal(ctx.App.performUndo(), true);
    assert.equal(raw(ctx), paragraph);
    assert.deepEqual(stashed(ctx), []);
  });
});

test('only what went to Overflow is named', async function () {
  await sentenceMade('The {old || new} boat {~~x~~}sails.', 0, function (ctx) {
    assert.match(toasts(ctx), /This sentence’s other takes and ghosted text moved to Overflow/);
  });
  await sentenceMade('The {old || >new} {~~very ~~}boat sails.', 0, function (ctx) {
    assert.match(toasts(ctx), /This sentence’s ghosted text moved to Overflow/);
  });
});

test('ghosted text and a picture with no words of its own still go to Overflow, and leave one space', async function () {
  await sentenceMade('The {old || >new} {~~very~~} {~~![](wo-img://p)~~}boat sails.', 0, function (ctx) {
    assert.equal(raw(ctx), '{The old boat sails. || >The new boat sails.}');
    assert.deepEqual(stashed(ctx).sort(), ['![](wo-img://p)', 'very']);
  });
});

test('a take that is only a picture is set aside when the take showing is blank', async function () {
  await sentenceMade('The {old || >new} {![](wo-img://p) || >} boat.', 0, function (ctx) {
    assert.deepEqual(stashed(ctx), ['![](wo-img://p)']);
  });
});

test('a sentence\'s end inside bold words or inside another take is passed over, so neither is broken', async function () {
  await sentenceMade('**One. Two** {old || >new} boats, **go. Now** go. Then.', 0, function (ctx) {
    assert.equal(raw(ctx), '{**One. Two** old boats, **go. Now** go. || >**One. Two** new boats, **go. Now** go.} Then.');
  });
  await sentenceMade('Hm. {Yes. We || No} saw {old || >new} boats.', 1, function (ctx) {
    assert.equal(raw(ctx), 'Hm. {Yes. We saw old boats. || >Yes. We saw new boats.}');
    assert.deepEqual(stashed(ctx), ['No']);
  });
});

test('bold on each side of a word and on the word stays one run of bold in its sentence', async function () {
  await sentenceMade('**The **{**old** || >**new**} boat.', 0, function (ctx) {
    assert.equal(raw(ctx), '{**The old** boat. || >**The new** boat.}');
  });
});

test('a paragraph\'s opening words set as a new thought stay in the sentence', async function () {
  await sentenceMade('[The day]{.newthought} was {old || >new}.', 0, function (ctx) {
    assert.equal(raw(ctx), '{The day was old. || >The day was new.}');
  });
});

test('ghosted text at a sentence\'s edge stays where it was', async function () {
  await sentenceMade('{~~Ah.~~} The {old || >new} boat {~~sank~~}', 0, function (ctx) {
    assert.equal(raw(ctx), '{~~Ah.~~} {The old boat || >The new boat} {~~sank~~}');
    assert.deepEqual(stashed(ctx), []);
  });
});

test('the words showing stay when the word\'s showing take is blank', async function () {
  await sentenceMade('The {very || >} old boat.', 0, function (ctx) {
    assert.equal(raw(ctx), '{The very old boat. || >The old boat.}');
  });
});

test('blind A/B shows two takes at a time and keeps the winner, stashing the rest when asked', async function () {
  await using([block('b0', ['The {old || new || grey} boat.']), block('b1', ['One.', 'Two.'])], async function (ctx) {
    var App = ctx.App;
    openWord(ctx);
    assert.equal(App.startBlindSettle(), true);
    assert.equal(byId(ctx, 'blindRoundLabel').textContent, 'Round 1 · Order shuffled & provenance hidden');
    assert.match(byId(ctx, 'blindCardLeft').textContent, /The (old|new|grey) boat\./);
    App.chooseBlindCandidate('right');
    byId(ctx, 'blindStashLosersCheck').checked = true;
    App.chooseBlindCandidate('left');
    assert.equal(App.getState().blindState, null);
    assert.equal(stashed(ctx).length, 2);
    assert.doesNotMatch(raw(ctx, 0), /\{/);

    App.openBlockAltPopover('b1');
    App.startBlindSettle();
    assert.equal(byId(ctx, 'blindCardLeft').querySelector('.wo-blind-spot'), null);
    App.chooseBlindCandidate('left');
    assert.match(toasts(ctx), /Blind A\/B winner selected/);
    assert.equal(draft(ctx).blocks[1].variants.length, 2);
  });
});

test('blind A/B needs two takes that differ', async function () {
  await using([block('b0', ['The {old || old} boat.']), block('b1', ['Only.']), block('b2', ['Same.', ' Same. ', ''], 1)], async function (ctx) {
    var App = ctx.App;
    openWord(ctx);
    assert.equal(App.startBlindSettle(), false);
    assert.match(toasts(ctx), /second distinct variation/);
    App.getState().altTarget = { mode: 'block', blockId: 'b1' };
    assert.equal(App.startBlindSettle(), false);
    App.getState().altTarget = { mode: 'block', blockId: 'b2' };
    assert.equal(App.startBlindSettle(), false);
  });
});

test('blind A/B cuts a long sentence around the takes and tries linked choices together', async function () {
  var long = 'word '.repeat(40);
  await using([block('b0', [long + 'the {#1: old || new} boat , {#1: sails || rows} ' + long])], async function (ctx) {
    openWord(ctx);
    ctx.App.startBlindSettle();
    var card = byId(ctx, 'blindCardLeft').textContent;
    assert.ok(card.startsWith('…'), card);
    assert.ok(card.endsWith('…'), card);
    assert.ok(byId(ctx, 'blindCardLeft').querySelector('.wo-blind-spot'));
  });
});

test('removing a take leaves the others; the last but one closes the list', async function () {
  await using([block('b0', ['The {old || >new || grey} boat.']), block('b1', ['One.', 'Two.', 'Three.'], 2)], async function (ctx) {
    function removeFirst() {
      ctx.doc.querySelector('#altOptionsList [title="Remove option"]').click();
    }
    openWord(ctx);
    removeFirst();
    assert.match(raw(ctx, 0), /\{>?new \|\| >?grey\}/);
    removeFirst();
    assert.equal(raw(ctx, 0), 'The grey boat.');
    assert.ok(!shown(ctx, 'altPopover'));
    ctx.App.openBlockAltPopover('b1');
    removeFirst();
    assert.deepEqual(Array.from(draft(ctx).blocks[1].variants), ['Two.', 'Three.']);
    removeFirst();
    assert.deepEqual(Array.from(draft(ctx).blocks[1].variants), ['Three.']);
    assert.ok(!shown(ctx, 'altPopover'));
  });
});

test('keeping a take can set the others aside, each once', async function () {
  await using([block('b0', ['The {old || new || New || old} boat.']), block('b1', ['One.', 'Two.', 'two.', ''])], async function (ctx) {
    openWord(ctx);
    assert.equal(ctx.App.settleActiveAlt(true), true);
    assert.equal(raw(ctx, 0), 'The old boat.');
    assert.deepEqual(stashed(ctx), ['New', 'new']);
    ctx.App.openBlockAltPopover('b1');
    ctx.App.settleActiveAlt(true);
    assert.deepEqual(Array.from(draft(ctx).blocks[1].variants), ['One.']);
    assert.deepEqual(stashed(ctx), ['two.', 'Two.', 'New', 'new']);
    assert.match(toasts(ctx), /stashed the others/);
  });
});

test('asking for takes with no provider says when there is nothing new, and drops an untouched pair', async function () {
  await using([block('b0', ['The {zyzzq || zyzzq} boat.']), block('b1', ['Zyzzq.', 'Zyzzq.']), block('b2', ['The **{happy || glad}** boat.'])], async function (ctx) {
    var App = ctx.App;
    openWord(ctx);
    await App.triggerSuggestForCurrentAlt('', { collapsePlaceholderOnEmpty: true });
    assert.equal(raw(ctx, 0), 'The zyzzq boat.');
    assert.match(toasts(ctx), /No offline synonyms for "zyzzq"/);
    App.openBlockAltPopover('b1');
    await App.triggerSuggestForCurrentAlt('', { collapsePlaceholderOnEmpty: true });
    assert.deepEqual(Array.from(draft(ctx).blocks[1].variants), ['Zyzzq.']);
  });
});

test('suggested takes keep the word\'s emphasis, and a refused call says why', async function () {
  await using([block('b0', ['The {***happy*** || glad} boat.']), block('b1', ['The {**happy** || zyzzq} {*sad* || a}.'])], async function (ctx) {
    var App = ctx.App;
    var answer = { alternatives: ['cheerful'], source: 'openai' };
    ctx.win.WriteOnAiProviders.requestAiAlternatives = async function () {
      if (answer instanceof Error) throw answer;
      return answer;
    };
    openWord(ctx);
    assert.deepEqual(Array.from(await App.triggerSuggestForCurrentAlt('')), ['***cheerful***']);
    assert.match(toasts(ctx), /Added 1 openai take(?!s)/);
    answer = { alternatives: [], source: 'openai' };
    await App.triggerSuggestForCurrentAlt('', { collapsePlaceholderOnEmpty: true });
    assert.match(toasts(ctx), /No new distinct takes found/);
    answer = null;
    await App.triggerSuggestForCurrentAlt('');
    answer = new Error('');
    await App.triggerSuggestForCurrentAlt('');
    assert.match(toasts(ctx), /Suggestion failed/);
    answer = new Error('The key was refused');
    await App.triggerSuggestForCurrentAlt('', { collapsePlaceholderOnEmpty: true });
    assert.match(toasts(ctx), /The key was refused/);
    assert.equal(byId(ctx, 'altAiSuggestBtn').disabled, false);
  });
});

test('a list left on the page does nothing once its take has gone', async function () {
  await using([block('b0', [WORD]), block('b1', ['One.', 'Two.'])], async function (ctx) {
    var App = ctx.App;
    var opens = [function () { openWord(ctx); }, function () { App.openBlockAltPopover('b1'); }];
    opens.forEach(function (open, i) {
      open();
      var remove = ctx.doc.querySelector('#altOptionsList [title="Remove option"]');
      App.getState().altTarget = i ? { mode: 'block', blockId: 'gone' } : { mode: 'inline', blockId: 'gone', altId: 'x' };
      remove.click();
      App.getState().altTarget = null;
      remove.click();
    });
    App.getState().altTarget = { mode: 'block', blockId: 'gone' };
    App.switchAltGranularityTab('word');
    assert.equal(raw(ctx, 0), WORD);
    assert.equal(draft(ctx).blocks[1].variants.length, 2);
  });
});

test('a sentence beside ghosted words, with no full stop, becomes the take without them', async function () {
  await using([block('b0', ['A {~~very ~~}{old || new} boat'])], async function (ctx) {
    openWord(ctx);
    ctx.App.switchAltGranularityTab('sentence');
    byId(ctx, 'altAnotherBtn').click();
    assert.match(raw(ctx), /^\{A old boat \|\| A old boat\}$/);
  });
});

test('blind A/B keeps the other takes where its stash box is missing', async function () {
  await using([block('b0', ['One.', 'Two.'])], async function (ctx) {
    ctx.App.openBlockAltPopover('b0');
    byId(ctx, 'blindStashLosersCheck').remove();
    ctx.App.startBlindSettle();
    ctx.App.chooseBlindCandidate('left');
    assert.equal(draft(ctx).blocks[0].variants.length, 2);
    assert.deepEqual(stashed(ctx), []);
  });
});

test('a stored take past the last one reads as the first, and keeping it leaves it empty', async function () {
  await using([block('b0', ['One.', 'Two.'], 9)], async function (ctx) {
    ctx.App.getState().altTarget = { mode: 'block', blockId: 'b0' };
    assert.deepEqual(Array.from(ctx.App.appendAltOptions(['one.'], false)), []);
    assert.equal(ctx.App.settleActiveAlt(false), true);
  });
});

test('an AI answer keeps its own marks, leaves a part-marked word alone, and may hold no list', async function () {
  await using([block('b0', ['The {**happy** || glad} boat.']), block('b1', ['The {**very** happy || glad} boat.'])], async function (ctx) {
    var App = ctx.App;
    var answer = { alternatives: ['*merry*'], source: 'openai' };
    ctx.win.WriteOnAiProviders.requestAiAlternatives = async function () { return answer; };
    openWord(ctx);
    assert.deepEqual(Array.from(await App.triggerSuggestForCurrentAlt('')), ['*merry*']);
    ctx.doc.querySelectorAll('.wo-alt')[1].click();
    answer = { alternatives: ['cheerful'], source: 'openai' };
    assert.deepEqual(Array.from(await App.triggerSuggestForCurrentAlt('')), ['cheerful']);
    answer = { source: 'openai' };
    assert.deepEqual(Array.from(await App.triggerSuggestForCurrentAlt('')), []);
  });
});

/** The takes the open list shows, as "text" or ">text" for the one showing. */
function listed(ctx) {
  return Array.from(ctx.doc.querySelectorAll('#altOptionsList .wo-alt-option-row'), function (row) {
    return (row.classList.contains('is-active') ? '>' : '') + row.querySelector('.wo-alt-option-input').value;
  });
}

function removeTake(ctx, i) {
  ctx.doc.querySelectorAll('#altOptionsList [title="Remove option"]')[i].click();
}

function steps(ctx) {
  return ctx.App.getState().undoStack.length;
}

test('one Undo brings back a removed word take, in its place, with the same take showing', async function () {
  await using([block('b0', ['The {old || >new || grey} boat.'])], async function (ctx) {
    openWord(ctx);
    removeTake(ctx, 2);
    assert.equal(raw(ctx), 'The {old || >new} boat.');
    assert.equal(steps(ctx), 1);
    ctx.App.performUndo();
    assert.equal(raw(ctx), 'The {old || >new || grey} boat.');
    openWord(ctx);
    removeTake(ctx, 0);
    ctx.App.performUndo();
    assert.equal(raw(ctx), 'The {old || >new || grey} boat.');
  });
});

test('removing the second-last take, which leaves plain words, undoes too', async function () {
  await using([block('b0', ['The {old || >new} boat.']), block('b1', ['One.', 'Two.'], 1)], async function (ctx) {
    openWord(ctx);
    removeTake(ctx, 1);
    assert.equal(raw(ctx), 'The old boat.');
    ctx.App.performUndo();
    assert.equal(raw(ctx), 'The {old || >new} boat.');
    ctx.App.openBlockAltPopover('b1');
    removeTake(ctx, 0);
    ctx.App.performUndo();
    assert.deepEqual(Array.from(draft(ctx).blocks[1].variants), ['One.', 'Two.']);
    assert.equal(draft(ctx).blocks[1].activeVariant, 1);
  });
});

test('× adds no undo step when nothing can be removed', async function () {
  await using([block('b0', [WORD]), block('b1', ['One.', 'Two.'])], async function (ctx) {
    openWord(ctx);
    ctx.App.getState().altTarget = { mode: 'inline', blockId: 'gone', altId: 'x' };
    removeTake(ctx, 0);
    ctx.App.openBlockAltPopover('b1');
    draft(ctx).blocks[1].variants = ['One.'];
    removeTake(ctx, 0);
    assert.equal(steps(ctx), 0);
  });
});

test('opening the Paragraph tab on a paragraph that is one linked choice changes nothing', async function () {
  var linked = '{#1:Old. || >New.}';
  await using([block('b0', [linked]), block('b1', ['{#2: a || b}', 'Plain.'], 1)], async function (ctx) {
    openWord(ctx);
    ctx.App.switchAltGranularityTab('paragraph');
    assert.deepEqual(Array.from(draft(ctx).blocks[0].variants), [linked]);
    assert.ok(shown(ctx, 'altOneTake'));
    assert.equal(ctx.doc.querySelector('#altOptionsList .wo-alt-read').textContent, 'New.');
    ctx.App.switchAltGranularityTab('word');
    assert.equal(ctx.App.getState().altTarget.mode, 'inline');
    ctx.App.openBlockAltPopover('b1');
    assert.deepEqual(Array.from(draft(ctx).blocks[1].variants), ['{#2: a || b}', 'Plain.']);
    assert.equal(steps(ctx), 0);
  });
});

test('a paragraph that is one unlinked choice opens as its takes, and one Undo puts the choice back', async function () {
  await using([block('b0', ['{Old. || >New.}'])], async function (ctx) {
    ctx.App.openBlockAltPopover('b0');
    assert.deepEqual(listed(ctx), ['Old.', '>New.']);
    ctx.App.openBlockAltPopover('b0');
    assert.equal(steps(ctx), 1);
    ctx.App.performUndo();
    assert.deepEqual(Array.from(draft(ctx).blocks[0].variants), ['{Old. || >New.}']);
  });
});

/** Type a take on the new-take line and add it. */
function addByHand(ctx, text) {
  byId(ctx, 'altNewInput').value = text;
  byId(ctx, 'altAddForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
}

test('one Undo takes back a take added by hand, and a refused one adds no undo step', async function () {
  await using([block('b0', [WORD]), block('b1', ['One.', 'Two.'])], async function (ctx) {
    openWord(ctx);
    addByHand(ctx, 'grey');
    assert.equal(steps(ctx), 1);
    ctx.App.appendAltOptions(['grey'], true);
    assert.equal(steps(ctx), 1);
    ctx.App.performUndo();
    assert.equal(raw(ctx), WORD);
    ctx.App.openBlockAltPopover('b1');
    addByHand(ctx, 'Three.');
    ctx.App.performUndo();
    assert.deepEqual(Array.from(draft(ctx).blocks[1].variants), ['One.', 'Two.']);
  });
});

test('one Undo takes back a paragraph\'s "Write another take"', async function () {
  await using([block('b0', ['One.'])], async function (ctx) {
    ctx.App.openBlockAltPopover('b0');
    byId(ctx, 'altAnotherBtn').click();
    assert.equal(draft(ctx).blocks[0].variants.length, 2);
    ctx.App.performUndo();
    assert.deepEqual(Array.from(draft(ctx).blocks[0].variants), ['One.']);
  });
});

test('one Undo takes back suggested takes and their source', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    ctx.win.WriteOnAiProviders.requestAiAlternatives = async function () {
      return { alternatives: ['ancient'], source: 'openai' };
    };
    openWord(ctx);
    await ctx.App.triggerSuggestForCurrentAlt('');
    assert.equal(steps(ctx), 1);
    ctx.App.performUndo();
    assert.equal(raw(ctx), WORD);
    assert.equal((draft(ctx).meta.botOptions || {}).ancient, undefined);
  });
});

/** The field of the take at `i` in the open list. */
function takeField(ctx, i) {
  return ctx.doc.querySelectorAll('#altOptionsList .wo-alt-option-input')[i];
}

/** Type in a take as a writer does: the field takes the focus and gets each text in turn. */
function typeIn(ctx, i, texts) {
  var field = takeField(ctx, i);
  field.focus();
  texts.forEach(function (text) {
    field.value = text;
    field.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  });
  return field;
}

function press(ctx, key, opts) {
  ctx.doc.activeElement.dispatchEvent(new ctx.win.KeyboardEvent('keydown', Object.assign({ key: key, bubbles: true, cancelable: true }, opts)));
}

function takesOf(ctx, i) {
  return Array.from(draft(ctx).blocks[i].variants);
}

test('editing a word\'s take is one undo step, and an earlier step still undoes after it', async function () {
  await using([block('b0', ['The {old || >new || grey} boat.'])], async function (ctx) {
    openWord(ctx);
    ctx.App.appendAltOptions(['blue'], false);
    typeIn(ctx, 1, ['newe', 'newer']).blur();
    assert.equal(raw(ctx), 'The {old || >newer || grey || blue} boat.');
    assert.equal(steps(ctx), 2);
    ctx.App.performUndo();
    assert.equal(raw(ctx), 'The {old || >new || grey || blue} boat.');
    ctx.App.performUndo();
    assert.equal(raw(ctx), 'The {old || >new || grey} boat.');
    ctx.App.performRedo();
    ctx.App.performRedo();
    assert.equal(raw(ctx), 'The {old || >newer || grey || blue} boat.');
  });
});

test('editing a sentence\'s take and a paragraph\'s are one undo step each', async function () {
  await using([block('b0', ['{The old boat sails at dawn. || >The new boat sails at dawn.} Then rest.']), block('b1', ['One.', 'Two.'], 1)], async function (ctx) {
    openWord(ctx);
    typeIn(ctx, 1, ['The new boat sails at', 'The new boat sails at dusk.']);
    ctx.App.openBlockAltPopover('b1');
    typeIn(ctx, 1, ['Two', 'Two more.']);
    byId(ctx, 'altCloseBtn').click();
    assert.equal(steps(ctx), 2);
    ctx.App.performUndo();
    assert.deepEqual(takesOf(ctx, 1), ['One.', 'Two.']);
    assert.match(raw(ctx, 0), /at dusk\.\}/);
    ctx.App.performUndo();
    assert.equal(raw(ctx, 0), '{The old boat sails at dawn. || >The new boat sails at dawn.} Then rest.');
  });
});

test('Return, another take and coming back each end an edit', async function () {
  await using([block('b0', ['The {old || >new || grey} boat.'])], async function (ctx) {
    openWord(ctx);
    typeIn(ctx, 1, ['newer']);
    press(ctx, 'Enter');
    assert.equal(ctx.doc.activeElement.id, 'altNewInput');
    typeIn(ctx, 1, ['newest']);
    typeIn(ctx, 2, ['greyer']);
    assert.equal(steps(ctx), 3);
    ctx.App.performUndo();
    assert.equal(raw(ctx), 'The {old || newest || >grey} boat.');
    ctx.App.performUndo();
    assert.equal(raw(ctx), 'The {old || >newer || grey} boat.');
    ctx.App.performUndo();
    assert.equal(raw(ctx), 'The {old || >new || grey} boat.');
  });
});

test('a take typed in and put back as it was leaves no undo step, and Redo is kept', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    openWord(ctx);
    ctx.App.appendAltOptions(['grey'], false);
    ctx.App.performUndo();
    openWord(ctx);
    typeIn(ctx, 1, ['newe', 'new']);
    byId(ctx, 'altCloseBtn').click();
    await new Promise(function (done) { setTimeout(done, 0); });
    assert.equal(steps(ctx), 0);
    ctx.App.performRedo();
    assert.equal(raw(ctx), 'The {old || >new || grey} boat sails.');
  });
});

test('Ctrl+Z in an open take is the page\'s Undo, as in a paragraph: the edit, then the step before it', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    openWord(ctx);
    ctx.App.appendAltOptions(['grey'], false);
    typeIn(ctx, 1, ['newe', 'newer']);
    press(ctx, 'z', { ctrlKey: true });
    assert.equal(raw(ctx), 'The {old || >new || grey} boat sails.');
    assert.ok(!shown(ctx, 'altPopover'), 'the list closes, as the page\'s Undo closes every list');
    openWord(ctx);
    takeField(ctx, 1).focus();
    press(ctx, 'z', { ctrlKey: true, shiftKey: true });
    assert.equal(raw(ctx), 'The {old || >newer || grey} boat sails.', 'and Redo is the page\'s too');
    ctx.App.performUndo();
    openWord(ctx);
    takeField(ctx, 1).focus();
    press(ctx, 'z', { ctrlKey: true });
    assert.equal(raw(ctx), WORD);
  });
});

test('Ctrl+Z on the new take line is the line\'s own', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    openWord(ctx);
    typeIn(ctx, 1, ['newer']);
    byId(ctx, 'altNewInput').focus();
    press(ctx, 'z', { ctrlKey: true });
    assert.equal(raw(ctx), 'The {old || >newer} boat sails.');
  });
});

test('× on a take that isn\'t showing keeps the same take showing', async function () {
  await using([block('b0', ['The {old || >new || grey} boat.']), block('b1', ['One.', 'Two.', 'Three.'], 1)], async function (ctx) {
    openWord(ctx);
    removeTake(ctx, 0);
    assert.equal(raw(ctx, 0), 'The {new || grey} boat.');
    assert.deepEqual(listed(ctx), ['>new', 'grey']);
    removeTake(ctx, 1);
    assert.equal(raw(ctx, 0), 'The new boat.');
    ctx.App.openBlockAltPopover('b1');
    removeTake(ctx, 0);
    assert.deepEqual(listed(ctx), ['>Two.', 'Three.']);
    removeTake(ctx, 1);
    assert.deepEqual(takesOf(ctx, 1), ['Two.']);
  });
});

test('× on the take showing shows the next one, or the last; a linked choice keeps its place in the link', async function () {
  await using([block('b0', ['The {old || >new || grey} boat.']), block('b1', ['One.', 'Two.', 'Three.'], 2), block('b2', ['{#1: He || >She || They} took {#1: his || >her || their} hat.'])], async function (ctx) {
    openWord(ctx);
    removeTake(ctx, 1);
    assert.deepEqual(listed(ctx), ['old', '>grey']);
    ctx.App.openBlockAltPopover('b1');
    removeTake(ctx, 2);
    assert.deepEqual(listed(ctx), ['One.', '>Two.']);
    ctx.doc.querySelector('[data-block-id="b2"] .wo-alt').click();
    removeTake(ctx, 0);
    assert.match(raw(ctx, 2), /She \|\| >They\} took \{#1: ?his \|\| >her \|\| their\}/);
  });
});

test('Esc on an untouched new take leaves no undo step, and Redo is kept', async function () {
  await using([block('b0', ['One.']), block('b1', [WORD])], async function (ctx) {
    ctx.doc.querySelector('.wo-alt').click();
    ctx.App.appendAltOptions(['grey'], false);
    ctx.App.performUndo();
    ctx.App.openBlockAltPopover('b0');
    byId(ctx, 'altAnotherBtn').click();
    press(ctx, 'Escape');
    assert.deepEqual(takesOf(ctx, 0), ['One.']);
    assert.equal(steps(ctx), 0);
    ctx.App.performRedo();
    assert.equal(raw(ctx, 1), 'The {old || >new || grey} boat sails.');
  });
});

test('Esc on a new take that was changed keeps it and its undo steps', async function () {
  await using([block('b0', ['One.'])], async function (ctx) {
    ctx.App.openBlockAltPopover('b0');
    byId(ctx, 'altAnotherBtn').click();
    typeIn(ctx, 1, ['One more.']);
    press(ctx, 'Escape');
    assert.deepEqual(takesOf(ctx, 0), ['One.', 'One more.']);
    assert.equal(steps(ctx), 2);
  });
});

test('Esc on an untouched + Take, or on the Lab\'s shorter take, leaves no undo step either', async function () {
  var long = 'There is a heron that stands on the same post by the weir every single morning of the week and watches the brown water go past it without ever once moving at all.';
  await using([block('b0', ['A nice boat.']), block('b1', [long])], async function (ctx) {
    var words = ctx.doc.querySelector('.wo-editable');
    words.focus();
    var range = ctx.doc.createRange();
    range.setStart(words.firstChild, 3);
    range.collapse(true);
    ctx.win.getSelection().removeAllRanges();
    ctx.win.getSelection().addRange(range);
    ctx.App.runCommand({ run: 'inlineAlt' });
    assert.equal(steps(ctx), 1);
    press(ctx, 'Escape');
    assert.equal(raw(ctx), 'A nice boat.');
    assert.equal(steps(ctx), 0);

    ctx.App.toggleLabDrawer(true);
    Array.from(ctx.doc.querySelectorAll('#labFindingsList button')).filter(function (b) { return b.textContent === 'Try a shorter take'; })[0].click();
    assert.equal(steps(ctx), 1);
    press(ctx, 'Escape');
    assert.equal(raw(ctx, 1), long);
    assert.equal(steps(ctx), 0);
  });
});
