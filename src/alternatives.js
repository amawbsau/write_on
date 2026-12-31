/*
 * Write_On Alternatives
 * Pure decisions behind the alternatives popover (docs/reviews/2026-12-11-ui-slices.md, slice 7):
 * where it sits beside the word (under it, with a pointer, inside the viewport), each take read
 * in its sentence, the labels it shows, and who wrote each take (slice 15d).
 */
(function (root) {
  'use strict';

  var InlineRuns = root.WriteOnInlineRuns || require('./inline-runs.js');

  var GAP = 10; // between the word and the popover: room for the pointer
  var MARGIN = 12; // kept clear at the viewport's edges
  var ARROW_INSET = 20; // the pointer keeps clear of the popover's rounded corners
  var CONTEXT_WORDS = 3; // words of the sentence shown either side of a take
  var KEEP_CHARS = 24; // the longest take the Keep button names in full

  function clamp(value, lo, hi) {
    return Math.max(lo, Math.min(value, hi));
  }

  /**
   * Where the popover goes for a word at `anchor` (a DOMRect): under it and centred on it, above
   * it when it fits only there, and always inside the viewport. `arrowX` is the pointer's place
   * from the popover's left edge.
   */
  function placeBeside(anchor, size, viewport) {
    var width = Math.min(size.width, viewport.width - 2 * MARGIN);
    var centre = anchor.left + anchor.width / 2;
    var left = clamp(centre - width / 2, MARGIN, viewport.width - width - MARGIN);
    var spaceBelow = viewport.height - MARGIN - (anchor.bottom + GAP);
    var spaceAbove = anchor.top - GAP - MARGIN;
    var below = size.height <= spaceBelow || spaceBelow >= spaceAbove;
    var top = below ? anchor.bottom + GAP : anchor.top - GAP - size.height;
    return {
      left: Math.round(left),
      top: Math.round(Math.max(MARGIN, Math.min(top, viewport.height - MARGIN - size.height))),
      side: below ? 'below' : 'above',
      arrowX: Math.round(clamp(centre - left, ARROW_INSET, width - ARROW_INSET))
    };
  }

  /** The words a token shows on the page: text, an alternative's chosen take; ghosts show none. */
  function shownText(token) {
    if (token.kind === 'text') return token.value;
    if (token.kind === 'alt') return token.options[token.active] || '';
    return '';
  }

  /** The end of the sentence before a take: the last few words since the last full stop. */
  function clipBefore(text) {
    var ends = text.match(/^[\s\S]*[.!?]+["'”’)\]]*\s+/);
    var sentence = ends ? text.slice(ends[0].length) : text;
    var words = sentence.match(/\S+\s*/g) || [];
    var kept = words.slice(-CONTEXT_WORDS).join('');
    var lead = sentence.slice(0, sentence.length - kept.length);
    return (lead.trim() ? '…' : lead) + kept;
  }

  /** The start of the sentence after a take: the next few words, up to its full stop. */
  function clipAfter(text) {
    var end = text.match(/^[\s\S]*?[.!?]+["'”’)\]]*(?=\s|$)/);
    var sentence = end ? end[0] : text;
    var words = sentence.match(/\s*\S+/g) || [];
    var kept = words.slice(0, CONTEXT_WORDS).join('');
    return words.length > CONTEXT_WORDS ? kept + '…' : kept;
  }

  /**
   * The sentence around the alternative at tokens[index] (Core.parseInlineTokens), as the page
   * shows it: `before` and `after`, a few words each way, with '…' where they are cut short.
   * `strip` takes formatting marks out (Core.stripMarkdownFormatting in the app).
   */
  function sentenceAround(tokens, index, strip) {
    var plain = strip || String;
    var before = plain(tokens.slice(0, index).map(shownText).join(''));
    var after = plain(tokens.slice(index + 1).map(shownText).join(''));
    return { before: clipBefore(before), after: clipAfter(after) };
  }

  var LABELS = { you: 'you', ai: 'suggested by AI', offline: 'suggested offline' };
  var TITLES = { you: 'Written by you', ai: 'Suggested by AI', offline: 'Suggested by the offline generator' };

  /**
   * Who wrote a take, from what the draft recorded when it was added (its `meta.botOptions`):
   * nothing for the author, 'ai' or 'offline' for a suggestion. Drafts from before sources were
   * recorded marked suggestions `true`; they came from AI.
   */
  function takeSource(record) {
    if (!record) return 'you';
    return record === 'offline' ? 'offline' : 'ai';
  }

  /** The source to record for suggestions, from the answer that brought them. */
  function suggestionSource(result) {
    return result && result.source === 'offline' ? 'offline' : 'ai';
  }

  /** Who wrote a take ("you", "suggested by AI", "suggested offline"), and "showing" for the take on the page. */
  function takeLabel(source, isShowing) {
    return LABELS[source] + (isShowing ? ' · showing' : '');
  }

  /** A take's mark's tooltip: who wrote it. */
  function takeTitle(source) {
    return TITLES[source];
  }

  /** A link's or a new thought's Markdown: group 1 is its words. */
  var WORDS_IN = /\[((?:\\.|[^\]\\\n[])+)\](?:\([^()\s]+\)|\{\.newthought\})/g;

  /** A take without the marks of its formats. */
  function unmarked(take) { return InlineRuns.withoutScripts(InlineRuns.wordsOnly(take)).replace(/\*\*|__|~~|[*`]/g, ''); }

  /** A take as plain words, clipped to the Keep button's length at a space. */
  function clipTake(take) {
    var text = unmarked(String(take == null ? '' : take).replace(WORDS_IN, '$1')).replace(/\s+/g, ' ').trim();
    if (text.length <= KEEP_CHARS) return text;
    var cut = text.slice(0, KEEP_CHARS);
    var space = cut.lastIndexOf(' ');
    return (space > 0 ? cut.slice(0, space) : cut) + '…';
  }

  /** The main action, named for what it keeps: Keep “earlier”. */
  function keepLabel(take) {
    var text = clipTake(take);
    return text ? 'Keep “' + text + '”' : 'Keep this take';
  }

  function words(text) {
    return String(text == null ? '' : text).split(/\s+/).filter(Boolean);
  }

  /** The longest common run's lengths: table[i][j] for a's words from i and b's from j. */
  function commonTable(a, b) {
    var table = [];
    for (var i = a.length; i >= 0; i -= 1) {
      table[i] = [];
      for (var j = b.length; j >= 0; j -= 1) {
        if (i === a.length || j === b.length) table[i][j] = 0;
        else if (a[i] === b[j]) table[i][j] = table[i + 1][j + 1] + 1;
        else table[i][j] = Math.max(table[i + 1][j], table[i][j + 1]);
      }
    }
    return table;
  }

  function pushWord(segments, text, change) {
    var last = segments[segments.length - 1];
    if (last && last.change === change) last.text += ' ' + text;
    else segments.push({ text: text, change: change });
  }

  /**
   * A take's words against the showing take's (slice U11a, 1A): `{ text, change }` segments,
   * `same`, `added` (in this take only) or `cut` (in the showing take only), cuts before additions.
   */
  function wordDiff(showing, take) {
    var a = words(showing);
    var b = words(take);
    var table = commonTable(a, b);
    var segments = [];
    var i = 0;
    var j = 0;
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) {
        pushWord(segments, a[i], 'same');
        i += 1;
        j += 1;
      } else if (j === b.length || (i < a.length && table[i + 1][j] >= table[i][j + 1])) {
        pushWord(segments, a[i], 'cut');
        i += 1;
      } else {
        pushWord(segments, b[j], 'added');
        j += 1;
      }
    }
    return segments;
  }

  /** More's link item (slice U11a, 5B1): plain words for linking a choice, or for undoing it. */
  function chordLabel(group) {
    return group ? 'Stop switching with other choices (#' + group + ')' : 'Switch with other choices…';
  }

  var CHORD_NOTE = 'Tie this choice to others in the draft, so switching one switches them all (a name used in three places).';
  var CHORDED_NOTE = 'Switching it switches the others linked to it. One with a different number of takes switches only to the same words.';

  /** The link item's note: what linking does, or, once linked, which choices follow (linkedPlace). */
  function chordNote(group) {
    return group ? CHORDED_NOTE : CHORD_NOTE;
  }

  /**
   * The take a linked choice shows when another in its link is switched (stream #188, linked-remove):
   * `takes` and `place` are the switched choice's, `own` and `showing` the follower's. The draft
   * records no pairs, so takes match by place while the lists are as long as each other. Once a take is
   * removed from one, or added, places no longer say which goes with which: the follower shows the
   * same words if it has them, and otherwise stays as it is.
   */
  function linkedPlace(takes, place, own, showing) {
    if (own.length === takes.length) return place;
    var same = own.indexOf(takes[place]);
    return same === -1 ? showing : same;
  }
  var NAME_CHARS = 20;

  function listWords(names) {
    if (names.length === 1) return names[0];
    return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }

  /** More's set-aside item's note: which take is kept and which go to Overflow. */
  function asideNote(showing, others) {
    var kept = 'Keeps “' + clipTake(showing) + '”';
    if (!others.length) return kept + '; there are no other takes to set aside.';
    var names = others.map(clipTake);
    var long = names.some(function (n) { return n.length > NAME_CHARS || /…$/.test(n); });
    var one = others.length === 1;
    var moved = long ? (one ? 'the other take' : 'the ' + others.length + ' other takes') : listWords(names);
    return kept + ' and moves ' + moved + ' to Overflow, in case you want ' + (one ? 'it' : 'them') + ' later.';
  }

  /**
   * The words of a take typed in the takes list's last row, their spaces folded; nothing for a blank
   * row or "??", which asks for suggestions as the row's Return does.
   */
  function typedTake(typed) {
    var text = String(typed == null ? '' : typed).replace(/\s+/g, ' ').trim();
    if (text === '??' || text.indexOf('?? ') === 0) return '';
    return text;
  }

  /**
   * Whether ?? has anything to offer (writing help item 6, the owner's decision of 13 December
   * 2026: nothing is shown that isn't available): an AI provider is set up (a key, or Ollama,
   * which needs none), or the offline generator has a take for the words.
   */
  function canSuggest(settings, offline) {
    var s = settings || {};
    var ai = Boolean(s.provider) && s.provider !== 'none' && (Boolean(s.apiKey) || s.provider === 'ollama');
    return ai || (offline || []).length > 0;
  }

  var RETURN_INPUTS = { insertLineBreak: true, insertParagraph: true };

  /** Enter with Shift, Mod or Alt held: a line break or Keep, not a Return (slice U10). */
  function heldEnter(ev) {
    return ev.key === 'Enter' && Boolean(ev.shiftKey || ev.metaKey || ev.ctrlKey || ev.altKey);
  }

  /**
   * Whether an event is a Return in a take (slice U10): a plain Enter keydown, or, from Safari's
   * on-screen keyboard, which may send no usable keydown, a beforeinput asking for a line break,
   * unless `held` says it follows a held Enter's keydown. Never the Return that ends a composition.
   */
  function isReturn(ev, held) {
    if (!ev || ev.isComposing) return false;
    if (ev.type === 'beforeinput') return !held && RETURN_INPUTS[ev.inputType] === true;
    return ev.key === 'Enter' && ev.keyCode !== 229 && !heldEnter(ev);
  }

  /**
   * The add box's placeholder: it mentions ?? only when ?? has a take to offer (issue #21, U11b;
   * #22's rule that nothing unavailable is shown).
   */
  function addPlaceholder(offered) {
    return offered ? 'Add another take, or ?? to ask for one' : 'Add another take';
  }

  /**
   * A new take, not yet written (review of 23 December 2026, ED-05): two takes the same, the second
   * a place kept for the first one typed. The takes are compared exactly as stored, so two that only
   * read the same are both the writer's (stream #188, takes-untouched). So are a linked choice's
   * (`link`): the app links none itself, and they match the other choices' by place.
   */
  function isUntouched(takes, link) {
    return !link && takes.length === 2 && takes[0] === takes[1];
  }

  /*
   * The Lab's "Try a shorter take" (the focused-writing review's FW-11): the list says what to do,
   * each row says which it is and how long, and the main button keeps the copy.
   */
  var SHORTER_NOTE = 'Shorten the copy. The first stays as it is until you keep one.';
  var KEEP_SHORTER = 'Keep the shorter take';

  /** A shorter take's row: "as written · 27 words", "yours · 16 words · showing". */
  function shorterLabel(index, take, isShowing) {
    var count = words(unmarked(take == null ? '' : take)).length;
    return (index === 0 ? 'as written' : 'yours') + ' · ' + count + (count === 1 ? ' word' : ' words') + (isShowing ? ' · showing' : '');
  }

  /*
   * Words a take can't hold (stream #188, takes-marks; the rule is Core.takeHolds): what the list says
   * by the field, what a refused take says, and what is said once the words are in Overflow.
   */
  var WHY_NOT = 'Usually it is a { or } without its pair, ||, or a > at the start.';

  /** By the field: `kept` is what the draft still has there, or null for a take not yet added. */
  function heldNote(kept) {
    if (kept === null) return 'These words can’t be a take as they are. ' + WHY_NOT;
    var still = clipTake(kept) ? 'It still has “' + clipTake(kept) + '”. ' : 'It still has the take empty. ';
    return 'The draft can’t keep these words as a take. ' + still + WHY_NOT;
  }

  function refusedNote(words) {
    return '“' + clipTake(words) + '” can’t be a take. ' + WHY_NOT;
  }

  /** Said of words that can't be ghosted (Core.newGhostHolds). */
  function notGhostedNote(words) {
    if (String(words).indexOf('~>') !== -1) return '“' + clipTake(words) + '” can’t be ghosted: words with ~> in them would be read as typed text.';
    return '“' + clipTake(words) + '” can’t be ghosted. Usually it is a {, {~~ or ~~} in this paragraph, which would be read with the ghost’s own marks.';
  }

  function movedNote(wordings) {
    if (wordings.length === 1) return '“' + clipTake(wordings[0]) + '” can’t be a take, so it’s in Overflow';
    return wordings.length + ' takes couldn’t be stored, so they’re in Overflow';
  }

  var WriteOnAlternatives = {
    heldNote: heldNote,
    refusedNote: refusedNote,
    notGhostedNote: notGhostedNote,
    movedNote: movedNote,
    addPlaceholder: addPlaceholder,
    isUntouched: isUntouched,
    SHORTER_NOTE: SHORTER_NOTE,
    KEEP_SHORTER: KEEP_SHORTER,
    shorterLabel: shorterLabel,
    GAP: GAP,
    MARGIN: MARGIN,
    ARROW_INSET: ARROW_INSET,
    placeBeside: placeBeside,
    sentenceAround: sentenceAround,
    takeSource: takeSource,
    suggestionSource: suggestionSource,
    takeLabel: takeLabel,
    takeTitle: takeTitle,
    keepLabel: keepLabel,
    wordDiff: wordDiff,
    chordLabel: chordLabel,
    chordNote: chordNote,
    linkedPlace: linkedPlace,
    asideNote: asideNote,
    typedTake: typedTake,
    canSuggest: canSuggest,
    isReturn: isReturn,
    heldEnter: heldEnter
  };

  root.WriteOnAlternatives = WriteOnAlternatives;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnAlternatives;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
