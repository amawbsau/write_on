'use strict';

// The alternatives popover's pure decisions (slice 7 of docs/reviews/2026-12-11-ui-slices.md):
// where it sits beside the word, each take read in its sentence, and its labels.
var test = require('node:test');
var assert = require('node:assert/strict');
var Alt = require('../src/alternatives.js');

var VIEW = { width: 1280, height: 860 };
var SIZE = { width: 390, height: 300 };

function word(left, top) {
  return { left: left, top: top, width: 60, height: 24, right: left + 60, bottom: top + 24 };
}

test('the popover sits under the word, centred on it, with the pointer at the word', function () {
  var place = Alt.placeBeside(word(540, 280), SIZE, VIEW);
  assert.equal(place.side, 'below');
  assert.equal(place.top, 280 + 24 + Alt.GAP);
  assert.equal(place.left, 570 - 195);
  assert.equal(place.arrowX, 195);
});

test('near the right edge it stays in the viewport and the pointer still names the word', function () {
  var place = Alt.placeBeside(word(1200, 280), SIZE, VIEW);
  assert.equal(place.left, 1280 - 390 - Alt.MARGIN);
  assert.equal(place.arrowX, 1230 - place.left);
  var left = Alt.placeBeside(word(0, 280), SIZE, VIEW);
  assert.equal(left.left, Alt.MARGIN);
  assert.equal(left.arrowX, Alt.ARROW_INSET, 'the pointer keeps clear of the rounded corner');
});

test('near the foot of the window it opens above the word', function () {
  var place = Alt.placeBeside(word(540, 700), SIZE, VIEW);
  assert.equal(place.side, 'above');
  assert.equal(place.top, 700 - Alt.GAP - 300);
});

test('when it fits on neither side it stays inside the viewport', function () {
  var place = Alt.placeBeside(word(540, 120), { width: 390, height: 800 }, VIEW);
  assert.equal(place.side, 'below');
  assert.equal(place.top, VIEW.height - Alt.MARGIN - 800);
  var phone = Alt.placeBeside(word(100, 300), SIZE, { width: 320, height: 640 });
  assert.equal(phone.left, Alt.MARGIN, 'wider than a phone: pinned to the margin');
});

test('a take is read in its sentence, a few words either side', function () {
  var tokens = [
    { kind: 'text', value: 'Most software treats a draft like code. You save a copy and hope the ' },
    { kind: 'alt', options: ['older', 'earlier'], active: 1 },
    { kind: 'text', value: ' version is buried somewhere in undo history. Writing is different.' }
  ];
  assert.deepEqual(Alt.sentenceAround(tokens, 1), { before: '…and hope the ', after: ' version is buried…' });
});

test('the sentence stops at its ends, and other alternatives read as they show; ghosts are left out', function () {
  var tokens = [
    { kind: 'text', value: 'Done. It ' },
    { kind: 'alt', options: ['ran', 'went'], active: 0 },
    { kind: 'text', value: ' ' },
    { kind: 'ghost', text: 'very' },
    { kind: 'alt', options: ['far', 'fast'], active: 1 },
    { kind: 'text', value: '. Next one.' }
  ];
  assert.deepEqual(Alt.sentenceAround(tokens, 1), { before: 'It ', after: ' fast.' });
  assert.deepEqual(Alt.sentenceAround(tokens, 4), { before: 'It ran ', after: '.' });
});

test('formatting marks are taken out by the function the app passes', function () {
  var tokens = [{ kind: 'text', value: 'A **bold** ' }, { kind: 'alt', options: ['x', 'y'], active: 0 }];
  var strip = function (s) { return s.replace(/\*\*/g, ''); };
  assert.deepEqual(Alt.sentenceAround(tokens, 1, strip), { before: 'A bold ', after: '' });
  assert.deepEqual(Alt.sentenceAround([{ kind: 'alt', options: ['x', 'y'], active: 0 }], 0), { before: '', after: '' });
});

test('each take says who wrote it and whether it is showing', function () {
  assert.equal(Alt.takeLabel('you', false), 'you');
  assert.equal(Alt.takeLabel('you', true), 'you · showing');
  assert.equal(Alt.takeLabel('ai', false), 'suggested by AI');
  assert.equal(Alt.takeLabel('ai', true), 'suggested by AI · showing');
  assert.equal(Alt.takeLabel('offline', false), 'suggested offline');
  assert.equal(Alt.takeLabel('offline', true), 'suggested offline · showing');
});

test('a take\'s source is read from what the draft recorded when it was added', function () {
  assert.equal(Alt.takeSource(undefined), 'you', 'takes stored before sources were recorded are the author\'s');
  assert.equal(Alt.takeSource(null), 'you');
  assert.equal(Alt.takeSource(false), 'you');
  assert.equal(Alt.takeSource('ai'), 'ai');
  assert.equal(Alt.takeSource('offline'), 'offline');
  assert.equal(Alt.takeSource(true), 'ai', 'drafts that only marked a take as suggested had it from AI');
  assert.equal(Alt.takeSource('something else'), 'ai');
});

test('a suggestion is recorded as AI unless the offline generator made it', function () {
  assert.equal(Alt.suggestionSource({ source: 'offline' }), 'offline');
  assert.equal(Alt.suggestionSource({ source: 'anthropic' }), 'ai');
  assert.equal(Alt.suggestionSource(null), 'ai');
});

test('each source has a tooltip that says who wrote the take', function () {
  assert.equal(Alt.takeTitle('you'), 'Written by you');
  assert.equal(Alt.takeTitle('ai'), 'Suggested by AI');
  assert.equal(Alt.takeTitle('offline'), 'Suggested by the offline generator');
});

test('the main action is named for the take it keeps', function () {
  assert.equal(Alt.keepLabel('earlier'), 'Keep “earlier”');
  assert.equal(Alt.keepLabel('  a  **bold**   take '), 'Keep “a bold take”');
  assert.equal(Alt.keepLabel('A whole paragraph take that runs on for a while'), 'Keep “A whole paragraph take…”');
  assert.equal(Alt.keepLabel('Unbreakablelongwordthatgoesonandonforever'), 'Keep “Unbreakablelongwordthatg…”');
  assert.equal(Alt.keepLabel(''), 'Keep this take');
  assert.equal(Alt.keepLabel(null), 'Keep this take');
});

test('the heading names the scope and counts the takes', function () {
  assert.equal(Alt.scopeTitle('word', 3), 'Word · 3 takes');
  assert.equal(Alt.scopeTitle('sentence', 2), 'Sentence · 2 takes');
  assert.equal(Alt.scopeTitle('paragraph', 1), 'Paragraph · 1 take');
});

// Slice 15f: a take typed in the takes list's last row previews on the page as it's typed.
test('the preview of a take being typed: the words, spaces folded; nothing for "??" or a blank row', function () {
  assert.equal(Alt.typedPreview('thrifty'), 'thrifty');
  assert.equal(Alt.typedPreview('  most   patient '), 'most patient');
  assert.equal(Alt.typedPreview(''), '');
  assert.equal(Alt.typedPreview('   '), '');
  assert.equal(Alt.typedPreview(null), '');
  assert.equal(Alt.typedPreview('??'), '', 'asking for suggestions previews nothing');
  assert.equal(Alt.typedPreview('?? warmer'), '');
  assert.equal(Alt.typedPreview(' ?? warmer'), '');
  assert.equal(Alt.typedPreview('what?'), 'what?');
});

// Writing help, item 6 (owner's decision, 13 December 2026): ?? is offered only when it has
// something to offer: an AI provider is set up, or the offline generator has a take for the words.
test('?? is offered with an AI provider set up, or when the offline generator has a take', function () {
  assert.equal(Alt.canSuggest({ provider: 'openai', apiKey: 'sk-x' }, []), true);
  assert.equal(Alt.canSuggest({ provider: 'ollama' }, []), true, 'Ollama needs no key');
  assert.equal(Alt.canSuggest({ provider: 'openai' }, []), false, 'a provider without its key is offline');
  assert.equal(Alt.canSuggest({ provider: 'none', apiKey: 'sk-x' }, []), false);
  assert.equal(Alt.canSuggest({}, []), false, 'offline, a word with no synonym gets no ??');
  assert.equal(Alt.canSuggest(null, null), false);
  assert.equal(Alt.canSuggest({}, ['calm']), true, 'offline, a word with a synonym keeps its ??');
});

// Slice U10 (the owner's iPad, 13 December 2026): Return in a take opens a new take line, and
// Return there adds it, from a hardware keyboard or Safari's on-screen one.
test('Return is a plain Enter keydown, or a line break the keyboard asks to insert, never mid-composition', function () {
  assert.equal(Alt.isReturn({ type: 'keydown', key: 'Enter' }), true);
  assert.equal(Alt.isReturn({ type: 'keydown', key: 'Enter', shiftKey: true }), false, 'Shift+Return is as it was');
  assert.equal(Alt.isReturn({ type: 'keydown', key: 'Enter', metaKey: true }), false, 'Mod+Enter keeps the take');
  assert.equal(Alt.isReturn({ type: 'keydown', key: 'Enter', ctrlKey: true }), false);
  assert.equal(Alt.isReturn({ type: 'keydown', key: 'Enter', altKey: true }), false);
  assert.equal(Alt.isReturn({ type: 'keydown', key: 'Enter', isComposing: true }), false, 'the Return that ends a composition');
  assert.equal(Alt.isReturn({ type: 'keydown', key: 'Enter', keyCode: 229 }), false, 'a keydown the keyboard is still composing');
  assert.equal(Alt.isReturn({ type: 'keydown', key: 'a' }), false);
  assert.equal(Alt.isReturn({ type: 'beforeinput', inputType: 'insertLineBreak' }), true, 'Safari\'s keyboard: no keydown, a line break');
  assert.equal(Alt.isReturn({ type: 'beforeinput', inputType: 'insertParagraph' }), true);
  assert.equal(Alt.isReturn({ type: 'beforeinput', inputType: 'insertText', data: 'a' }), false);
  assert.equal(Alt.isReturn({ type: 'beforeinput', inputType: 'insertLineBreak', isComposing: true }), false);
  assert.equal(Alt.isReturn(null), false);
  assert.equal(Alt.isReturn({ type: 'beforeinput', inputType: 'insertLineBreak' }, true), false,
    'the line break a Shift+Return or Mod+Return keydown asks for (Chromium sends one even in a one-line field)');
});

test('a held Enter is Enter with Shift, Mod or Alt: its line break is not a Return', function () {
  assert.equal(Alt.heldEnter({ key: 'Enter', shiftKey: true }), true);
  assert.equal(Alt.heldEnter({ key: 'Enter', metaKey: true }), true);
  assert.equal(Alt.heldEnter({ key: 'Enter', ctrlKey: true }), true);
  assert.equal(Alt.heldEnter({ key: 'Enter', altKey: true }), true);
  assert.equal(Alt.heldEnter({ key: 'Enter' }), false);
  assert.equal(Alt.heldEnter({ key: 'a', shiftKey: true }), false);
});

test('the add box mentions ?? only when ?? has something to offer (#21, U11b)', function () {
  assert.equal(Alt.addPlaceholder(true), 'Add another take, or ?? to ask for one');
  assert.equal(Alt.addPlaceholder(false), 'Add another take');
});
