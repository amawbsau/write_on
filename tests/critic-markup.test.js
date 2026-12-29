'use strict';

// Writing help, WH14c (issue #22): a CriticMarkup export of what is still open in a draft. Each
// open alternative goes out as a substitution from the take not chosen to the take showing
// ({~~old~>new~~}), ghosted words as a deletion ({--words--}) and side, margin and paragraph notes
// as comments ({>>note<<}), so accepting every change gives the settled text the Markdown export
// gives, and rejecting them brings back the other takes and the ghosted words.
var test = require('node:test');
var assert = require('node:assert/strict');
var Critic = require('../src/critic-markup.js');
var Core = require('../src/core.js');

function draft(markdown) {
  return Core.parseWorkingMarkdown(markdown, { title: 'Review' });
}

/** The export without the tags after the writer's own pieces: those are critic-tags.test.js's. */
function critic(markdown, opts) {
  return Critic.markdown(draft(markdown), Core, opts).replace(/\n\{>>wo:all[^<]*<<\}\n$/, '').replace(/\{>>wo:[^<]*<<\}/g, '');
}

test('a draft with nothing open goes out as its clean Markdown', function () {
  var md = '# Field notes\n\nThe plan is **fast** and cheap.\n\n- one\n- two\n';
  assert.equal(critic(md), Core.serializeCleanMarkdown(draft(md)));
});

test('an inline alternative is a substitution from the take not chosen to the take showing', function () {
  assert.equal(critic('The plan is {quick || >fast} and cheap.\n'), 'The plan is {~~quick~>fast~~} and cheap.\n');
  assert.equal(critic('The plan is {quick || fast} and cheap.\n'), 'The plan is {~~fast~>quick~~} and cheap.\n');
});

test('takes beyond the second go in a comment after the substitution', function () {
  assert.equal(critic('A {quick || >fast || rapid} plan.\n'), 'A {~~quick~>fast~~}{>>Another take: rapid<<} plan.\n');
  assert.equal(
    critic('A {quick || fast || >rapid || swift} plan.\n'),
    'A {~~quick~>rapid~~}{>>Other takes: fast | swift<<} plan.\n'
  );
});

test('an empty take makes an insertion or a deletion, and two identical takes are still two', function () {
  assert.equal(critic('A { || >very} big plan.\n'), 'A {++very++} big plan.\n');
  assert.equal(critic('A {very || > } big plan.\n'), 'A {--very--} big plan.\n');
  assert.equal(critic('A {big || >big} plan.\n'), 'A {~~big~>big~~} plan.\n');
});

test('what is not left out goes as written: code, double spaces and line breaks', function () {
  assert.equal(critic('Run `a  b`  ( x ) {~~ ~~} now.\\\nThen^[] on.\n'), 'Run `a  b`  ( x )  now.\\\nThen on.\n');
});

test('ghosted words are a deletion', function () {
  assert.equal(critic('It is {~~very~~} cheap.\n'), 'It is {--very--} cheap.\n');
  assert.equal(critic('It is {~~ ~~} cheap.\n'), 'It is  cheap.\n');
});

test('side and margin notes are comments; a new thought is a highlight', function () {
  assert.equal(
    critic('[Once]{.newthought} words^[A side note.] and more[A margin note.]{.marginnote}.\n'),
    '{==Once==} words{>>A side note.<<} and more{>>A margin note.<<}.\n'
  );
  assert.equal(critic('Words^[] here.\n'), 'Words here.\n');
});

test('a paragraph with other takes is one substitution of the clean paragraphs', function () {
  var md = ':::alt [2]\nFirst {~~very~~} take.\n---\nSecond take.\n:::\n';
  assert.equal(critic(md), '{~~First take.~>Second take.~~}\n');
  var three = ':::alt [1]\nFirst take.\n---\nSecond take.\n---\nThird take.\n:::\n';
  assert.equal(critic(three), '{~~Second take.~>First take.~~}{>>Another take: Third take.<<}\n');
});

test('a ghosted paragraph is one deletion; a ghosted rule or code block shows nothing but its tag', function () {
  var md = 'Kept.\n\n:::ghost\nA ghosted {quick || >fast} paragraph.\n:::\n\n:::ghost\n---\n:::\n\n:::ghost\n```\ncode\n```\n:::\n';
  assert.equal(critic(md), 'Kept.\n\n{--A ghosted fast paragraph.--}\n\n\n\n\n');
});

test('headings, lists, code and full-width blocks keep their Markdown around the marks', function () {
  var md = '## A {big || >small} heading\n\n- {one || >first}\n- second\n\n```js\nvar a = {b || c};\n```\n\n' +
    '::: {.fullwidth}\nWide {~~words~~} here.\n:::\n\n---\n';
  assert.equal(
    critic(md),
    '## A {~~big~>small~~} heading\n\n- {~~one~>first~~}\n- second\n\n```js\nvar a = {b || c};\n```\n\n' +
      '::: {.fullwidth}\nWide {--words--} here.\n:::\n\n---\n'
  );
});

test('a paragraph note is a comment at the end of its paragraph', function () {
  var doc = draft('# Title\n\nThe first paragraph.\n\nThe second paragraph.\n');
  var second = doc.blocks[2];
  var out = Critic.markdown(doc, Core, {
    paragraphNotes: [{ blockId: second.id, note: 'Says why.' }, { blockId: 'gone', note: 'Orphan.' }, null]
  });
  assert.equal(out, '# Title\n\nThe first paragraph.\n\nThe second paragraph. {>>Says why.<<}{>>wo:outline 4bvx7x<<}\n\n{>>wo:all outline 1 hiqafa 8dttos<<}\n');
});

test('marks in a take or a note cannot close the markup early', function () {
  assert.equal(critic('A {x~>y || >z} b.\n'), 'A {~~x~ >y~>z~~} b.\n');
  assert.equal(critic('Words^[a <<} b] here.\n'), 'Words{>>a < <} b<<} here.\n');
  assert.equal(critic('It is {~~a --} b~~} c.\n'), 'It is {--a - -} b--} c.\n');
});

test('an empty or missing draft gives an empty file', function () {
  assert.equal(Critic.markdown(null, Core), '');
  assert.equal(Critic.markdown({ blocks: [] }, Core), '');
});
