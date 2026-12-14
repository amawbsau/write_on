/*
 * Write_On offline thesaurus
 * The synonyms ?? offers offline beyond the hand-written list in core.js (issue #21, slice U11b;
 * docs/adr/0011-an-embedded-offline-thesaurus.md): Open English WordNet 2024, embedded by
 * src/thesaurus-data.js. A word is found as it is or by its lemma (cities → city, buried → bury,
 * hoping → hope), and the synonyms are given back in the word's own form. A hint from the word
 * before it orders the parts of speech, so "the word" gets nouns before verbs. Pure: no browser.
 */
(function (root) {
  'use strict';

  var WORD = /^[a-z]+$/;
  var DETERMINERS = ['a', 'an', 'the', 'this', 'that', 'these', 'those', 'my', 'your', 'his', 'her', 'its', 'our', 'their', 'every', 'each', 'no', 'some', 'any', 'another'];
  var VERB_CUES = ['to', 'will', 'would', 'can', 'could', 'should', 'must', 'may', 'might', 'shall', 'not', 'i', 'we', 'you', 'they', 'he', 'she', 'did', 'does', 'do'];
  var ADJECTIVE_CUES = ['very', 'so', 'too', 'quite', 'rather', 'more', 'most', 'less', 'least', 'how'];
  // The parts of speech a form can be: a plural or third person (s), a past (ed), an -ing.
  var FORM_POS = { s: ['n', 'v'], ed: ['v'], ing: ['v'] };

  /** A word's regular form: s (plural or third person), ed (past) or ing. */
  function inflect(word, form) {
    if (form === 's') {
      if (/[^aeiou]y$/.test(word)) return word.slice(0, -1) + 'ies';
      return /(?:s|sh|ch|x|z)$/.test(word) ? word + 'es' : word + 's';
    }
    if (form === 'ed') {
      if (/e$/.test(word)) return word + 'd';
      return /[^aeiou]y$/.test(word) ? word.slice(0, -1) + 'ied' : word + 'ed';
    }
    if (/ie$/.test(word)) return word.slice(0, -2) + 'ying';
    return /[^e]e$/.test(word) ? word.slice(0, -1) + 'ing' : word + 'ing';
  }

  /** A phrase's form: a verb's first word changes (piped down), a noun's last (trial runs). */
  function inflectPhrase(phrase, form, pos) {
    var words = phrase.split(' ');
    var at = pos === 'v' ? 0 : words.length - 1;
    words[at] = inflect(words[at], form);
    return words.join(' ');
  }

  /** The stems a word ending in a doubled consonant drops one of (stopp → stop), or none. */
  function undoubled(stem) {
    return /([b-df-hj-np-tv-z])\1$/.test(stem) ? [stem.slice(0, -1)] : [];
  }

  function plainLemmas(word) {
    var out = /ies$/.test(word) ? [word.slice(0, -3) + 'y'] : [];
    if (/es$/.test(word)) return out.concat([word.slice(0, -1), word.slice(0, -2)]);
    return out.concat([word.slice(0, -1)]);
  }

  function pastLemmas(word) {
    var out = /ied$/.test(word) ? [word.slice(0, -3) + 'y'] : [];
    var stem = word.slice(0, -2);
    return out.concat([stem, word.slice(0, -1)], undoubled(stem));
  }

  function ingLemmas(word) {
    var stem = word.slice(0, -3);
    return [stem, stem + 'e'].concat(undoubled(stem));
  }

  /** The lemmas a word may be a form of, most likely first, each with its form. */
  function lemmasOf(word) {
    var found = [];
    if (word.length > 3 && /s$/.test(word) && !/ss$/.test(word)) found = plainLemmas(word).map(tag('s'));
    else if (word.length > 4 && /ed$/.test(word)) found = pastLemmas(word).map(tag('ed'));
    else if (word.length > 4 && /ing$/.test(word)) found = ingLemmas(word).map(tag('ing'));
    return found;
  }

  function tag(form) {
    return function (lemma) { return { lemma: lemma, form: form }; };
  }

  function lastWordBefore(contextText) {
    var at = String(contextText || '').indexOf('<<');
    if (at === -1) return '';
    var m = /([a-z']+)[^a-z']*$/i.exec(contextText.slice(0, at));
    return m ? m[1].toLowerCase() : '';
  }

  /** The part of speech the sentence suggests for a word: n, v, a, r, or '' for no hint. */
  function posHint(word, contextText) {
    if (/ly$/.test(word) && word.length > 4) return 'r';
    var before = lastWordBefore(contextText);
    if (DETERMINERS.indexOf(before) !== -1) return 'n';
    if (VERB_CUES.indexOf(before) !== -1) return 'v';
    return ADJECTIVE_CUES.indexOf(before) !== -1 ? 'a' : '';
  }

  /** A group: its part of speech, its synonyms, and how many come from its first sense (a ";" ends them). */
  function parseGroups(rest) {
    return rest.split('/').map(function (g) {
      var body = g.slice(1);
      var cut = body.indexOf(';');
      var words = body.replace(';', ',').split(',').filter(Boolean);
      return { pos: g.charAt(0), words: words, first: cut === -1 ? words.length : body.slice(0, cut).split(',').filter(Boolean).length };
    });
  }

  /** The groups in the hinted order: the hinted part of speech first, the rest as stored. */
  function ordered(groups, hint) {
    var first = groups.filter(function (g) { return g.pos === hint; });
    return first.concat(groups.filter(function (g) { return g.pos !== hint; }));
  }

  /** A group's synonyms as offered: as stored, or in the word's form (irregular ones dropped). */
  function offered(group, form) {
    if (!form) return group.words.map(function (w) { return w.replace(/\*$/, ''); });
    return group.words
      .filter(function (w) { return !/\*$/.test(w); })
      .map(function (w) { return keepsForm(w, form, group.pos) ? w : inflectPhrase(w, form, group.pos); });
  }

  /** A noun already ending in s (news, tidings) stays as it is in the plural. */
  function keepsForm(word, form, pos) {
    return form === 's' && pos === 'n' && /[^s]s$/.test(word);
  }

  function unique(list, exclude) {
    var seen = {};
    (exclude || []).forEach(function (w) { seen[w] = true; });
    return list.filter(function (w) {
      if (seen[w]) return false;
      seen[w] = true;
      return true;
    });
  }

  /** A thesaurus over data in the format scripts/build-thesaurus.js writes. */
  function create(data) {
    var index = Object.create(null);
    String(data || '').split('|').forEach(function (entry) {
      var cut = entry.indexOf('/');
      if (cut > 0) index[entry.slice(0, cut)] = entry.slice(cut + 1);
    });

    function groupsOf(word, form) {
      var rest = index[word];
      if (!rest) return [];
      var allowed = form ? FORM_POS[form] : null;
      return parseGroups(rest).filter(function (g) { return !allowed || allowed.indexOf(g.pos) !== -1; });
    }

    function synonymsFrom(word, form, hint) {
      var out = [];
      ordered(groupsOf(word, form), hint).forEach(function (g) { out = out.concat(offered(g, form)); });
      return out;
    }

    /** A word's synonyms: its own entry's, then its lemma's in its form. */
    function lookup(word, hint) {
      var lower = String(word || '').toLowerCase();
      if (!WORD.test(lower)) return [];
      var out = synonymsFrom(lower, '', hint);
      var lemma = lemmasOf(lower).filter(function (c) { return groupsOf(c.lemma, c.form).length; })[0];
      if (lemma) out = out.concat(synonymsFrom(lemma.lemma, lemma.form, hint));
      return unique(out, [lower]);
    }

    /**
     * Only the first sense of the word's part of speech (the hinted one, or else its commonest):
     * its own entry's, or else its lemma's in its form. Echo Radar's chips (issue #21, slice DR11).
     */
    function firstSense(word, hint) {
      var lower = String(word || '').toLowerCase();
      if (!WORD.test(lower)) return [];
      var found = groupsOf(lower, '').length ? { lemma: lower, form: '' } : lemmasOf(lower).filter(function (c) {
        return groupsOf(c.lemma, c.form).length;
      })[0];
      if (!found) return [];
      var group = ordered(groupsOf(found.lemma, found.form), hint)[0];
      return unique(offered({ pos: group.pos, words: group.words.slice(0, group.first) }, found.form), [lower]);
    }

    /**
     * What ?? offers for a word (the owner's decision 3A): the hand-written list for the word,
     * then WordNet's; then, pooled in, the same for its other one-word takes, so their synonyms
     * add to the word's own rather than drift ahead of them.
     */
    function pool(word, takes, hint, handLookup) {
      var lower = String(word || '').toLowerCase();
      var others = unique((takes || []).map(function (t) {
        return String(t || '').toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, '');
      }).filter(function (t) { return WORD.test(t); }), [lower]);
      var words = [lower].concat(others);
      var hand = handLookup || function () { return null; };
      var list = [];
      words.forEach(function (w) { list = list.concat(hand(w) || [], lookup(w, hint)); });
      return unique(list, words);
    }

    return { lookup: lookup, firstSense: firstSense, pool: pool };
  }

  var sharedThesaurus = null;

  /** The thesaurus over the embedded data, parsed on first use. */
  function shared() {
    if (!sharedThesaurus) {
      var Data = root.WriteOnThesaurusData || require('./thesaurus-data.js');
      sharedThesaurus = create(Data.data);
    }
    return sharedThesaurus;
  }

  var WriteOnThesaurus = {
    inflect: inflect,
    inflectPhrase: inflectPhrase,
    lemmasOf: lemmasOf,
    posHint: posHint,
    create: create,
    shared: shared
  };

  root.WriteOnThesaurus = WriteOnThesaurus;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnThesaurus;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
