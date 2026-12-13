/*
 * Write_On likely slips (writing help, item 2b, issue #22)
 * Words that are often a slip of the keys: its for it's, their for there, then for than, less
 * for fewer, "could of" for "could have", a for an. Each is asked as a question at the words
 * ("“could of”: did you mean “could have”?"); nothing is changed for the author. Small lists
 * written for the app, rules only. Pure: paragraphs in, slips out.
 */
(function (root) {
  'use strict';

  var NEXT = '\\s+([A-Za-z][\\w\'’-]*)';

  /** Comparisons that take than: better than, rather than. Not more or other: "once more then". */
  var COMPARATIVES = [
    'less', 'fewer', 'better', 'worse', 'rather', 'greater', 'larger', 'smaller', 'bigger',
    'faster', 'slower', 'higher', 'lower', 'older', 'younger', 'longer', 'shorter', 'easier', 'harder', 'sooner'
  ];

  /** Plurals that are counted, so take fewer: fewer people, not less people. */
  var COUNTED = [
    'people', 'persons', 'words', 'things', 'items', 'cars', 'books', 'days', 'weeks', 'months', 'years',
    'hours', 'minutes', 'seconds', 'times', 'mistakes', 'errors', 'calories', 'choices', 'options',
    'questions', 'problems', 'members', 'students', 'children', 'users', 'pages', 'steps', 'jobs', 'ideas',
    'cases', 'chances', 'reasons', 'friends', 'employees', 'customers', 'visitors', 'votes', 'sales',
    'files', 'lines', 'sentences', 'chapters', 'meetings', 'emails', 'cups', 'trips', 'deaths', 'births'
  ];

  /** Words that start with a vowel letter but a consonant sound: a unit, a European, a one-off. */
  var CONSONANT_SOUND = /^(?:one|once|eu|ewe|unic|unif|union|uniq|unis|unit|univ|unil|unan|uran|ure[a-z]|urin|uro|usa|use|usu|usur|uten|uter|util|utop|ubiq|uku)/i;
  /** Words that start with an h that isn't sounded: an hour, an honest man. */
  var SILENT_H = /^(?:hour|honest|honour|honor|heir)/i;

  function caseOf(model, word) {
    return model.charAt(0) === model.charAt(0).toUpperCase() ? word.charAt(0).toUpperCase() + word.slice(1) : word;
  }

  /** The words as written with the first replaced, in the first's case: “Its a” → “It’s a”. */
  function swapFirst(m, word) {
    return caseOf(m[1], word) + m[0].slice(m[1].length);
  }

  function swapSecond(m, word) {
    return m[0].slice(0, m[0].length - m[2].length) + word;
  }

  function startsSentence(text, at) {
    return /(?:^|[.!?:]\s+|^\s*["“‘'(]|[.!?:]\s+["“‘'(])$/.test(text.slice(0, at));
  }

  function isInitials(word) {
    return /^[A-Z](?:[A-Z]|-)/.test(word) || /^\d/.test(word);
  }

  function vowelSound(word) {
    if (SILENT_H.test(word)) return true;
    return /^[aeiou]/i.test(word) && !CONSONANT_SOUND.test(word);
  }

  /** a or an against the next word's sound; a capital A inside a sentence is a name (Plan A). */
  function articleSlip(m, text) {
    var article = m[1];
    var word = m[2];
    if (isInitials(word)) return null;
    if (article === 'A' && !startsSentence(text, m.index)) return null;
    var wantsAn = vowelSound(word);
    if (wantsAn === (article.length === 2)) return null;
    if (!wantsAn && /^h/i.test(word)) return null;
    return swapFirst(m, wantsAn ? 'an' : 'a');
  }

  var RULES = [
    {
      id: 'could-of',
      re: /\b(could|would|should|must|might|may)\s+of\b(?!\s+course\b)/gi,
      ask: function (m) { return m[1] + ' have'; }
    },
    {
      id: 'its',
      re: /\b(its)\s+(a|an|the|not|been|going|just|always|never|getting)\b/gi,
      ask: function (m) { return swapFirst(m, 'it’s'); }
    },
    {
      id: 'its',
      re: /\b(it['’]s)\s+(own)\b/gi,
      ask: function (m) { return swapFirst(m, 'its'); }
    },
    {
      id: 'their',
      re: /\b(their)\s+(is|are|was|were)\b/gi,
      ask: function (m) { return swapFirst(m, 'there'); }
    },
    {
      id: 'their',
      re: /\b(their)\s+(going\s+to)\b/gi,
      ask: function (m) { return swapFirst(m, 'they’re'); }
    },
    {
      id: 'their',
      re: /\b(there|they['’]re)\s+(own)\b/gi,
      ask: function (m) { return swapFirst(m, 'their'); }
    },
    {
      id: 'then-than',
      re: new RegExp('\\b(' + COMPARATIVES.join('|') + ')\\s+(then)\\b', 'gi'),
      ask: function (m) { return swapSecond(m, 'than'); }
    },
    {
      id: 'then-than',
      re: /\b(back|since|until|till)\s+(than)\b/gi,
      ask: function (m) { return swapSecond(m, 'then'); }
    },
    {
      id: 'less-fewer',
      re: new RegExp('\\b(less)\\s+(' + COUNTED.join('|') + ')\\b', 'gi'),
      ask: function (m) { return swapFirst(m, 'fewer'); }
    },
    {
      id: 'a-an',
      re: new RegExp('\\b(an|a)' + NEXT, 'gi'),
      ask: articleSlip
    }
  ];

  function quote(words) {
    return '“' + words + '”';
  }

  function slipsIn(p, out) {
    RULES.forEach(function (rule) {
      var m;
      rule.re.lastIndex = 0;
      while ((m = rule.re.exec(p.words)) !== null) {
        var meant = rule.ask(m, p.words);
        if (meant) {
          out.push({ id: rule.id, blockId: p.id, index: m.index, words: m[0], question: quote(m[0]) + ': did you mean ' + quote(meant) + '?' });
        }
      }
    });
  }

  /**
   * The likely slips in paragraphs ({ id, text }, plain text, in the page's order). unquote, if
   * given, blanks quotations out of a paragraph's text, so quoted words are left alone. Each slip:
   * { id (the kind of slip), blockId, index (where its words start in the paragraph), words (as
   * written), question }, in the page's order.
   */
  function slips(paragraphs, unquote) {
    var blank = unquote || function (t) { return t; };
    var out = [];
    (paragraphs || []).forEach(function (p) {
      var found = [];
      slipsIn({ id: p.id, words: blank(p.text) }, found);
      out = out.concat(found.sort(function (a, b) { return a.index - b.index; }));
    });
    return out;
  }

  var WriteOnSlips = {
    slips: slips
  };

  root.WriteOnSlips = WriteOnSlips;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnSlips;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
