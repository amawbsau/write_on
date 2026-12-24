/*
 * Write_On Lab view
 * The Lab as three things worth a look (docs/reviews/2026-12-11-ui-slices.md, slice 9): three
 * plain counts, then the findings most important first, each with its paragraph, a plain
 * description and the remedy that fits it (a long sentence gets a shorter take, filler is
 * ghosted, passive voice gets an active alternative). The style guides' and craft lenses'
 * findings rank into the same list, each lens with its colour and legend line (writing help,
 * item 1). Pure: the findings come from WriteOnCore's analysers, and src/app.js draws them and
 * runs the remedies.
 */
(function (root) {
  'use strict';

  var Repeats = root.WriteOnRepeats || (typeof require === 'function' ? require('./repeats.js') : null);

  /**
   * The remedies, chosen here and nowhere else: a long sentence gets a shorter take, a passive an
   * active alternative, a cut phrase is ghosted, a better word is stacked as an alternative, and
   * whatever needs the writer's judgement (a weasel claim, a word used again nearby) is shown.
   * A passive or a long sentence is never ghosted.
   */
  var REMEDIES = {
    // copy: the take opens as a copy to shorten under the sentence as written (FW-11; src/shorter-take-ui.js).
    shorter: { id: 'alternative', label: 'Try a shorter take', copy: true },
    active: { id: 'alternative', label: 'Add an active take' },
    verb: { id: 'alternative', label: 'Try a stronger verb' },
    another: { id: 'alternative', label: 'Try another take' },
    ghostAll: { id: 'ghost', label: 'Ghost these' },
    ghostOne: { id: 'ghost', label: 'Ghost it' },
    suggestion: { id: 'suggestion', label: 'Stack as a take' },
    show: { id: 'show', label: 'Show me' }
  };

  function quoted(words) {
    return words.map(function (w) { return '“' + w + '”'; }).join(', ');
  }

  function fromGuide(f, text) {
    return f.guideName + ': ' + text;
  }

  /**
   * Per kind of finding: its rank (most important first), its remedy, whether a paragraph's
   * findings of the kind are one card, and its description.
   */
  var KINDS = {
    veryLongSentence: {
      rank: 0,
      remedy: REMEDIES.shorter,
      describe: function (f) { return 'A very long sentence: ' + f.wordCount + ' words. Readers may lose the thread.'; }
    },
    longSentence: {
      rank: 1,
      remedy: REMEDIES.shorter,
      describe: function (f) {
        return f.guideName ? fromGuide(f, f.message) : 'A long sentence: ' + f.wordCount + ' words.';
      }
    },
    slip: {
      rank: 1,
      remedy: REMEDIES.show,
      grouped: true,
      describe: function (f) { return f.questions.join(' '); }
    },
    sentence: {
      rank: 1,
      remedy: REMEDIES.another,
      describe: function (f) { return fromGuide(f, f.message); }
    },
    passive: {
      rank: 2,
      remedy: REMEDIES.active,
      grouped: true,
      describe: function (f) {
        return 'Passive voice: ' + quoted(f.matches) + '. Say who does ' + (f.matches.length > 1 ? 'each.' : 'it.');
      }
    },
    filler: {
      rank: 3,
      remedy: REMEDIES.ghostAll,
      grouped: true,
      describe: function (f) {
        return 'Filler: ' + quoted(f.matches) + '. Cut ' + (f.matches.length > 1 ? 'them' : 'it') + ' and see if it reads better.';
      }
    },
    claim: {
      rank: 2,
      remedy: REMEDIES.show,
      grouped: true,
      describe: function (f) { return f.questions.join(' '); }
    },
    greenClaim: {
      rank: 2,
      remedy: REMEDIES.show,
      grouped: true,
      describe: function (f) { return f.questions.join(' '); }
    },
    benefit: {
      rank: 2,
      remedy: REMEDIES.show,
      grouped: true,
      describe: function (f) { return quoted(f.matches) + ': so what does that let them do or feel?'; }
    },
    jargon: {
      rank: 2,
      remedy: REMEDIES.show,
      grouped: true,
      describe: function (f) { return f.questions.join(' '); }
    },
    compare: {
      rank: 2,
      remedy: REMEDIES.show,
      grouped: true,
      describe: function (f) {
        return quoted(f.matches) + ': compared with what? A typical home, the regulations, the Passivhaus limit, or what they have now?';
      }
    },
    vague: {
      rank: 2,
      remedy: REMEDIES.show,
      grouped: true,
      describe: function (f) { return quoted(f.matches) + ': how much, how many, or what exactly? Give the number or the telling detail.'; }
    },
    ending: {
      rank: 1,
      remedy: REMEDIES.show,
      grouped: true,
      describe: function (f) { return f.questions.join(' '); }
    },
    point: {
      rank: 1,
      remedy: REMEDIES.show,
      grouped: true,
      describe: function (f) { return f.questions.join(' '); }
    },
    buzzword: {
      rank: 3,
      remedy: REMEDIES.show,
      grouped: true,
      describe: function (f) { return f.questions.join(' '); }
    },
    concrete: {
      rank: 2,
      remedy: REMEDIES.show,
      describe: function (f) { return f.questions.join(' '); }
    },
    firstSentence: {
      rank: 1,
      remedy: REMEDIES.show,
      describe: function (f) { return f.questions.join(' '); }
    },
    positioning: {
      rank: 2,
      remedy: REMEDIES.show,
      grouped: true,
      describe: function (f) { return f.questions.join(' '); }
    },
    rivalWord: {
      rank: 2,
      remedy: REMEDIES.show,
      grouped: true,
      describe: function (f) { return f.questions.join(' '); }
    },
    badStrategy: {
      rank: 1,
      remedy: REMEDIES.show,
      grouped: true,
      describe: function (f) { return f.questions.join(' '); }
    },
    opener: {
      rank: 4,
      remedy: REMEDIES.show,
      grouped: true,
      describe: function (f) { return f.questions.join(' '); }
    },
    phrase: {
      rank: 3,
      remedy: REMEDIES.show,
      grouped: true,
      describe: function (f) { return f.questions.join(' '); }
    },
    swap: {
      rank: 3,
      remedy: REMEDIES.suggestion,
      describe: function (f) { return fromGuide(f, quoted(f.matches) + ' → ' + quoted([f.suggestion]) + '. ' + f.message); }
    },
    cut: {
      rank: 3,
      remedy: REMEDIES.ghostOne,
      describe: function (f) { return fromGuide(f, quoted(f.matches) + '. ' + f.message); }
    },
    repeatedWord: {
      rank: 4,
      remedy: REMEDIES.show,
      describe: function (f) { return 'A repeated word: ' + quoted(f.matches) + '.'; }
    },
    question: {
      rank: 4,
      remedy: REMEDIES.show,
      describe: function (f) { return fromGuide(f, quoted(f.matches) + '. ' + f.message); }
    },
    consistency: {
      rank: 4,
      remedy: REMEDIES.show,
      describe: function (f) { return f.message; }
    },
    nearEcho: {
      rank: 5,
      remedy: REMEDIES.show,
      grouped: true,
      describe: function (f) { return 'Used again nearby: ' + quoted(f.matches) + '.'; }
    },
    adverb: {
      rank: 6,
      remedy: REMEDIES.verb,
      describe: function (f) { return 'An adverb: ' + quoted(f.matches) + '. A stronger verb may do its work.'; }
    },
    abstract: {
      rank: 7,
      remedy: REMEDIES.show,
      describe: function (f) {
        return 'Few concrete words: ' + f.concreteWords + ' concrete, ' + f.abstractWords + ' abstract. An example may help.';
      }
    },
    stumble: {
      rank: 1,
      remedy: REMEDIES.show,
      grouped: true,
      describe: function (f) { return 'You stumbled here when it was read aloud: ' + quoted(f.matches) + '. Read it again.'; }
    },
    usedOften: {
      rank: 8,
      remedy: REMEDIES.show,
      describe: function (f, blockIds) {
        return Repeats.describe({ words: f.matches[0], count: f.count, blockIds: f.blockIds }, blockIds);
      }
    }
  };

  /** The remedy for a kind of finding, or null for a kind the Lab doesn't know. */
  function remedyFor(kind) {
    return KINDS[kind] ? KINDS[kind].remedy : null;
  }

  /**
   * The lenses, in their order: those whose findings join the list worth a look, then the Lab
   * guide's, which mark the page only. Each has a colour (src/styles/, .wo-lens-<id>) and a legend
   * line. A new lens is one entry here and one colour there.
   */
  var LENSES = [
    { id: 'lab', legend: 'The Lab: long sentences, passive voice, filler and adverbs' },
    { id: 'style', legend: 'Style guides: the guides you chose' },
    { id: 'echo', legend: 'Echo Radar: a word used again within 60 words' },
    { id: 'abstract', legend: 'Abstraction thermometer: a paragraph with few concrete words' },
    { id: 'consistency', legend: 'Consistency: where the draft disagrees with itself (spellings, numbers, quotes, dashes)' },
    { id: 'slips', legend: 'Likely slips: its or it’s, their or there, then or than, less or fewer, could of, a or an' },
    { id: 'phrases', legend: 'Phrase lists: wordy phrases, clichés, hedges, weasel attributions, redundancies, zombie nouns and your watch list' },
    { id: 'claims', legend: 'Claims that need proof: superlatives, absolutes, figures with no source, and green claims' },
    { id: 'benefits', legend: 'Feature or benefit: a spec or feature with no “so what” for the reader' },
    { id: 'jargon', legend: 'Jargon: technical terms your reader may not know, each with a plain-English gloss' },
    { id: 'compare', legend: 'Compared with what?: a figure with nothing to measure it against' },
    { id: 'point', legend: 'Point first: an opening or a section that doesn’t lead with your one thing' },
    { id: 'vague', legend: 'Specific: vague words that want the number or the telling detail' },
    { id: 'end', legend: 'A strong end: a weak last paragraph, or the brief’s call to action missing' },
    { id: 'buzzwords', legend: 'Buzzwords: GOV.UK’s words to avoid, with its plainer words' },
    { id: 'stick', legend: 'Concrete: a piece with no example, no number and no story to make it stick' },
    { id: 'opening', legend: 'A short opener: a first sentence long enough to stop the reader' },
    { id: 'badStrategy', legend: 'Bad strategy (after Rumelt): a goal as a strategy, fluff, no diagnosis, aims with no choice, actions that don’t follow' },
    { id: 'positioning', legend: 'Positioning: a word your positioning card avoids, or a piece that drifts from it' },
    { id: 'rhythm', legend: 'Rhythm: sentences in a row that open with the same words' },
    { id: 'repeats', legend: 'Used often: words and phrases used often across the whole draft' },
    { id: 'stumbles', legend: 'Read aloud: sentences you marked as a stumble while listening' },
    { id: 'grammar', legend: 'Grammar and typos' },
    { id: 'weak', legend: 'The weakest sentences' },
    { id: 'long', legend: 'Sentences that run long' },
    { id: 'convoluted', legend: 'Convoluted sentences' },
    { id: 'tone', legend: 'Words that don’t fit the tone' },
    { id: 'filler', legend: 'Hedges and filler' }
  ];
  var LENS_IDS = LENSES.map(function (l) { return l.id; });

  function lensClass(id) {
    return 'wo-lens-' + id;
  }

  /** A legend line for each lens named, once each, in the lenses' order. */
  function legend(ids) {
    return LENSES.filter(function (l) { return ids.indexOf(l.id) !== -1; }).map(function (l) {
      return { id: l.id, className: lensClass(l.id), text: l.legend };
    });
  }

  function sameSpot(a, b) {
    return a.blockId === b.blockId && String(a.match).toLowerCase() === String(b.match).toLowerCase();
  }

  function fromStyle(f) {
    return {
      lens: 'style', kind: f.kind, blockId: f.blockId, match: f.phrase, severity: 'info',
      guideName: f.guideName, message: f.message, suggestion: f.suggestion
    };
  }

  function fromEcho(e) {
    var f = { lens: 'echo', kind: 'nearEcho', blockId: e.secondBlockId, match: e.word, severity: 'info' };
    if (e.firstBlockId) f.alsoIn = [e.firstBlockId];
    return f;
  }

  function fromAbstract(row) {
    return {
      lens: 'abstract', kind: 'abstract', blockId: row.blockId, match: '', severity: 'info',
      concreteWords: row.concreteWords, abstractWords: row.abstractWords
    };
  }

  function fromConsistency(c) {
    return { lens: 'consistency', kind: 'consistency', blockId: c.blockId, match: c.id, severity: 'info', message: c.question, sides: c.sides };
  }

  /** Whether a's words and b's are in the same paragraph and one holds the other, ignoring case. */
  function overlaps(a, b) {
    var x = String(a.match).toLowerCase();
    var y = String(b.match).toLowerCase();
    return a.blockId === b.blockId && x !== '' && y !== '' && (x.indexOf(y) !== -1 || y.indexOf(x) !== -1);
  }

  function fromPhrase(p) {
    return { lens: 'phrases', kind: 'phrase', blockId: p.blockId, match: p.words, severity: 'info', question: p.question };
  }

  function fromClaim(c) {
    var f = { lens: 'claims', kind: c.green ? 'greenClaim' : 'claim', blockId: c.blockId, match: c.words, severity: 'info', question: c.question };
    if (c.note) f.note = c.note;
    return f;
  }

  function fromBenefit(b) {
    return { lens: 'benefits', kind: 'benefit', blockId: b.blockId, match: b.words, severity: 'info', question: b.question };
  }

  function fromJargon(j) {
    return { lens: 'jargon', kind: 'jargon', blockId: j.blockId, match: j.words, severity: 'info', question: j.question };
  }

  /** A point-first finding (WriteOnSkim.check, CM5): its questions on one line. */
  function fromPoint(p) {
    return { lens: 'point', kind: 'point', blockId: p.blockId, match: p.words, severity: 'info', question: p.questions.join(' ') };
  }

  /** A vague word (WriteOnMarketingChecks.vague, CM6). */
  function fromVague(v) {
    return { lens: 'vague', kind: 'vague', blockId: v.blockId, match: v.words, severity: 'info', question: v.question };
  }

  /** The weak ending (WriteOnSkim.ending, CM6): its questions on one line. */
  function fromEnding(e) {
    return { lens: 'end', kind: 'ending', blockId: e.blockId, match: e.words, severity: 'info', question: e.questions.join(' ') };
  }

  /** A GOV.UK buzzword, the piece with nothing concrete, a long first sentence (issue #42, CM13). */
  function fromBuzzword(b) {
    return { lens: 'buzzwords', kind: 'buzzword', blockId: b.blockId, match: b.words, severity: 'info', question: b.question };
  }

  function fromStick(c) {
    return { lens: 'stick', kind: 'concrete', blockId: c.blockId, match: c.words, severity: 'info', question: c.question };
  }

  function fromOpening(o) {
    return { lens: 'opening', kind: 'firstSentence', blockId: o.blockId, match: o.words, severity: 'info', question: o.question, wordCount: o.wordCount };
  }

  /** A sign of bad strategy (WriteOnStrategy.check, issue #147 TS1, after Rumelt). */
  function fromBadStrategy(b) {
    return { lens: 'badStrategy', kind: 'badStrategy', blockId: b.blockId, match: b.words, severity: 'info', question: b.question };
  }

  /**
   * A word the positioning card avoids, or a piece that drifts from it (WriteOnPositioning.check, #147
   * TS3), or a word it lists as a rival's (kind rivalWord, WriteOnPositioningLaws.check, #166 ML2).
   */
  function fromPositioning(p) {
    return { lens: 'positioning', kind: p.kind === 'rivalWord' ? 'rivalWord' : 'positioning', blockId: p.blockId, match: p.words, severity: 'info', question: p.question };
  }

  function fromCompare(c) {
    return { lens: 'compare', kind: 'compare', blockId: c.blockId, match: c.words, severity: 'info', question: c.question };
  }

  /**
   * The figures with nothing to compare them with, less those a claim card already asks about:
   * that card asks "compared with what?" too, as a second question (issue #42, CM4).
   */
  function uncompared(compares, claims) {
    return compares.filter(function (c) {
      var claim = claims.filter(function (f) { return sameSpot(f, c); })[0];
      if (claim) claim.question += ' And compared with what?';
      return !claim;
    });
  }

  function fromOpener(o) {
    return { lens: 'rhythm', kind: 'opener', blockId: o.blockId, match: o.words, severity: 'info', question: o.question };
  }

  /** A word or phrase used often, placed at the first paragraph it is in (src/repeats.js, writing help item 6). */
  function fromRepeat(r) {
    return { lens: 'repeats', kind: 'usedOften', blockId: r.blockIds[0], match: r.words, severity: 'info', count: r.count, blockIds: r.blockIds };
  }

  /** A sentence the author stumbled on while listening (src/read-aloud.js, writing help item 7). */
  function fromStumble(s) {
    return { lens: 'stumbles', kind: 'stumble', blockId: s.blockId, match: s.text, severity: 'info' };
  }

  function fromSlip(s) {
    return { lens: 'slips', kind: 'slip', blockId: s.blockId, match: s.words, severity: 'info', question: s.question };
  }

  /**
   * Every lens's findings in one shape, ready to rank: the Lab's own (analyzeLab, those of a kind
   * with a card here; the rest only mark the page through the Lab guide's lenses), the style
   * guides' (analyzeStyleGuides, less any the Lab already makes at the same words), Echo Radar's,
   * the Abstraction Thermometer's paragraphs with few concrete words and the consistency check's
   * clashes (WriteOnConsistency.clashes, one card each) and the likely slips (WriteOnSlips.slips,
   * one card a paragraph) and the phrase lists' (WriteOnPhraseLists.find, one card a paragraph,
   * less any whose words the Lab, a style guide or a claim already flags) and the claims that need
   * proof (WriteOnClaims.find, issue #42 CM2: one card a paragraph for the claims and one for the
   * green claims, which carries their note) and the specs or features with no "so what"
   * (WriteOnMarketingChecks.benefits, CM3: one card a paragraph) and the jargon (WriteOnJargon.find,
   * CM4: one card a paragraph) and the figures with nothing to compare them with
   * (WriteOnMarketingChecks.comparisons, CM4: one card a paragraph, less those a claim card asks
   * about, whose question gains "compared with what?") and the point first findings
   * (WriteOnSkim.check, CM5: one card a paragraph) and the vague words (WriteOnMarketingChecks.vague,
   * CM6: one card a paragraph; a phrase-list card on the same words gives way) and the weak ending
   * (WriteOnSkim.ending, CM6: one card) and GOV.UK's buzzwords (WriteOnMarketingChecks.buzzwords,
   * CM13: one card a paragraph; a phrase-list card on the same words gives way), the piece with
   * nothing concrete and the long first sentence (.stick and .opener, CM13: one card each) and the
   * signs of bad strategy (WriteOnStrategy.check, #147 TS1: one card a paragraph; a phrase-list card
   * on the same words gives way) and the positioning card's questions (WriteOnPositioning.check,
   * #147 TS3: one card a paragraph; a phrase-list card on the same words gives way) and the rhythm view's repeated openers
   * (WriteOnRhythm.measure, writing help item 3: one card a paragraph) and the words and phrases
   * used often (WriteOnRepeats.find, item 6: one card each) and the sentences stumbled on while
   * listening (WriteOnReadAloud.stillThere, item 7: one card a paragraph). A lens left out adds
   * nothing.
   */
  /** A lens's findings, each made by from; none for a lens left out. */
  function each(lenses, id, from) {
    return (lenses[id] || []).map(from);
  }

  function collect(lenses) {
    var lab = (lenses.lab || []).filter(function (f) { return KINDS[f.kind]; }).map(function (f) { return Object.assign({ lens: 'lab' }, f); });
    var style = each(lenses, 'style', fromStyle).filter(function (s) {
      return !lab.some(function (f) { return sameSpot(f, s); });
    });
    var abstract = (lenses.abstract || []).filter(function (r) { return r.isAbstractHeavy; }).map(fromAbstract);
    var claims = each(lenses, 'claims', fromClaim);
    var vague = each(lenses, 'vague', fromVague);
    var buzzwords = each(lenses, 'buzzwords', fromBuzzword);
    var strategy = each(lenses, 'badStrategy', fromBadStrategy);
    var positioning = each(lenses, 'positioning', fromPositioning);
    var said = lab.concat(style, claims, vague, buzzwords, strategy, positioning);
    var phrases = each(lenses, 'phrases', fromPhrase).filter(function (p) {
      return !said.some(function (f) { return overlaps(f, p); });
    });
    return lab.concat(style, each(lenses, 'echo', fromEcho), abstract, each(lenses, 'consistency', fromConsistency),
      each(lenses, 'slips', fromSlip), phrases, claims, each(lenses, 'benefits', fromBenefit),
      each(lenses, 'jargon', fromJargon), uncompared(each(lenses, 'compare', fromCompare), claims),
      each(lenses, 'point', fromPoint), vague, each(lenses, 'end', fromEnding), buzzwords, each(lenses, 'stick', fromStick),
      each(lenses, 'opening', fromOpening), strategy, positioning, each(lenses, 'rhythm', fromOpener), each(lenses, 'repeats', fromRepeat), each(lenses, 'stumbles', fromStumble));
  }

  var CARRIED = ['wordCount', 'guideName', 'message', 'suggestion', 'concreteWords', 'abstractWords', 'sides', 'note', 'count', 'blockIds', 'alsoIn'];

  function shownItem(f, kind, numbered) {
    var item = {
      lens: f.lens || 'lab',
      kind: f.kind,
      blockId: f.blockId,
      paragraph: numbered.indexOf(f.blockId) + 1,
      severity: f.severity,
      matches: [f.match],
      remedy: kind.remedy
    };
    CARRIED.forEach(function (k) {
      if (f[k] !== undefined) item[k] = f[k];
    });
    if (f.question) item.questions = [f.question];
    return item;
  }

  /** Each finding as shown, before ignoring: a grouped kind is one card per paragraph and lens. */
  function gather(findings, numbered) {
    var shown = [];
    var groups = {};
    findings.forEach(function (f) {
      var kind = KINDS[f.kind];
      if (!kind) return;
      var group = kind.grouped ? (f.lens || 'lab') + '|' + f.kind + '|' + f.blockId : null;
      if (group && groups[group]) {
        groups[group].matches.push(f.match);
        if (f.question) groups[group].questions.push(f.question);
        if (f.alsoIn) groups[group].alsoIn = (groups[group].alsoIn || []).concat(f.alsoIn);
        return;
      }
      var item = shownItem(f, kind, numbered);
      if (group) groups[group] = item;
      shown.push(item);
    });
    return shown;
  }

  /** A long sentence's card quotes this many of its words (the focused-writing review's FW-10). */
  var QUOTE_WORDS = 12;
  var QUOTED = { longSentence: true, veryLongSentence: true };

  function wordsOf(text) {
    return String(text == null ? '' : text).split(/\s+/).filter(Boolean);
  }

  /** The first n words of a text, with … when there are more. */
  function firstWords(text, n) {
    var words = wordsOf(text);
    return words.slice(0, n).join(' ') + (words.length > n ? '…' : '');
  }

  function indexOfKey(findings, key) {
    return findings.map(function (f) { return f.key; }).indexOf(key);
  }

  /**
   * The Lab folded to one card on a phone (FW-10): where the finding with this key is among those
   * worth a look ("2 of 7") and what the way back to the list is called ("All 7"); null when gone.
   */
  function foldPlace(findings, key) {
    var index = indexOfKey(findings, key);
    if (index === -1) return null;
    return { index: index, total: findings.length, label: (index + 1) + ' of ' + findings.length, all: 'All ' + findings.length };
  }

  /** The finding after the one with this key, the first after the last; null with none. */
  function foldNext(findings, key) {
    return findings[(indexOfKey(findings, key) + 1) % findings.length] || null;
  }

  /** The finding the fold shows once the list has changed: its own, else the one now at its place, else the last; null with none. */
  function foldKept(findings, key, index) {
    var at = indexOfKey(findings, key);
    return findings[at !== -1 ? at : Math.min(index, findings.length - 1)] || null;
  }

  /** What Ghost these did (FW-12): "3 words ghosted", counting each word of a phrase; '' for nothing. */
  function ghostedNote(phrases) {
    var count = wordsOf(phrases.join(' ')).length;
    if (!count) return '';
    return count + (count === 1 ? ' word' : ' words') + ' ghosted';
  }

  /** Where `after` has an item `before` had not, each list in the page's order (the ghosts just made). */
  function addedAt(before, after) {
    var added = [];
    var b = 0;
    after.forEach(function (item, i) {
      if (item === before[b]) b += 1;
      else added.push(i);
    });
    return added;
  }

  /** Where a finding sits in the page (any block, a heading's too); last when its block has gone. */
  function place(f, blockIds) {
    var at = blockIds.indexOf(f.blockId);
    return at === -1 ? Infinity : at;
  }

  function keyOf(f) {
    var key = f.kind + '|' + f.blockId + '|' + f.matches.join(',');
    return f.lens === 'lab' ? key : f.lens + ':' + key;
  }

  /**
   * The findings worth a look, most important first, the Lab's before another lens's of the same
   * importance, then in the page's order: each with its key (what Ignore remembers), paragraph
   * number (0 when the paragraph has gone or is not numbered: numbered, Preflight.numbered's ids,
   * counts only text paragraphs and list items, DR4; blockIds when it is not given), description
   * and remedy. Findings whose key is in ignored are left out.
   */
  function worthALook(findings, blockIds, ignored, numbered) {
    var counted = numbered || blockIds;
    return gather(findings, counted)
      .map(function (f) {
        f.key = keyOf(f);
        f.description = KINDS[f.kind].describe(f, counted);
        if (QUOTED[f.kind]) f.quote = firstWords(f.matches[0], QUOTE_WORDS);
        return f;
      })
      .filter(function (f) { return !ignored[f.key]; })
      .sort(function (a, b) {
        return KINDS[a.kind].rank - KINDS[b.kind].rank || LENS_IDS.indexOf(a.lens) - LENS_IDS.indexOf(b.lens) || place(a, blockIds) - place(b, blockIds);
      });
  }

  /** The three counts at the top of the Lab, from analyzeLab's counts and the page's sentences. */
  function scores(counts, sentences) {
    var long = (counts.longSentences || 0) + (counts.veryLongSentences || 0);
    return [
      { id: 'long', label: 'Long sentences', value: long + ' of ' + (sentences || 0) },
      { id: 'passive', label: 'Passive verbs', value: String(counts.passive || 0) },
      { id: 'filler', label: 'Filler words', value: String(counts.filler || 0) }
    ];
  }

  /**
   * What a report was made from: the draft, each paragraph's take shown and whether it's ghosted,
   * and the lenses it was made with. A report whose key differs is another draft's, or stale.
   */
  function draftKey(doc, lensIds) {
    if (!doc) return '';
    var parts = [doc.id, (lensIds || []).join(',')];
    (doc.blocks || []).forEach(function (b) {
      parts.push(b.id + (b.ghosted ? '~' : ':') + b.activeVariant + ':' + b.variants[b.activeVariant]);
    });
    return parts.join('\n');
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

  /**
   * The lenses that mark the page for as long as they are ticked (the Abstraction Thermometer's
   * shading, Rhythm's bars): Show me's marks come and go, theirs stay until the lens is unticked,
   * so their cards say so (slice U11c, the owner's decision of 13 December).
   */
  var MARKS_WHILE_TICKED = ['abstract', 'rhythm'];

  function untickNote(lens) {
    return MARKS_WHILE_TICKED.indexOf(lens) === -1 ? '' : 'Untick the lens to clear these marks';
  }

  var WriteOnLabView = {
    LENS_IDS: LENS_IDS,
    untickNote: untickNote,
    scores: scores,
    collect: collect,
    worthALook: worthALook,
    firstWords: firstWords,
    foldPlace: foldPlace,
    foldNext: foldNext,
    foldKept: foldKept,
    ghostedNote: ghostedNote,
    addedAt: addedAt,
    remedyFor: remedyFor,
    lensClass: lensClass,
    legend: legend,
    draftKey: draftKey,
    buttonTitle: buttonTitle,
    withAlternative: withAlternative
  };

  root.WriteOnLabView = WriteOnLabView;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnLabView;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
