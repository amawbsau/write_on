'use strict';

// "Show me" marks the repeated words (slice U8, issue #21), in jsdom with the page's layout
// stubbed: B (fill, circles, a bracket a paragraph, a note) where the margin left of the text has
// room, A (fill alone) where it has not; a used-often finding marks every paragraph it is in and
// still goes to the next each time; the Echo Radar's Show me marks both uses; findings that name
// no words still pulse the paragraph; typing, a click and the next Show me clear the marks; the
// text is untouched. Where the marks land, in all four themes, is held by the Chromium journey.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var OPENER = 'Writing rarely moves in a straight line. You test two openings and keep the stronger. You fade a doubtful line rather than cut it.';
var HARBOUR = [
  'The boats came in late to the harbour, and the tide was turning.',
  'Nobody waited on the quay. The harbour lights were out.',
  'By morning the harbour was full again.'
];

function draft(texts) {
  return {
    id: 'doc-a', title: 'Boats', updatedAt: 2, overflow: [], meta: {},
    blocks: texts.map(function (t, i) { return { id: 'b' + i, type: 'p', variants: [t], activeVariant: 0 }; })
  };
}

/** The app on texts, the text column's left at textLeft px, every word measured as one 30 px rect. */
function open(texts, textLeft) {
  var ctx = appDom.open({
    drafts: [draft(texts)],
    beforeParse: function (win) {
      if (textLeft === undefined) return;
      var real = win.Element.prototype.getBoundingClientRect;
      win.Element.prototype.getBoundingClientRect = function () {
        if (this.classList && this.classList.contains('wo-editable')) {
          return { left: textLeft, top: 100, right: textLeft + 600, bottom: 160, width: 600, height: 60 };
        }
        return real.call(this);
      };
      win.Element.prototype.getClientRects = function () { return [{ left: 0, top: 0, right: 10, bottom: 10, width: 10 }]; };
      win.Range.prototype.getClientRects = function () {
        return [{ left: textLeft + 40, top: 104, right: textLeft + 70, bottom: 126, width: 30 }];
      };
    }
  });
  return ctx;
}

function box(ctx) {
  return ctx.doc.getElementById('shownWords');
}

function count(ctx, selector) {
  return box(ctx).querySelectorAll(selector).length;
}

function pulsed(ctx) {
  return ctx.doc.querySelectorAll('.wo-block.is-pulse').length;
}

test('with room left of the text, a repeated opener is filled, circled, bracketed and noted (B), and nothing pulses', function () {
  var ctx = open([OPENER], 300);
  ctx.App.showLabFinding({ kind: 'opener', matches: ['You'], blockId: 'b0' });
  assert.equal(box(ctx).getAttribute('data-layout'), 'B');
  assert.equal(count(ctx, '.wo-shown-fill'), 2, 'a fill each “You”');
  assert.equal(count(ctx, '.wo-shown-circle'), 2, 'a circle each');
  assert.equal(count(ctx, '.wo-shown-bracket'), 1, 'one bracket for the paragraph');
  var d = box(ctx).querySelector('.wo-shown-bracket').getAttribute('d');
  assert.ok(/Q/.test(d) && !/C/.test(d), 'the margin notes\' wavy rule, not the hooked bracket (U18): ' + d);
  assert.equal(box(ctx).querySelector('.wo-shown-note').textContent, '“You…” twice');
  assert.equal(box(ctx).getAttribute('aria-hidden'), 'true');
  assert.equal(pulsed(ctx), 0, 'the words are marked instead of the paragraph');
  assert.equal(ctx.App.getDoc().blocks[0].variants[0], OPENER, 'the text is untouched');
  assert.equal(ctx.doc.querySelector('.wo-block .wo-editable').textContent, OPENER, 'and so is the page');
});

test('without the room (a phone, an iPad with the Lab open), only the fill (A)', function () {
  var ctx = open([OPENER], 60);
  ctx.App.showLabFinding({ kind: 'opener', matches: ['You'], blockId: 'b0' });
  assert.equal(box(ctx).getAttribute('data-layout'), 'A');
  assert.equal(count(ctx, '.wo-shown-fill'), 2);
  assert.equal(count(ctx, '.wo-shown-circle'), 0);
  assert.equal(count(ctx, '.wo-shown-bracket'), 0);
  assert.equal(box(ctx).querySelector('.wo-shown-note'), null);
});

test('a word used often is marked in every paragraph it is in, and Show me still goes to each in turn', function () {
  var ctx = open(HARBOUR, 300);
  var f = { kind: 'usedOften', key: 'repeats:harbour', matches: ['harbour'], blockId: 'b0', blockIds: ['b0', 'b1', 'b2'], count: 3 };
  ctx.App.showLabFinding(f);
  assert.equal(ctx.App.getState().usedOftenShown[f.key], 'b0');
  assert.equal(count(ctx, '.wo-shown-fill'), 3);
  assert.equal(count(ctx, '.wo-shown-bracket'), 3, 'a bracket a paragraph');
  assert.equal(box(ctx).querySelector('.wo-shown-note').textContent, '“harbour” 3 times');
  ctx.App.showLabFinding(f);
  assert.equal(ctx.App.getState().usedOftenShown[f.key], 'b1', 'the next paragraph');
  assert.equal(count(ctx, '.wo-shown-fill'), 3, 'drawn afresh, not added to');
});

test('the Echo Radar’s Show me marks the word where it was used and where it was used again', function () {
  var ctx = open(['The tide came in, and the boats waited for the tide to settle.'], 300);
  ctx.doc.getElementById('craftEchoToggle').checked = true;
  ctx.doc.getElementById('craftEchoToggle').dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  var show = Array.prototype.filter.call(ctx.doc.querySelectorAll('#echoRadarList button'), function (b) {
    return b.textContent === 'Show me';
  })[0];
  assert.ok(show, 'an echo with its Show me');
  show.click();
  assert.equal(count(ctx, '.wo-shown-fill'), 2, 'both uses of “tide”');
  assert.equal(box(ctx).querySelector('.wo-shown-note').textContent, '“tide” twice');
  assert.equal(pulsed(ctx), 0);
});

test('typing, a click anywhere and the next Show me clear the marks', function () {
  var ctx = open([OPENER], 300);
  var f = { kind: 'opener', matches: ['You'], blockId: 'b0' };
  ctx.App.showLabFinding(f);
  ctx.doc.querySelector('.wo-editable').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(count(ctx, '.wo-shown-fill'), 0, 'typing clears them');
  assert.equal(box(ctx).getAttribute('data-layout'), null);
  ctx.App.showLabFinding(f);
  ctx.doc.body.dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
  assert.equal(count(ctx, '.wo-shown-fill'), 0, 'a click clears them');
  ctx.App.showLabFinding(f);
  ctx.App.showLabFinding({ kind: 'claim', matches: ['best'], blockId: 'b0' });
  assert.equal(count(ctx, '.wo-shown-fill'), 0, 'the next Show me clears them');
  assert.equal(pulsed(ctx), 1, 'a finding that names no repeated words pulses its paragraph, as before');
});

test('words not on the page, or a page that cannot be measured, fall back to the pulse', function () {
  var ctx = open([OPENER], 300);
  ctx.App.showLabFinding({ kind: 'usedOften', matches: ['lighthouse'], blockId: 'b0' });
  assert.equal(count(ctx, '.wo-shown-fill'), 0);
  assert.equal(pulsed(ctx), 1);
  var plain = open([OPENER]);
  plain.App.showLabFinding({ kind: 'opener', matches: ['You'], blockId: 'b0' });
  assert.equal(plain.doc.querySelectorAll('.wo-block.is-pulse').length, 1, 'jsdom lays nothing out: the pulse');
  assert.equal(plain.App.getState().shownWords, null);
});

test('the marks follow a resize, and go when the words have gone', async function () {
  var ctx = open([OPENER], 300);
  ctx.App.showLabFinding({ kind: 'opener', matches: ['You'], blockId: 'b0' });
  ctx.win.dispatchEvent(new ctx.win.Event('resize'));
  await new Promise(function (resolve) { ctx.win.requestAnimationFrame(function () { setTimeout(resolve, 0); }); });
  assert.equal(count(ctx, '.wo-shown-fill'), 2, 'drawn again');
  ctx.doc.querySelector('.wo-editable').textContent = 'All new words.';
  ctx.win.dispatchEvent(new ctx.win.Event('resize'));
  await new Promise(function (resolve) { ctx.win.requestAnimationFrame(function () { setTimeout(resolve, 0); }); });
  assert.equal(ctx.App.getState().shownWords, null, 'nothing left to mark');
});

// Slice U11c (the owner, 13 December 2026: "Show me can be undone"): while a finding's marks show,
// its button reads Hide and takes them away; Esc does too; either way the button reads Show me again.
function echoShowMe(ctx) {
  ctx.doc.getElementById('craftEchoToggle').checked = true;
  ctx.doc.getElementById('craftEchoToggle').dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  return ctx.doc.querySelector('#echoRadarList .wo-show-me');
}

function press(ctx, target, key) {
  target.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: key, bubbles: true }));
}

test('Show me then Hide: the marks go and the button reads Show me again; pressing it is not a click that clears', function () {
  var ctx = open(['The tide came in, and the boats waited for the tide to settle.'], 300);
  var show = echoShowMe(ctx);
  assert.equal(show.textContent, 'Show me');
  show.dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
  show.click();
  assert.equal(count(ctx, '.wo-shown-fill'), 2, 'marked');
  assert.equal(show.textContent, 'Hide', 'the button takes them away now');
  show.dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
  assert.equal(count(ctx, '.wo-shown-fill'), 2, 'pressing Hide is not a click elsewhere');
  show.click();
  assert.equal(count(ctx, '.wo-shown-fill'), 0, 'Hide takes the marks away');
  assert.equal(ctx.App.getState().shownWords, null);
  assert.equal(show.textContent, 'Show me', 'and the button is back');
  assert.equal(pulsed(ctx), 0);
});

test('Esc, typing and a click in the text clear the marks and put the button back', function () {
  var ctx = open(['The tide came in, and the boats waited for the tide to settle.'], 300);
  var show = echoShowMe(ctx);
  show.click();
  assert.equal(show.textContent, 'Hide');
  press(ctx, ctx.doc.body, 'Escape');
  assert.equal(count(ctx, '.wo-shown-fill'), 0, 'Esc takes the marks away');
  assert.equal(show.textContent, 'Show me');
  show.click();
  ctx.doc.querySelector('.wo-editable').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(show.textContent, 'Show me', 'typing');
  show.click();
  ctx.doc.querySelector('.wo-editable').dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
  assert.equal(count(ctx, '.wo-shown-fill'), 0, 'a click in the text');
  assert.equal(show.textContent, 'Show me');
});

test('a Lab card\'s Show me toggles to Hide; the next Show me puts the first back', function () {
  var ctx = open([OPENER, 'The tide came in, and the boats waited for the tide to settle.'], 300);
  ctx.doc.getElementById('craftCadenceToggle').checked = true;
  ctx.doc.getElementById('craftCadenceToggle').dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  ctx.App.toggleLabDrawer(true);
  var card = ctx.doc.querySelector('#labFindingsList .wo-finding-card[data-lens="rhythm"]');
  assert.ok(card, 'a rhythm card');
  var show = card.querySelector('.wo-show-me');
  assert.equal(show.textContent, 'Show me');
  assert.match(card.textContent, /Untick the lens to clear these marks/, 'a lens that marks while ticked says so');
  show.click();
  assert.equal(show.textContent, 'Hide');
  var echo = echoShowMe(ctx);
  echo.click();
  assert.equal(echo.textContent, 'Hide');
  assert.equal(show.textContent, 'Show me', 'the first is back');
});

test('the bracket stands left of a bullet, handle or takes counter in the gutter', function () {
  var ctx = open([OPENER], 300);
  var part = ctx.doc.querySelector('.wo-block .wo-block-gutter > *');
  part.getBoundingClientRect = function () { return { left: 250, top: 100, right: 274, bottom: 124, width: 24, height: 24 }; };
  ctx.App.showLabFinding({ kind: 'opener', matches: ['You'], blockId: 'b0' });
  var xs = box(ctx).querySelector('.wo-shown-bracket').getAttribute('d').match(/-?\d+(\.\d+)?/g)
    .map(Number).filter(function (_, i) { return i % 2 === 0; });
  assert.ok(Math.max.apply(null, xs) <= 242, 'left of the gutter’s 250, not of the text’s 300: ' + Math.max.apply(null, xs));
});
