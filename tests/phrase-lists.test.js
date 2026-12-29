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
  assert.deepEqual(Phrases.LISTS.map(function (l) { return l.id; }), ['wordy', 'cliches', 'hedges', 'weasel', 'redundancies', 'zombie-nouns', 'govuk', 'plainlanguage']);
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
  // drafti.ng's own lists grant no licence; the third-party ones keep theirs (#188, no-licence-label).
  assert.equal(byId['write-on'].licence, 'All rights reserved');
  assert.equal(byId['write-on'].notice, 'Hedges, weasel attributions, zombie nouns and some redundancies, written for drafti.ng. ' +
    'No licence is granted for reuse; all rights reserved.');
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

// phrase-pattern-2 (stream #187): a word's edge is any script's letter, not only a Latin one.
test('a phrase run into a letter of any script is not a whole word', function () {
  assert.deepEqual(words('Señutilize; utilizeñ; utilizeд; δutilize.'), []);
  assert.deepEqual(words('Señor, we utilize it.'), ['utilize']);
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

// Writing help, item 4c (issue #22): GOV.UK's "words to avoid" (Open Government Licence v3.0)
// and plainlanguage.gov's own lists (public domain), each its own list, credited in the notes.

test('GOV.UK’s words to avoid ask whether its plainer words would do', function () {
  var govuk = { lists: ['govuk'] };
  assert.deepEqual(asked('We will collaborate to streamline it.', govuk), [
    '“collaborate”: would “work with” do?',
    '“streamline”: would “simplify” do?'
  ]);
  assert.deepEqual(asked('Liaising with them empowered us, going forward.', govuk), [
    '“Liaising”: would “working with” or “working alongside” do?',
    '“empowered”: would “allowed” or “gave permission” do?',
    '“going forward”: would “from now on” or “in the future” do?'
  ]);
  assert.deepEqual(asked('It is an overarching aim.', govuk), ['“overarching”: GOV.UK asks for plain English here. What do you mean, exactly?']);
  assert.deepEqual(words('We utilise, utilize and incentivise the ring-fenced, ring fencing one-stop shop.', govuk),
    ['utilise', 'utilize', 'incentivise', 'ring-fenced', 'ring fencing', 'one-stop shop']);
  assert.equal(Phrases.find(paras(['We collaborate.']), govuk)[0].source, 'govuk');
});

test('GOV.UK’s words whose ordinary sense is usually fine are left out', function () {
  // The guide's own exceptions ("unless it's for a meeting", "unless military") are what the
  // words mean in most prose, and a phrase list can't tell the senses apart.
  assert.deepEqual(words('The key to the agenda: focus, tackle the impact, land the plane, deliver the post, drive.', { lists: ['govuk'] }), []);
});

test('plainlanguage.gov’s phrases ask whether the shorter words would do', function () {
  var plain = { lists: ['plainlanguage'] };
  assert.deepEqual(asked('At this point in time we are able to pay on a monthly basis.', plain), [
    '“At this point in time”: would “now” do?',
    '“are able to”: would “can” do?',
    '“on a monthly basis”: would “monthly” do?'
  ]);
  assert.deepEqual(asked('A sufficient number of them, no fewer than ten, on the grounds that it rained.', plain), [
    '“A sufficient number of”: would “enough” do?',
    '“no fewer than”: would “at least” do?',
    '“on the grounds that”: would “because” do?'
  ]);
  assert.deepEqual(asked('An amount of money.', plain), ['“An amount of”: could it be said in fewer words?']);
  assert.equal(Phrases.find(paras(['It is able to.']), plain)[0].source, 'plainlanguage');
});

test('a phrase on two lists is asked about once, from the first list', function () {
  var found = Phrases.find(paras(['We did it in order to win.']));
  assert.deepEqual(found.map(function (f) { return [f.list, f.words]; }), [['wordy', 'in order to']]);
  var off = Phrases.find(paras(['We did it in order to win.']), { lists: ['govuk', 'plainlanguage'] });
  assert.deepEqual(off.map(function (f) { return [f.list, f.words]; }), [['govuk', 'in order to']]);
});

test('GOV.UK is credited with the OGL v3.0 attribution line, plainlanguage.gov as public domain', function () {
  var byId = {};
  Phrases.SOURCES.forEach(function (s) { byId[s.id] = s; });
  assert.equal(byId.govuk.licence, 'OGL-UK-3.0');
  assert.match(byId.govuk.url, /^https:\/\/guidance\.publishing\.service\.gov\.uk\//);
  assert.match(byId.govuk.notice, /Contains public sector information licensed under the Open Government Licence v3\.0\./);
  assert.match(byId.govuk.notice, /https:\/\/www\.nationalarchives\.gov\.uk\/doc\/open-government-licence\/version\/3\//);
  assert.equal(byId.plainlanguage.licence, 'Public domain');
  assert.match(byId.plainlanguage.url, /^https:\/\/digital\.gov\/guides\/plain-language\//);
  assert.match(byId.plainlanguage.notice, /U\.S\. Government/);
});

test('no paragraphs, no findings', function () {
  assert.deepEqual(Phrases.find(), []);
  assert.deepEqual(Phrases.find([]), []);
  assert.deepEqual(Phrases.find(paras(['']), {}), []);
});

// Balance the sources (issue #42, slice CM13): GOV.UK's words to avoid that the always-on list
// leaves out, for the clear writing and marketing checks' buzzword lens. Not one of LISTS.
test('GOV.UK’s buzzwords are a list of their own, from GOV.UK, not among the lists always used', function () {
  assert.equal(Phrases.BUZZWORDS.id, 'govuk-buzzwords');
  assert.equal(Phrases.LISTS.indexOf(Phrases.BUZZWORDS), -1);
  var found = Phrases.find(paras(['We deliver robust leverage, empower and impact.']), { lists: [Phrases.BUZZWORDS, 'govuk'] });
  assert.deepEqual(found.map(function (f) { return f.words + ':' + f.source; }),
    ['deliver:govuk', 'robust:govuk', 'leverage:govuk', 'empower:govuk', 'impact:govuk']);
  assert.equal(found[1].question, '“robust”: would “well thought out” or “comprehensive” do?');
  assert.deepEqual(Phrases.find(paras(['A deliverable.']), { lists: [Phrases.BUZZWORDS] }), [], 'whole words only');
});

test('the GOV.UK source says when its list was read, under the Open Government Licence', function () {
  var govuk = Phrases.SOURCES.filter(function (s) { return s.id === 'govuk'; })[0];
  assert.equal(govuk.version, 'read 14 December 2026');
  assert.equal(govuk.licence, 'OGL-UK-3.0');
  assert.match(govuk.notice, /^Contains public sector information licensed under the Open Government Licence v3\.0\./);
});
