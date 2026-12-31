/*
 * Write_On Overflow cards that hold whole paragraphs (stream #188, sweep-whole; docs/adr/0075)
 * A paragraph sent to Overflow takes its other takes and its ghosted text with it, and Use gives
 * back the paragraph it was. A card is still one text. When the words showing are the whole of the
 * paragraph, the card is those words, as it always was. When they aren't, its first line is a mark,
 *   <!-- kept whole -->
 * and under it the paragraphs stand as the working .md writes them. The few that way of writing
 * can't give back exactly are in the mark itself, as JSON. A card without the mark, or whose text
 * isn't just what this module writes, is plain words and is used as it always was.
 * Pure: text and blocks in, text and blocks out.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore || require('./core.js');

  var MARK = /^<!-- kept whole(?: (\[.*\]))? -->(?:\n|$)/;
  // The comments that cut a working .md into sections and cards: never written as they are in a card this module marks.
  var CUTS = /<!--\s*(?:card|overflow|overflow-notes|references|writeon-images)\s*-->/;
  var TYPES = /^(?:p|h[1-6]|quote|ul|ol|code|table|hr)$/;

  /** What a block is, apart from its id: what a card must give back. Spaces round a take go, as in a saved file. */
  function facts(b) {
    return {
      type: b.type,
      variants: b.variants.map(function (v) { return b.type === 'code' ? String(v) : String(v).trim(); }),
      activeVariant: b.activeVariant || undefined,
      ghosted: b.ghosted || undefined,
      fullwidth: b.fullwidth || undefined,
      indent: b.indent || undefined,
      start: b.start === 1 ? undefined : b.start,
      lang: b.lang || undefined
    };
  }

  function factsJson(blocks) {
    return JSON.stringify(blocks.map(facts));
  }

  function isFacts(f) {
    return Boolean(f) && TYPES.test(f.type) && Array.isArray(f.variants) && f.variants.length > 0;
  }

  /** The blocks a mark's JSON holds, or none when it was changed by hand into something else. */
  function fromJson(json) {
    var list;
    try {
      list = JSON.parse(json);
    } catch (_) {
      return [];
    }
    if (!list.every(isFacts)) return [];
    return list.map(function (f) {
      return Object.assign(Core.createBlock(f.type), JSON.parse(factsJson([f]))[0]);
    });
  }

  /** The blocks as a marked card: under the mark as the working .md has them, or, where that wouldn't read back the same, in it. */
  function marked(blocks) {
    var json = factsJson(blocks);
    var md = Core.writeBlocks(fromJson(json), true); // without the spaces at a paragraph's end, which reading it back drops
    if (!CUTS.test(md) && factsJson(Core.readBlocks(md, true)) === json) return '<!-- kept whole -->\n' + md;
    // Escaped, nothing in it ends the comment or the line.
    return '<!-- kept whole ' + json.replace(/[>\u2028\u2029]/g, function (ch) { return '\\u' + ('000' + ch.charCodeAt(0).toString(16)).slice(-4); }) + ' -->';
  }

  /** The paragraphs a marked card holds, or null for a card that is plain words. */
  function wholeOf(text) {
    var mark = MARK.exec(text);
    if (!mark) return null;
    var blocks = mark[1] ? fromJson(mark[1]) : Core.readBlocks(text.slice(mark[0].length), true);
    return blocks.length && blocks.every(faceOf) && marked(blocks) === text ? blocks : null;
  }

  function cleanOf(block) {
    return Core.resolveCleanBlocks({ blocks: [block] }, { keepNotes: true, keepMarks: true, citations: 'keep' })[0];
  }

  /** Every take of the words in a paragraph, one after another, in the place of the one showing. */
  function everyTake(md) {
    return Core.parseInlineTokens(md).map(function (tok) {
      return tok.kind === 'alt' ? tok.options.join(' ') : Core.serializeInlineTokens([tok]);
    }).join('');
  }

  /** The words a block shows, as clean text; where it shows none, its first take that has some, or else its ghosted words, or the takes not showing. */
  function faceOf(block) {
    var takes = [Core.shownVariant(block)].concat(block.variants);
    takes = takes.concat(takes.map(function (take) { return String(take).replace(/\{~~([\s\S]*?)~~\}/g, '$1'); }));
    takes = takes.concat(takes.map(everyTake));
    for (var i = 0; i < takes.length; i += 1) {
      var clean = cleanOf(Object.assign({}, block, { variants: [takes[i]], activeVariant: 0, ghosted: false, fullwidth: false }));
      if (clean && clean.text.trim()) return clean;
    }
    return null;
  }

  function wordsOf(blocks) {
    return Core.cleanMarkdownOf(blocks.map(faceOf)).trim();
  }

  /** The card's text for these blocks, or '' when they hold no words: plain when that is all there is to them, else marked. */
  function write(blocks) {
    var held = blocks.filter(faceOf);
    if (!held.length) return '';
    var plain = wordsOf(held);
    return !CUTS.test(plain) && factsJson(read(plain)) === factsJson(held) ? plain : marked(held);
  }

  /** The blocks Use puts in the page: the paragraphs the card holds, or its plain words as one paragraph. */
  function read(text) {
    var whole = wholeOf(text);
    if (whole) return whole;
    var words = Core.stripBlockPrefix(text);
    return [Core.createBlock(words.type, [words.text])];
  }

  /** The words a card shows: a plain card's are its text. */
  function shown(text) {
    var whole = wholeOf(text);
    return whole ? wordsOf(whole) : text;
  }

  /** What a card gives another app: what it shows, less its notes to develop and its terms' brackets (ADR 0097), unless a note is all it is. */
  function given(text) {
    var words = shown(text).split('\n').map(Core.withoutMarks).join('\n');
    return words.trim() ? words : shown(text);
  }

  /** What a block holds beside the words it shows: how many other takes, and whether it has ghosted text. */
  function besides(block) {
    var tokens = block.type === 'code' ? [] : Core.parseInlineTokens(Core.shownVariant(block));
    return tokens.reduce(function (sum, tok) {
      if (tok.kind === 'alt') sum.takes += tok.options.length - 1;
      if (tok.kind === 'ghost') sum.ghosted = true;
      return sum;
    }, { takes: block.variants.length - 1, ghosted: Boolean(block.ghosted) });
  }

  /** The quiet line under a card that holds more than it shows ("With 2 other takes and ghosted text"), or ''. */
  function more(text) {
    var held = (wholeOf(text) || []).map(besides);
    var takes = held.reduce(function (n, h) { return n + h.takes; }, 0);
    var parts = [];
    if (takes) parts.push(takes + (takes === 1 ? ' other take' : ' other takes'));
    if (held.some(function (h) { return h.ghosted; })) parts.push('ghosted text');
    return parts.length ? 'With ' + parts.join(' and ') : '';
  }

  /** What Edit shows: a plain card's text, or a whole paragraph as the working .md writes it, so nothing the card holds is out of sight. */
  function editable(text) {
    var whole = wholeOf(text);
    return whole ? Core.writeBlocks(whole) : text;
  }

  /** The card's text once Edit's box holds `value`. Left as it was, or emptied of words, the card doesn't change. */
  function edited(text, value) {
    if (value === editable(text).trim()) return text;
    return (wholeOf(text) ? write(Core.readBlocks(value)) : value) || text;
  }

  /** Line breaks with nothing after them: without its line's end, a break's own backslash would be a letter. */
  var LAST_BREAKS = /(?<!\\)((?:\\\\)*)(?:\\\n\s*)+$/;

  /** Part of a block's words, cut out of it: a paragraph with the takes and ghosted text in it, or a piece of code. */
  function part(block, md) {
    if (block.type !== 'code') return Core.createBlock('p', [md.replace(LAST_BREAKS, '$1').trim()]);
    return Object.assign(Core.createBlock('code', [md.replace(/\n$/, '')]), block.lang ? { lang: block.lang } : {});
  }

  var WriteOnOverflowCards = {
    write: write,
    read: read,
    shown: shown,
    given: given,
    more: more,
    editable: editable,
    edited: edited,
    part: part
  };

  root.WriteOnOverflowCards = WriteOnOverflowCards;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnOverflowCards;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
