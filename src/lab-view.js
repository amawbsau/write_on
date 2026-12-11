/*
 * Write_On Lab view
 * The Lab as three things worth a look (docs/reviews/2026-12-11-ui-slices.md, slice 9): three
 * plain scores, then the findings most important first, each with its paragraph, a plain
 * description and the remedy that fits it (a long sentence gets a shorter take, filler is
 * ghosted, passive voice gets an active alternative). Pure: the findings come from
 * WriteOnCore.analyzeLab, and src/app.js draws them and runs the remedies.
 */
(function (root) {
  'use strict';

  var SHORTER = { id: 'alternative', label: 'Try a shorter take' };

  /** Per kind of finding: its rank (most important first), its remedy, and its description. */
  var KINDS = {
    veryLongSentence: {
      rank: 0,
      remedy: SHORTER,
      describe: function (f) { return 'A very long sentence: ' + f.wordCount + ' words. Readers may lose the thread.'; }
    },
    longSentence: {
      rank: 1,
      remedy: SHORTER,
      describe: function (f) { return 'A long sentence: ' + f.wordCount + ' words.'; }
    },
    passive: {
      rank: 2,
      remedy: { id: 'alternative', label: 'Add an active alternative' },
      describe: function (f) { return 'Passive voice: ' + quoted(f.matches) + '. Say who does it.'; }
    },
    filler: {
      rank: 3,
      remedy: { id: 'ghost', label: 'Ghost these' },
      grouped: true,
      describe: function (f) {
        return 'Filler: ' + quoted(f.matches) + '. Cut ' + (f.matches.length > 1 ? 'them' : 'it') + ' and see if it reads better.';
      }
    },
    echo: {
      rank: 4,
      remedy: { id: 'show', label: 'Show me' },
      describe: function (f) { return 'The same word twice: ' + quoted(f.matches) + '.'; }
    },
    adverb: {
      rank: 5,
      remedy: { id: 'alternative', label: 'Try a stronger verb' },
      describe: function (f) { return 'An adverb: ' + quoted(f.matches) + '. A stronger verb may do its work.'; }
    }
  };

  function quoted(words) {
    return words.map(function (w) { return '“' + w + '”'; }).join(', ');
  }

  function percent(part, whole) {
    if (!whole) return '100%';
    return Math.max(0, Math.round((100 * (whole - part)) / whole)) + '%';
  }

  /** The three scores at the top of the Lab, from analyzeLab's counts and the page's sentences. */
  function scores(counts, sentences) {
    var long = (counts.longSentences || 0) + (counts.veryLongSentences || 0);
    return [
      { id: 'clear', label: 'Clear sentences', value: percent(long, sentences) },
      { id: 'active', label: 'Active voice', value: percent(counts.passive || 0, sentences) },
      { id: 'long', label: 'Long sentences', value: String(long) }
    ];
  }

  /** Each finding as shown, before ignoring: filler grouped per paragraph, one per match otherwise. */
  function gather(findings, blockIds) {
    var shown = [];
    var groups = {};
    findings.forEach(function (f) {
      var kind = KINDS[f.kind];
      if (!kind) return;
      var group = kind.grouped ? f.kind + '|' + f.blockId : null;
      if (group && groups[group]) {
        groups[group].matches.push(f.match);
        return;
      }
      var item = {
        kind: f.kind,
        blockId: f.blockId,
        paragraph: blockIds.indexOf(f.blockId) + 1,
        severity: f.severity,
        wordCount: f.wordCount,
        matches: [f.match],
        remedy: kind.remedy
      };
      if (group) groups[group] = item;
      shown.push(item);
    });
    return shown;
  }

  function place(f) {
    return f.paragraph || Infinity;
  }

  /**
   * The findings worth a look, most important first and then in the page's order: each with its
   * key (what Ignore remembers), paragraph number (0 when the paragraph has gone), description
   * and remedy. Findings whose key is in ignored are left out.
   */
  function worthALook(findings, blockIds, ignored) {
    return gather(findings, blockIds)
      .map(function (f) {
        f.key = f.kind + '|' + f.blockId + '|' + f.matches.join(',');
        f.description = KINDS[f.kind].describe(f);
        return f;
      })
      .filter(function (f) { return !ignored[f.key]; })
      .sort(function (a, b) {
        return KINDS[a.kind].rank - KINDS[b.kind].rank || place(a) - place(b);
      });
  }

  /** The Lab button's tooltip: how many findings its count is. */
  function buttonTitle(count) {
    if (count === 0) return 'Lab: no findings worth a look';
    return 'Lab: ' + count + (count === 1 ? ' finding' : ' findings') + ' worth a look';
  }

  /**
   * The inline tokens with phrase, in the first plain text that holds it, made an alternative of
   * itself (two takes alike, the second to rewrite). Null when no plain text holds it.
   */
  function withAlternative(tokens, phrase) {
    if (!phrase) return null;
    for (var i = 0; i < tokens.length; i += 1) {
      var tok = tokens[i];
      var at = tok.kind === 'text' ? tok.value.indexOf(phrase) : -1;
      if (at !== -1) {
        return tokens.slice(0, i).concat(
          [
            { kind: 'text', value: tok.value.slice(0, at) },
            { kind: 'alt', options: [phrase, phrase], active: 0 },
            { kind: 'text', value: tok.value.slice(at + phrase.length) }
          ],
          tokens.slice(i + 1)
        );
      }
    }
    return null;
  }

  var WriteOnLabView = {
    scores: scores,
    worthALook: worthALook,
    buttonTitle: buttonTitle,
    withAlternative: withAlternative
  };

  root.WriteOnLabView = WriteOnLabView;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnLabView;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
