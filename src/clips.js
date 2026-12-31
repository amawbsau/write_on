/*
 * Write_On's Cut, Copy and Paste, their rules (stream #188, cut-keeps; docs/adr/0089): whether the clipboard
 * still holds the words the page keeps in memory as they were written, what those words would lose as plain
 * text, and linked takes kept apart. Pure: text and blocks in, text out. The handlers are src/clip-ui.js.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore || require('./core.js');

  /** A selection's words as a browser writes them on the clipboard: plain spaces, and maths in plain letters. */
  function plainWords(text) {
    return String(text).replace(/\u00a0/g, ' ').replace(/[\u{1D400}-\u{1D7FF}]/gu, function (ch) { return ch.normalize('NFKC'); });
  }

  function spaced(text) { return plainWords(text).replace(/[\u200B\u2060]/g, '').replace(/\s+/g, ' ').trim(); }

  /** Whether two texts hold the same words: browsers and systems each write line ends and spaces their own way. */
  function same(one, other) { return spaced(one) === spaced(other); }

  /** Whether a paragraph's text holds a take, ghosted words, a note to develop or a term, which its words alone don't. */
  function holdsMore(md) {
    return Core.withoutMarks(md) !== String(md) || Core.parseInlineTokens(md).some(function (tok) { return tok.kind === 'alt' || tok.kind === 'ghost'; });
  }

  /** Whether any of these paragraphs has something that isn't in the Markdown of what shows: other takes, ghosted text. */
  function blocksHoldMore(blocks) {
    return blocks.some(function (b) {
      return b.variants.length > 1 || Boolean(b.ghosted) || (b.type !== 'code' && holdsMore(Core.shownVariant(b)));
    });
  }

  /** How many takes of each linked group a paragraph's text holds. */
  function groups(md) {
    return Core.parseInlineTokens(md).reduce(function (count, tok) {
      if (tok.chordGroup) count[tok.chordGroup] = (count[tok.chordGroup] || 0) + 1;
      return count;
    }, {});
  }

  function unused(taken) {
    var n = 1;
    while (taken[n]) n += 1;
    taken[n] = true;
    return String(n);
  }

  /**
   * Words pasted into a paragraph, `there`: linked takes whose number is in use there get one of their own, so
   * that they don't flip with others. `left` is what a cut left in this paragraph (null for any other): while
   * no more takes have that number than then, the words are only being put back, and stay linked.
   */
  function ownGroups(md, there, left) {
    var now = groups(there);
    var was = left === null ? {} : groups(left);
    var taken = Object.assign({}, now, groups(md));
    var renamed = {};
    if (!Object.keys(groups(md)).some(function (g) { return now[g] && now[g] !== was[g]; })) return md;
    return Core.serializeInlineTokens(Core.parseInlineTokens(md).map(function (tok) {
      var g = tok.chordGroup;
      if (!g || !now[g] || now[g] === was[g]) return tok;
      renamed[g] = renamed[g] || unused(taken);
      return Object.assign({}, tok, { chordGroup: renamed[g] });
    }));
  }

  /** The draft's pictures these paragraphs show, by id. */
  function pictures(blocks, images) {
    var out = {};
    var held = images || {};
    (JSON.stringify(blocks).match(/wo-img:\/\/[A-Za-z0-9_-]+/g) || []).forEach(function (src) {
      var id = src.slice('wo-img://'.length);
      if (held[id]) out[id] = Object.assign({}, held[id]);
    });
    return out;
  }

  /** Whether a browser's HTML shows the pictures of these words, by the page's own attribute: a picture with no words round it is known by nothing else. */
  function samePictures(md, html) {
    var found = Array.from(md.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g));
    return found.length > 0 && found.every(function (m) { return html.indexOf('data-img-src="' + encodeURIComponent(m[1]) + '"') !== -1; });
  }

  /** Whether a line names a picture and says no more: its address, or its file's name, with or without the ending. */
  function namesPicture(line, names) {
    return /^(?:https?|file|data|blob):\S+$/i.test(line) || names.some(function (name) { return line === name || line === name.replace(/\.[^.]+$/, ''); });
  }

  /**
   * Whether a clipboard that holds a picture is of words, and the picture only shows them, as a spreadsheet's
   * cells come: `shown`, the words its HTML shows (null without any), or `text`, when that says more than which
   * picture it is. A copied picture brings an img with no words, its address, or the names of its files.
   */
  function wordsWithPicture(text, shown, names) {
    var lines = String(text).split(/[\r\n]+/).map(function (line) { return line.trim(); }).filter(Boolean);
    if (!lines.length || shown !== null) return lines.length > 0 && shown.trim() !== '';
    return !lines.every(function (line) { return namesPicture(line, names); });
  }

  var WriteOnClips = {
    blocksHoldMore: blocksHoldMore,
    ownGroups: ownGroups,
    pictures: pictures,
    plainWords: plainWords,
    same: same,
    samePictures: samePictures,
    wordsWithPicture: wordsWithPicture
  };

  root.WriteOnClips = WriteOnClips;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnClips;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
