/*
 * Write_On Style Guides & Editorial Craft Engine
 * Pure, zero-dependency linguistic analyzers:
 * - Phonetic a/an sync & sentence-start case adaptation
 * - The Lab Guide (6 inline lenses)
 * - 7 Style Guides (Orwell, The Economist, Strunk & White, Zinsser, Tufte, Plain English, Hemingway)
 * - Optional BYOK AI Style Review (privacy-preserving: excludes ghosts & overflow)
 * - Craft Analyzers: Cadence & Breath Map, Spoken-Ear Script, Semantic Echo Radar,
 *   Abstraction Thermometer, and Target-Length Budget Trimmer.
 */
(function (root) {
  'use strict';

  var ID_SEQ = 0;
  function nextId(prefix) {
    ID_SEQ += 1;
    return (prefix || 'sg') + '_' + Date.now().toString(36) + '_' + ID_SEQ.toString(36);
  }

  function stripMarkdownSimple(text) {
    return String(text == null ? '' : text)
      .replace(/\{\+\+[^}]+\+\+\}/g, '')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*\*([^*]+)\*\*\*/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/(^|[^\w])__([^_]+)__(?!\w)/g, '$1$2')
      .replace(/(^|[^\w])_([^_]+)_(?!\w)/g, '$1$2');
  }

  function countWordsSimple(text) {
    var clean = stripMarkdownSimple(text).trim();
    if (!clean) return 0;
    var matches = clean.match(/[A-Za-z0-9\u00C0-\u024F']+(?:[-_][A-Za-z0-9\u00C0-\u024F']+)*/g);
    return matches ? matches.length : 0;
  }

  function splitSentencesSimple(text) {
    var clean = stripMarkdownSimple(text).trim();
    if (!clean) return [];
    var parts = clean.split(/(?<=[.!?])\s+(?=[A-Z0-9"'\u201C\u2018(])/);
    return parts
      .map(function (s) {
        return s.trim();
      })
      .filter(Boolean);
  }

  /* --------------------------------------------------------------------------
   * Quoted words: a quotation is the point, not the writer's own wording, so no check flags
   * words inside one (writing help, item 1). Curly and straight double quotes, and curly single
   * quotes whose closing mark isn't an apostrophe.
   * ------------------------------------------------------------------------*/

  var QUOTE_RES = [
    /\u201C[^\u201C\u201D]*\u201D/g,
    /"[^"]*"/g,
    /(^|[^A-Za-z])(\u2018(?:[^\u2018\u2019]|\u2019(?=[A-Za-z]))*\u2019)(?![A-Za-z])/g
  ];

  /** The [start, end) of every quotation in text, in order. */
  function quotedRanges(text) {
    var str = String(text == null ? '' : text);
    var ranges = [];
    QUOTE_RES.forEach(function (re) {
      re.lastIndex = 0;
      var m;
      while ((m = re.exec(str)) !== null) {
        var quote = m[2] || m[0];
        var start = m.index + m[0].length - quote.length;
        ranges.push([start, start + quote.length]);
      }
    });
    return ranges.sort(function (a, b) { return a[0] - b[0]; });
  }

  /** Whether [start, end) lies wholly inside one of the quotations. */
  function isInside(ranges, start, end) {
    return ranges.some(function (r) { return start >= r[0] && end <= r[1]; });
  }

  /** Where phrase first appears in text, whatever its case, outside a quotation; -1 if nowhere. */
  function unquotedIndexOf(text, phrase) {
    var re = new RegExp(String(phrase).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    var hits = unquotedMatches(re, String(text));
    return hits.length ? hits[0].index : -1;
  }

  /** The text with every quotation blanked to spaces, so it keeps its length. */
  function withoutQuotes(text) {
    var str = String(text == null ? '' : text);
    quotedRanges(str).forEach(function (r) {
      str = str.slice(0, r[0]) + new Array(r[1] - r[0] + 1).join(' ') + str.slice(r[1]);
    });
    return str;
  }

  /** Each match of a global re in text that isn't inside a quotation: { text, index, groups }. */
  function unquotedMatches(re, text) {
    var ranges = quotedRanges(text);
    var out = [];
    var m;
    re.lastIndex = 0;
    while ((m = re.exec(text)) !== null) {
      if (!isInside(ranges, m.index, m.index + m[0].length)) out.push({ text: m[0], index: m.index, groups: m });
    }
    return out;
  }

  /* --------------------------------------------------------------------------
   * Phonetic Indefinite Article Engine (a <-> an) & Case Adaptation
   * ------------------------------------------------------------------------*/

  function needsIndefiniteAn(phrase) {
    var clean = stripMarkdownSimple(String(phrase == null ? '' : phrase)).trim();
    clean = clean.replace(/^[^A-Za-z0-9]+/, '');
    if (!clean) return false;
    var m = clean.match(/^([A-Za-z0-9]+)/);
    if (!m) return false;
    var w = m[1];

    // Consonant-letter acronyms pronounced starting with a vowel sound (e.g. MBA, MRI, HTML, SQL, NFL, LP)
    if (/^[FHLMNRSX][A-Z0-9]+$/.test(w)) {
      return true;
    }

    var low = w.toLowerCase();

    // Numbers pronounced with an initial vowel sound (8, 11, 18, 80, 800...) vs consonant (1, 10...)
    if (/^(?:8\d*|11|18)$/.test(low)) return true;
    if (/^\d+$/.test(low)) return false;

    // Silent-h words taking "an"
    if (/^(?:honest|honor|honour|hour|heir|herb(?:al)?)/.test(low)) {
      return true;
    }

    // Consonant "y" / "w" glide openings taking "a" despite vowel spelling (user, unique, university, European, one, once)
    if (
      /^(?:uni(?:t(?:ed|y|s)?|on|form|que|vers|lat|corn|sex|fy)|unanim|use|user|usage|useful|useless|usual|util|utensil|ubiquit|ukulele|uranium|utopi|eu[a-z]+|one(?:-|$)|once(?:-|$))/.test(
        low
      )
    ) {
      return false;
    }

    return /^[aeiou]/.test(low);
  }

  function getArticleReplacement(origArticle, targetPhrase) {
    var isCap = origArticle && origArticle[0] === 'A';
    var wantAn = needsIndefiniteAn(targetPhrase);
    if (wantAn) return isCap ? 'An' : 'an';
    return isCap ? 'A' : 'a';
  }

  function syncArticlesInTokens(tokens, targetAltIndex) {
    if (!Array.isArray(tokens)) return { tokens: tokens || [], changed: false };
    var out = tokens.map(function (t) {
      return Object.assign({}, t, t.options ? { options: t.options.slice() } : {});
    });
    var changed = false;

    for (var i = 1; i < out.length; i += 1) {
      if (typeof targetAltIndex === 'number' && i !== targetAltIndex) continue;
      var tok = out[i];
      var prev = out[i - 1];
      if (!tok || tok.kind !== 'alt' || !prev || prev.kind !== 'text') continue;
      var activeOpt = tok.options[Math.max(0, Math.min(tok.active || 0, tok.options.length - 1))] || '';
      var artMatch = prev.value.match(/(^|[\s"'\u201C\u2018([\u2014\u2013-])(a|an|A|An)(\s+)$/);
      if (!artMatch) continue;
      var origArt = artMatch[2];
      var nextArt = getArticleReplacement(origArt, activeOpt);
      if (nextArt !== origArt) {
        var tailLen = artMatch[0].length;
        prev.value = prev.value.slice(0, prev.value.length - tailLen) + artMatch[1] + nextArt + artMatch[3];
        changed = true;
      }
    }

    return { tokens: out, changed: changed };
  }

  function isSentenceStartContext(tokens, tokenIndex) {
    var before = '';
    for (var i = tokenIndex - 1; i >= 0; i -= 1) {
      var t = tokens[i];
      if (t.kind === 'ghost') continue;
      var part = t.kind === 'text' ? t.value : t.options[t.active || 0] || '';
      if (part) {
        before = part + before;
        if (before.trim().length > 0) break;
      }
    }
    var trimmedBefore = before.replace(/[\s"'\u201C\u2018([]+$/, '');
    if (!trimmedBefore) return true;
    return /[.!?]$/.test(trimmedBefore);
  }

  function adaptOptionCaseForContext(tokens, altIndex, optionText) {
    var opt = String(optionText == null ? '' : optionText);
    var tok = tokens && tokens[altIndex];
    if (!tok || tok.kind !== 'alt' || !opt) return opt;
    if (isSentenceStartContext(tokens, altIndex)) {
      if (/^[a-z]/.test(opt) && tok.options[0] && /^[A-Z]/.test(stripMarkdownSimple(tok.options[0]))) {
        return opt.charAt(0).toUpperCase() + opt.slice(1);
      }
    }
    return opt;
  }

  /* --------------------------------------------------------------------------
   * The Lab Guide (6 Inline Lenses matching Jason's video)
   * ------------------------------------------------------------------------*/

  var LAB_GUIDE_LENSES = [
    { id: 'grammar', label: 'Check grammar and typos' },
    { id: 'weak', label: 'Mark the weakest sentences' },
    { id: 'long', label: 'Mark sentences that run long' },
    { id: 'convoluted', label: 'Mark convoluted sentences' },
    { id: 'tone', label: "Mark words that don't fit the tone" },
    { id: 'filler', label: 'Mark hedges and filler' }
  ];

  var PASSIVE_VERBS_RE = /\b(am|is|are|was|were|be|been|being)\s+([a-z]+ed|written|made|built|done|seen|known|given|taken|shown|found|held|kept|left|meant|put|read|run|said|sent|set|spoken|spent|thought|told|understood|won|chosen|driven|eaten|fallen|forgotten|forgiven|frozen|gotten|hidden|ridden|risen|shaken|stolen|sworn|thrown|woken|worn)\b/gi;

  var JARGON_TONE_WORDS = [
    { word: 'utilization', alt: 'use' },
    { word: 'operationalize', alt: 'run' },
    { word: 'synergy', alt: 'fit' },
    { word: 'synergistic', alt: 'joint' },
    { word: 'aforementioned', alt: 'earlier' },
    { word: 'heretofore', alt: 'until now' },
    { word: 'paradigmatic', alt: 'classic' },
    { word: 'stakeholders', alt: 'readers' },
    { word: 'deliverables', alt: 'results' },
    { word: 'actionable', alt: 'practical' },
    { word: 'incentivize', alt: 'encourage' },
    { word: 'facilitate', alt: 'help' },
    { word: 'ameliorate', alt: 'improve' }
  ];

  var LAB_FILLER_LIST = [
    'it is important to note that',
    'at the end of the day',
    'for all intents and purposes',
    'in order to',
    'needless to say',
    'as a matter of fact',
    'to be honest',
    'in my opinion',
    'kind of',
    'sort of',
    'really',
    'very',
    'actually',
    'basically',
    'literally',
    'simply',
    'quite',
    'somewhat',
    'perhaps',
    'arguably',
    'essentially',
    'virtually'
  ];

  function getDocActiveBlocks(doc, Core) {
    if (!doc || !Array.isArray(doc.blocks)) return [];
    var out = [];
    for (var i = 0; i < doc.blocks.length; i += 1) {
      var b = doc.blocks[i];
      if (!b || b.ghosted || b.type === 'hr') continue;
      var raw = b.variants[Math.max(0, Math.min(b.activeVariant || 0, b.variants.length - 1))] || '';
      var clean = Core && typeof Core.resolveInlineClean === 'function' ? Core.resolveInlineClean(raw) : stripMarkdownSimple(raw);
      out.push({ id: b.id, type: b.type, text: clean, plain: stripMarkdownSimple(clean) });
    }
    return out;
  }

  function avgWordLenOfDoc(activeBlocks) {
    var totalChars = 0;
    var totalWords = 0;
    for (var i = 0; i < activeBlocks.length; i += 1) {
      var words = activeBlocks[i].plain.match(/[A-Za-z]{2,}/g) || [];
      for (var w = 0; w < words.length; w += 1) {
        totalChars += words[w].length;
        totalWords += 1;
      }
    }
    return totalWords ? totalChars / totalWords : 5;
  }

  function analyzeLabGuideLenses(doc, enabledLenses, Core) {
    var active = {};
    (enabledLenses || []).forEach(function (id) {
      active[id] = true;
    });
    var blocks = getDocActiveBlocks(doc, Core);
    var docAvgLen = avgWordLenOfDoc(blocks);
    var findings = [];
    var countsByLens = { grammar: 0, weak: 0, long: 0, convoluted: 0, tone: 0, filler: 0 };

    blocks.forEach(function (b) {
      var plain = b.plain;
      var sents = splitSentencesSimple(plain);

      if (active.grammar) {
        unquotedMatches(/\b([A-Za-z']+)\s+\1\b/gi, plain).forEach(function (hit) {
          var dm = hit.groups;
          countsByLens.grammar += 1;
          findings.push({
            id: nextId('lg'),
            lensId: 'grammar',
            blockId: b.id,
            phrase: dm[0],
            replacement: dm[1],
            severity: 'warn',
            message: 'Repeated word "' + dm[0] + '".'
          });
        });
        var artRe = /\b(a|an|A|An)\s+([A-Za-z0-9][A-Za-z0-9'-]*)/g;
        var am;
        while ((am = artRe.exec(plain)) !== null) {
          if (am[1] === 'A' && am[2].length === 1) continue;
          var want = getArticleReplacement(am[1], am[2]);
          if (want !== am[1]) {
            countsByLens.grammar += 1;
            findings.push({
              id: nextId('lg'),
              lensId: 'grammar',
              blockId: b.id,
              phrase: am[0],
              replacement: want + ' ' + am[2],
              severity: 'warn',
              message: 'Article check: prefer "' + want + ' ' + am[2] + '".'
            });
          }
        }
        var spPunctRe = /[A-Za-z0-9]\s+([,.;!?])(?=\s|$)/g;
        var pm;
        while ((pm = spPunctRe.exec(plain)) !== null) {
          countsByLens.grammar += 1;
          findings.push({
            id: nextId('lg'),
            lensId: 'grammar',
            blockId: b.id,
            phrase: pm[0],
            replacement: pm[0].charAt(0) + pm[1],
            severity: 'info',
            message: 'Stray space before "' + pm[1] + '".'
          });
        }
      }

      if (active.weak) {
        sents.forEach(function (sent) {
          PASSIVE_VERBS_RE.lastIndex = 0;
          var hasPassive = PASSIVE_VERBS_RE.test(sent);
          var hasExpletive = /^(?:There\s+(?:is|are|was|were)|It\s+(?:is|was)\s+(?:important|clear|obvious|worth|true))\b/i.test(sent);
          if (hasPassive || hasExpletive) {
            countsByLens.weak += 1;
            findings.push({
              id: nextId('lg'),
              lensId: 'weak',
              blockId: b.id,
              phrase: sent,
              replacement: '',
              severity: 'info',
              message: hasExpletive
                ? 'Weak expletive opener ("There is / It is") — lead with the real actor.'
                : 'Weak passive sentence — test rewriting around an active subject.'
            });
          }
        });
      }

      if (active.long) {
        sents.forEach(function (sent) {
          var wc = countWordsSimple(sent);
          if (wc >= 25) {
            countsByLens.long += 1;
            findings.push({
              id: nextId('lg'),
              lensId: 'long',
              blockId: b.id,
              phrase: sent,
              replacement: '',
              severity: wc >= 35 ? 'high' : 'warn',
              message: 'Long sentence (' + wc + ' words) — test splitting into two breaths.'
            });
          }
        });
      }

      if (active.convoluted) {
        sents.forEach(function (sent) {
          var wc = countWordsSimple(sent);
          var breaks = (sent.match(/[,;:]|\([^)]+\)|--|\u2014/g) || []).length;
          var subord = (sent.match(/\b(?:which|although|whereas|because|however|nevertheless|furthermore|moreover)\b/gi) || []).length;
          if (wc >= 18 && (breaks >= 3 || (subord >= 2 && docAvgLen >= 4.4))) {
            countsByLens.convoluted += 1;
            findings.push({
              id: nextId('lg'),
              lensId: 'convoluted',
              blockId: b.id,
              phrase: sent,
              replacement: '',
              severity: 'warn',
              message: 'Convoluted clause chain (' + breaks + ' pauses / nested clauses) — untangle the core claim.'
            });
          }
        });
      }

      if (active.tone) {
        JARGON_TONE_WORDS.forEach(function (entry) {
          unquotedMatches(new RegExp('\\b' + entry.word + '\\b', 'gi'), plain).forEach(function (hit) {
            var tm = hit.groups;
            if (docAvgLen < 6.0) {
              countsByLens.tone += 1;
              findings.push({
                id: nextId('lg'),
                lensId: 'tone',
                blockId: b.id,
                phrase: tm[0],
                replacement: entry.alt,
                severity: 'info',
                message: 'Over-formal word "' + tm[0] + '" breaks plain voice — try "' + entry.alt + '".'
              });
            }
          });
        });
      }

      if (active.filler) {
        LAB_FILLER_LIST.forEach(function (fp) {
          var esc = fp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
          unquotedMatches(new RegExp('\\b' + esc + '\\b', 'gi'), plain).forEach(function (hit) {
            var fm = hit.groups;
            countsByLens.filler += 1;
            findings.push({
              id: nextId('lg'),
              lensId: 'filler',
              blockId: b.id,
              phrase: fm[0],
              replacement: '',
              severity: 'info',
              message: 'Hedge / filler "' + fm[0] + '" — test ghosting it out.'
            });
          });
        });
      }
    });

    return { findings: findings, countsByLens: countsByLens };
  }

  /* --------------------------------------------------------------------------
   * The Editorial Desk: 7 Style Guide Lenses (Offline Rules + Metrics)
   * ------------------------------------------------------------------------*/

  var STYLE_GUIDES = [
    {
      id: 'orwell',
      name: 'George Orwell',
      shortName: 'Orwell: 6 Rules',
      subtitle: 'Politics & the English Language (1946)',
      colorToken: 'red',
      rules: [
        { re: /\bat the end of the day\b/gi, rule: 'Rule 1 · Dying Metaphor', replacement: '', msg: 'Tired metaphor ("at the end of the day") — cut outright or state plainly.' },
        { re: /\b(?:toe the line|ring the changes|Achilles'? heel|acid test|leave no stone unturned|for all intents and purposes)\b/gi, rule: 'Rule 1 · Dying Metaphor', replacement: '', msg: 'Stale metaphor — replace with a fresh image or drop.' },
        { re: /\bexhibit a tendency to\b/gi, rule: 'Rule 2 · Verbal False Limb', replacement: 'tend to', msg: 'Verbal false limb — prefer one live verb ("tend to").' },
        { re: /\brender inoperative\b/gi, rule: 'Rule 2 · Verbal False Limb', replacement: 'break', msg: 'Verbal false limb — use plain short verb ("break" / "stop").' },
        { re: /\bplay a leading (?:role|part) in\b/gi, rule: 'Rule 2 · Verbal False Limb', replacement: 'lead', msg: 'Pad phrase — use "lead".' },
        { re: /\bhave the effect of\b/gi, rule: 'Rule 2 · Verbal False Limb', replacement: 'cause', msg: 'Pad phrase — use "cause".' },
        { re: /\butili[sz]e\b/gi, rule: 'Rule 3 · Pretentious Diction', replacement: 'use', msg: 'Latinate fluff ("utilize") — prefer Anglo-Saxon "use".' },
        { re: /\bcommence\b/gi, rule: 'Rule 3 · Pretentious Diction', replacement: 'begin', msg: 'Prefer short everyday "begin" or "start".' },
        { re: /\bterminate\b/gi, rule: 'Rule 3 · Pretentious Diction', replacement: 'end', msg: 'Prefer "end" or "stop".' },
        { re: /\bameliorate\b/gi, rule: 'Rule 3 · Pretentious Diction', replacement: 'improve', msg: 'Prefer "improve" or "ease".' },
        { re: /\bendeavou?r\b/gi, rule: 'Rule 3 · Pretentious Diction', replacement: 'try', msg: 'Prefer "try".' },
        { re: /\bsufficient\b/gi, rule: 'Rule 3 · Pretentious Diction', replacement: 'enough', msg: 'Prefer "enough".' },
        { re: /\bnot uncommon\b/gi, rule: 'Rule 4 · Not-Un Cure', replacement: 'common', msg: 'Cured double negative: replace "not uncommon" with "common".' },
        { re: /\bnot unlikely\b/gi, rule: 'Rule 4 · Not-Un Cure', replacement: 'likely', msg: 'Replace "not unlikely" with "likely".' }
      ]
    },
    {
      id: 'economist',
      name: 'The Economist',
      shortName: 'The Economist',
      subtitle: 'Plain words, precision, zero corporate fog',
      colorToken: 'navy',
      rules: [
        { re: /\bgoing forward\b,?\s*/gi, rule: 'Buzzword', replacement: 'next', msg: 'Avoid corporate "going forward" — name a real time or say "next".' },
        { re: /\bkey stakeholders\b/gi, rule: 'Abstract Jargon', replacement: 'readers', msg: '"Key stakeholders" hides who is involved — name them (e.g. readers, users).' },
        { re: /\bstakeholders\b/gi, rule: 'Abstract Jargon', replacement: 'people involved', msg: 'Replace bloodless "stakeholders" with concrete actors.' },
        { re: /\bleverage\b/gi, rule: 'Verbal Fashion', replacement: 'use', msg: '"Leverage" is overused business jargon — say "use".' },
        { re: /\bimpactful\b/gi, rule: 'Fluffy Adjective', replacement: 'effective', msg: 'Prefer "effective", "forceful", or concrete result.' },
        { re: /\blow-hanging fruit\b/gi, rule: 'Cliché', replacement: 'easy wins', msg: 'Replace management cliché with "easy wins".' },
        { re: /\bmove the needle\b/gi, rule: 'Cliché', replacement: 'make a difference', msg: 'Say what actually changes instead of "move the needle".' },
        { re: /\bsynergy\b/gi, rule: 'Corporate Blur', replacement: 'teamwork', msg: 'Prefer plain "fit", "overlap", or "teamwork".' },
        { re: /\b(?:significantly|dramatically|tremendously|vastly)\b/gi, rule: 'Vague Intensifier', replacement: '', msg: 'Give the actual comparison or figure instead of a vague intensifier.' }
      ]
    },
    {
      id: 'strunk',
      name: 'Strunk & White',
      shortName: 'Strunk & White',
      subtitle: 'Omit needless words & state positively',
      colorToken: 'sage',
      rules: [
        { re: /\bdue to the fact that\b/gi, rule: 'Rule 17 · Omit Needless Words', replacement: 'because', msg: 'Five words doing one word’s work — replace with "because".' },
        { re: /\bthe question as to whether\b/gi, rule: 'Rule 17 · Omit Needless Words', replacement: 'whether', msg: 'Cut to "whether".' },
        { re: /\bin spite of the fact that\b/gi, rule: 'Rule 17 · Omit Needless Words', replacement: 'although', msg: 'Tighten to "although" or "though".' },
        { re: /\bthere is no doubt but that\b/gi, rule: 'Rule 17 · Omit Needless Words', replacement: 'doubtless', msg: 'Tighten to "doubtless" or "no doubt".' },
        { re: /\bthe reason why is that\b/gi, rule: 'Rule 17 · Omit Needless Words', replacement: 'because', msg: 'Tighten to "because".' },
        { re: /\bin the event that\b/gi, rule: 'Rule 17 · Omit Needless Words', replacement: 'if', msg: 'Tighten to "if".' },
        { re: /\bfor the purpose of\b/gi, rule: 'Rule 17 · Omit Needless Words', replacement: 'for', msg: 'Tighten to "for" or "to".' },
        { re: /\bdid not remember\b/gi, rule: 'Rule 15 · Positive Form', replacement: 'forgot', msg: 'Put statement in positive form: "forgot".' },
        { re: /\bdid not pay any attention to\b/gi, rule: 'Rule 15 · Positive Form', replacement: 'ignored', msg: 'Put statement in positive form: "ignored".' },
        { re: /\bnot honest\b/gi, rule: 'Rule 15 · Positive Form', replacement: 'dishonest', msg: 'State what is, not what is not: "dishonest".' },
        { re: /\bnot important\b/gi, rule: 'Rule 15 · Positive Form', replacement: 'trifling', msg: 'Prefer a positive adjective ("minor" / "trifling").' }
      ]
    },
    {
      id: 'zinsser',
      name: 'William Zinsser',
      shortName: 'William Zinsser',
      subtitle: 'On Writing Well — strip clutter & wake dead verbs',
      colorToken: 'ochre',
      rules: [
        { re: /\bfuture plans\b/gi, rule: 'Clutter · Redundant Doublet', replacement: 'plans', msg: 'All plans are future — cut to "plans".' },
        { re: /\bpast history\b/gi, rule: 'Clutter · Redundant Doublet', replacement: 'history', msg: 'Redundant adjective — cut to "history".' },
        { re: /\bend result\b/gi, rule: 'Clutter · Redundant Doublet', replacement: 'result', msg: 'Cut to "result".' },
        { re: /\bpersonal opinion\b/gi, rule: 'Clutter · Redundant Doublet', replacement: 'opinion', msg: 'Cut to "opinion".' },
        { re: /\bcompletely eliminate\b/gi, rule: 'Clutter · Redundant Doublet', replacement: 'cut', msg: 'To eliminate is already complete — try "cut" or "drop".' },
        { re: /\bmake a decision\b/gi, rule: 'Dead Nominalization', replacement: 'decide', msg: 'Smothered verb — awaken it to "decide".' },
        { re: /\bcome to a conclusion\b/gi, rule: 'Dead Nominalization', replacement: 'conclude', msg: 'Smothered verb — tighten to "conclude".' },
        { re: /\bgive consideration to\b/gi, rule: 'Dead Nominalization', replacement: 'consider', msg: 'Smothered verb — tighten to "consider".' },
        { re: /\breach an agreement\b/gi, rule: 'Dead Nominalization', replacement: 'agree', msg: 'Tighten to "agree".' },
        { re: /\b(?:It goes without saying that|I would like to emphasize that|Let me begin by saying)\b\s*/gi, rule: 'Throat-Clearing', replacement: '', msg: 'Skip the warm-up throat clearing and start on your point.' }
      ]
    },
    {
      id: 'tufte',
      name: 'Edward Tufte',
      shortName: 'Tufte / Clarity',
      subtitle: 'Show evidence over weasel claims & acronym density',
      colorToken: 'red',
      rules: [
        { re: /\b(?:many experts say|studies show|most people agree|research suggests)\b/gi, rule: 'Weasel Evidence', replacement: '', kind: 'question', msg: 'Cite who, when, and how many rather than vague authority.' },
        { re: /\bvast majority\b/gi, rule: 'Weasel Quantifier', replacement: 'most', msg: 'Either give the percentage/share or say plain "most".' },
        { re: /\bexponentially\b/gi, rule: 'Loose Quantity', replacement: 'rapidly', msg: 'Reserve "exponentially" for true power curves; try "rapidly".' },
        { re: /\bcountless times\b/gi, rule: 'Loose Quantity', replacement: 'often', msg: 'Say "often" or count a concrete case.' }
      ]
    },
    {
      id: 'plain',
      name: 'Plain English',
      shortName: 'Plain English',
      subtitle: 'Crystal Mark — direct words for everyday readers',
      colorToken: 'navy',
      rules: [
        { re: /\bpursuant to\b/gi, rule: 'Bureaucratic', replacement: 'under', msg: 'Replace "pursuant to" with "under".' },
        { re: /\bprior to\b/gi, rule: 'Bureaucratic', replacement: 'before', msg: 'Replace "prior to" with "before".' },
        { re: /\bsubsequent to\b/gi, rule: 'Bureaucratic', replacement: 'after', msg: 'Replace "subsequent to" with "after".' },
        { re: /\bin accordance with\b/gi, rule: 'Bureaucratic', replacement: 'under', msg: 'Replace "in accordance with" with "under" or "by".' },
        { re: /\bwith a view to\b/gi, rule: 'Bureaucratic', replacement: 'to', msg: 'Replace "with a view to" with "to".' },
        { re: /\bassist\b/gi, rule: 'Formal', replacement: 'help', msg: 'Say "help".' },
        { re: /\bpurchase\b/gi, rule: 'Formal', replacement: 'buy', msg: 'Say "buy".' },
        { re: /\binform\b/gi, rule: 'Formal', replacement: 'tell', msg: 'Say "tell".' }
      ]
    },
    {
      id: 'hemingway',
      name: 'Ernest Hemingway',
      shortName: 'Hemingway',
      subtitle: 'The Iceberg Lens — live verbs & unadorned nouns',
      colorToken: 'sage',
      rules: [
        { re: /\bwalked quickly\b/gi, rule: 'Weak Verb + Adverb', replacement: 'strode', msg: 'Replace adverb + weak verb with one physical verb ("strode" / "hurried").' },
        { re: /\bwalked slowly\b/gi, rule: 'Weak Verb + Adverb', replacement: 'ambled', msg: 'Use one concrete verb ("ambled" / "strolled").' },
        { re: /\bran quickly\b/gi, rule: 'Weak Verb + Adverb', replacement: 'sprinted', msg: 'Tighten to "sprinted" or "bolted".' },
        { re: /\bsaid loudly\b/gi, rule: 'Weak Verb + Adverb', replacement: 'shouted', msg: 'Tighten to "shouted" or "called out".' },
        { re: /\bsaid softly\b/gi, rule: 'Weak Verb + Adverb', replacement: 'whispered', msg: 'Tighten to "whispered" or "murmured".' },
        { re: /\blooked closely\b/gi, rule: 'Weak Verb + Adverb', replacement: 'peered', msg: 'Tighten to "peered" or "studied".' },
        { re: /\bvery small\b/gi, rule: 'Stacked Qualifier', replacement: 'tiny', msg: 'Cut "very" for a clean adjective ("tiny").' },
        { re: /\bvery big\b/gi, rule: 'Stacked Qualifier', replacement: 'huge', msg: 'Cut "very" for a stronger adjective ("huge" / "vast").' },
        { re: /\bvery tired\b/gi, rule: 'Stacked Qualifier', replacement: 'exhausted', msg: 'Tighten to "exhausted" or "spent".' }
      ]
    }
  ];

  function getStyleGuideById(id) {
    for (var i = 0; i < STYLE_GUIDES.length; i += 1) {
      if (STYLE_GUIDES[i].id === id) return STYLE_GUIDES[i];
    }
    return null;
  }

  function analyzeStyleGuides(doc, activeGuideIds, Core) {
    var guideIds = Array.isArray(activeGuideIds) && activeGuideIds.length ? activeGuideIds : ['orwell', 'economist', 'strunk'];
    var blocks = getDocActiveBlocks(doc, Core);
    var findings = [];
    var passiveCount = 0;
    var buzzOrMetaphorCount = 0;
    var needlessWordsSavable = 0;

    blocks.forEach(function (b) {
      var plain = b.plain;
      var sents = splitSentencesSimple(plain);
      var pMatches = unquotedMatches(PASSIVE_VERBS_RE, plain).map(function (hit) { return hit.text; });
      passiveCount += pMatches.length;

      guideIds.forEach(function (gid) {
        var guide = getStyleGuideById(gid);
        if (!guide) return;

        guide.rules.forEach(function (ruleSpec) {
          unquotedMatches(ruleSpec.re, plain).forEach(function (hit) {
            var matched = hit.text.trim();
            if (!matched) return;
            var rep = ruleSpec.replacement || '';
            if (rep && /^[A-Z]/.test(matched)) {
              rep = rep.charAt(0).toUpperCase() + rep.slice(1);
            }
            var saved = Math.max(0, countWordsSimple(matched) - countWordsSimple(rep));
            if (gid === 'strunk' || gid === 'zinsser' || gid === 'orwell') {
              needlessWordsSavable += Math.max(saved, rep === '' ? countWordsSimple(matched) : 0);
            }
            if (ruleSpec.rule.indexOf('Metaphor') !== -1 || ruleSpec.rule.indexOf('Buzzword') !== -1 || ruleSpec.rule.indexOf('Cliché') !== -1) {
              buzzOrMetaphorCount += 1;
            }
            findings.push({
              id: nextId('sgf'),
              guideId: guide.id,
              guideName: guide.name,
              colorToken: guide.colorToken,
              ruleLabel: ruleSpec.rule,
              kind: ruleSpec.kind || (rep ? 'swap' : 'cut'),
              blockId: b.id,
              phrase: matched,
              suggestion: rep,
              action: rep ? 'alt' : 'ghost',
              wordsSaved: Math.max(saved, rep === '' ? countWordsSimple(matched) : 1),
              message: ruleSpec.msg
            });
          });
        });

        // Additional structural checks per guide
        if (gid === 'orwell' && pMatches.length > 0) {
          pMatches.slice(0, 2).forEach(function (pmStr) {
            findings.push({
              id: nextId('sgf'),
              guideId: guide.id,
              guideName: guide.name,
              colorToken: guide.colorToken,
              ruleLabel: 'Rule 5 · Active Over Passive',
              kind: 'passive',
              blockId: b.id,
              phrase: pmStr,
              suggestion: '',
              action: 'ghost',
              wordsSaved: 1,
              message: 'Passive construction "' + pmStr + '" — prefer active voice where possible.'
            });
          });
        }

        if (gid === 'economist') {
          sents.forEach(function (sent) {
            var nom = sent.match(/\b[a-z]{5,}(?:tion|ment|ity|ism|ance|ence)s?\b/gi) || [];
            if (nom.length >= 3) {
              findings.push({
                id: nextId('sgf'),
                guideId: guide.id,
                guideName: guide.name,
                colorToken: guide.colorToken,
                ruleLabel: 'Abstract Cluster',
                kind: 'sentence',
                blockId: b.id,
                phrase: sent,
                suggestion: '',
                action: 'ghost',
                wordsSaved: 2,
                message: 'Dense cluster of ' + nom.length + ' abstract nouns (' + nom.slice(0, 3).join(', ') + ') — replace at least one with an active verb.'
              });
            }
          });
        }

        if (gid === 'tufte') {
          sents.forEach(function (sent) {
            var ac = sent.match(/\b[A-Z]{3,6}\b/g) || [];
            if (ac.length >= 2) {
              findings.push({
                id: nextId('sgf'),
                guideId: guide.id,
                guideName: guide.name,
                colorToken: guide.colorToken,
                ruleLabel: 'Acronym Crowd',
                kind: 'question',
                blockId: b.id,
                phrase: ac.join(' / '),
                suggestion: '',
                action: 'ghost',
                wordsSaved: 0,
                message: 'Sentence packs multiple acronyms (' + ac.join(', ') + ') — spell out or simplify for clean scanning.'
              });
            }
          });
        }

        if (gid === 'plain') {
          sents.forEach(function (sent) {
            var wc = countWordsSimple(sent);
            if (wc > 25) {
              findings.push({
                id: nextId('sgf'),
                guideId: guide.id,
                guideName: guide.name,
                colorToken: guide.colorToken,
                ruleLabel: 'Sentence Length > 25w',
                kind: 'longSentence',
                blockId: b.id,
                phrase: sent,
                suggestion: '',
                action: 'ghost',
                wordsSaved: 0,
                message: 'Plain English prefers <= 25 words per sentence (this one is ' + wc + 'w).'
              });
            }
          });
        }

        if (gid === 'hemingway') {
          sents.forEach(function (sent) {
            var commas = (sent.match(/,/g) || []).length;
            if (commas >= 3 && countWordsSimple(sent) >= 24) {
              findings.push({
                id: nextId('sgf'),
                guideId: guide.id,
                guideName: guide.name,
                colorToken: guide.colorToken,
                ruleLabel: 'Clause Chain',
                kind: 'sentence',
                blockId: b.id,
                phrase: sent,
                suggestion: '',
                action: 'ghost',
                wordsSaved: 0,
                message: 'Long clause chain — split cleanly so each beat hits on its own.'
              });
            }
          });
        }
      });
    });

    // Deduplicate identical (guideId + blockId + phrase) hits
    var seenKeys = {};
    var uniqueFindings = [];
    for (var f = 0; f < findings.length; f += 1) {
      var k = findings[f].guideId + '::' + findings[f].blockId + '::' + findings[f].phrase.toLowerCase();
      if (seenKeys[k]) continue;
      seenKeys[k] = true;
      uniqueFindings.push(findings[f]);
    }

    // Plain counts: the percentages that stood here were formulas, not measures (writing help, item 1).
    return {
      activeGuideIds: guideIds,
      findings: uniqueFindings,
      scorecard: {
        flags: uniqueFindings.length,
        passive: passiveCount,
        wordsToCut: needlessWordsSavable,
        buzzOrMetaphorCount: buzzOrMetaphorCount,
        totalFlags: uniqueFindings.length
      }
    };
  }

  async function requestAiStyleReview(params, transportFn, coreHelpers) {
    var p = params || {};
    var guideIds = Array.isArray(p.guideIds) && p.guideIds.length ? p.guideIds : ['orwell', 'economist', 'strunk'];
    var activeDoc = { blocks: Array.isArray(p.blocks) ? p.blocks : [], overflow: [] };
    var cleanBlocks =
      coreHelpers && typeof coreHelpers.resolveCleanBlocks === 'function'
        ? coreHelpers.resolveCleanBlocks(activeDoc)
        : getDocActiveBlocks(activeDoc, null);

    if (!p.provider || p.provider === 'none' || (!p.apiKey && p.provider !== 'ollama') || !coreHelpers || typeof coreHelpers.executeProviderCall !== 'function') {
      return Object.assign(analyzeStyleGuides(activeDoc, guideIds, coreHelpers), { source: 'offline' });
    }

    var guideNames = guideIds
      .map(function (id) {
        var g = getStyleGuideById(id);
        return g ? g.name + ' (' + g.subtitle + ')' : id;
      })
      .join('; ');

    var systemPrompt =
      'You are an editorial copy desk for Write_On enforcing these selected style guides: ' +
      guideNames +
      '. Inspect ONLY the active prose below. Return ONLY a JSON array of up to 8 findings: ' +
      '[{"guideId":"orwell|economist|strunk|zinsser|tufte|plain|hemingway","blockId":"...","ruleLabel":"short rule","phrase":"exact substring","suggestion":"concise alternative or empty string","message":"brief rationale"}].';

    var numbered = cleanBlocks
      .filter(function (b) {
        return b.type !== 'hr' && b.text && b.text.trim();
      })
      .map(function (b) {
        return '[' + b.id + '] ' + b.text;
      })
      .join('\n\n');

    var execRes = await coreHelpers.executeProviderCall(p, systemPrompt, 'Active prose:\n\n' + numbered, transportFn);
    var parsedItems =
      coreHelpers.parseJsonArrayFromLlm ? coreHelpers.parseJsonArrayFromLlm(execRes.contentText) : [];

    var findings = [];
    for (var i = 0; i < parsedItems.length; i += 1) {
      var item = parsedItems[i];
      if (!item || typeof item !== 'object' || !item.phrase || !item.blockId) continue;
      var g = getStyleGuideById(item.guideId) || getStyleGuideById(guideIds[0]) || STYLE_GUIDES[0];
      var sug = item.suggestion ? String(item.suggestion).trim() : '';
      findings.push({
        id: nextId('sgai'),
        guideId: g.id,
        guideName: g.name,
        colorToken: g.colorToken,
        ruleLabel: item.ruleLabel ? String(item.ruleLabel) : 'AI Desk',
        kind: sug ? 'swap' : 'question',
        blockId: String(item.blockId),
        phrase: String(item.phrase),
        suggestion: sug,
        action: sug ? 'alt' : 'ghost',
        wordsSaved: Math.max(0, countWordsSimple(item.phrase) - countWordsSimple(sug)),
        message: item.message ? String(item.message) : 'Style suggestion from ' + g.name
      });
    }

    var offlineBase = analyzeStyleGuides(activeDoc, guideIds, coreHelpers);
    return {
      activeGuideIds: guideIds,
      findings: findings.length > 0 ? findings : offlineBase.findings,
      scorecard: offlineBase.scorecard,
      source: p.provider,
      model: execRes.usedModel
    };
  }

  /* --------------------------------------------------------------------------
   * Original Craft Analyzers: O1 Cadence, O3 Ear Script, O6 Echo Radar,
   * O7 Abstraction Thermometer, O9 Budget Trimmer
   * ------------------------------------------------------------------------*/

  function analyzeCadence(doc, Core) {
    var blocks = getDocActiveBlocks(doc, Core);
    var rows = [];
    var monotonousBlocks = 0;

    blocks.forEach(function (b) {
      var sents = splitSentencesSimple(b.plain);
      var sentMeta = sents.map(function (s) {
        var wc = countWordsSimple(s);
        var bucket = wc <= 9 ? 'short' : wc <= 21 ? 'medium' : 'long';
        return { text: s, words: wc, bucket: bucket };
      });

      var isMono = false;
      var monoRange = null;
      if (sentMeta.length >= 3) {
        for (var i = 0; i <= sentMeta.length - 3; i += 1) {
          var w0 = sentMeta[i].words;
          var w1 = sentMeta[i + 1].words;
          var w2 = sentMeta[i + 2].words;
          var lo = Math.min(w0, w1, w2);
          var hi = Math.max(w0, w1, w2);
          if (hi - lo <= 3 && lo >= 7) {
            isMono = true;
            monoRange = [i, i + 2];
            break;
          }
        }
      }
      if (isMono) monotonousBlocks += 1;

      rows.push({
        blockId: b.id,
        sentences: sentMeta,
        isMonotonous: isMono,
        monoRange: monoRange
      });
    });

    return { blocks: rows, monotonousBlocks: monotonousBlocks };
  }

  function buildEarScript(doc, Core) {
    var blocks = getDocActiveBlocks(doc, Core);
    var cues = [];
    blocks.forEach(function (b) {
      var sents = splitSentencesSimple(b.plain);
      if (sents.length === 0 && b.plain.trim()) {
        cues.push({
          id: nextId('ear'),
          blockId: b.id,
          sentenceIndex: 0,
          text: b.plain.trim(),
          wordCount: countWordsSimple(b.plain)
        });
      } else {
        sents.forEach(function (s, idx) {
          cues.push({
            id: nextId('ear'),
            blockId: b.id,
            sentenceIndex: idx,
            text: s,
            wordCount: countWordsSimple(s)
          });
        });
      }
    });
    return cues;
  }

  var ECHO_STOPWORDS = {
    that: 1, this: 1, with: 1, from: 1, into: 1, they: 1, them: 1, their: 1, there: 1,
    what: 1, when: 1, where: 1, which: 1, while: 1, were: 1, been: 1, have: 1, has: 1,
    had: 1, will: 1, would: 1, could: 1, should: 1, about: 1, more: 1, some: 1, such: 1,
    only: 1, than: 1, then: 1, also: 1, your: 1, you: 1, make: 1, makes: 1, just: 1,
    very: 1, much: 1, most: 1, over: 1, here: 1, each: 1, every: 1, because: 1, between: 1,
    things: 1, thing: 1, even: 1, like: 1, right: 1, good: 1, want: 1, need: 1, know: 1,
    don: 1, doesn: 1, isn: 1, aren: 1, aren_t: 1, can: 1,
    // Function words the list above missed (issue #21, slice DR11): no echo worth a change.
    without: 1, within: 1, through: 1, throughout: 1, across: 1, around: 1, against: 1, among: 1,
    along: 1, upon: 1, onto: 1, until: 1, unless: 1, though: 1, although: 1, whether: 1,
    either: 1, neither: 1, these: 1, those: 1, other: 1, another: 1, being: 1, does: 1, done: 1,
    still: 1, ever: 1, never: 1, always: 1, many: 1, almost: 1, rather: 1, quite: 1, perhaps: 1,
    might: 1, must: 1, shall: 1, itself: 1, myself: 1, yourself: 1, ourselves: 1, themselves: 1,
    himself: 1, herself: 1, toward: 1, towards: 1, below: 1, above: 1, under: 1, behind: 1,
    beyond: 1, before: 1, after: 1, during: 1, since: 1, whose: 1, both: 1, same: 1, once: 1
  };

  // Number words, cardinal and ordinal, of four letters or more: a count is no echo (slice DR11).
  var ECHO_NUMBER_WORD = new RegExp('^(?:(?:four|five|nine|ten|three|seven|eight|eleven|twelve|' +
    '(?:thir|four|fif|six|seven|eigh|nine)teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|' +
    'hundred|thousand|million|billion|dozen)(?:th|s)?|first|second|third|fifth|eighth|ninth|twelfth|' +
    '(?:twen|thir|for|fif|six|seven|eigh|nine)tieth)$');

  /** Whether an occurrence of a word could be an echo worth acting on: not short, a function word or a number. */
  function echoable(low) {
    return low.length >= 4 && !ECHO_STOPWORDS[low] && !ECHO_NUMBER_WORD.test(low);
  }

  /** A heading's words echo nothing: a heading names what the text under it says again. */
  function isHeading(block) {
    return /^h[1-3]$/.test(block.type || '');
  }

  /** The words of a sentence, a hyphenated word as one ("twenty-five"). */
  function sentenceWords(sent) {
    return sent.match(/[A-Za-z']+(?:-[A-Za-z']+)*/g) || [];
  }

  /** The sentence before a word, the word marked <<…>>, for the part-of-speech hint. */
  function wordInContext(words, at) {
    return words.slice(0, at).join(' ') + ' <<' + words[at] + '>>';
  }

  /** Echo Radar's chips for a word: Core's first-sense takes, or none without Core. */
  function echoTakes(Core, word, context) {
    return Core && typeof Core.suggestEchoTakes === 'function' ? Core.suggestEchoTakes(word, context) : [];
  }

  /**
   * Whether two uses of a word are an echo: within the window, not a deliberate repeat opening two
   * sentences of a paragraph, and neither in a heading.
   */
  function isEchoPair(prev, cur, win) {
    var dist = cur.globalPos - prev.globalPos;
    var isIntentionalAnaphora = prev.posInSent === 0 && cur.posInSent === 0 && prev.blockId === cur.blockId;
    return dist >= 3 && dist <= win && !isIntentionalAnaphora && !prev.heading && !cur.heading;
  }

  function analyzeEchoRadar(doc, windowWords, Core) {
    var win = Math.max(15, Number(windowWords) || 60);
    var blocks = getDocActiveBlocks(doc, Core);
    var occurrences = [];
    var globalPos = 0;

    blocks.forEach(function (b) {
      var sents = splitSentencesSimple(withoutQuotes(b.plain));
      sents.forEach(function (sent, sentIdx) {
        var words = sentenceWords(sent);
        for (var wi = 0; wi < words.length; wi += 1) {
          var rawW = words[wi];
          var low = rawW.toLowerCase().replace(/^'+|'+$/g, '');
          globalPos += 1;
          if (rawW.indexOf('-') !== -1 || !echoable(low)) continue;
          occurrences.push({
            word: rawW,
            stem: low,
            blockId: b.id,
            heading: isHeading(b),
            context: wordInContext(words, wi),
            sentIdx: sentIdx,
            posInSent: wi,
            globalPos: globalPos
          });
        }
      });
    });

    var lastByStem = {};
    var echoes = [];
    var seenPair = {};

    for (var i = 0; i < occurrences.length; i += 1) {
      var cur = occurrences[i];
      var prev = lastByStem[cur.stem];
      var pairKey = prev ? cur.stem + ':' + prev.globalPos + ':' + cur.globalPos : '';
      if (prev && isEchoPair(prev, cur, win) && !seenPair[pairKey]) {
        seenPair[pairKey] = true;
        echoes.push({
          id: nextId('echo'),
          word: cur.word,
          stem: cur.stem,
          firstBlockId: prev.blockId,
          secondBlockId: cur.blockId,
          distanceWords: cur.globalPos - prev.globalPos,
          suggestions: echoTakes(Core, cur.word, cur.context)
        });
      }
      lastByStem[cur.stem] = cur;
    }

    return echoes;
  }

  var CONCRETE_HINTS = {
    paperclip: 1, thumbtack: 1, eraser: 1, desk: 1, wooden: 1, page: 1, card: 1, cards: 1,
    pencil: 1, ink: 1, hand: 1, hands: 1, eye: 1, eyes: 1, voice: 1, ear: 1, word: 1, words: 1,
    button: 1, screen: 1, margin: 1, pocket: 1, door: 1, table: 1, stone: 1, clock: 1,
    minute: 1, minutes: 1, second: 1, seconds: 1, breath: 1, coffee: 1, notebook: 1, paper: 1
  };

  var ABSTRACT_HINTS = {
    system: 1, process: 1, concept: 1, framework: 1, strategy: 1, approach: 1, paradigm: 1,
    initiative: 1, outcome: 1, dynamic: 1, factor: 1, aspect: 1, feature: 1, features: 1,
    affordance: 1, affordances: 1, value: 1, values: 1, principle: 1, priority: 1, potential: 1,
    capability: 1, context: 1, environment: 1, architecture: 1, quality: 1, structure: 1
  };

  /** A capitalised word that starts its sentence says nothing about how concrete the prose is. */
  function startsSentence(text, index) {
    return /(^|[.!?]["\u201D\u2019)]*)\s*["\u201C\u2018(]*$/.test(text.slice(0, index));
  }

  function isConcreteWord(w, plain, index) {
    if (/^\d+$/.test(w) || CONCRETE_HINTS[w.toLowerCase()]) return true;
    return /^[A-Z][a-z]+$/.test(w) && !startsSentence(plain, index);
  }

  function isAbstractWord(w) {
    var low = w.toLowerCase();
    return /(?:tion|sion|ment|ness|ity|ism|ance|ence|ship|ology)s?$/.test(low) || Boolean(ABSTRACT_HINTS[low]);
  }

  /**
   * The Abstraction Thermometer, as counts: per paragraph of ten words or more, its concrete
   * words (figures, names that don't merely start a sentence, things you can touch, and each
   * quotation) and its abstract ones. Abstract-heavy: three or more abstract words, and fewer than
   * half as many concrete ones.
   */
  function analyzeAbstraction(doc, Core) {
    var results = [];
    getDocActiveBlocks(doc, Core).forEach(function (b) {
      if (/^h[1-6]$/.test(b.type)) return;
      var plain = b.plain;
      var re = /[A-Za-z0-9']+/g;
      var m;
      var words = 0;
      var concrete = quotedRanges(plain).length;
      var abstract = 0;
      while ((m = re.exec(plain)) !== null) {
        words += 1;
        if (isConcreteWord(m[0], plain, m.index)) concrete += 1;
        if (isAbstractWord(m[0])) abstract += 1;
      }
      if (words < 10) return;
      var heavy = abstract >= 3 && concrete * 2 < abstract;
      results.push({
        blockId: b.id,
        concreteWords: concrete,
        abstractWords: abstract,
        isAbstractHeavy: heavy,
        wordCount: words,
        label: concrete + ' concrete · ' + abstract + ' abstract' + (heavy ? ' (add an example)' : '')
      });
    });
    return results;
  }

  function proposeBudgetTrims(doc, targetWords, Core) {
    var cap = Number(targetWords) || 0;
    if (!cap || cap <= 0 || !Core || typeof Core.computeDocumentStats !== 'function') return [];
    var stats = Core.computeDocumentStats(doc);
    var over = stats.activeWords - cap;
    if (over <= 0) return [];
    var targetPct = Math.max(8, Math.min(75, Math.ceil((over / Math.max(1, stats.activeWords)) * 100) + 4));
    var allCuts = Core.proposeOfflineTrims(doc, targetPct);
    var chosen = [];
    var acc = 0;
    for (var i = 0; i < allCuts.length; i += 1) {
      chosen.push(allCuts[i]);
      acc += allCuts[i].wordsSaved || 1;
      if (acc >= over) break;
    }
    return chosen;
  }

  var WriteOnGuides = {
    LAB_GUIDE_LENSES: LAB_GUIDE_LENSES,
    STYLE_GUIDES: STYLE_GUIDES,
    getStyleGuideById: getStyleGuideById,
    needsIndefiniteAn: needsIndefiniteAn,
    getArticleReplacement: getArticleReplacement,
    syncArticlesInTokens: syncArticlesInTokens,
    adaptOptionCaseForContext: adaptOptionCaseForContext,
    analyzeLabGuideLenses: analyzeLabGuideLenses,
    analyzeStyleGuides: analyzeStyleGuides,
    requestAiStyleReview: requestAiStyleReview,
    analyzeCadence: analyzeCadence,
    buildEarScript: buildEarScript,
    analyzeEchoRadar: analyzeEchoRadar,
    analyzeAbstraction: analyzeAbstraction,
    quotedRanges: quotedRanges,
    unquotedMatches: unquotedMatches,
    withoutQuotes: withoutQuotes,
    unquotedIndexOf: unquotedIndexOf,
    proposeBudgetTrims: proposeBudgetTrims
  };

  root.WriteOnGuides = WriteOnGuides;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnGuides;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
