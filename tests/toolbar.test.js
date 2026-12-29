'use strict';

// The toolbar's pure decisions (slice 3 of docs/reviews/2026-12-11-ui-slices.md): what the word
// pill says and how full its meter is, and whether the system share sheet is offered.
var test = require('node:test');
var assert = require('node:assert/strict');
var Toolbar = require('../src/toolbar.js');

test('with no target, the word pill shows the count alone and no meter', function () {
  assert.deepEqual(Toolbar.wordPill(160, 0), { label: '160 words', target: '', fraction: 0, over: false });
  assert.equal(Toolbar.wordPill(1, null).label, '1 word');
  assert.equal(Toolbar.wordPill(0).label, '0 words');
});

test('towards a target, the meter fills with the share of it reached', function () {
  assert.deepEqual(Toolbar.wordPill(160, 450), { label: '160 words', target: 'of 450', fraction: 160 / 450, over: false });
  assert.deepEqual(Toolbar.wordPill(450, 450), { label: '450 words', target: 'of 450', fraction: 1, over: false });
});

test('past the target, the meter stays full and says it is over', function () {
  assert.deepEqual(Toolbar.wordPill(500, 450), { label: '500 words', target: 'of 450', fraction: 1, over: true });
});

test('counts and targets that are not whole positive numbers are read as none', function () {
  assert.equal(Toolbar.wordPill(-3, 450).label, '0 words');
  assert.equal(Toolbar.wordPill('abc', -10).target, '');
  assert.equal(Toolbar.wordPill(12.7, '40').label, '12 words');
  assert.equal(Toolbar.wordPill(12, '40').target, 'of 40');
});

test('the share items are offered only where the system share sheet exists', function () {
  assert.equal(Toolbar.canShare({ share: function () {} }), true);
  assert.equal(Toolbar.canShare({}), false);
  assert.equal(Toolbar.canShare(null), false);
  assert.equal(Toolbar.canShare(undefined), false);
});

// Slice T2 (issue #63): where a floating toolbar or popover goes, kept inside the viewport.
test('a floating toolbar sits at the selection\'s left edge, above it with a pointer and below it by touch', function () {
  var rect = { left: 100, top: 300, bottom: 320 };
  assert.deepEqual(Toolbar.floatingPosition(rect, { width: 300, height: 34 }, { width: 1024, height: 768 }, true), { left: 100, top: 258 });
  assert.deepEqual(Toolbar.floatingPosition(rect, { width: 300, height: 34 }, { width: 1024, height: 768 }, false), { left: 100, top: 328 });
});

test('a wrapped toolbar is lifted by its own height, so it never covers the selection', function () {
  var rect = { left: 40, top: 300, bottom: 320 };
  assert.equal(Toolbar.floatingPosition(rect, { width: 296, height: 76 }, { width: 320, height: 1024 }, true).top, 216);
});

test('near the right edge it moves left, and wider than the viewport it starts at the left gutter', function () {
  var rect = { left: 300, top: 300, bottom: 320 };
  assert.equal(Toolbar.floatingPosition(rect, { width: 200, height: 34 }, { width: 390, height: 844 }, false).left, 178);
  assert.equal(Toolbar.floatingPosition(rect, { width: 460, height: 34 }, { width: 320, height: 1024 }, false).left, 12);
});

test('with no room above it goes below, and below near the foot it rises to stay on screen', function () {
  assert.equal(Toolbar.floatingPosition({ left: 0, top: 70, bottom: 90 }, { width: 300, height: 34 }, { width: 1024, height: 768 }, true).top, 98);
  assert.equal(Toolbar.floatingPosition({ left: 0, top: 700, bottom: 720 }, { width: 300, height: 34 }, { width: 1024, height: 768 }, false).top, 508);
  assert.equal(Toolbar.floatingPosition({ left: 0, top: 100, bottom: 120 }, { width: 300, height: 34 }, { width: 1024, height: 200 }, false).top, 60);
});

test('a node not yet measured is placed as a 320 by 34 px one', function () {
  assert.deepEqual(Toolbar.floatingPosition({ left: 900, top: 300, bottom: 320 }, {}, { width: 1024, height: 768 }, true), { left: 692, top: 258 });
  assert.deepEqual(Toolbar.floatingPosition({ left: 0, top: 300, bottom: 320 }, null, {}, true), { left: 12, top: 258 });
});

// Slice T2 (issue #63): how far the on-screen keyboard lifts the phone's bottom bar.
test('with no visual viewport, or the keyboard closed, nothing is lifted', function () {
  assert.equal(Toolbar.keyboardOffset(844, null), 0);
  assert.equal(Toolbar.keyboardOffset(844, { height: 844, offsetTop: 0 }), 0);
});

test('on an iPad the keyboard covers the visual viewport\'s foot, and the bar rises by that much', function () {
  assert.equal(Toolbar.keyboardOffset(1024, { height: 700, offsetTop: 0 }), 324);
  assert.equal(Toolbar.keyboardOffset(1024, { height: 700.4, offsetTop: 20 }), 304);
});

test('where the keyboard resizes the page (Chromium on Android), the bar is not lifted again', function () {
  assert.equal(Toolbar.keyboardOffset(500, { height: 500, offsetTop: 0 }), 0);
  assert.equal(Toolbar.keyboardOffset(500, { height: 520, offsetTop: 10 }), 0);
  assert.equal(Toolbar.keyboardOffset(undefined, { height: 500 }), 0);
});

// Slice U1 (issue #21): the save status beside the title is calm while all is well, and comes
// forward only when the writer should act.
test('while all is well the save status is calm, with its words kept for screen readers', function () {
  assert.deepEqual(Toolbar.saveStatus({ state: 'saving', text: 'Saving…', title: '' }, null),
    { tone: 'calm', text: 'Saving…', title: '', act: null, detail: ['Saving…'] });
  var now = new Date(2026, 11, 13, 21, 30).getTime();
  assert.deepEqual(Toolbar.saveStatus({ state: 'saved', text: 'Saved locally', title: '', at: now - 5000 }, { status: 'ok', waiting: false, kept: [], at: new Date(now - 1000) }, now),
    { tone: 'calm', text: 'Saved just now', title: '', act: null, detail: ['Saved just now'] }, 'signed in and synced, sync isn\'t mentioned (U10)');
  var syncFailedOnce = Toolbar.saveStatus({ state: 'saved', text: 'notes.md', title: '' }, { status: 'failed', waiting: true, kept: [] });
  assert.equal(syncFailedOnce.tone, 'calm', 'a sync that will try again by itself asks nothing of the writer');
  assert.equal(Toolbar.saveStatus({ state: 'saved', text: 'Saved locally', title: '' }, { status: 'offline', waiting: false, kept: [] }).tone, 'calm',
    'offline with nothing waiting is calm');
  assert.equal(Toolbar.saveStatus(undefined, undefined).tone, 'calm');
});

test('a full account comes forward; saves sent too fast stay calm, as they go again by themselves', function () {
  var saved = { state: 'saved', text: 'Saved locally', title: '' };
  var full = Toolbar.saveStatus(saved, { status: 'ok', waiting: false, kept: [], full: true });
  assert.equal(full.tone, 'needs');
  assert.equal(full.act, 'account');
  assert.equal(full.text, 'Account full: not all synced');
  assert.match(full.title, /Nothing is lost.*on this device.*old history/);
  var busy = Toolbar.saveStatus(saved, { status: 'ok', waiting: false, kept: [], busy: true });
  assert.equal(busy.tone, 'calm');
  assert.equal(busy.text, 'Saved on this device, not yet synced');
  assert.match(busy.title, /sent again by itself shortly/);
});

// Slice U10 (the owner, 13 December 2026): one short line in plain time, in every theme.
test('the save status says when, in plain time: just now, minutes ago, then the day and time (ADR 0042)', function () {
  var now = new Date(2026, 11, 13, 21, 30, 0).getTime();
  var MIN = 60000;
  function said(at) {
    return Toolbar.saveStatus({ state: 'saved', text: 'Saved locally', title: '', at: at }, null, now);
  }
  assert.equal(said(now).text, 'Saved just now');
  assert.equal(said(now - 59999).text, 'Saved just now', 'under a minute');
  assert.equal(said(now - MIN).text, 'Saved 1 minute ago');
  assert.equal(said(now - 5 * MIN - 30000).text, 'Saved 5 minutes ago');
  assert.equal(said(now - 59 * MIN).text, 'Saved 59 minutes ago');
  assert.equal(said(new Date(2026, 11, 13, 20, 20).getTime()).text, 'Saved today at 20:20', 'an hour or more, the time');
  assert.equal(said(new Date(2026, 11, 13, 8, 5).getTime()).text, 'Saved today at 08:05');
  assert.equal(said(new Date(2026, 11, 12, 21, 20).getTime()).text, 'Saved yesterday at 21:20', 'the day before');
  assert.equal(said(new Date(2026, 11, 10, 21, 20).getTime()).text, 'Saved 10 Dec at 21:20', 'another day, its date');
  assert.equal(said(new Date(2026, 0, 3, 9, 0).getTime()).text, 'Saved 3 Jan at 09:00');
  assert.equal(said(new Date(2025, 11, 30, 9, 0).getTime()).text, 'Saved 30 Dec 2025 at 09:00', 'another year names it');
  assert.equal(said(now + 5 * MIN).text, 'Saved just now', 'a clock that ran ahead');
  assert.deepEqual(said(now - 5 * MIN).detail, ['Saved 5 minutes ago'], 'the popout says the same one line');
  assert.equal(Toolbar.saveStatus({ state: 'saved', text: 'Saved locally', title: '' }, null, now).text, 'Saved', 'no time known: just saved');
});

test('a draft kept in a file names it, in the same plain time', function () {
  var now = new Date(2026, 11, 13, 21, 30).getTime();
  var save = { state: 'saved', text: 'notes.md', title: '', at: now - 3 * 60000, file: 'notes.md' };
  assert.equal(Toolbar.saveStatus(save, null, now).text, 'Saved to notes.md 3 minutes ago');
});

test('fq-09: a draft opened from a file drafti.ng can\'t write says it is on this device, and names no file', function () {
  var now = new Date(2026, 11, 13, 21, 30).getTime();
  var save = { state: 'saved', text: 'Saved locally', title: '', at: now - 3 * 60000, file: '', fileBehind: '', fileElsewhere: true };
  assert.equal(Toolbar.saveStatus(save, null, now).text, 'Saved on this device 3 minutes ago');
});

test('a draft whose file is behind says where the words are and that the file is not (EL-02, EL-03)', function () {
  var now = new Date(2026, 11, 23, 21, 30).getTime();
  var behind = { state: 'saved', text: 'report.md', title: '', at: now - 3 * 60000, file: 'report.md', fileBehind: 'not updated' };
  var shown = Toolbar.saveStatus(behind, null, now);
  assert.equal(shown.text, 'Saved on this device · report.md not updated');
  assert.equal(shown.tone, 'calm', 'nothing is wrong: the draft is safe');
  assert.deepEqual(shown.detail, ['Saved on this device · report.md not updated']);
  var failed = Object.assign({}, behind, { fileBehind: 'not written' });
  assert.equal(Toolbar.saveStatus(failed, null, now).text, 'Saved on this device · report.md not written');
  assert.equal(Toolbar.saveStatus(Object.assign({}, behind, { fileBehind: '' }), null, now).text, 'Saved to report.md 3 minutes ago');
});

test('saved here but not yet synced says so, in one line', function () {
  var now = new Date(2026, 11, 13, 21, 30).getTime();
  var save = { state: 'saved', text: 'Saved locally', title: '', at: now - 2000 };
  var pending = Toolbar.saveStatus(save, { status: 'ok', waiting: false, kept: [], at: new Date(now - 60000) }, now);
  assert.deepEqual(pending, { tone: 'calm', text: 'Saved on this device, not yet synced', title: '', act: null, detail: ['Saved on this device, not yet synced'] },
    'saved after the last pass: a sync pending');
  assert.equal(Toolbar.saveStatus(save, { status: 'failed', waiting: true, kept: [], at: new Date(now) }, now).text, 'Saved on this device, not yet synced',
    'a pass that failed and will try again');
  assert.equal(Toolbar.saveStatus(save, { status: 'ok', waiting: false, kept: [], at: new Date(now - 1000) }, now).text, 'Saved just now', 'synced since');
  assert.equal(Toolbar.saveStatus(save, { status: 'offline', waiting: false, kept: [], at: new Date(now) }, now).text, 'Saved just now', 'offline with nothing waiting');
});

test('a failed save or a full store comes forward, the failure first', function () {
  var failed = Toolbar.saveStatus({ state: 'failed', text: 'Save failed — click to retry', title: 'Not persisted.' }, { status: 'signedOut', waiting: true, kept: [] });
  assert.deepEqual(failed, { tone: 'needs', text: 'Save failed — click to retry', title: 'Not persisted.', act: 'retry', detail: ['Save failed — click to retry', 'Not persisted.'] });
  var full = Toolbar.saveStatus({ state: 'recovery', text: 'Saved to recovery store', title: 'Primary storage was unavailable.' }, null);
  assert.equal(full.tone, 'needs');
  assert.equal(full.text, 'Saved to recovery store');
  assert.equal(full.title, 'Primary storage was unavailable.');
  assert.equal(full.act, null);
});

test('signed out by the server, a draft kept twice, or offline with changes waiting come forward with words', function () {
  var saved = { state: 'saved', text: 'Saved locally', title: '' };
  var out = Toolbar.saveStatus(saved, { status: 'signedOut', waiting: false, kept: [] });
  assert.equal(out.tone, 'needs');
  assert.equal(out.text, 'Signed out: not syncing');
  assert.equal(out.act, 'account');
  assert.match(out.title, /sign in/i);

  var kept = Toolbar.saveStatus(saved, { status: 'ok', waiting: false, kept: ['Essay'] });
  assert.equal(kept.tone, 'needs');
  assert.equal(kept.text, 'Kept twice: Essay');
  assert.equal(kept.act, 'drafts');
  assert.match(kept.title, /another device/);
  assert.equal(Toolbar.saveStatus(saved, { status: 'ok', kept: ['A', 'B'] }).text, '2 drafts kept twice');

  var offline = Toolbar.saveStatus(saved, { status: 'offline', waiting: true, kept: [] });
  assert.equal(offline.tone, 'needs');
  assert.equal(offline.text, 'Offline: changes waiting');
  assert.equal(offline.act, 'account');
  assert.match(offline.title, /sync when/i);
});

test('the caret stays in view: scrolled just enough, with a margin, below the top bar and above the keyboard\'s bar', function () {
  var view = { top: 58, bottom: 400 };
  assert.equal(Toolbar.caretScroll({ top: 200, bottom: 220 }, view, 40), 0, 'in view: no scroll');
  assert.equal(Toolbar.caretScroll({ top: 380, bottom: 400 }, view, 40), 40, 'below: down by the overshoot and the margin');
  assert.equal(Toolbar.caretScroll({ top: 500.2, bottom: 520.2 }, view, 40), 161);
  assert.equal(Toolbar.caretScroll({ top: 60, bottom: 80 }, view, 40), -38, 'under the top bar: up');
  assert.equal(Toolbar.caretScroll(null, view, 40), 0, 'no caret: nothing');
  assert.equal(Toolbar.caretScroll({ top: 0, bottom: 0 }, view, 40), 0, 'an unmeasured caret: nothing');
  assert.equal(Toolbar.caretScroll({ top: 100, bottom: 400 }, { top: 58, bottom: 200 }, 40), 240, 'too tall to fit: its foot wins');
});

test('the calm dot\'s popout says the same one line as the status (U1\'s popout, U10\'s one line, the desktop as the phone)', function () {
  var now = new Date(2026, 11, 13, 9, 10).getTime();
  var saved = { state: 'saved', text: 'Saved locally', title: '', at: new Date(2026, 11, 13, 9, 4).getTime() };
  assert.deepEqual(Toolbar.saveStatus(saved, { status: 'ok', kept: [], at: new Date(2026, 11, 13, 9, 5) }, now).detail,
    ['Saved 6 minutes ago'], 'synced: sync isn\'t mentioned');
  assert.deepEqual(Toolbar.saveStatus(saved, { status: 'failed', kept: [] }, now).detail,
    ['Saved on this device, not yet synced']);
  assert.deepEqual(Toolbar.saveStatus(saved, { status: 'offline', waiting: false, kept: [] }, now).detail, ['Saved 6 minutes ago']);
  assert.deepEqual(Toolbar.saveStatus(saved, null, now).detail, ['Saved 6 minutes ago'], 'not signed in');
  assert.deepEqual(Toolbar.saveStatus(saved, { status: 'odd', kept: [] }, now).detail, ['Saved 6 minutes ago']);
  var full = Toolbar.saveStatus({ state: 'recovery', text: 'Saved to recovery store', title: '' }, null);
  assert.deepEqual(full.detail, ['Saved to recovery store'], 'a needs-you state without a title explains itself');
  // U12: the nib's popout leads with the problem's own words, then what to do about it.
  var failed = Toolbar.saveStatus({ state: 'failed', text: 'Save failed', title: 'Not persisted. Click to retry.' }, null);
  assert.deepEqual(failed.detail, ['Save failed', 'Not persisted. Click to retry.'], 'the words, then the way out');
});

test('Quote toggles the paragraphs under the caret or selection: all quotes become paragraphs, anything else a quote (U5)', function () {
  assert.equal(Toolbar.quoteToggle(['p']), 'quote');
  assert.equal(Toolbar.quoteToggle(['h2']), 'quote', 'a heading becomes a quote');
  assert.equal(Toolbar.quoteToggle(['quote']), 'p', 'a quote becomes a paragraph');
  assert.equal(Toolbar.quoteToggle(['quote', 'quote']), 'p');
  assert.equal(Toolbar.quoteToggle(['quote', 'p', 'quote']), 'quote', 'a mixed selection becomes quotes');
  assert.equal(Toolbar.quoteToggle(['quote', 'hr', 'quote']), 'p', 'a rule is left out of the count');
  assert.equal(Toolbar.quoteToggle(['hr']), null, 'nothing to change');
  assert.equal(Toolbar.quoteToggle([]), null);
  assert.equal(Toolbar.quoteToggle(), null);
});

// Slice M1 (issue #21): the selection toolbar's list buttons, like Quote.
test('a list button makes the paragraphs that list, or paragraphs again when all already are', function () {
  assert.equal(Toolbar.blockToggle(['p'], 'ul'), 'ul');
  assert.equal(Toolbar.blockToggle(['ul', 'p'], 'ul'), 'ul');
  assert.equal(Toolbar.blockToggle(['ul', 'ul', 'hr'], 'ul'), 'p');
  assert.equal(Toolbar.blockToggle(['ul'], 'ol'), 'ol');
  assert.equal(Toolbar.blockToggle(['hr'], 'ol'), null);
  assert.equal(Toolbar.blockToggle([], 'ol'), null);
  assert.equal(Toolbar.blockToggle(['quote'], 'quote'), Toolbar.quoteToggle(['quote']));
});

// Slice M1: by touch the selection toolbar goes above the selection, clear of the phone's own
// selection handles below it, inside the visual viewport (what the keyboard leaves).
test('by touch, the toolbar sits above the selection, or below it clear of the handles when there is no room', function () {
  var view = { width: 390, height: 500, top: 0 };
  var size = { width: 300, height: 100 };
  assert.deepEqual(Toolbar.touchPosition({ left: 100, top: 300, bottom: 320 }, size, view), { left: 78, top: 190 });
  assert.deepEqual(Toolbar.touchPosition({ left: 100, top: 80, bottom: 100 }, size, view), { left: 78, top: 132 }, 'below, 32 px clear for the handles');
  assert.deepEqual(Toolbar.touchPosition({ left: 10, top: 80, bottom: 100 }, size, { width: 390, height: 200, top: 0 }), { left: 12, top: 88 }, 'no room either way: inside the viewport, at its foot');
  assert.deepEqual(Toolbar.touchPosition({ left: 100, top: 700, bottom: 720 }, size, { width: 390, height: 300, top: 500 }), { left: 78, top: 590 }, 'a scrolled visual viewport');
  assert.deepEqual(Toolbar.touchPosition({ left: 0, top: 300, bottom: 320 }, null, null), { left: 12, top: 256 });
});

// Slice U12 (issue #21, the owner's option D of 14 December 2026): the pen nib carries the save
// status. Every calm state draws the same mark; only a state that needs the writer changes it.
test('the nib looks the same while saving, saved and not yet synced, and changes only when the writer is needed', function () {
  var now = Date.UTC(2026, 11, 14, 10, 0);
  var saved = { state: 'saved', text: 'Saved', at: now - 60000 };
  var calm = [
    Toolbar.saveStatus({ state: 'saving', text: 'Saving…' }, null, now),
    Toolbar.saveStatus(saved, null, now),
    Toolbar.saveStatus(saved, { status: 'failed', kept: [] }, now),
    Toolbar.saveStatus(saved, { status: 'offline', waiting: false, kept: [] }, now)
  ];
  calm.forEach(function (shown) { assert.equal(Toolbar.nibLook(shown), 'calm', shown.text); });
  var needs = [
    Toolbar.saveStatus({ state: 'failed', text: 'Save failed', title: '' }, null, now),
    Toolbar.saveStatus({ state: 'recovery', text: 'Saved to recovery store', title: '' }, null, now),
    Toolbar.saveStatus(saved, { status: 'offline', waiting: true, kept: [] }, now),
    Toolbar.saveStatus(saved, { status: 'signedOut', kept: [] }, now),
    Toolbar.saveStatus(saved, { status: 'ok', kept: ['Essay'] }, now)
  ];
  needs.forEach(function (shown) { assert.equal(Toolbar.nibLook(shown), 'needs', shown.text); });
  assert.equal(Toolbar.nibLook(null), 'calm', 'nothing said yet is calm');
  assert.equal(Toolbar.nibLook({}), 'calm');
});
