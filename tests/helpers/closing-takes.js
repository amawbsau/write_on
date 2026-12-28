'use strict';

// Every way of opening a takes list, of closing it, and what may stand round the take (stream #188,
// caret-after-takes), for tests/caret-after-takes.journey.test.js. One case opens the list, closes it,
// types a letter, and gives what the draft held before the letter and after it. The rule is read from
// the stored text alone: the letter is the only change, and it stands straight after the take, or after
// the words that were the take (past the marks that close on them).

var LETTER = 'X'; // in none of the words below
var LONG = 'We walked along the wall for a while and talked about the boats that never came back to the harbour in winter because the ice took every one of them';

/** What the paragraph is, what is stored in it, and the take (its place among the paragraph's) or the word to make one of. */
var CONTEXTS = [
  { name: 'in the middle', md: 'The {old || >new} boat came.', alt: 0 },
  { name: 'three takes', md: 'The {old || new || >grey} boat came.', alt: 0 },
  { name: 'at the end', md: 'Boats came {early || >late}', alt: 0 },
  { name: 'before the full stop', md: 'Boats came {early || >late}.', alt: 0 },
  { name: 'at the start', md: '{Old || >New} boats came.', alt: 0 },
  { name: 'the whole paragraph', md: '{Old boat || >New boat}', alt: 0 },
  { name: 'against letters', md: 'The {row || >sail}boats came.', alt: 0 },
  { name: 'against letters before it', md: 'The un{kind || >wise} came.', alt: 0 },
  { name: 'in a heading', type: 'h2', md: 'The {old || >new} harbour', alt: 0 },
  { name: 'at a heading\'s end', type: 'h1', md: 'The quay {today || >tonight}', alt: 0 },
  { name: 'in a list item', type: 'ul', md: 'A {red || >blue} net', alt: 0 },
  { name: 'at a numbered item\'s end', type: 'ol', md: 'A net, {red || >blue}', alt: 0 },
  { name: 'in a quotation', type: 'quote', md: '“The {old || >new} boat came.”', alt: 0 },
  { name: 'at a quotation\'s end', type: 'quote', md: '“The boat came {early || >late}”', alt: 0 },
  { name: 'at a quotation\'s end, a stop after its mark', type: 'quote', md: '“The boat came {early || >late}”.', alt: 0 },
  { name: 'at a quotation\'s start', type: 'quote', md: '“{Old || >New} boats came.”', alt: 0 },
  { name: 'the first of two', md: 'The {old || >new} boat and the {low || >high} tide.', alt: 0 },
  { name: 'the second of two', md: 'The {old || >new} boat and the {low || >high} tide.', alt: 1 },
  { name: 'the second of two the same', md: 'The {old || >new} boat and the {old || >new} tide.', alt: 1 },
  { name: 'inside bold', md: 'The **{old || >new}** boat.', alt: 0 },
  { name: 'among bold words', md: 'The **very {old || >new} boat** came.', alt: 0 },
  { name: 'inside italic', md: 'The *{old || >new}* boat.', alt: 0 },
  { name: 'inside struck words', md: 'The ~~{old || >new}~~ boat.', alt: 0 },
  { name: 'bold takes', md: 'The {**old** || >**new**} boat.', alt: 0 },
  { name: 'bold takes at the end', md: 'The boat is {**old** || >**new**}', alt: 0 },
  { name: 'italic takes', md: 'The {*old* || >*new*} boat.', alt: 0 },
  { name: 'takes with bold in them', md: 'The {very **old** || >quite **new** and grey} boat.', alt: 0 },
  { name: 'linked words', md: 'The {[old](https://a.example) || >[new](https://a.example)} boat.', alt: 0 },
  { name: 'against bold after it', md: 'The {old || >new}**er** boat.', alt: 0 },
  { name: 'after bold', md: 'The **very** {old || >new} boat.', alt: 0 },
  { name: 'against a take after it', md: 'The {old || >new}{low || >high} tide.', alt: 0 },
  { name: 'against a take before it', md: 'The {old || >new}{low || >high} tide.', alt: 1 },
  { name: 'against a take, at the end', md: 'The {old || >new}{low || >high}', alt: 1 },
  { name: 'against a ghost after it', md: 'The {old || >new}{~~gone~~} boat.', alt: 0 },
  { name: 'a space, then a ghost', md: 'The {old || >new} {~~gone~~} boat.', alt: 0 },
  { name: 'against a ghost before it', md: 'The {~~gone~~}{old || >new} boat.', alt: 0 },
  { name: 'between ghosts, at the end', md: 'The {~~gone~~} {old || >new}{~~lost~~}', alt: 0 },
  { name: 'against a note after it', md: 'The {old || >new}^[a wreck] boat.', alt: 0 },
  { name: 'against a picture after it', md: 'The {old || >new}![Quay](wo-img://none) boat.', alt: 0 },
  { name: 'against a picture before it', md: 'The ![Quay](wo-img://none){old || >new} boat.', alt: 0 },
  { name: 'against an equation after it', md: 'The {old || >new}$x^2$ boat.', alt: 0 },
  { name: 'linked, the first', md: 'The {#g:old || >new} boat and the {#g:elderly || >recent} tide.', alt: 0 },
  { name: 'linked, the second', md: 'The {#g:old || >new} boat and the {#g:elderly || >recent} tide.', alt: 1 },
  { name: 'after an article', md: 'It was {bright || >old} then. A {old || >bright} boat came.', alt: 1 },
  { name: 'beside typed stars', md: 'A 2 * 3 {old || >new} \\*boat\\* came.', alt: 0 },
  { name: 'after a line break', md: 'The boat\\\n{old || >new} came.', alt: 0 },
  { name: 'takes of a paragraph', variants: ['The old boat came.', 'The new boat sailed.'], paragraph: true },
  { name: 'takes of a paragraph ending in bold', variants: ['The boat is **old**', 'The boat is **new**'], paragraph: true },
  { name: 'a word in the middle', md: 'The old boat came.', word: 'boat' },
  { name: 'the last word', md: 'The old boat came late', word: 'late' },
  { name: 'the first word', md: 'Boats came late.', word: 'Boats' },
  { name: 'the only word', md: 'Boats', word: 'Boats' },
  { name: 'a word in a heading', type: 'h2', md: 'The old harbour', word: 'harbour' },
  { name: 'a word in a list item', type: 'ul', md: 'A red net', word: 'red' },
  { name: 'a quotation\'s last word', type: 'quote', md: '“The boat came late”', word: 'late' },
  { name: 'a bold word', md: 'The **old** boat.', word: 'old' },
  { name: 'a word among bold ones', md: 'The **very old boat** came.', word: 'old', marks: true },
  { name: 'an italic word at the end', md: 'The boat is *old*', word: 'old' },
  { name: 'a word among struck ones', md: 'The ~~very old boat~~ came.', word: 'old' },
  { name: 'a word against a ghost', md: 'The boat{~~gone~~} came.', word: 'boat' },
  { name: 'a word against a take', md: 'The boat{low || >high} came.', word: 'boat' },
  { name: 'a word after a take', md: 'The {old || >new} boat and quay.', word: 'quay' },
  { name: 'a word against a note', md: 'The boat^[a wreck] came.', word: 'boat' },
  { name: 'a long sentence', md: 'Gulls sat. ' + LONG + '. Nets dried.', shorter: LONG },
  { name: 'a long paragraph', md: LONG + '.', shorter: LONG + '.' }
];

/** How the list is opened, by what the context has. */
var OPENINGS = {
  click: { for: 'alt' }, // the take pressed, in its middle
  'last pixels': { for: 'alt' },
  'first pixels': { for: 'alt' },
  'key in it': { for: 'alt' }, // Ctrl+/ with the caret on the take, as after a press on it
  'key after it': { for: 'alt' }, // Ctrl+/ with the caret straight after it, as after its list closed
  'key on a caret': { for: 'word' },
  'key on the word chosen': { for: 'word' },
  badge: { for: 'paragraph' },
  'Try a shorter take': { for: 'shorter' }
};

/** How it is closed. `words`: whether the take is words afterwards. */
var CLOSINGS = {
  '×': {},
  '× by key': {},
  Esc: {},
  Keep: { words: true },
  'Keep by key': { words: true },
  'the page\'s margin': {},
  'the top bar': {},
  'a pick by arrow, Esc': { keys: true },
  'a pick by arrow, ×': { keys: true },
  'a pick by arrow, Keep': { keys: true, words: true },
  'a pick pressed, Esc': {},
  'a pick pressed, ×': {},
  'a pick pressed, Keep': { words: true },
  'set aside': { words: true },
  'the others removed': { words: true },
  'a take typed, Esc': { typed: true },
  'a take typed, Keep': { typed: true, words: true },
  'Sentence tab, Esc': { tab: true },
  'Sentence tab, ×': { tab: true },
  'Sentence take, ×': { tab: true, sentence: true },
  'Sentence take, Keep': { tab: true, sentence: true, words: true },
  'Paragraph tab, Esc': { tab: true, paragraph: true },
  'Paragraph tab, ×': { tab: true, paragraph: true },
  'Paragraph take, Keep': { tab: true, paragraph: true, words: true },
  Cancel: { shorter: true, words: true }
};

function kindOf(context) { return ['alt', 'word', 'paragraph', 'shorter'].find(function (kind) { return context[kind] !== undefined; }); }

function suits(kind, how) {
  if (how.shorter) return kind === 'shorter';
  if (kind === 'shorter') return !how.tab && !how.typed && !how.keys;
  return !(how.tab && kind === 'paragraph');
}

/** Every case there is: { context, opening, closing }. */
function allCases() {
  var cases = [];
  CONTEXTS.forEach(function (context) {
    Object.keys(OPENINGS).forEach(function (opening) {
      if (OPENINGS[opening].for !== kindOf(context)) return;
      Object.keys(CLOSINGS).forEach(function (closing) {
        if (suits(kindOf(context), CLOSINGS[closing])) cases.push({ context: context, opening: opening, closing: closing });
      });
    });
  });
  return cases;
}

function nameOf(one) { return one.context.name + ' · ' + one.opening + ' · ' + one.closing; }

/** The draft shown afresh: a heading, the paragraph, and another after it. */
function show(page, context) {
  return page.evaluate(function (c) {
    var App = window.WriteOnApp;
    var state = App.getState();
    if (document.activeElement) document.activeElement.blur();
    window.getSelection().removeAllRanges();
    App.toggleLabDrawer(false);
    App.getDoc().blocks = [
      { id: 'b0', type: 'p', variants: ['Before it, some words.'], activeVariant: 0 },
      { id: 'b1', type: c.type || 'p', variants: c.variants || [c.md], activeVariant: c.variants ? 1 : 0 },
      { id: 'b2', type: 'p', variants: ['After it, some more.'], activeVariant: 0 }
    ];
    App.getDoc().overflow = [];
    App.toggleSpineView(false); // draws the page
    document.getElementById('toastContainer').innerHTML = '';
    state.undoStack.length = 0;
    state.hoveredAlt = null;
  }, context);
}

function stored(page) {
  return page.evaluate(function () {
    return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.variants[b.activeVariant]; });
  });
}

function frame(page) {
  return page.evaluate(function () { return new Promise(function (done) { requestAnimationFrame(function () { setTimeout(done, 0); }); }); });
}

/** The caret in the paragraph: on the nth take, straight after it, in a word, or the word chosen. */
function putCaret(page, where) {
  return page.evaluate(function (want) {
    var box = document.querySelector('.wo-editable[data-block-id="b1"]');
    box.focus();
    var sel = window.getSelection();
    var take = box.querySelectorAll('.wo-alt')[want.alt];
    if (want.at === 'in') return sel.collapse(document.createTreeWalker(take, NodeFilter.SHOW_TEXT).nextNode(), 0);
    if (want.at === 'after') return sel.collapse(box, Array.prototype.indexOf.call(box.childNodes, take) + 1);
    var walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    var node = walker.nextNode();
    while (node.nodeValue.indexOf(want.word) === -1 || node.parentElement.closest('[contenteditable="false"]')) node = walker.nextNode();
    var at = node.nodeValue.indexOf(want.word);
    if (want.at === 'chosen') return sel.setBaseAndExtent(node, at, node, at + want.word.length);
    return sel.collapse(node, at + 2);
  }, where);
}

async function pressTake(page, n, where) {
  var at = await page.evaluate(function (want) {
    var take = document.querySelectorAll('.wo-editable[data-block-id="b1"] .wo-alt')[want.n];
    var box = take.getBoundingClientRect();
    var word = take.querySelector('.wo-alt-label').getBoundingClientRect();
    var y = word.top + word.height / 2;
    function isIn(x) { var on = document.elementFromPoint(x, y); return Boolean(on) && take.contains(on); }
    var x = { middle: word.left + word.width / 2, last: Math.floor(box.right), first: Math.ceil(box.left) }[want.where];
    while (!isIn(x)) x += want.where === 'last' ? -1 : 1;
    return { x: x, y: y };
  }, { n: n, where: where });
  await page.mouse.click(at.x, at.y);
}

async function open(page, one) {
  var c = one.context;
  var by = {
    click: function () { return pressTake(page, c.alt, 'middle'); },
    'last pixels': function () { return pressTake(page, c.alt, 'last'); },
    'first pixels': function () { return pressTake(page, c.alt, 'first'); },
    'key in it': async function () { await putCaret(page, { at: 'in', alt: c.alt }); await page.keyboard.press('Control+/'); },
    'key after it': async function () { await putCaret(page, { at: 'after', alt: c.alt }); await page.keyboard.press('Control+/'); },
    'key on a caret': async function () { await putCaret(page, { at: 'caret', word: c.word }); await page.keyboard.press('Control+/'); },
    'key on the word chosen': async function () { await putCaret(page, { at: 'chosen', word: c.word }); await page.keyboard.press('Control+/'); },
    badge: function () { return page.locator('.wo-block[data-block-id="b1"] .wo-gutter-btn').first().click({ force: true }); },
    'Try a shorter take': async function () {
      await page.evaluate(function () { window.WriteOnApp.toggleLabDrawer(true); });
      await page.locator('#labDrawer button', { hasText: 'Try a shorter take' }).first().click();
    }
  };
  await by[one.opening]();
  await page.waitForSelector('#altPopover:not(.wo-hidden)', { timeout: 3000 });
}

async function pickPressed(page) {
  var rows = page.locator('#altOptionsList .wo-alt-radio[aria-checked="false"]');
  if (await rows.count()) await rows.first().click();
}

/** Up in the list, as the arrows try a take in place: from the page's own focus they are the caret's, so the list is pressed first. */
async function pickByArrow(page) {
  await page.locator('#altOptionsList .wo-alt-radio').first().focus();
  await page.keyboard.press('ArrowUp');
}

async function typeTake(page) {
  await page.click('#altNewInput');
  await page.keyboard.type('zest');
  await page.keyboard.press('Enter');
}

async function removeOthers(page) {
  for (var i = 0; i < 4 && await page.isVisible('#altPopover'); i += 1) {
    var remove = page.locator('#altOptionsList .wo-alt-option-row button[title="Remove option"]');
    if (!await remove.count()) return void await page.keyboard.press('Escape');
    await remove.last().click();
  }
}

async function writeAnother(page) {
  if (await page.isVisible('#altAnotherBtn')) await page.click('#altAnotherBtn');
}

var ENDS = {
  Esc: function (page) { return page.keyboard.press('Escape'); },
  '×': function (page) { return page.click('#altCloseBtn'); },
  '× by key': async function (page) { await page.focus('#altCloseBtn'); await page.keyboard.press('Enter'); },
  Keep: async function (page) { return await page.isEnabled('#altSettleBtn') ? page.click('#altSettleBtn') : page.click('#altCloseBtn'); },
  'Keep by key': function (page) { return page.keyboard.press('Control+Enter'); },
  Cancel: function (page) { return page.click('#altCancelBtn'); },
  'the page\'s margin': async function (page) {
    // Beside the first paragraph: under the last, a press is the writer's, and puts the caret after the draft (FW-05).
    var box = await page.locator('#pageContainer').boundingBox();
    var line = await page.locator('.wo-block[data-block-id="b0"]').boundingBox();
    await page.mouse.click(box.x + 8, line.y + line.height / 2);
  },
  'the top bar': async function (page) {
    var at = await page.evaluate(function () {
      var bar = document.querySelector('.wo-topbar').getBoundingClientRect();
      for (var x = bar.left + 4; x < bar.right; x += 4) {
        if (document.elementFromPoint(x, bar.top + bar.height / 2) === document.querySelector('.wo-topbar')) return { x: x, y: bar.top + bar.height / 2 };
      }
      return { x: bar.left + 2, y: bar.top + 2 };
    });
    await page.mouse.click(at.x, at.y);
  },
  'set aside': async function (page) { await page.click('#altMoreBtn'); await page.click('#altStashUnusedBtn'); },
  'the others removed': removeOthers
};

var FIRST = {
  'a pick by arrow': pickByArrow,
  'a pick pressed': pickPressed,
  'a take typed': typeTake,
  'Sentence tab': function (page) { return page.click('#altTabSentence'); },
  'Paragraph tab': function (page) { return page.click('#altTabParagraph'); },
  'Sentence take': async function (page) { await page.click('#altTabSentence'); await writeAnother(page); },
  'Paragraph take': async function (page) { await page.click('#altTabParagraph'); await writeAnother(page); }
};

async function close(page, closing) {
  var parts = closing.split(', ');
  if (parts.length > 1) await FIRST[parts[0]](page);
  await ENDS[parts[parts.length - 1]](page);
  await page.waitForSelector('#altPopover', { state: 'hidden', timeout: 3000 });
}

/** The place of the page's scrolling panel. */
function scrolled(page) { return page.evaluate(function () { return document.getElementById('pageContainer').scrollTop; }); }

/**
 * One case, up to its letter. `target`: the take the list was for as it closed, told by the app; the
 * list's own state is read just before it closes.
 */
async function run(page, one) {
  await show(page, one.context);
  await open(page, one);
  await close(page, one.closing);
  await frame(page);
  var before = await stored(page);
  var scroll = await scrolled(page);
  await page.keyboard.type(LETTER);
  await frame(page);
  return { before: before, after: await stored(page), scrolled: Math.abs(await scrolled(page) - scroll) };
}

var CLOSERS = '(?:\\*|~|\\]\\([^)]*\\)|\\]\\{\\.newthought\\})*';

function escaped(words) { return words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/** The nth take in the Markdown, as { from, to }; the words of a take hold no braces here. */
function takeAt(md, n) {
  var found = Array.from(md.matchAll(/\{(?!~~)(?!\.)[^{}]*\|\|[^{}]*\}/g))[n];
  return found ? { from: found.index, to: found.index + found[0].length } : null;
}

/** The words a list may have left where the context's take was, to look for: the ones it had, and any typed. */
function wordsLeft(context) {
  var md = context.md;
  if (context.word) return [context.word, 'zest'];
  if (context.shorter) return [context.shorter, context.shorter + '.'];
  var at = takeAt(md, context.alt);
  return md.slice(at.from + 1, at.to - 1).replace(/^#\w+:/, '').split('||').map(function (w) { return w.trim().replace(/^>/, ''); }).concat('zest');
}

/**
 * What is compared, but for two rules of the page's own, the same for a letter typed anywhere: after the stop that
 * follows a quotation's closing mark it goes inside the marks with the stop (U22); and bold a take has cut in three
 * (`**very **zest** boat**`) is written the standard way at the first letter (slice M3).
 */
function words(c, md) {
  if (c.marks) return md.replace(/\*\*/g, '');
  return /”\.$/.test(c.md || '') ? md.replace('”', '') : md;
}

/** What is wrong with where the letter went, or ''. */
function fault(one, result) {
  var c = one.context;
  var how = CLOSINGS[one.closing];
  var before = result.before[1];
  var after = result.after[1];
  if (result.before[0] !== result.after[0] || result.before[2] !== result.after[2]) return 'another paragraph changed';
  if (after === before) return 'typed nothing';
  var at = after.indexOf(LETTER);
  if (words(c, after.slice(0, at) + after.slice(at + 1)) !== words(c, before)) return 'the letter is not the only change';
  if (result.scrolled > 4) return 'the page scrolled ' + result.scrolled;
  var lead = after.slice(0, at);
  var rest = after.slice(at + 1);
  if (c.paragraph || how.paragraph) return new RegExp('^' + CLOSERS + '[”"]?[.]?$').test(rest) ? '' : 'not at the paragraph\'s end';
  if (how.sentence) return sentenceFault(lead, rest);
  var n = c.alt === undefined ? takesBefore(c) : c.alt;
  var left = takeAt(before, n);
  if (left && left.to === at) return '';
  if (left && !how.words && takeCount(before) >= takeCount(c.md || '') && c.alt !== undefined) return 'not straight after the take';
  return wordsLeft(c).some(function (w) { return new RegExp(escaped(w.replace(/(?:[*~]+|\]\([^)]*\))$/, '')) + CLOSERS + '$').test(lead); }) && isTheirs(c, lead, n) ? '' : 'not straight after the words';
}

function takeCount(md) { return (md.match(/\|\|[^{}]*\}/g) || []).length; }

function takesBefore(c) {
  if (c.shorter) return 0;
  return takeCount(c.md.slice(0, c.md.indexOf(c.word)));
}

/** Of words that stand twice, the letter is after the right ones: as many takes are before it as before the take. */
function isTheirs(c, lead, n) { return takeCount(lead) <= n || takeCount(lead) === n + 1; }

function sentenceFault(lead, rest) {
  return /\}$/.test(lead) || /^(?:\*|~)*[.”"]*(?:$| |\{~~)/.test(rest) || /[.!?](?:\*|~)*[”"]?$/.test(lead) ? '' : 'not straight after the sentence';
}

module.exports = {
  CLOSINGS: CLOSINGS, CONTEXTS: CONTEXTS, LETTER: LETTER, OPENINGS: OPENINGS,
  allCases: allCases, close: close, fault: fault, frame: frame, kindOf: kindOf, nameOf: nameOf, open: open, putCaret: putCaret, run: run, show: show, stored: stored
};
