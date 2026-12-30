/*
 * Write_On channel previews (clear writing and marketing, slice CM8, issue #42)
 * Where the draft gets cut off before a reader opens it: above the LinkedIn feed's "see more"
 * fold, in an email inbox row (subject and preview text), in a search result (a title of about 60
 * characters and a description of about 155) and in the Ghost excerpt (Ghost takes up to 300).
 * The limits are typical, not exact: each place cuts by width as well as count, and changes it
 * from time to time, so the notes say "about". Counts only: nothing is fetched or sent.
 *
 * Built from the draft (its title, the Ghost excerpt, the LinkedIn post text and the opening
 * paragraphs) and the brief (its one thing, shown beside them to set them against). Pure:
 * src/channels-ui.js reads the fields and draws the previews on a linked copy's card.
 */
(function (root) {
  'use strict';

  var LIMITS = {
    linkedinChars: 210,
    linkedinLines: 3,
    subject: 60,
    inboxPreview: 90,
    searchTitle: 60,
    searchDescription: 155,
    ghostExcerpt: 300
  };

  /** Enough of the opening for the longest preview, with room to cut at a word. */
  var OPENING_ENOUGH = 400;
  /** A cut backs up to the last space only this far; past it, the word itself is cut. */
  var WORD_BACKUP = 0.6;
  var ELLIPSIS = '…';

  function chars(text) {
    return Array.from(typeof text === 'string' ? text : '');
  }

  /** Characters, not UTF-16 units: an emoji counts once. */
  function length(text) {
    return chars(text).length;
  }

  function oneLine(text) {
    return (typeof text === 'string' ? text : '').replace(/\s+/g, ' ').trim();
  }

  /** The first `limit` characters, backed up to the last space when it is near enough. */
  function head(list, limit) {
    var kept = list.slice(0, limit);
    var space = -1;
    for (var i = kept.length - 1; i >= 0; i -= 1) {
      if (/\s/.test(kept[i])) { space = i; break; }
    }
    if (space >= limit * WORD_BACKUP) kept = kept.slice(0, space);
    return kept.join('').replace(/\s+$/, '');
  }

  /** A single-line place (a subject, a title, a description): what shows, and the count. */
  function cut(text, limit) {
    var line = oneLine(text);
    var list = chars(line);
    var over = list.length > limit;
    return {
      shown: over ? head(list, limit) + ELLIPSIS : line,
      count: list.length,
      limit: limit,
      cut: over,
      empty: list.length === 0
    };
  }

  /** The LinkedIn feed: three lines, blank ones included, or about 210 characters, whichever is first. */
  function linkedinFold(text) {
    var post = (typeof text === 'string' ? text : '').replace(/\r\n?/g, '\n').trim();
    var lines = post.split('\n');
    var top = lines.slice(0, LIMITS.linkedinLines).join('\n');
    var list = chars(top);
    var byChars = list.length > LIMITS.linkedinChars;
    var shown = byChars ? head(list, LIMITS.linkedinChars) : top.replace(/\s+$/, '');
    var isCut = byChars || lines.length > LIMITS.linkedinLines;
    return {
      shown: isCut ? shown + ELLIPSIS : shown,
      count: length(shown),
      total: length(post),
      limit: LIMITS.linkedinChars,
      cut: isCut,
      empty: post === ''
    };
  }

  /** The opening paragraphs' text, one line, until there is enough for every preview. */
  function opening(paragraphs) {
    var out = '';
    (Array.isArray(paragraphs) ? paragraphs : []).some(function (p) {
      var text = oneLine(p && p.text);
      if (text) out = out ? out + ' ' + text : text;
      return length(out) >= OPENING_ENOUGH;
    });
    return out;
  }

  function named(id, label, part, extra) {
    return Object.assign({ id: id, label: label }, part, extra || {});
  }

  /** What a search result, an inbox row and the Ghost excerpt show: the excerpt, or else the opening. */
  function summarySource(excerpt, openingText) {
    return oneLine(excerpt) ? { text: excerpt, from: 'excerpt' } : { text: openingText, from: 'opening' };
  }

  function ghostPart(source) {
    var c = cut(source.text, LIMITS.ghostExcerpt);
    return named('excerpt', 'Excerpt', c, { from: source.from, over: source.from === 'excerpt' && c.cut });
  }

  /**
   * Every channel's preview: { oneThing, channels: [{ id, label, parts: [{ id, label, shown,
   * count, limit, cut, empty, from?, over?, total? }] }] }. Input: { title, excerpt, linkedin,
   * opening, brief } (the brief as Brief.forChecks gives it, or null).
   */
  function previews(input) {
    var i = input || {};
    var source = summarySource(i.excerpt, i.opening);
    var from = { from: source.from };
    return {
      oneThing: oneLine(i.brief && i.brief.oneThing),
      channels: [
        { id: 'linkedin', label: 'LinkedIn feed', parts: [named('fold', 'Post', linkedinFold(i.linkedin))] },
        { id: 'email', label: 'Email inbox', parts: [
          named('subject', 'Subject', cut(i.title, LIMITS.subject)),
          named('preview', 'Preview text', cut(source.text, LIMITS.inboxPreview), from)
        ] },
        { id: 'search', label: 'Search result', parts: [
          named('title', 'Title', cut(i.title, LIMITS.searchTitle)),
          named('description', 'Description', cut(source.text, LIMITS.searchDescription), from)
        ] },
        { id: 'ghost', label: 'Ghost excerpt', parts: [ghostPart(source)] }
      ]
    };
  }

  function foldNote(p) {
    if (!p.cut) return p.count + ' characters, all above “see more”';
    return p.count + ' of ' + p.total + ' characters above “see more”';
  }

  function openingNote(p) {
    if (p.empty) return 'Empty: write an opening or an excerpt';
    if (p.cut) return 'No excerpt: Ghost uses the opening, cut after about ' + p.limit;
    return 'No excerpt: Ghost uses the opening, ' + p.count + ' of up to ' + p.limit + ' characters';
  }

  /** One line under a part: its count against its limit. */
  function note(p) {
    if (p.id === 'fold') return foldNote(p);
    if (p.from === 'opening' && p.limit === LIMITS.ghostExcerpt) return openingNote(p);
    if (p.empty) return 'Empty';
    if (p.over) return p.count + ' characters: Ghost takes up to ' + p.limit + ', so it won’t save this excerpt';
    if (p.cut) return p.count + ' characters: cut after about ' + p.limit;
    return p.count + ' of about ' + p.limit + ' characters: shown whole';
  }

  var WriteOnChannelPreview = {
    LIMITS: LIMITS,
    length: length,
    cut: cut,
    linkedinFold: linkedinFold,
    opening: opening,
    previews: previews,
    note: note
  };

  root.WriteOnChannelPreview = WriteOnChannelPreview;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnChannelPreview;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
