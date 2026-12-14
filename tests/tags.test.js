'use strict';

// Tags (writing help WH19, #91 item 1 "Tags and folders", ADR 0015): what a draft is about, any
// number, in doc.meta.tags; the tags already used, suggested; chips that filter the Drafts list;
// `.md` front matter `tags: [a, b]` on export, read back on import.
var test = require('node:test');
var assert = require('node:assert/strict');
var Tags = require('../src/tags.js');

function draft(id, tags) {
  return { id: id, meta: tags ? { tags: tags } : {} };
}

test('a tag as typed: trimmed, one line, no leading #, no commas or brackets, at most 40 characters', function () {
  assert.equal(Tags.cleanTag('  #poetry  '), 'poetry');
  assert.equal(Tags.cleanTag('short\n  story'), 'short story');
  assert.equal(Tags.cleanTag('a, b [c]'), 'a b c');
  assert.equal(Tags.cleanTag('x'.repeat(50)).length, Tags.MAX_TAG);
  assert.equal(Tags.cleanTag(null), '');
  assert.equal(Tags.cleanTag('###'), '');
});

test('a draft\'s tags are read clean, each once whatever its case; a draft with none has []', function () {
  assert.deepEqual(Tags.tagsOf(draft('a', [' Poetry', 'poetry', 'sea', 3, ''])), ['Poetry', 'sea']);
  assert.deepEqual(Tags.tagsOf(draft('a')), []);
  assert.deepEqual(Tags.tagsOf({}), []);
  assert.deepEqual(Tags.tagsOf({ meta: { tags: 'sea' } }), []);
});

test('adding tags: several at once split on commas, a used tag keeps its spelling, none twice', function () {
  var d = draft('a', ['sea']);
  assert.deepEqual(Tags.addTo(d, 'poetry, SEA,  , Harbour', ['Poetry']), ['Poetry', 'Harbour']);
  assert.deepEqual(d.meta.tags, ['sea', 'Poetry', 'Harbour']);
  assert.deepEqual(Tags.addTo(d, '', []), []);
  var bare = {};
  Tags.addTo(bare, 'one');
  assert.deepEqual(bare.meta.tags, ['one']);
});

test('removing a tag from a draft, whatever its case; the last one takes the field away', function () {
  var d = draft('a', ['sea', 'Poetry']);
  Tags.removeFrom(d, 'poetry');
  assert.deepEqual(d.meta.tags, ['sea']);
  Tags.removeFrom(d, 'sea');
  assert.equal('tags' in d.meta, false);
  Tags.removeFrom({}, 'sea');
});

test('the tags used across drafts, with how many each, sorted; suggestions leave out the draft\'s own', function () {
  var docs = [draft('a', ['sea', 'Poetry']), draft('b', ['poetry']), draft('c')];
  assert.deepEqual(Tags.used(docs), [{ name: 'Poetry', count: 2 }, { name: 'sea', count: 1 }]);
  assert.deepEqual(Tags.suggest(docs, docs[1]), ['sea']);
  assert.deepEqual(Tags.suggest(docs, null), ['Poetry', 'sea']);
});

test('the chips filter: a draft shows when it has every chosen tag; none chosen keeps all', function () {
  var rows = [{ doc: draft('a', ['sea', 'Poetry']) }, { doc: draft('b', ['poetry']) }, { doc: draft('c') }];
  assert.equal(Tags.filter(rows, []).length, 3);
  assert.deepEqual(Tags.filter(rows, ['POETRY']).map(function (r) { return r.doc.id; }), ['a', 'b']);
  assert.deepEqual(Tags.filter(rows, ['poetry', 'sea']).map(function (r) { return r.doc.id; }), ['a']);
  assert.deepEqual(Tags.toggle(['sea'], 'Poetry'), ['sea', 'Poetry']);
  assert.deepEqual(Tags.toggle(['sea', 'Poetry'], 'poetry'), ['sea']);
  assert.deepEqual(Tags.toggle(null, 'sea'), ['sea']);
});

test('chosen chips no longer used are dropped', function () {
  assert.deepEqual(Tags.keepUsed(['sea', 'gone'], [draft('a', ['Sea'])]), ['sea']);
});

test('deleting a tag takes it off every draft and deletes no draft; it says which drafts had it', function () {
  var docs = [draft('a', ['sea', 'Poetry']), draft('b', ['poetry']), draft('c')];
  assert.deepEqual(Tags.removeEverywhere(docs, 'Poetry'), [{ id: 'a', tag: 'Poetry' }, { id: 'b', tag: 'poetry' }]);
  assert.deepEqual(docs[0].meta.tags, ['sea']);
  assert.equal('tags' in docs[1].meta, false);
  assert.equal(docs.length, 3);
});

test('the tags field, for a Source round trip that rebuilds meta', function () {
  assert.deepEqual(Tags.metaFields({ tags: ['sea'] }), { tags: ['sea'] });
  assert.deepEqual(Tags.metaFields({}), {});
  assert.deepEqual(Tags.metaFields(null), {});
});

test('front matter for a .md export: tags: [a, b], quoted where YAML needs it; nothing without tags', function () {
  assert.equal(Tags.frontMatter(['sea', 'short story']), '---\ntags: [sea, short story]\n---\n\n');
  assert.equal(Tags.frontMatter(['a: b', 'it\'s', '"q"', 'true']), '---\ntags: ["a: b", "it\'s", "\\"q\\"", "true"]\n---\n\n');
  assert.equal(Tags.frontMatter([]), '');
});

test('reading front matter: the tags come out and the block goes when tags were all it held', function () {
  var out = Tags.readFrontMatter('---\ntags: [sea, short story]\n---\n\n# Harbour\n\nText.');
  assert.deepEqual(out.tags, ['sea', 'short story']);
  assert.equal(out.text, '# Harbour\n\nText.');
});

test('front matter round trip, quoted tags included', function () {
  var tags = ['a: b', 'it\'s', '"q"', 'true', 'plain'];
  var out = Tags.readFrontMatter(Tags.frontMatter(tags) + 'Body');
  assert.deepEqual(out.tags, tags);
  assert.equal(out.text, 'Body');
});

test('reading front matter: other forms of the tags line, and a YAML list', function () {
  assert.deepEqual(Tags.readFrontMatter('---\ntags: sea, poetry\n---\nBody').tags, ['sea', 'poetry']);
  assert.deepEqual(Tags.readFrontMatter('---\r\ntags:\r\n  - sea\r\n  - \'short story\'\r\n---\r\nBody').tags, ['sea', 'short story']);
  assert.deepEqual(Tags.readFrontMatter('---\nTags: []\n---\nBody').tags, []);
});

test('reading front matter: other keys stay in the text, only the tags lines go', function () {
  var out = Tags.readFrontMatter('---\ntitle: Harbour\ntags: [sea]\nlayout: post\n---\nBody');
  assert.deepEqual(out.tags, ['sea']);
  assert.equal(out.text, '---\ntitle: Harbour\nlayout: post\n---\nBody');
});

test('text with no front matter, or none with tags, comes back as it was', function () {
  var plain = '# Harbour\n\n---\n\ntags: [x]';
  assert.deepEqual(Tags.readFrontMatter(plain), { tags: [], text: plain });
  var other = '---\ntitle: Harbour\n---\nBody';
  assert.deepEqual(Tags.readFrontMatter(other), { tags: [], text: other });
  var open = '---\ntags: [x]\nno end';
  assert.deepEqual(Tags.readFrontMatter(open), { tags: [], text: open });
  assert.deepEqual(Tags.readFrontMatter(null), { tags: [], text: '' });
});
