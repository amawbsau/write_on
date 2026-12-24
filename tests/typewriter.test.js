'use strict';

// Focus mode's typewriter scrolling and dimming (review of 23 December 2026, EN-06 B; ADR 0049):
// where the line being written is held, how the page scrolls there, the settings, and which
// sentence holds the caret.
var test = require('node:test');
var assert = require('node:assert/strict');
var Typewriter = require('../src/typewriter.js');

function measure(over) {
  return Object.assign({ caretTop: 690, caretBottom: 710, areaTop: 0, areaBottom: 800, scrollTop: 1000, maxScroll: 5000 }, over);
}

test('the line is held two-fifths down', function () {
  assert.equal(Typewriter.HOLD, 0.4);
});

test('a line near the foot of the window is brought up to two-fifths down', function () {
  // The line's middle is at 700; two-fifths of 800 is 320: scroll on by 380.
  assert.equal(Typewriter.scrollTo(measure()), 1380);
});

test('a line above the hold is brought down to it', function () {
  assert.equal(Typewriter.scrollTo(measure({ caretTop: 110, caretBottom: 130 })), 800);
});

test('the area need not start at the top of the window', function () {
  // Area 100 to 600: the hold is at 300; the line's middle is at 500.
  assert.equal(Typewriter.scrollTo(measure({ caretTop: 490, caretBottom: 510, areaTop: 100, areaBottom: 600 })), 1200);
});

test('a line already held asks for no scroll', function () {
  assert.equal(Typewriter.scrollTo(measure({ caretTop: 310, caretBottom: 330 })), null);
  assert.equal(Typewriter.scrollTo(measure({ caretTop: 310.4, caretBottom: 330.4 })), null);
});

test('the page never scrolls past its start or its end', function () {
  assert.equal(Typewriter.scrollTo(measure({ caretTop: 40, caretBottom: 60, scrollTop: 100 })), 0);
  assert.equal(Typewriter.scrollTo(measure({ caretTop: 40, caretBottom: 60, scrollTop: 0 })), null);
  assert.equal(Typewriter.scrollTo(measure({ scrollTop: 4900, maxScroll: 5000 })), 5000);
  assert.equal(Typewriter.scrollTo(measure({ scrollTop: 5000, maxScroll: 5000 })), null);
  assert.equal(Typewriter.scrollTo(measure({ scrollTop: 0, maxScroll: -20 })), null);
});

test('scrolling is smooth, and at once when the system asks for reduced motion', function () {
  assert.equal(Typewriter.behavior(false), 'smooth');
  assert.equal(Typewriter.behavior(true), 'auto');
});

test('typewriter scrolling is on unless turned off; dimming is off unless chosen', function () {
  assert.deepEqual(Typewriter.options(undefined), { typewriter: true, focusDim: 'paragraph', focusDimChosen: false });
  assert.deepEqual(Typewriter.options({ typewriter: false, focusDim: 'sentence' }), { typewriter: false, focusDim: 'sentence', focusDimChosen: false });
  assert.deepEqual(Typewriter.options({ typewriter: 'no', focusDim: 'everything' }), { typewriter: true, focusDim: 'paragraph', focusDimChosen: false });
  assert.deepEqual(Typewriter.DIMS, ['off', 'paragraph', 'sentence']);
  assert.deepEqual(Object.keys(Typewriter.DIM_LABELS), Typewriter.DIMS);
});

test('both work only in focus mode', function () {
  assert.deepEqual(Typewriter.active({ focusDim: 'paragraph' }, true), { typewriter: true, dim: 'paragraph' });
  assert.deepEqual(Typewriter.active({ focusDim: 'paragraph' }, false), { typewriter: false, dim: 'off' });
  assert.deepEqual(Typewriter.active({ typewriter: false }, true), { typewriter: false, dim: 'paragraph' }, 'the paragraph, until the choice is used (ADR 0068)');
  assert.deepEqual(Typewriter.active({ typewriter: false, focusDim: 'off', focusDimChosen: true }, true), { typewriter: false, dim: 'off' });
});

var TEXT = 'One short sentence. Is this the second? Yes!  And a last one';
//          0         1         2         3         4         5
//          0123456789012345678901234567890123456789012345678901234567890

function sentence(text, offset) {
  var span = Typewriter.sentenceAt(text, offset);
  return span ? text.slice(span.start, span.end) : null;
}

test('a paragraph is cut into its sentences, the space between left out', function () {
  assert.deepEqual(Typewriter.sentences(TEXT).map(function (s) { return TEXT.slice(s.start, s.end); }),
    ['One short sentence.', 'Is this the second?', 'Yes!', 'And a last one']);
});

test('the caret inside a sentence, at its start or at its end, is in that sentence', function () {
  assert.equal(sentence(TEXT, 0), 'One short sentence.');
  assert.equal(sentence(TEXT, 5), 'One short sentence.');
  assert.equal(sentence(TEXT, 19), 'One short sentence.');
  assert.equal(sentence(TEXT, 20), 'Is this the second?');
  assert.equal(sentence(TEXT, TEXT.length), 'And a last one');
});

test('in the space after a sentence, with the next not begun, the caret is still in the one before', function () {
  assert.equal(sentence('Done. ', 6), 'Done.');
  assert.equal(sentence(TEXT, 44), 'Yes!');
});

test('closing quotes and brackets belong to their sentence; a line break ends one', function () {
  assert.equal(sentence('“Stop.” He did.', 3), '“Stop.”');
  assert.equal(sentence('(Really?) Yes.', 12), 'Yes.');
  assert.equal(sentence('First line\nsecond line', 15), 'second line');
  assert.equal(sentence('Wait… what', 2), 'Wait…');
});

test('a paragraph with no words has no sentence', function () {
  assert.equal(Typewriter.sentenceAt('', 0), null);
  assert.equal(Typewriter.sentenceAt('   ', 2), null);
  assert.equal(Typewriter.sentenceAt(undefined, 0), null);
});

test('a caret before the first word is in the first sentence', function () {
  assert.equal(sentence('  Hello there.', 0), 'Hello there.');
});

test('"Dim all but" starts on the paragraph; an off nobody chose is the old default (FW-07 B, ADR 0068)', function () {
  assert.equal(Typewriter.options({ focusDim: 'off' }).focusDim, 'paragraph', 'stored before the choice was marked');
  assert.equal(Typewriter.options({ focusDim: 'off', focusDimChosen: false }).focusDim, 'paragraph');
  assert.equal(Typewriter.options({ focusDim: 'off', focusDimChosen: true }).focusDim, 'off', 'a writer who chose Nothing keeps it');
  assert.equal(Typewriter.options({ focusDim: 'sentence' }).focusDim, 'sentence', 'a sentence was always a choice');
  assert.equal(Typewriter.options({ focusDim: 'off', focusDimChosen: 'yes' }).focusDimChosen, false);
});

test('using the choice marks it as chosen', function () {
  assert.deepEqual(Typewriter.chooseDim('off'), { focusDim: 'off', focusDimChosen: true });
  assert.deepEqual(Typewriter.chooseDim('sentence'), { focusDim: 'sentence', focusDimChosen: true });
  assert.deepEqual(Typewriter.chooseDim('everything'), { focusDim: 'paragraph', focusDimChosen: true });
  assert.deepEqual(Typewriter.active(Typewriter.chooseDim('off'), true), { typewriter: true, dim: 'off' });
});
