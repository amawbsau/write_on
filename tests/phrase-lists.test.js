'use strict';

// Writing help, item 4a (issue #22): fuller phrase lists (wordy phrases, clichés, hedges, weasel
// attributions, redundancies, zombie nouns) in one data module, each list with a stable id and
// each entry with its source, and a matcher another lens can reuse (issue #42). Every finding is
// asked as a question at the words; nothing is changed for the author.
var test = require('node:test');
var assert = require('node:assert/strict');
var Phrases = require('../src/phrase-lists.js');

function paras(texts) {
  return texts.map(function (t, i) { return { id: 'p' + (i + 1), text: t }; });
}

function asked(text, options) {
  return Phrases.find(paras([text]), options).map(function (f) { return f.question; });
}

function words(text, options) {
  return Phrases.find(paras([text]), options).map(function (f) { return f.words; });
}

test('the lists have stable ids, labels and entries, each entry from a credited source', function () {
  assert.deepEqual(Phrases.LISTS.map(function (l) { return l.id; }), ['wordy', 'cliches', 'hedges', 'weasel', 'redundancies', 'zombie-nouns']);
  var sources = Phrases.SOURCES.map(function (s) { return s.id; });
  Phrases.LISTS.forEach(function (list) {
    assert.ok(list.label, list.id + ' has a label');
    var entries = Phrases.entries(list.id);
    assert.ok(entries.length >= 10, list.id + ' has entries');
    entries.forEach(function (e) {
      assert.ok(sources.indexOf(e.source) !== -1, e.phrase + ' comes from a credited source');
      assert.equal(e.phrase, e.phrase.trim().toLowerCase().replace(/\s+/g, ' '), e.phrase + ' is given plain');
    });
  });
  assert.ok(Phrases.entries('cliches').length > 500, 'the clichés are a fuller list');
  assert.deepEqual(Phrases.entries('no such list'), []);
});

test('each source says what it is, at which version, under which licence, with its notice', function () {
  Phrases.SOURCES.forEach(function (s) {
    assert.ok(s.name && s.version && s.licence && s.url, s.id + ' is described');
    assert.ok(s.notice.length > 40, s.id + ' carries its licence notice');
  });
  var byId = {};
  Phrases.SOURCES.forEach(function (s) { byId[s.id] = s; });
  assert.match(byId['too-wordy'].notice, /Copyright \(c\) 2014 Matt Blair[\s\S]*Permission is hereby granted/);
  assert.match(byId['no-cliches'].notice, /Copyright \(c\) 2021 Matt Blair/);
  assert.match(byId['retext-simplify'].notice, /Copyright \(c\) 2016 Titus Wormer/);
  assert.match(byId.proselint.notice, /Jordan Suchow[\s\S]*Redistribution and use in source and binary forms/);
  assert.equal(byId['too-wordy'].licence, 'MIT');
  assert.equal(byId.proselint.licence, 'BSD-3-Clause');
});

test('a wordy phrase asks whether the plainer words would do', function () {
  assert.deepEqual(asked('We met in the event of rain, with the exception of Tom.'), [
    '“in the event of”: would “if” do?',
    '“with the exception of”: would “except for” do?'
  ]);
  assert.deepEqual(asked('Act in accordance with the rules.'), ['“in accordance with”: would “by” or “under” do?']);
  assert.deepEqual(asked('We utilize it.'), ['“utilize”: would “use” do?']);
});

test('clichés, hedges and weasel attributions ask their own questions', function () {
  assert.deepEqual(asked('It was a blessing in disguise.'), ['“blessing in disguise”: a stock phrase. Can you say it your own way?']);
  assert.deepEqual(asked('I would argue that it works.'), ['“I would argue that”: a hedge. Do you need it?']);
  assert.deepEqual(asked('Experts agree that it works.'), ['“Experts agree”: who, exactly?']);
});

test('redundancies and zombie nouns ask whether the shorter words would do', function () {
  assert.deepEqual(asked('It was a free gift; we came to a decision.'), [
    '“free gift”: would “gift” do?',
    '“came to a decision”: would “decided” do?'
  ]);
  assert.deepEqual(asked('We made a decision and gave consideration to it.'), [
    '“made a decision”: would “decided” do?',
    '“gave consideration to”: would “considered” do?'
  ]);
});

test('matching ignores case, either apostrophe and line breaks, and keeps the author’s words', function () {
  assert.deepEqual(words('All In A Day’s Work, all in a day\'s work, all in a\nday’s work.'), [
    'All In A Day’s Work',
    'all in a day\'s work',
    'all in a\nday’s work'
  ]);
});

test('only whole words match: no phrase inside a longer word or a hyphenated one', function () {
  assert.deepEqual(words('Unutilized land; the non-utilize rule; utilizer.'), []);
  assert.deepEqual(words('A rock-hard place, the acid testing.'), []);
});

test('where phrases overlap, the longer one is asked about once', function () {
  var found = Phrases.find(paras(['By virtue of the fact that we won, we stayed.']));
  assert.deepEqual(found.map(function (f) { return f.words; }), ['By virtue of the fact that'], 'not “By virtue of” as well');
  assert.equal(found[0].source, 'too-wordy');
});

test('each finding carries its list, paragraph, place, entry and source, in the page’s order', function () {
  var list = Phrases.find(paras(['Fine.', 'We utilize it in the event of rain.']));
  assert.deepEqual(list.map(function (f) { return [f.id, f.blockId, f.index, f.words, f.phrase]; }), [
    ['wordy', 'p2', 3, 'utilize', 'utilize'],
    ['wordy', 'p2', 14, 'in the event of', 'in the event of']
  ]);
  assert.equal(list[0].list, 'wordy');
  assert.deepEqual(list[0].plainer, ['use']);
  assert.equal(list[0].source, 'retext-simplify');
});

test('only the lists named are used; another lens can pass a list of its own', function () {
  assert.deepEqual(words('A blessing in disguise; we utilize it.', { lists: ['cliches'] }), ['blessing in disguise']);
  var buzz = { id: 'buzzwords', label: 'Buzzwords', ask: function (w) { return '“' + w + '”: a buzzword.'; }, entries: [{ source: 'write-on', phrases: 'synergy|move the needle=change' }] };
  var found = Phrases.find(paras(['Synergy will move the needle.']), { lists: [buzz] });
  assert.deepEqual(found.map(function (f) { return f.question; }), ['“Synergy”: a buzzword.', '“move the needle”: would “change” do?']);
  assert.equal(found[0].id, 'buzzwords');
  assert.equal(Phrases.find(paras(['Synergy.']), { lists: [buzz] }).length, 1, 'a list passed again is matched again');
});

test('phrases set aside are not asked about', function () {
  assert.deepEqual(words('We utilize it in the event of rain.', { skip: ['Utilize'] }), ['in the event of']);
});

test('quoted words are left alone when a function to blank quotations is given', function () {
  var blank = function (t) { return t.replace(/“[^”]*”/g, function (q) { return new Array(q.length + 1).join(' '); }); };
  assert.deepEqual(words('He wrote “we utilize it”, and we utilize it.', { unquote: blank }), ['utilize']);
  assert.equal(Phrases.find(paras(['He wrote “we utilize it”, and we utilize it.']), { unquote: blank })[0].index, 33);
});

test('common words that are usually fine are not on the lists', function () {
  assert.deepEqual(words('However, we provide the additional help they require, as there is time.'), []);
  assert.deepEqual(words('Keep an eye on the red herring; it is very good.'), []);
  assert.deepEqual(words('Paths are relative to the root, drawn in a way that fits.'), [], 'near misses found in real prose');
});

test('no paragraphs, no findings', function () {
  assert.deepEqual(Phrases.find(), []);
  assert.deepEqual(Phrases.find([]), []);
  assert.deepEqual(Phrases.find(paras(['']), {}), []);
});
