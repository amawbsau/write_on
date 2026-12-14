'use strict';

/*
 * Builds src/thesaurus-data.js, the offline thesaurus behind ??, from the Open English WordNet
 * 2024 release (issue #21, slice U11b; docs/adr/0011-an-embedded-offline-thesaurus.md).
 *
 *   curl -LO https://github.com/globalwordnet/english-wordnet/releases/download/2024-edition/english-wordnet-2024.xml.gz
 *   npm pack subtlex-word-frequencies@2.0.0 && tar xzf subtlex-word-frequencies-2.0.0.tgz
 *   node scripts/build-thesaurus.js english-wordnet-2024.xml.gz package/index.json
 *
 * Neither input is committed or shipped. Open English WordNet's licence is committed, in
 * licences/open-english-wordnet.md. SUBTLEX-US (the npm package subtlex-word-frequencies, ISC)
 * only says which words are in common use; none of its data is in the app.
 *
 * What is kept: every headword that is one lower-case word and has a synonym. A synonym is kept
 * if it is one or two lower-case words, each a one-word headword and in SUBTLEX-US's 74,286
 * words. A headword's synonyms are grouped by part of speech, each group in the headword's own
 * sense order; the groups run from the part of speech with the most senses to the fewest, so
 * with no hint from the sentence the commonest use leads. A headword keeps at most TOTAL_LIMIT
 * synonyms, and each of its later groups at least GROUP_FLOOR. A noun or verb synonym whose
 * forms the lookup's regular rules would get wrong (ran, mice, interred, and so "eat up") is
 * marked with a trailing "*", so it is never offered inflected.
 *
 * The data is one string: entries joined by "|", an entry is the headword and its groups joined
 * by "/", a group is its part of speech (n, v, a, r) followed by its synonyms joined by ",". A ";"
 * in a group ends its first sense's synonyms (none before it when the first sense has none of its
 * own); a group without one is all first sense. The lookup offers every synonym either way; Echo
 * Radar's chips offer only the first sense's (issue #21, slice DR11).
 *   frequently/roften,oftentimes,oft|word/nnews,intelligence;tidings/vphrase,articulate
 */

var fs = require('fs');
var path = require('path');
var zlib = require('zlib');
var crypto = require('crypto');
var Thesaurus = require('../src/thesaurus.js');

var SOURCE_SHA256 = 'e1f633b0a93758cae34ea27c44c4dad310a8af2467b155f99dd6673af697e875';
var SUBTLEX_SHA256 = '271c5a5fbf332f60762cfa34b11394427c220099d96c589751b6bc77e5b32c1a';
var TOTAL_LIMIT = 8;
var GROUP_FLOOR = 3;
var ONE_WORD = /^[a-z]+$/;
var POS_ORDER = ['n', 'v', 'a', 'r'];

function decodeXml(text) {
  return text
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Satellite adjectives (s) count as adjectives (a). */
function posOf(tag) {
  return tag === 's' ? 'a' : tag;
}

/**
 * Reads the release's XML, line by line, into entries (id → { lemma, pos, synsets, forms }) in
 * document order, and synsets (id → member entry ids, in order).
 */
function parseLines(lines) {
  var entries = Object.create(null);
  var order = [];
  var synsets = Object.create(null);
  var current = null;
  lines.forEach(function (line) {
    var m;
    if ((m = /<LexicalEntry id="([^"]+)"/.exec(line))) {
      current = { id: m[1], lemma: '', pos: '', synsets: [], forms: [] };
      entries[m[1]] = current;
      order.push(m[1]);
    } else if (current && (m = /<Lemma writtenForm="([^"]*)" partOfSpeech="(\w)"/.exec(line))) {
      current.lemma = decodeXml(m[1]);
      current.pos = posOf(m[2]);
    } else if (current && (m = /<Sense id="[^"]+"[^>]*? synset="([^"]+)"/.exec(line))) {
      current.synsets.push(m[1]);
    } else if (current && (m = /<Form writtenForm="([^"]*)"/.exec(line))) {
      current.forms.push(decodeXml(m[1]));
    } else if ((m = /<Synset id="([^"]+)"[^>]* members="([^"]*)"/.exec(line))) {
      synsets[m[1]] = m[2].split(' ');
    }
    if (/<\/LexicalEntry>/.test(line)) current = null;
  });
  return { entries: entries, order: order, synsets: synsets };
}

/** Whether a noun or verb has a form the lookup's regular rules would get wrong (ran, mice). */
function irregular(entry) {
  if (entry.pos !== 'n' && entry.pos !== 'v') return false;
  var regular = (entry.pos === 'n' ? ['s'] : ['s', 'ed', 'ing']).map(function (form) {
    return Thesaurus.inflectPhrase(entry.lemma, form, entry.pos);
  });
  return entry.forms.some(function (f) { return regular.indexOf(f) === -1; });
}

/** The word of a phrase that takes its form: a verb's first, a noun's last. */
function inflectedWord(lemma, pos) {
  var words = lemma.split(' ');
  return pos === 'v' ? words[0] : words[words.length - 1];
}

/** Whether a synonym is plain enough to offer: one or two lower-case words, each common. */
function keepSynonym(lemma, common) {
  var words = lemma.split(' ');
  if (words.length > 2) return false;
  return words.every(function (w) { return ONE_WORD.test(w) && common[w] === true; });
}

/** "pos:word" → true for every one-word noun or verb with irregular forms. */
function irregularWords(model) {
  var out = Object.create(null);
  model.order.forEach(function (id) {
    var entry = model.entries[id];
    if (ONE_WORD.test(entry.lemma) && irregular(entry)) out[entry.pos + ':' + entry.lemma] = true;
  });
  return out;
}

/**
 * The synonyms of one entry, in its sense order, filtered, deduplicated and marked; `first` is how
 * many of them come from its first sense.
 */
function synonymsOf(entry, model, lists) {
  var seen = Object.create(null);
  seen[entry.lemma] = true;
  var out = [];
  var first = 0;
  entry.synsets.forEach(function (synsetId, at) {
    (model.synsets[synsetId] || []).forEach(function (member) {
      var syn = model.entries[member];
      if (!syn || seen[syn.lemma] || !keepSynonym(syn.lemma, lists.common)) return;
      seen[syn.lemma] = true;
      var mark = irregular(syn) || lists.irregular[syn.pos + ':' + inflectedWord(syn.lemma, syn.pos)];
      out.push(syn.lemma + (mark ? '*' : ''));
    });
    if (at === 0) first = out.length;
  });
  return { words: out, first: first };
}

/** The words that may be a synonym's: one-word headwords that are in the frequency list. */
function commonWords(model, frequent) {
  var inList = Object.create(null);
  frequent.forEach(function (w) { inList[String(w).toLowerCase()] = true; });
  var common = Object.create(null);
  model.order.forEach(function (id) {
    var lemma = model.entries[id].lemma;
    if (ONE_WORD.test(lemma) && inList[lemma]) common[lemma] = true;
  });
  return common;
}

/**
 * headword → [{ pos, senses, synonyms, first }], for every one-word headword with a synonym.
 * `first` counts the synonyms from the part of speech's first sense: its first entry's first
 * synset (none when that entry has no synonyms of its own).
 */
function buildEntries(model, frequent) {
  var lists = { common: commonWords(model, frequent), irregular: irregularWords(model) };
  var byWord = Object.create(null);
  var met = Object.create(null);
  model.order.forEach(function (id) {
    var entry = model.entries[id];
    if (!ONE_WORD.test(entry.lemma)) return;
    var key = entry.pos + ':' + entry.lemma;
    var firstEntry = !met[key];
    met[key] = true;
    var found = synonymsOf(entry, model, lists);
    var synonyms = found.words;
    if (!synonyms.length) return;
    var groups = byWord[entry.lemma] || (byWord[entry.lemma] = []);
    var same = groups.filter(function (g) { return g.pos === entry.pos; })[0];
    if (same) {
      same.senses += entry.synsets.length;
      synonyms.forEach(function (s) { if (same.synonyms.indexOf(s) === -1) same.synonyms.push(s); });
    } else {
      groups.push({ pos: entry.pos, senses: entry.synsets.length, synonyms: synonyms, first: firstEntry ? found.first : 0 });
    }
  });
  return byWord;
}

/** A group's kept synonyms, a ";" after the first sense's when later senses follow. */
function groupText(pos, kept, first) {
  var cut = Math.min(first || 0, kept.length);
  if (cut === kept.length) return pos + kept.join(',');
  return pos + kept.slice(0, cut).join(',') + ';' + kept.slice(cut).join(',');
}

/** One entry: its groups by senses (most first, then n, v, a, r), capped as described above. */
function serializeEntry(word, groups) {
  var used = 0;
  var parts = groups.slice().sort(function (a, b) {
    return (b.senses - a.senses) || (POS_ORDER.indexOf(a.pos) - POS_ORDER.indexOf(b.pos));
  }).map(function (g) {
    var kept = g.synonyms.slice(0, Math.max(TOTAL_LIMIT - used, GROUP_FLOOR));
    used += kept.length;
    return groupText(g.pos, kept, g.first);
  });
  return [word].concat(parts).join('/');
}

/** The data string, entries sorted by headword. */
function serialize(byWord) {
  return Object.keys(byWord).sort().map(function (word) {
    return serializeEntry(word, byWord[word]);
  }).join('|');
}

/** The generated module's text. */
function moduleText(data, headwords) {
  return [
    '/*',
    ' * Write_On offline thesaurus data. GENERATED by scripts/build-thesaurus.js: do not edit.',
    ' * From Open English WordNet 2024 (https://github.com/globalwordnet/english-wordnet), derived',
    ' * from Princeton WordNet. CC BY 4.0, and the WordNet License: licences/open-english-wordnet.md.',
    ' * ' + headwords + ' headwords. The format is described in scripts/build-thesaurus.js.',
    ' */',
    '(function () {',
    "  'use strict';",
    '',
    '  var WriteOnThesaurusData = {',
    "    source: 'Open English WordNet 2024',",
    '    headwords: ' + headwords + ',',
    '    data: ' + JSON.stringify(data),
    '  };',
    '',
    '  globalThis.WriteOnThesaurusData = WriteOnThesaurusData;',
    "  if (typeof module !== 'undefined') module.exports = WriteOnThesaurusData;",
    '})();',
    ''
  ].join('\n');
}

function checked(filePath, sha256, name) {
  var bytes = fs.readFileSync(filePath);
  var sha = crypto.createHash('sha256').update(bytes).digest('hex');
  if (sha !== sha256) throw new Error(filePath + ' is not ' + name + ' (sha256 ' + sha + ')');
  return bytes;
}

function main(sourcePath, subtlexPath) {
  var gz = checked(sourcePath, SOURCE_SHA256, 'the Open English WordNet 2024 release');
  var frequent = JSON.parse(checked(subtlexPath, SUBTLEX_SHA256, 'subtlex-word-frequencies 2.0.0').toString('utf8'))
    .map(function (row) { return row.word; });
  var model = parseLines(zlib.gunzipSync(gz).toString('utf8').split('\n'));
  var byWord = buildEntries(model, frequent);
  var data = serialize(byWord);
  var outPath = path.join(__dirname, '..', 'src', 'thesaurus-data.js');
  fs.writeFileSync(outPath, moduleText(data, Object.keys(byWord).length), 'utf8');
  console.log('Wrote ' + outPath + ': ' + Object.keys(byWord).length + ' headwords, ' + Buffer.byteLength(data) + ' bytes of data');
}

if (require.main === module) {
  if (process.argv.length < 4) {
    console.error('Usage: node scripts/build-thesaurus.js english-wordnet-2024.xml.gz subtlex/index.json');
    process.exit(2);
  }
  main(process.argv[2], process.argv[3]);
}

module.exports = {
  parseLines: parseLines,
  irregular: irregular,
  keepSynonym: keepSynonym,
  buildEntries: buildEntries,
  serializeEntry: serializeEntry,
  serialize: serialize,
  moduleText: moduleText
};
