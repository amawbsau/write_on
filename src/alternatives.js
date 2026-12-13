/*
 * Write_On Alternatives
 * Pure decisions behind the alternatives popover (docs/reviews/2026-12-11-ui-slices.md, slice 7):
 * where it sits beside the word (under it, with a pointer, inside the viewport), each take read
 * in its sentence, the labels it shows, and who wrote each take (slice 15d).
 */
(function (root) {
  'use strict';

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

  /** The main action, named for what it keeps: Keep “earlier”. */
  function keepLabel(take) {
    var text = String(take == null ? '' : take).replace(/\*\*|__|~~|[*`]/g, '').replace(/\s+/g, ' ').trim();
    if (!text) return 'Keep this take';
    if (text.length > KEEP_CHARS) {
      var cut = text.slice(0, KEEP_CHARS);
      var space = cut.lastIndexOf(' ');
      text = (space > 0 ? cut.slice(0, space) : cut) + '…';
    }
    return 'Keep “' + text + '”';
  }

  /** The popover's heading: "Word · 3 takes". */
  function scopeTitle(scope, count) {
    return scope.charAt(0).toUpperCase() + scope.slice(1) + ' · ' + count + (count === 1 ? ' take' : ' takes');
  }

  /**
   * What the page previews while a take is typed in the takes list's last row (slice 15f): the
   * words with their spaces folded, or nothing for a blank row or "??", which asks for suggestions
   * as the row's Return does.
   */
  function typedPreview(typed) {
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

  var WriteOnAlternatives = {
    addPlaceholder: addPlaceholder,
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
    scopeTitle: scopeTitle,
    typedPreview: typedPreview,
    canSuggest: canSuggest,
    isReturn: isReturn,
    heldEnter: heldEnter
  };

  root.WriteOnAlternatives = WriteOnAlternatives;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnAlternatives;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
