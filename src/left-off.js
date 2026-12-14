/*
 * Write_On Where You Left Off
 * The place of the last edit in each draft, so that opening the draft puts the caret back there
 * and shows the last line written, faintly (slice K5 of the Keep writing stream, issue #26). The
 * book is { places: { [docId]: { block, offset } } }: a block id and a character offset into that
 * block's text, nothing of the text itself. The page keeps it under its own key on the device; it
 * is not part of a draft, so it goes into no export and no sync. Pure.
 */
(function (root) {
  'use strict';

  var LINE_LIMIT = 120;
  // The note "You left off at …" fades by itself this long after it shows (slice K7).
  var FADE_AFTER_MS = 8000;
  // The end of a sentence: its stop, any closing quotes or brackets, then a space.
  var SENTENCE_END = /[.!?…]["'”’)\]]*\s+/g;

  function emptyBook() {
    return { places: {} };
  }

  function isOffset(n) {
    return typeof n === 'number' && Number.isFinite(n) && n >= 0;
  }

  function cleanPlace(place) {
    if (!place || typeof place.block !== 'string' || !place.block || !isOffset(place.offset)) return null;
    return { block: place.block, offset: Math.floor(place.offset) };
  }

  function readJson(raw) {
    try {
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  /** The stored book, keeping only well-formed places; anything unreadable is an empty book. */
  function parse(raw) {
    var parsed = typeof raw === 'string' && raw ? readJson(raw) : null;
    var places = parsed && !Array.isArray(parsed) && parsed.places;
    var book = emptyBook();
    if (!places || typeof places !== 'object') return book;
    Object.keys(places).forEach(function (docId) {
      var place = cleanPlace(places[docId]);
      if (place) book.places[docId] = place;
    });
    return book;
  }

  function serialize(book) {
    return JSON.stringify(book);
  }

  function withPlaces(places) {
    return { places: places };
  }

  /** A new book with the draft's place at `offset` in block `blockId`; the same book if nothing changes. */
  function remember(book, docId, blockId, offset) {
    var place = cleanPlace({ block: blockId, offset: offset });
    if (!docId || !place) return book;
    var old = book.places[docId];
    if (old && old.block === place.block && old.offset === place.offset) return book;
    var places = Object.assign({}, book.places);
    places[docId] = place;
    return withPlaces(places);
  }

  /** A new book without the places of drafts that `keep` refuses; the same book if none goes. */
  function filter(book, keep) {
    var ids = Object.keys(book.places);
    var kept = ids.filter(keep);
    if (kept.length === ids.length) return book;
    var places = {};
    kept.forEach(function (id) {
      places[id] = book.places[id];
    });
    return withPlaces(places);
  }

  function forget(book, docId) {
    return filter(book, function (id) {
      return id !== docId;
    });
  }

  /** Only the places of the drafts in `docIds`. */
  function prune(book, docIds) {
    return filter(book, function (id) {
      return docIds.indexOf(id) !== -1;
    });
  }

  /** The start of the last sentence in `text`: just after the last sentence end that isn't its own end. */
  function lastSentenceStart(text) {
    var start = 0;
    var m;
    SENTENCE_END.lastIndex = 0;
    while ((m = SENTENCE_END.exec(text)) !== null) {
      if (m.index + m[0].length < text.length) start = m.index + m[0].length;
    }
    return start;
  }

  function shorten(line) {
    if (line.length <= LINE_LIMIT) return line;
    var tail = line.slice(line.length - LINE_LIMIT);
    var space = tail.indexOf(' ');
    return '…' + (space === -1 ? tail : tail.slice(space + 1));
  }

  /** The last sentence or line written before `offset` in `text`, trimmed, its end kept if long. */
  function lastLine(text, offset) {
    var before = String(text || '').slice(0, offset).replace(/\s+$/, '');
    var line = before.slice(before.lastIndexOf('\n') + 1);
    return shorten(line.slice(lastSentenceStart(line)).trim());
  }

  /** The last line before the caret, looking back through earlier blocks while there is none. */
  function lineBefore(blocks, index, offset) {
    var line = lastLine(blocks[index].text, offset);
    for (var i = index - 1; !line && i >= 0; i -= 1) {
      line = lastLine(blocks[i].text, String(blocks[i].text || '').length);
    }
    return line;
  }

  /**
   * Where the draft was left off, given its blocks as [{ id, text }]: { blockId, offset, line }
   * with the offset clamped to the block's text, or null with no place or its block gone.
   */
  function placeIn(book, docId, blocks) {
    var place = book.places[docId];
    if (!place) return null;
    var index = blocks.findIndex(function (b) {
      return b.id === place.block;
    });
    if (index === -1) return null;
    var offset = Math.min(place.offset, String(blocks[index].text || '').length);
    return { blockId: place.block, offset: offset, line: lineBefore(blocks, index, offset) };
  }

  /** How long the note shows before it fades by itself: none while the setting is off. */
  function fadeDelay(settingOn) {
    return settingOn === true ? FADE_AFTER_MS : null;
  }

  /**
   * Whether an input clears the note: only one that changed the draft's text since the note showed
   * (`shownText`, null with no note), not a caret move or a selection.
   */
  function clearsNote(shownText, nowText) {
    return typeof shownText === 'string' && shownText !== nowText;
  }

  var WriteOnLeftOff = {
    LINE_LIMIT: LINE_LIMIT,
    FADE_AFTER_MS: FADE_AFTER_MS,
    fadeDelay: fadeDelay,
    clearsNote: clearsNote,
    parse: parse,
    serialize: serialize,
    remember: remember,
    forget: forget,
    prune: prune,
    lastLine: lastLine,
    placeIn: placeIn
  };

  root.WriteOnLeftOff = WriteOnLeftOff;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnLeftOff;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
