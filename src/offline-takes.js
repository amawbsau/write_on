/*
 * Write_On's offline takes and trims (stream #187, core-split; ADR 0039): the cuts proposed for a
 * Trim and how one is applied to a variant, and the takes offered for a word, phrase or sentence
 * with no AI (the hand-written list, Open English WordNet through src/thesaurus.js), with the checks
 * that keep a take distinct from the text and from the takes already there. Pure: it reads a draft
 * through core.js's document model and returns proposals and takes. The AI adapters
 * (src/ai-providers.js) use the same filters on what a model returns.
 */
(function (root) {
  'use strict';

  var Core = sibling('WriteOnCore', './core.js');
  var Words = sibling('WriteOnWords', './words.js');
  var InlineRuns = sibling('WriteOnInlineRuns', './inline-runs.js');
  var Emphasis = sibling('WriteOnEmphasis', './emphasis.js');
  var Thesaurus = sibling('WriteOnThesaurus', './thesaurus.js');

  /** A module the page loads before this one, or, in Node, required. */
  function sibling(name, file) {
    return root[name] || require(file);
  }

  var nextId = Core.nextId;
  var shownVariant = Core.shownVariant;
  var parseInlineTokens = Core.parseInlineTokens;
  var serializeInlineTokens = Core.serializeInlineTokens;
  var joinMarkdownSegments = Core.joinMarkdownSegments;
  var resolveCleanBlocks = Core.resolveCleanBlocks;
  var stripMarkdownFormatting = Core.stripMarkdownFormatting;
  var computeDocumentStats = Core.computeDocumentStats;
  var countWords = Core.countWords;
  var splitSentences = Core.splitSentences;
  var parseInlineRuns = InlineRuns.parseInlineRuns;
  var createInlineRunRegex = InlineRuns.createInlineRunRegex;
  var getInlineRunDelimiter = InlineRuns.getInlineRunDelimiter;
  var INLINE_ATOMS = InlineRuns.INLINE_ATOMS;
  var readInline = InlineRuns.readInline;

  /* --------------------------------------------------------------------------
   * Deterministic Trim Proposals (the Lab's checks are in src/lab.js)
   * ------------------------------------------------------------------------*/

  var TRIM_REPLACEMENTS = [
    { re: /\bdue to the fact that\b/gi, replacement: 'because', reason: 'Wordy connector' },
    { re: /\bin order to\b/gi, replacement: 'to', reason: 'Wordy infinitive' },
    { re: /\bat this point in time\b/gi, replacement: 'now', reason: 'Wordy time phrase' },
    { re: /\bin the event that\b/gi, replacement: 'if', reason: 'Wordy conditional' },
    { re: /\bfor all intents and purposes\b/gi, replacement: '', reason: 'Cliché padding' },
    { re: /\bat the end of the day\b,?\s*/gi, replacement: '', reason: 'Cliché padding' },
    { re: /\bit is important to note that\b\s*/gi, replacement: '', reason: 'Throat-clearing opener' },
    { re: /\bneedless to say\b,?\s*/gi, replacement: '', reason: 'Throat-clearing opener' },
    { re: /\bas a matter of fact\b,?\s*/gi, replacement: '', reason: 'Throat-clearing opener' },
    { re: /\bto be honest\b,?\s*/gi, replacement: '', reason: 'Throat-clearing opener' },
    { re: /\bin my opinion\b,?\s*/gi, replacement: '', reason: 'Hedging opener' },
    { re: /\b(?:kind of|sort of)\b\s*/gi, replacement: '', reason: 'Vague qualifier' },
    {
      re: /\b(?:just|really|very|actually|basically|literally|simply|quite|somewhat|perhaps|essentially|virtually|definitely|certainly|clearly|obviously)\b\s*/gi,
      replacement: '',
      reason: 'Filler modifier'
    },
    { re: /\s*\([^)]{10,80}\)/g, replacement: '', reason: 'Parenthetical aside' },
    { re: /,\s+which\s+[^,.!?]{8,70}(?=[,.!?])/gi, replacement: '', reason: 'Non-essential clause' }
  ];

  function getTrimSafeProseSegments(text) {
    return parseInlineRuns(text).filter(function (run) {
      return !run.image && !run.math && !run.code;
    }).map(function (run) {
      return run.text || '';
    }).filter(Boolean);
  }

  /** The cuts the wordy-phrase table finds in one stretch of prose. */
  function phraseCandidates(seg, blockId) {
    var found = [];
    TRIM_REPLACEMENTS.forEach(function (rule) {
      rule.re.lastIndex = 0;
      var m;
      while ((m = rule.re.exec(seg)) !== null) {
        found.push({
          priority: rule.replacement ? 1 : 2,
          blockId: blockId,
          phrase: m[0].trim(),
          rawMatch: m[0],
          replacement: rule.replacement,
          wordsSaved: Math.max(1, countWords(m[0]) - countWords(rule.replacement)),
          reason: rule.reason
        });
      }
    });
    return found;
  }

  /** At a 30 % or deeper target, a paragraph's last sentence is a candidate too, when it is 5 words or more. */
  function lastSentenceCandidates(seg, block, pct) {
    if (pct < 30 || block.type !== 'p') return [];
    var sents = splitSentences(seg.trim());
    var lastSent = sents[sents.length - 1];
    if (sents.length < 2 || countWords(lastSent) < 5) return [];
    return [{
      priority: 3,
      blockId: block.id,
      phrase: lastSent,
      rawMatch: lastSent,
      replacement: '',
      wordsSaved: countWords(lastSent),
      reason: 'Aggressive ' + pct + '% cut candidate'
    }];
  }

  /** Every cut a block offers, in plain text only so existing takes and ghosts are untouched. */
  function blockCandidates(block, pct) {
    if (block.ghosted || block.type === 'hr' || block.type === 'h1') return [];
    var found = [];
    parseInlineTokens(shownVariant(block)).forEach(function (tok) {
      if (tok.kind !== 'text') return;
      getTrimSafeProseSegments(tok.value).forEach(function (seg) {
        found = found.concat(phraseCandidates(seg, block.id), lastSentenceCandidates(seg, block, pct));
      });
    });
    return found;
  }

  /** The candidates by priority, each blockId and phrase once. */
  function uniqueByPriority(candidates) {
    var seen = {};
    return candidates.sort(function (a, b) {
      return a.priority - b.priority;
    }).filter(function (c) {
      var key = c.blockId + '::' + c.phrase.toLowerCase();
      if (seen[key]) return false;
      seen[key] = true;
      return true;
    });
  }

  function proposeOfflineTrims(doc, targetPercent) {
    var pct = Math.max(5, Math.min(80, Number(targetPercent) || 20));
    var stats = computeDocumentStats(doc);
    var targetWordsToCut = Math.max(1, Math.round((stats.activeWords * pct) / 100));
    if (!doc || !Array.isArray(doc.blocks)) return [];

    var candidates = [];
    doc.blocks.forEach(function (b) {
      candidates = candidates.concat(blockCandidates(b, pct));
    });

    var selected = [];
    var accumulated = 0;
    uniqueByPriority(candidates).some(function (c) {
      selected.push({
        id: nextId('trim'),
        blockId: c.blockId,
        phrase: c.phrase,
        rawMatch: c.rawMatch,
        replacement: c.replacement,
        wordsSaved: c.wordsSaved,
        reason: c.reason
      });
      accumulated += c.wordsSaved;
      return accumulated >= targetWordsToCut;
    });
    return selected;
  }

  /** The styled run (`**…**`, `_…_`, …) of a text that holds the phrase wholly inside its marks, or null. */
  function enclosingRun(value, idx, phrase) {
    var runRegex = createInlineRunRegex();
    var match;
    while ((match = runRegex.exec(value)) !== null) {
      var delim = getInlineRunDelimiter(match[0]);
      var dLen = delim ? delim.length : 0;
      var mEnd = match.index + match[0].length;
      if (dLen > 0 && idx >= match.index + dLen && idx + phrase.length <= mEnd - dLen) {
        return { mStart: match.index, mEnd: mEnd, delim: delim, dLen: dLen };
      }
    }
    return null;
  }

  /** The phrase ghosted inside the run that holds it, the replacement in the same marks. */
  function ghostInRun(value, idx, proposal, run) {
    var d = run.delim;
    var beforeCore = value.slice(run.mStart + run.dLen, idx);
    var afterCore = value.slice(idx + proposal.phrase.length, run.mEnd - run.dLen);
    var beforePart = beforeCore ? d + beforeCore + d : '';
    var afterPart = afterCore ? d + afterCore + d : '';
    var replTrimmed = proposal.replacement ? proposal.replacement.trim() : '';
    var tailPart = replTrimmed
      ? ' ' + (afterPart ? joinMarkdownSegments(d + replTrimmed + d, afterPart) : d + replTrimmed + d)
      : afterPart;
    return value.slice(0, run.mStart) + beforePart + '{~~' + d + proposal.phrase + d + '~~}' + tailPart + value.slice(run.mEnd);
  }

  /** The phrase ghosted in a text with no styled run around it. */
  function ghostInText(value, idx, proposal) {
    var replacementPart = proposal.replacement ? proposal.replacement + ' ' : '';
    return value.slice(0, idx) + '{~~' + proposal.phrase + '~~}' +
      (replacementPart ? ' ' + replacementPart.trim() : '') + value.slice(idx + proposal.phrase.length);
  }

  /** One text token with the phrase ghosted (and its replacement after it). */
  function trimInText(value, idx, proposal) {
    var nested = trimInPieces(value, proposal);
    if (nested !== null) return nested;
    var run = enclosingRun(value, idx, proposal.phrase);
    return run ? ghostInRun(value, idx, proposal, run) : ghostInText(value, idx, proposal);
  }

  /** Where the phrase first stands in a text, outside its notes to develop, of the places proposal.accept(value, index) takes (all, without one); -1 for none. */
  function phraseIn(value, proposal) {
    var notes = InlineRuns.notesIn(value);
    var refused = function (at) {
      return notes.some(function (n) { return at >= n.start && at < n.end; }) || (proposal.accept && !proposal.accept(value, at));
    };
    var idx = value.indexOf(proposal.phrase);
    while (idx !== -1 && refused(idx)) idx = value.indexOf(proposal.phrase, idx + 1);
    return idx;
  }

  /**
   * The variant with the proposal's phrase ghosted where it first stands in plain text (and its
   * replacement after it). proposal.accept, when given, passes over the places it refuses.
   */
  function applyTrimToVariant(rawVariant, proposal) {
    var applied = false;
    var updated = parseInlineTokens(rawVariant).map(function (tok) {
      // A ghost round ~> would be read as typed text (src/inline-runs.js), so such words are never ghosted.
      var idx = applied || tok.kind !== 'text' || proposal.phrase.indexOf('~>') !== -1 ? -1 : phraseIn(tok.value, proposal);
      if (idx === -1) return tok;
      applied = true;
      return { kind: 'text', value: trimInText(tok.value, idx, proposal) };
    });
    return { text: serializeInlineTokens(updated), applied: applied };
  }

  function piecesToWrite(pieces) {
    return pieces.map(function (x) {
      return x.atom !== undefined ? { md: x.atom, bold: x.bold, italic: x.italic } : x;
    });
  }

  /**
   * A trim in bold or italic words of a line read the CommonMark way (slice M3): the words before,
   * the phrase ghosted in its own style, then the replacement in that style joined to the words
   * after, each written whole so the ghost can't split a mark. null to trim the old way: the line
   * reads the old flat way, the phrase isn't inside one styled run, or it can't be written.
   */
  function trimInPieces(value, proposal) {
    if (readInline(value).flat) return null;
    var pieces = Emphasis.read(value, INLINE_ATOMS).pieces;
    var k = pieces.findIndex(function (p) { return p.text !== undefined && p.text.indexOf(proposal.phrase) !== -1; });
    var p = pieces[k];
    if (!p || !(p.bold || p.italic)) return null;
    var styled = function (text) { return { text: text, bold: p.bold, italic: p.italic }; };
    var at = p.text.indexOf(proposal.phrase);
    var repl = proposal.replacement ? proposal.replacement.trim() : '';
    var after = [styled(p.text.slice(at + proposal.phrase.length))].concat(piecesToWrite(pieces.slice(k + 1)));
    var parts = [
      Emphasis.write(piecesToWrite(pieces.slice(0, k)).concat([styled(p.text.slice(0, at))]), INLINE_ATOMS),
      Emphasis.write([styled(proposal.phrase)], INLINE_ATOMS),
      Emphasis.write(repl ? [styled(repl)].concat(after) : after, INLINE_ATOMS)
    ];
    if (parts.indexOf(null) !== -1) return null;
    return parts[0] + '{~~' + parts[1] + '~~}' + (repl ? ' ' : '') + parts[2];
  }

  /* --------------------------------------------------------------------------
   * Offline ?? Dictionary (with src/thesaurus.js) + BYOK AI Adapters
   * ------------------------------------------------------------------------*/

  var OFFLINE_ALT_DICT = {
    good: ['sharp', 'solid', 'clear'],
    great: ['remarkable', 'vivid', 'decisive'],
    bad: ['clumsy', 'flat', 'weak'],
    big: ['sweeping', 'substantial', 'weighty'],
    small: ['modest', 'lean', 'compact'],
    fast: ['brisk', 'snappy', 'immediate'],
    slow: ['unhurried', 'deliberate', 'sluggish'],
    important: ['vital', 'essential', 'pivotal'],
    interesting: ['compelling', 'curious', 'telling'],
    thing: ['detail', 'piece', 'element'],
    things: ['details', 'pieces', 'parts'],
    make: ['craft', 'build', 'shape'],
    makes: ['shapes', 'turns', 'keeps'],
    use: ['lean on', 'reach for', 'apply'],
    used: ['relied on', 'chosen', 'applied'],
    help: ['serve', 'steady', 'unlock'],
    show: ['reveal', 'surface', 'prove'],
    shows: ['reveals', 'signals', 'proves'],
    think: ['reckon', 'sense', 'believe'],
    feel: ['sense', 'notice', 'suspect'],
    want: ['aim for', 'crave', 'seek'],
    need: ['require', 'call for', 'depend on'],
    work: ['hold up', 'land', 'click'],
    write: ['draft', 'sketch', 'put down'],
    writing: ['drafting', 'prose', 'shaping words'],
    change: ['shift', 'reshape', 'swap'],
    better: ['cleaner', 'truer', 'sharper'],
    best: ['truest', 'cleanest', 'sharpest'],
    hard: ['stubborn', 'knotty', 'demanding'],
    easy: ['effortless', 'light', 'direct'],
    simple: ['clean', 'plain', 'uncluttered'],
    clear: ['crisp', 'plain', 'unmistakable'],
    right: ['exact', 'fitting', 'true'],
    wrong: ['off-key', 'forced', 'clumsy'],
    start: ['open', 'begin', 'kick off'],
    stop: ['pause', 'drop', 'cut'],
    keep: ['hold onto', 'preserve', 'save'],
    remove: ['strip out', 'cut', 'drop'],
    delete: ['cut', 'sweep away', 'drop'],
    hide: ['tuck away', 'dim', 'set aside'],
    idea: ['notion', 'thread', 'angle'],
    ideas: ['threads', 'hunches', 'angles'],
    tool: ['instrument', 'workbench', 'system'],
    tools: ['instruments', 'utilities', 'systems'],
    feature: ['affordance', 'capability', 'control'],
    features: ['affordances', 'controls', 'places'],
    really: ['genuinely', 'truly', 'plainly'],
    actually: ['in truth', 'quietly', 'honestly'],
    just: ['merely', 'simply', 'only'],
    very: ['remarkably', 'deeply', 'keenly'],
    many: ['dozens of', 'plenty of', 'a handful of'],
    often: ['routinely', 'regularly', 'time and again'],
    always: ['invariably', 'consistently', 'at every turn'],
    never: ['rarely', 'at no point', 'not once'],
    problem: ['snag', 'friction', 'knot'],
    solution: ['answer', 'way through', 'fix'],
    place: ['spot', 'room', 'corner'],
    places: ['spots', 'corners', 'rooms'],
    way: ['path', 'manner', 'habit'],
    process: ['rhythm', 'workflow', 'routine'],
    moment: ['beat', 'breath', 'instant'],
    draft: ['sketch', 'pass', 'cut'],
    version: ['take', 'cut', 'pass'],
    versions: ['takes', 'cuts', 'variations'],
    alternative: ['take', 'option', 'angle'],
    alternatives: ['takes', 'variations', 'options'],
    sentence: ['line', 'clause', 'phrasing'],
    paragraph: ['passage', 'block', 'section'],
    word: ['term', 'phrase', 'note'],
    words: ['phrasing', 'language', 'lines'],
    dim: ['fade', 'quiet', 'ghost'],
    quiet: ['calm', 'muted', 'still'],
    loud: ['blunt', 'heavy', 'insistent'],
    focus: ['attention', 'clarity', 'sightline'],
    try: ['test', 'sample', 'attempt'],
    play: ['experiment', 'tinker', 'explore'],
    settle: ['land', 'lock in', 'arrive'],
    settled: ['chosen', 'locked in', 'final'],
    rough: ['raw', 'unpolished', 'early'],
    polish: ['sharpen', 'tighten', 'refine'],
    cut: ['trim', 'prune', 'pare back'],
    story: ['arc', 'thread', 'narrative'],
    reader: ['audience', 'person on the other side', 'listener'],
    readers: ['audience', 'folks reading', 'subscribers'],
    people: ['folks', 'writers', 'readers'],
    time: ['space', 'stretch', 'afternoon'],
    new: ['fresh', 'untried', 'latest'],
    old: ['earlier', 'stale', 'worn'],
    clutter: ['noise', 'distraction', 'excess'],
    noise: ['static', 'chatter', 'din'],
    unique: ['distinctive', 'singular', 'original'],
    honest: ['candid', 'frank', 'forthright'],
    unusual: ['uncommon', 'unexpected', 'striking'],
    vintage: ['classic', 'timeworn', 'prior'],
    earlier: ['prior', 'previous', 'older'],
    older: ['earlier', 'prior', 'former'],
    previous: ['prior', 'earlier', 'preceding'],
    linear: ['straight-line', 'sequential', 'tidy'],
    beat: ['cadence', 'pulse', 'moment'],
    note: ['tone', 'chord', 'phrase'],
    take: ['angle', 'cut', 'pass'],
    stays: ['lingers', 'holds', 'endures'],
    rings: ['resonates', 'lands', 'echoes'],
    calm: ['quiet', 'unhurried', 'steady'],
    spare: ['extra', 'stray', 'unused'],
    safe: ['secure', 'quiet', 'protected'],
    pocket: ['corner', 'drawer', 'alcove'],
    nearby: ['close at hand', 'within reach', 'beside you'],
    page: ['canvas', 'sheet', 'draft'],
    prose: ['writing', 'copy', 'text'],
    lines: ['sentences', 'phrases', 'passages'],
    line: ['sentence', 'phrase', 'clause'],
    system: ['workbench', 'tool', 'setup'],
    momentum: ['pace', 'rhythm', 'flow'],
    hesitate: ['pause', 'linger', 'waver'],
    winding: ['rambling', 'meandering', 'sprawling'],
    wander: ['drift', 'stray', 'meander'],
    haste: ['a rush', 'hurry', 'speed'],
    strong: ['firm', 'solid', 'decisive'],
    sharp: ['keen', 'crisp', 'pointed'],
    clean: ['trim', 'lean', 'uncluttered'],
    brief: ['short', 'tight', 'spare'],
    short: ['tight', 'terse', 'concise'],
    long: ['wordy', 'sprawling', 'extended'],
    deep: ['thorough', 'quiet', 'settled'],
    true: ['honest', 'exact', 'fitting'],
    open: ['begin', 'unlock', 'start'],
    close: ['finish', 'wrap up', 'seal'],
    move: ['shift', 'push', 'carry'],
    turn: ['shift', 'bend', 'twist'],
    build: ['shape', 'craft', 'frame'],
    find: ['spot', 'uncover', 'catch'],
    give: ['offer', 'lend', 'hand'],
    look: ['glimpse', 'view', 'glance'],
    seem: ['feel', 'sound', 'appear'],
    point: ['claim', 'thread', 'idea'],
    part: ['piece', 'section', 'bit'],
    space: ['room', 'margin', 'stretch'],
    room: ['space', 'margin', 'breathing room'],
    voice: ['tone', 'cadence', 'register'],
    tone: ['register', 'mood', 'edge'],
    style: ['grain', 'manner', 'voice'],
    choice: ['pick', 'option', 'selection'],
    sense: ['feel', 'intuition', 'grasp'],
    thought: ['hunch', 'notion', 'idea'],
    chapter: ['part', 'section', 'act'],
    section: ['part', 'passage', 'beat'],
    opening: ['lead', 'start', 'entry'],
    ending: ['close', 'finish', 'sign-off']
  };

  var matchCase = Words.matchCase;

  function unwrapTrivialAltDecorator(raw) {
    var s = stripMarkdownFormatting(String(raw || '')).trim();
    var prev;
    do {
      prev = s;
      if (s.length >= 4 && s.slice(0, 2) === '<<' && s.slice(-2) === '>>') {
        s = s.slice(2, -2).trim();
      }
      s = s
        .replace(/^(?:["']|\u201c|\u2018)([\s\S]*)(?:["']|\u201d|\u2019)$/, '$1')
        .replace(/^(?:take(?:\s*\([^)]*\))?|alt(?:ernative)?(?:\s*\d*)?|option\s*\d*|suggestion\s*\d*|variant\s*\d*|choice\s*\d*)\s*[:\-\u2013\u2014]\s*/i, '')
        .replace(/\s*(?:\((?:alt(?:ernative)?|option\s*\d*|take\s*\d*|\d+)\)|\[(?:alt(?:ernative)?|option\s*\d*|take\s*\d*|\d+)\]|(?:\u2014|--|-)\s*put more plainly\.?)\s*$/i, '')
        .trim();
    } while (s !== prev);
    return s;
  }

  function normalizeAltComparisonKey(raw) {
    var s = stripMarkdownFormatting(String(raw || '')).trim();
    if (s.length >= 4 && s.slice(0, 2) === '<<' && s.slice(-2) === '>>') {
      s = s.slice(2, -2).trim();
    }
    s = s.replace(/^\s*(?:[-*\u2022\u2726]|\d+[.)])\s*/, '');
    s = s.replace(/^(?:["']|\u201c|\u2018)([\s\S]*)(?:["']|\u201d|\u2019)$/, '$1');
    s = s.replace(/^[.,!?;:'"\u201c\u201d\u2018\u2019()[\]{}<>]+|[.,!?;:'"\u201c\u201d\u2018\u2019()[\]{}<>]+$/g, '');
    return s.replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function isFakeDecoratorTemplate(raw) {
    var s = stripMarkdownFormatting(String(raw || '')).trim();
    if (!s || /^[[\]{}]+$/.test(s)) return true;
    if (/\((?:alt|alternative)\)\s*$/i.test(s)) return true;
    if (/^\[(?:tighter|bolder|quieter)\s+take\]$/i.test(s)) return true;
    if (/^take(?:\s*\([^)]*\))?\s*:/i.test(s)) return true;
    if (/^(?:here\s+are|sure[,!]?\s+here|alternatives?\s*:|suggestions?\s*:|options?\s*:)/i.test(s)) return true;
    return false;
  }

  /** The keys a text goes by when compared: as written, and with a take's label or quotes taken off. */
  function altKeys(raw) {
    return [normalizeAltComparisonKey(raw), normalizeAltComparisonKey(unwrapTrivialAltDecorator(raw))];
  }

  function isReplicaAlternative(candidate, forbiddenList) {
    if (candidate == null) return true;
    var raw = String(candidate).trim();
    if (!raw || isFakeDecoratorTemplate(raw)) return true;
    var cand = altKeys(raw);
    if (!cand[0] || !cand[1]) return true;
    var list = Array.isArray(forbiddenList) ? forbiddenList : (forbiddenList ? [forbiddenList] : []);
    return list.some(function (f) {
      if (f == null) return false;
      var theirs = altKeys(f);
      // As written or unwrapped, either of theirs: a key that is empty matches nothing
      return theirs.some(function (key) {
        return Boolean(key) && cand.indexOf(key) !== -1;
      });
    });
  }

  /** A model's take as a string: the string itself, or the text of an { text | option | alternative } object. */
  function takeText(raw) {
    if (typeof raw === 'string') return raw;
    return raw && typeof raw === 'object' ? (raw.text || raw.option || raw.alternative || '') : '';
  }

  function isWrappedIn(s, open, close) {
    return s.length >= open.length + close.length && s.slice(0, open.length) === open && s.slice(-close.length) === close;
  }

  /** A take the model wrapped in "…", “…” or '…' (one pair only). */
  function isQuotedTake(s) {
    return isWrappedIn(s, '"', '"') || isWrappedIn(s, '\u201c', '\u201d') ||
      (s.length >= 3 && isWrappedIn(s, "'", "'") && s.slice(1, -1).indexOf("'") === -1);
  }

  /** A take without the bullet or number a model put before it. */
  function withoutListMarker(s) {
    return s.replace(/^\s*(?:[-\u2022\u2726]|\d+[.)])\s+|^\s*\*\s+/, '').trim();
  }

  function sanitizeAlternativeCandidate(raw, targetText) {
    var s = String(takeText(raw) || '').trim();
    var targetStr = String(targetText || '').trim();
    if (targetStr.indexOf('<<') === -1 && isWrappedIn(s, '<<', '>>') && s.length >= 4) {
      s = s.slice(2, -2).trim();
    }
    s = /^\s*(?:[-*\u2022\u2726]|\d+[.)])\s+/.test(targetStr) ? s : withoutListMarker(s);
    var targetQuoted = /^["'\u201c\u2018]/.test(targetStr) || /["'\u201d\u2019]$/.test(targetStr);
    return !targetQuoted && isQuotedTake(s) ? s.slice(1, -1).trim() : s;
  }

  function filterDistinctAlternatives(candidates, targetText, existingOptions, maxCount) {
    var forbidden = [targetText].concat(Array.isArray(existingOptions) ? existingOptions : []).filter(Boolean);
    var seenKeys = {};
    forbidden.forEach(function (f) {
      altKeys(f).forEach(function (key) {
        if (key) seenKeys[key] = true;
      });
    });
    var limit = typeof maxCount === 'number' && maxCount > 0 ? maxCount : 3;
    var out = [];
    (Array.isArray(candidates) ? candidates : []).some(function (candidate) {
      var cleaned = sanitizeAlternativeCandidate(candidate, targetText);
      if (!cleaned || isReplicaAlternative(cleaned, forbidden)) return false;
      var keys = altKeys(cleaned);
      if (!keys[0] || seenKeys[keys[0]] || (keys[1] && seenKeys[keys[1]])) return false;
      seenKeys[keys[0]] = true;
      if (keys[1]) seenKeys[keys[1]] = true;
      out.push(cleaned);
      return out.length >= limit;
    });
    return out;
  }

  /** A word the hand-written list holds (and not an inherited name such as `constructor`). */
  function dictEntry(word) {
    return Object.prototype.hasOwnProperty.call(OFFLINE_ALT_DICT, word) ? OFFLINE_ALT_DICT[word] : null;
  }

  /** "policies" from "policy": each take in the plural. */
  function pluralY(takes) {
    return takes.map(function (w) {
      if (w.indexOf(' ') !== -1) return w;
      if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + 'ies';
      return /(?:s|sh|ch|x|z)$/.test(w) ? w + 'es' : w + 's';
    });
  }

  function pluralS(takes) {
    return takes.map(function (w) {
      if (w.indexOf(' ') !== -1) return w;
      return /(?:s|sh|ch|x|z)$/.test(w) ? w + 'es' : w + 's';
    });
  }

  function adverbOf(takes) {
    return takes
      .filter(function (w) { return w.indexOf(' ') === -1; })
      .map(function (w) {
        if (/y$/.test(w)) return w.slice(0, -1) + 'ily';
        return /le$/.test(w) ? w.slice(0, -1) + 'y' : w + 'ly';
      });
  }

  function pastOf(takes) {
    return takes
      .filter(function (w) { return w.indexOf(' ') === -1 && /^[a-z]+$/i.test(w); })
      .map(function (w) { return /e$/.test(w) ? w + 'd' : w + 'ed'; });
  }

  /** How a word with an ending is found in the list: [applies, the listed word it comes from, the takes in its form]. */
  var SYNONYM_FORMS = [
    [function (w) { return w.length > 4 && /ies$/.test(w); }, function (w) { return dictEntry(w.slice(0, -3) + 'y') ? w.slice(0, -3) + 'y' : ''; }, pluralY],
    [function (w) { return w.length > 3 && /s$/.test(w) && !/ss$/.test(w); }, pluralBase, pluralS],
    [function (w) { return w.length > 5 && /ly$/.test(w); }, adverbBase, adverbOf],
    [function (w) { return w.length > 5 && /ed$/.test(w); }, pastBase, pastOf]
  ];

  function pluralBase(w) {
    var baseEs = /es$/.test(w) ? w.slice(0, -2) : '';
    if (dictEntry(w.slice(0, -1))) return w.slice(0, -1);
    return baseEs && dictEntry(baseEs) ? baseEs : '';
  }

  function adverbBase(w) {
    var base = w.slice(0, -2);
    return !dictEntry(base) && dictEntry(base + 'e') ? base + 'e' : base;
  }

  function pastBase(w) {
    if (dictEntry(w.slice(0, -1))) return w.slice(0, -1);
    return dictEntry(w.slice(0, -2)) ? w.slice(0, -2) : '';
  }

  function lookupOfflineWordSynonyms(lowerWord) {
    if (!lowerWord) return null;
    if (dictEntry(lowerWord)) return dictEntry(lowerWord);
    for (var i = 0; i < SYNONYM_FORMS.length; i += 1) {
      var form = SYNONYM_FORMS[i];
      var base = form[0](lowerWord) ? form[1](lowerWord) : '';
      if (base && dictEntry(base)) return form[2](dictEntry(base));
    }
    return null;
  }

  /** A word in each place it stands, swapped for its first take; the second take for the first word that has one. */
  function swapWords(clean, secondOnce) {
    var secondaryUsed = false;
    return clean.replace(/\b([A-Za-z]+)\b/g, function (w) {
      var hits = lookupOfflineWordSynonyms(w.toLowerCase());
      if (!hits || !hits.length || (secondOnce && hits.length < 2)) return w;
      if (secondOnce && !secondaryUsed) {
        secondaryUsed = true;
        return matchCase(w, hits[1]);
      }
      return matchCase(w, hits[0]);
    });
  }

  /** One word: the hand-written list, then the word's other takes, then Open English WordNet, its part of
   * speech hinted by the word before it (issue #21, U11b; zero replicas). */
  function singleWordTakes(clean, contextText, existingOptions) {
    var lower = clean.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/gi, '');
    var punctTailMatch = clean.match(/([.,!?;:]+)$/);
    var punctTail = punctTailMatch ? punctTailMatch[1] : '';
    var hint = Thesaurus.posHint(lower, contextText);
    var dictHits = Thesaurus.shared().pool(lower, existingOptions, hint, lookupOfflineWordSynonyms) || [];
    var alts = dictHits.map(function (w) {
      return matchCase(clean, w) + punctTail;
    });
    return filterDistinctAlternatives(alts, clean, existingOptions, 3);
  }

  /** The sentence with its throat-clearing opener taken off, capitalised again. */
  function withoutOpener(clean) {
    var direct = clean
      .replace(/^It is (?:worth noting|important to note) that\s+/i, '')
      .replace(/^There (?:is|are)\s+/i, '')
      .replace(/^(?:Maybe|Perhaps|I think)\s+/i, '');
    return direct && direct !== clean ? direct.charAt(0).toUpperCase() + direct.slice(1) : direct;
  }

  /** Several words: genuine edits only (a tighter wording, no opener, listed words swapped, a shorter cut). */
  function phraseTakes(clean, steer, existingOptions) {
    var words = clean.split(/\s+/);
    var punctTailMatch = clean.match(/([.,!?;:]+)$/);
    var tightened = clean
      .replace(/\b(?:in order to)\b/gi, 'to')
      .replace(/\b(?:due to the fact that)\b/gi, 'because')
      .replace(/\b(?:just|really|very|actually|basically|literally|simply|quite)\b\s*/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    var pool = [tightened, withoutOpener(clean), swapWords(clean, false), swapWords(clean, true)];
    if (words.length >= 4 && !steer) {
      var half = Math.ceil(words.length * 0.72);
      pool.push(words.slice(0, half).join(' ').replace(/[,;:\s]+$/, '') + (punctTailMatch ? punctTailMatch[1] : '.'));
    }
    return filterDistinctAlternatives(pool, clean, existingOptions, 3);
  }

  function suggestOfflineAlternatives(targetText, contextText, steer, existingOptions) {
    var clean = stripMarkdownFormatting(String(targetText || '').trim());
    if (!clean) return { alternatives: [], source: 'offline' };
    var alternatives = clean.split(/\s+/).length === 1
      ? singleWordTakes(clean, contextText, existingOptions)
      : phraseTakes(clean, steer, existingOptions);
    return { alternatives: alternatives, source: 'offline' };
  }

  /**
   * Echo Radar's "+ Take" chips (issue #21, slice DR11): the hand-written list for the word, then
   * only the first sense of its part of speech in its sentence (contextText marks the word with
   * <<…>>), in the word's case; none when nothing fits. ?? keeps every sense.
   */
  function suggestEchoTakes(word, contextText) {
    var clean = String(word || '').trim();
    var lower = clean.toLowerCase();
    if (!clean) return [];
    var hint = Thesaurus.posHint(lower, contextText);
    var found = (lookupOfflineWordSynonyms(lower) || []).concat(Thesaurus.shared().firstSense(lower, hint));
    var alts = found.map(function (w) { return matchCase(clean, w); });
    return filterDistinctAlternatives(alts, clean, [], 3);
  }

  function inferAlternativeLevel(targetText, mode) {
    if (mode === 'block') return 'paragraph';
    var clean = stripMarkdownFormatting(String(targetText || '').trim());
    var words = countWords(clean);
    if (words <= 1) return 'word';
    if (words > 6 || /[.!?]["')\]]*$/.test(clean)) return 'sentence';
    return 'phrase';
  }

  /** What one token reads as in a take's context: its text, or the option shown; a ghost reads as nothing. */
  function tokenReads(tok) {
    if (tok.kind === 'text') return tok.value || '';
    if (tok.kind !== 'alt') return '';
    var options = tok.options || [];
    var shown = options[Math.max(0, Math.min(tok.active || 0, options.length - 1))];
    return shown != null ? shown : '';
  }

  function markInlineTokenContextText(tokens, tokenIndex, cleanTarget) {
    if (!Array.isArray(tokens)) return '';
    var beforeOut = '';
    var afterOut = '';
    tokens.forEach(function (tok, i) {
      if (!tok || tok.kind === 'ghost' || i === tokenIndex) return;
      if (i < tokenIndex) beforeOut = joinMarkdownSegments(beforeOut, tokenReads(tok));
      else afterOut = joinMarkdownSegments(afterOut, tokenReads(tok));
    });
    var marker = '<<' + String(cleanTarget || '').trim() + '>>';
    var combined = joinMarkdownSegments(stripMarkdownFormatting(beforeOut), marker);
    combined = joinMarkdownSegments(combined, stripMarkdownFormatting(afterOut));
    return combined
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\s+([,.;:!?])/g, '$1')
      .trim();
  }

  /** The target block's text with the target marked <<…>>: in its tokens, in its text, or alone. */
  function markedBlockText(o, cleanTarget, block) {
    if (o.mode === 'inline' && Array.isArray(o.tokens) && typeof o.tokenIndex === 'number' && o.tokenIndex >= 0) {
      return markInlineTokenContextText(o.tokens, o.tokenIndex, cleanTarget);
    }
    if (!block) return cleanTarget ? '<<' + cleanTarget + '>>' : '';
    var baseText = stripMarkdownFormatting(block.text);
    var pos = o.mode === 'inline' && cleanTarget ? baseText.indexOf(cleanTarget) : -1;
    if (pos === -1) return '<<' + baseText + '>>';
    return baseText.slice(0, pos) + '<<' + cleanTarget + '>>' + baseText.slice(pos + cleanTarget.length);
  }

  /** The target block with the two blocks each side of it, and the title when the window leaves it out. */
  function contextWindow(doc, cleanBlocks, targetIdx, marked) {
    var start = Math.max(0, targetIdx - 2);
    var end = Math.min(cleanBlocks.length - 1, targetIdx + 2);
    var parts = [];
    for (var j = start; j <= end; j += 1) {
      parts.push(j === targetIdx ? marked : stripMarkdownFormatting(cleanBlocks[j].text));
    }
    var titleClean = doc && doc.title ? stripMarkdownFormatting(String(doc.title).trim()) : '';
    var firstClean = cleanBlocks[start] ? stripMarkdownFormatting(cleanBlocks[start].text).trim() : '';
    if (titleClean && titleClean !== firstClean && parts[0] !== '<<' + titleClean + '>>') {
      parts.unshift('Title: ' + titleClean);
    }
    return parts.filter(Boolean).join('\n\n');
  }

  var CONTEXT_LIMIT = 1400;
  var CONTEXT_BEFORE_MARK = 550;

  /** At most CONTEXT_LIMIT characters, the marked target kept in view. */
  function clipAroundMark(joined) {
    if (joined.length <= CONTEXT_LIMIT) return joined;
    var markPos = joined.indexOf('<<');
    if (markPos === -1) return joined.slice(0, CONTEXT_LIMIT);
    var sliceStart = Math.max(0, markPos - CONTEXT_BEFORE_MARK);
    var sliceEnd = Math.min(joined.length, sliceStart + CONTEXT_LIMIT);
    if (sliceEnd === joined.length) sliceStart = Math.max(0, sliceEnd - CONTEXT_LIMIT);
    return joined.slice(sliceStart, sliceEnd).trim();
  }

  function buildAlternativeContext(doc, opts) {
    var o = opts || {};
    // Privacy invariant: strictly build from active non-ghosted prose blocks, never Overflow or ghosted spans/blocks
    var cleanBlocks = resolveCleanBlocks({
      title: doc && doc.title ? doc.title : '',
      blocks: doc && Array.isArray(doc.blocks) ? doc.blocks : [],
      overflow: []
    }).filter(function (b) {
      return b.type !== 'hr';
    });
    var cleanTarget = stripMarkdownFormatting(String(o.targetText || '').trim());
    var targetIdx = o.blockId ? cleanBlocks.findIndex(function (b) { return b.id === o.blockId; }) : -1;
    var marked = markedBlockText(o, cleanTarget, cleanBlocks[targetIdx]);
    if (targetIdx === -1) return marked;
    return clipAroundMark(contextWindow(doc, cleanBlocks, targetIdx, marked));
  }

  var WriteOnOfflineTakes = {
    proposeOfflineTrims: proposeOfflineTrims,
    applyTrimToVariant: applyTrimToVariant,
    unwrapTrivialAltDecorator: unwrapTrivialAltDecorator,
    normalizeAltComparisonKey: normalizeAltComparisonKey,
    isReplicaAlternative: isReplicaAlternative,
    filterDistinctAlternatives: filterDistinctAlternatives,
    inferAlternativeLevel: inferAlternativeLevel,
    buildAlternativeContext: buildAlternativeContext,
    suggestOfflineAlternatives: suggestOfflineAlternatives,
    suggestEchoTakes: suggestEchoTakes
  };

  root.WriteOnOfflineTakes = WriteOnOfflineTakes;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnOfflineTakes;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
