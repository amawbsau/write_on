/*
 * Write_On: several windows on the same stored drafts (docs/adr/0081). Each window holds every draft
 * and stores them all, so before it writes it joins what another window stored since: `join` takes
 * the drafts here, those stored now and those this window last knew stored, draft by draft and field
 * by field. A field changed on one side only is that side's. Words changed on both make two drafts,
 * as a sync conflict does; every window that sees the two makes the same two, so they settle at once.
 * Pure: src/windows-ui.js reads, writes and draws.
 *
 * A browser passes localStorage between its processes a moment late, so another window may have
 * stored without seeing what this one had just stored. So a window remembers the last moment: what it
 * knew stored (a value from there is no change of the other's) and what it wrote itself (which another
 * version that shows no sign of it can't replace). The window that wrote the words is the one that keeps them.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore || require('./core.js');

  // Another window has what this one stored by then: every save looks at what is stored first. A writer
  // who goes from one window to the other takes longer.
  var LATE_MS = 300;

  // Two edits closer than this are from two windows, neither having seen the other’s: one window’s saves are further
  // apart (180 ms), and a write that is late, after the wait for its save, can take more than half of it.
  var MOMENT_MS = 100;

  // What saving notes by itself: joined in its own way, and never a change of the writer's.
  var BOOKS = {
    updatedAt: later,
    editedAt: later,
    'meta.historySnapshots': joinSnapshots,
    'meta.sessionStats': function (v) { return v.here; },
    'meta.fileMark': function (v) { return v.here; }
  };
  // Where a draft is and how it is marked, not words: changed on both sides, the later-edited draft's stands.
  var CHOICES = ['createdAt', 'filePath', 'meta.folder', 'meta.tags', 'meta.finished', 'meta.finishedAt', 'meta.deletedAt',
    'meta.wayOut', 'meta.targetWords', 'meta.botOptions', 'meta.ghostPost', 'meta.pieceKind', 'meta.pageMark', 'meta.clearWriting', 'meta.cardWidth'];
  // What an edit of moves editedAt (the working Markdown, src/drafts.js).
  var TEXT = ['title', 'blocks', 'overflow', 'meta.overflowNotes', 'meta.references', 'meta.images'];
  // The piece itself (src/finish.js): not changed under a draft that another window finished.
  var PIECE = ['title', 'blocks', 'meta.images', 'meta.references'];

  function isObject(value) {
    return Boolean(value) && typeof value === 'object';
  }

  /** The same value once stored: the order of an object's keys, and a key that holds nothing, don't count. */
  function same(a, b) {
    if (a === b) return true;
    if (!isObject(a) || !isObject(b) || Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a) && a.length !== b.length) return false;
    return keysOf(a, b).every(function (key) { return same(a[key], b[key]); });
  }

  function keysOf(a, b) {
    var keys = Object.keys(a);
    return keys.concat(Object.keys(b).filter(function (key) { return !(key in a); }));
  }

  /** A draft's fields side by side, its meta's as 'meta.<name>'. */
  function fieldsOf(doc) {
    var fields = Object.assign({}, doc);
    delete fields.meta;
    Object.keys(doc.meta || {}).forEach(function (name) { fields['meta.' + name] = doc.meta[name]; });
    return fields;
  }

  function draftOf(fields) {
    var doc = { meta: {} };
    Object.keys(fields).forEach(function (key) {
      if (fields[key] === undefined) return;
      if (key.indexOf('meta.') === 0) doc.meta[key.slice(5)] = fields[key];
      else doc[key] = fields[key];
    });
    return doc;
  }

  function byId(docs) {
    var out = {};
    docs.forEach(function (doc) { out[doc.id] = fieldsOf(Core.storedDraft(doc)); });
    return out;
  }

  function later(v) {
    return Math.max(Number(v.here) || 0, Number(v.there) || 0) || undefined;
  }

  /** Snapshots taken on either side, less those that either took away (moved to the archive, or past the time limit). */
  function joinSnapshots(v) {
    function ids(list) { return (list || []).map(function (s) { return s.id; }); }
    var here = ids(v.here);
    var there = ids(v.there);
    var base = ids(v.base);
    var past = v.seen.map(ids);
    function inPast(id) { return past.some(function (p) { return p.indexOf(id) !== -1; }); }
    var kept = v.here.filter(function (s) {
      return there.indexOf(s.id) !== -1 || base.indexOf(s.id) === -1 || !past.every(function (p) { return p.indexOf(s.id) !== -1; });
    });
    var came = v.there.filter(function (s) { return here.indexOf(s.id) === -1 && base.indexOf(s.id) === -1 && !inPast(s.id); });
    return kept.concat(came).sort(function (a, b) { return a.timestamp - b.timestamp; });
  }

  /* Whether the other window had seen this one's last writes ------------------------------------ */

  function shown(block) {
    return String((block.variants || [])[block.activeVariant] || '');
  }

  /** Whether the words put into a paragraph between `was` and `now` are in `there`, with all before or all after them, and in none of `before`. */
  function wordsKept(was, now, there, before) {
    var start = 0;
    while (start < was.length && was[start] === now[start]) start += 1;
    var end = 0;
    while (end < Math.min(was.length, now.length) - start && was[was.length - 1 - end] === now[now.length - 1 - end]) end += 1;
    return [now.slice(0, now.length - end), now.slice(start)].some(function (part) {
      return before.concat(was).every(function (text) { return text.indexOf(part) === -1; }) && there.indexOf(part) !== -1;
    });
  }

  function blockKept(was, now, there, before) {
    function find(draft, id) { return (draft.blocks || []).filter(function (b) { return b.id === id; })[0]; }
    return (now.blocks || []).some(function (b) {
      var old = find(was, b.id);
      var theirs = find(there, b.id);
      var earlier = before.map(function (draft) { return find(draft, b.id); }).filter(Boolean);
      if (!theirs || earlier.concat(old).some(function (had) { return same(had, b); })) return false;
      return same(theirs, b) || wordsKept(old ? shown(old) : '', shown(b), shown(theirs), earlier.map(shown));
    });
  }

  /**
   * Whether the draft stored was written knowing this window's write of it: it is from later than another
   * window can have missed it, or it holds something the write brought.
   */
  function saw(write, there) {
    if (Math.max(Number(there.editedAt) || 0, Number(there.updatedAt) || 0) > write.at + LATE_MS) return true;
    return holds(write.was, write.now, there, write.before.filter(Boolean));
  }

  /**
   * Whether `there` has something that came between `was` and `now`, in the fields that `which` picks if it
   * is given. What a version `before` had already shows nothing: both may have it from there.
   */
  function holds(was, now, there, before, which) {
    return keysOf(was, now).some(function (key) {
      if (BOOKS[key] || (which && !which(key))) return false; // two dates can be the same by chance
      if (before.concat(was).some(function (had) { return same(had[key], now[key]); })) return false;
      return same(there[key], now[key]) || (key === 'blocks' && blockKept(was, now, there, before));
    });
  }

  /* One draft ----------------------------------------------------------------------------------- */

  /**
   * Whether another version of a field is no news: one this window knew lately, from before what it knows
   * now. An edit moves editedAt and a mark updatedAt, so a value taken back on purpose is later, and is news.
   */
  function old(key, v, sides) {
    var known = isKnown(v);
    if (wroteIt(key, sides)) return true;
    if (isText(key)) return ageOver('editedAt', sides) < 0 && (known || !(v.own || sameMoment(key, sides)));
    return known && (isWords(key) || ageOver('updatedAt', sides) < 0);
  }

  function isKnown(v) {
    return v.seen.some(function (was) { return same(was, v.there); });
  }

  /** Whether a draft was marked in two windows at once: neither mark is the older, so every window has to choose the same. */
  function tied(key, v, sides) {
    return !isWords(key) && isKnown(v) && ageOver('updatedAt', sides) === 0;
  }

  /** Whether the words stored are this window's own of lately, of the same edit, and what is here went on from them. */
  function wroteIt(key, sides) {
    return isText(key) && sides.wrote.some(function (w) {
      return same(w.now[key], sides.there[key]) && w.now.editedAt === sides.there.editedAt && holds(w.was, w.now, sides.here, []);
    });
  }

  /** How much later the version stored is than the one this window knew, by one of its dates. */
  function ageOver(date, sides) {
    return (Number(sides.there[date]) || 0) - (Number(sides.base[date]) || 0);
  }

  /**
   * Two versions of words changed lately, from the same moment and the later with nothing of the
   * earlier: neither was written knowing the other, though this window wrote neither. Either may come first.
   */
  function sameMoment(key, sides) {
    var gap = ageOver('editedAt', sides);
    if (!isText(key) || Math.abs(gap) > MOMENT_MS) return false;
    var first = gap < 0 ? sides.there : sides.base;
    var second = gap < 0 ? sides.base : sides.there;
    var before = sides.seen.filter(function (was) { return !same(was[key], first[key]); });
    if (!before.length) return gap > 0; // the earlier was there when this window opened
    return !before.some(function (was) { return holds(was, first, second, before, isWords); });
  }

  /** Who changed a field: 'none', 'here', 'there' or 'both'. What was `decided` is no older for its date. */
  function changedBy(key, v, sides) {
    if (same(v.here, v.there)) return 'none';
    if (same(v.there, v.base) || (!sides.decided && old(key, v, sides))) return 'here';
    return v.own || (!sides.decided && (sameMoment(key, sides) || tied(key, v, sides))) ? 'both' : 'there';
  }

  /** The changes to a draft on both sides, with who made them by field. */
  function compare(sides) {
    var by = {};
    var values = {};
    keysOf(sides.here, sides.there).forEach(function (key) {
      values[key] = {
        here: sides.here[key], there: sides.there[key], base: sides.base[key],
        seen: sides.seen.map(function (p) { return p[key]; }),
        own: !same(sides.here[key], sides.base[key]) || sides.writes.some(function (w) { return !same(w.was[key], w.now[key]); })
      };
      if (!BOOKS[key]) by[key] = changedBy(key, values[key], sides);
    });
    return { by: by, values: values };
  }

  function isWords(key) {
    return CHOICES.indexOf(key) === -1;
  }

  /** Whether `side` changed any of the fields that `which` picks. */
  function changed(by, side, which) {
    return Object.keys(by).some(function (key) { return which(key) && (by[key] === side || by[key] === 'both'); });
  }

  function isText(key) {
    return TEXT.indexOf(key) !== -1;
  }

  function isPiece(key) {
    return PIECE.indexOf(key) !== -1;
  }

  /** Whether `side` marked the draft as finished while the other changed the piece. */
  function finishedUnder(sides, by, side, other) {
    return by['meta.finished'] === side && sides[side]['meta.finished'] === true && changed(by, other, isPiece);
  }

  function clash(sides, by) {
    return Object.keys(by).some(function (key) { return isWords(key) && by[key] === 'both'; }) ||
      finishedUnder(sides, by, 'here', 'there') || finishedUnder(sides, by, 'there', 'here');
  }

  /** A version of a draft as text, the same in every window that holds it. */
  function versionText(fields) {
    return JSON.stringify(Object.keys(fields).filter(function (key) { return !BOOKS[key]; }).sort().map(function (key) { return [key, fields[key]]; }));
  }

  /** Whether the draft here keeps its id: the one edited first does, in whichever window this is asked. */
  function hereIsFirst(sides) {
    var gap = (Number(sides.here.editedAt) || 0) - (Number(sides.there.editedAt) || 0);
    return gap ? gap < 0 : versionText(sides.here) < versionText(sides.there);
  }

  /** The draft with each side's changes. A deletion gives way to words the other wrote. */
  function merged(sides, found) {
    var out = {};
    var last = hereIsFirst(sides) ? 'there' : 'here';
    Object.keys(found.values).forEach(function (key) {
      var side = found.by[key] === 'both' ? last : found.by[key];
      out[key] = BOOKS[key] ? BOOKS[key](found.values[key]) : found.values[key][side === 'there' ? 'there' : 'here'];
    });
    // The words' own date, or what was written on from them would seem the older.
    if (changed(found.by, 'there', isText) && !changed(found.by, 'here', isText)) out.editedAt = sides.there.editedAt;
    if (deletedUnder(found.by, 'here', 'there') || deletedUnder(found.by, 'there', 'here')) delete out['meta.deletedAt'];
    return out;
  }

  function deletedUnder(by, side, other) {
    return by['meta.deletedAt'] === side && changed(by, other, isWords);
  }

  function differ(a, b) {
    return keysOf(a, b).some(function (key) { return !BOOKS[key] && !same(a[key], b[key]); });
  }

  /** A version that becomes a draft of its own: no file, since one draft keeps a file, and not deleted. */
  function apart(fields, id) {
    var copy = Object.assign({}, fields, { id: id, filePath: null });
    delete copy['meta.fileMark'];
    delete copy['meta.deletedAt'];
    return copy;
  }

  /**
   * Whether what is stored lacks something this window has to store again: what was changed here, or a
   * draft undeleted for its words, or later words than those stored. Other marks and notes that a third
   * window wrote are for that window to keep.
   */
  function lacking(draft, sides, values) {
    var later = ageOver('editedAt', sides) < 0;
    return Object.keys(values).some(function (key) {
      if (BOOKS[key] || same(draft[key], sides.there[key])) return false;
      return values[key].own || key === 'meta.deletedAt' || (later && isText(key));
    });
  }

  function onBoth(sides, ways) {
    var found = compare(sides);
    if (!clash(sides, found.by)) {
      var draft = merged(sides, found);
      return { draft: draft, taken: differ(draft, sides.here), lacks: lacking(draft, sides, found.values) };
    }
    var stays = hereIsFirst(sides);
    var second = stays ? sides.there : sides.here;
    return { draft: stays ? sides.here : sides.there, copy: apart(second, ways.copyId(versionText(second))), moved: !stays, taken: !stays, lacks: true };
  }

  /** Another window has already kept the version here apart, as the draft `copyId`: this one goes on in it. */
  function keptApart(sides, copyId) {
    var own = compare(sides).values;
    var moved = Object.keys(own).some(function (key) { return !BOOKS[key] && own[key].own; });
    return { draft: sides.there, copy: apart(sides.here, copyId), moved: moved, taken: true, told: !moved };
  }

  /** Not stored any more: gone for good elsewhere, unless it was made only lately, or written in here. */
  function onlyHere(sides) {
    var fresh = !sides.base || sides.seen.some(function (p) { return !p; });
    var written = !fresh && (wordsDiffer(sides.here, sides.base) || sides.writes.some(function (w) { return w.was && w.now && wordsDiffer(w.was, w.now); }));
    return fresh || written ? { draft: sides.here, lacks: true } : { draft: null };
  }

  function wordsDiffer(a, b) {
    return keysOf(a, b).some(function (key) { return !BOOKS[key] && isWords(key) && !same(a[key], b[key]); });
  }

  /** Stored, and not here: new, or gone for good here, which stands unless the other wrote in it since. */
  function onlyThere(sides) {
    var had = [sides.base].concat(sides.writes.map(function (w) { return !w.now && w.was; })).filter(Boolean);
    var gone = had.some(function (fields) { return !wordsDiffer(fields, sides.there); });
    return gone ? { draft: null, lacks: true } : { draft: sides.there, taken: true };
  }

  function joinOne(sides, drafts, ways) {
    if (!sides.there) return onlyHere(sides);
    if (!sides.here) return onlyThere(sides);
    sides.base = sides.base || {};
    sides.seen = sides.seen.filter(Boolean);
    sides.wrote = sides.writes.filter(function (w) { return w.was && w.now; });
    // This window's own writes that the draft still holds (words since moved to a copy are safe there) and the other may not have seen.
    sides.writes = sides.writes.filter(function (w) { return w.was && w.now && holds(w.was, w.now, sides.base, []) && !saw(w, sides.there); });
    return differ(sides.here, sides.there) && settled(sides, drafts, ways) || onBoth(sides, ways);
  }

  /** Whether the draft here went on from what was last known stored: not if that was an older version, met and not taken. */
  function wentOn(sides) {
    var before = sides.seen.filter(function (was) { return wordsDiffer(was, sides.base); });
    return !before.length || before.some(function (was) { return holds(was, sides.base, sides.here, before, isWords); });
  }

  /** What this window stored last was kept apart by another, and its words went on since: they go on in that draft. */
  function goesOn(sides, drafts, ways) {
    if (!sides.base.id || !wordsDiffer(sides.here, sides.base) || !differ(sides.base, sides.there) || !wentOn(sides)) return null;
    var id = ways.copyId(versionText(sides.base));
    var copy = drafts.there[id];
    if (!copy || drafts.here[id] || differ(copy, apart(sides.base, id))) return null;
    return { draft: sides.there, copy: apart(sides.here, id), on: true, moved: true, taken: true, lacks: true };
  }

  /**
   * Two versions already made two drafts, here or in another window: that stands. Taken up again, the
   * windows would go on undoing it for one another.
   */
  function settled(sides, drafts, ways) {
    function exists(id) { return Boolean(drafts.here[id] || drafts.there[id]); }
    var on = goesOn(sides, drafts, ways);
    if (on) return on;
    var hereId = ways.copyId(versionText(sides.here));
    var there = exists(ways.copyId(versionText(sides.there)));
    if (exists(hereId) && !(there && hereIsFirst(sides))) return keptApart(sides, hereId);
    return there ? { draft: sides.here, lacks: true } : null;
  }

  /**
   * The drafts here (`ours`) with those `stored` now. `known`: { base: the drafts this window last
   * knew stored; of the last moment, seen: those it knew stored before that, a list each time, and
   * writes: what it wrote itself, [{ was, now, at }], the drafts before and after and when; held:
   * the last join's `waiting`; made: the copies past joins made here, as they were made }. `ways`: { copyId(text), the id of a version kept apart, always the
   * same for the same text; holds(id): whether the draft can't be changed here just now }. Nothing given is changed. Gives
   * { docs (each as it now is; those that only came first, a copy after its draft), taken (ids whose
   * words or marks changed from ours), gone (ids no longer stored), moved ({ id: the id that what
   * was here now has }), both (the titles kept twice), apart (the ids of
   * the drafts that made), from ({ copy's id: the id of the draft it is a version of }), made (those drafts as first made), waiting ({ id: { base, draft } }, what a held
   * draft is to become, null for gone), lacks (whether what is stored lacks something of this) }.
   */
  function join(ours, stored, known, ways) {
    var here = byId(ours);
    var there = byId(stored);
    var base = byId(known.base);
    var seen = known.seen.map(byId);
    var writes = known.writes.map(function (w) { return { was: byId(w.was), now: byId(w.now), at: w.at, before: seen.slice(0, Math.max(known.seen.indexOf(w.was), 0)) }; });
    var made = byId(known.made || []);
    Object.keys(made).forEach(function (id) {
      if (here[id] && there[id]) base[id] = base[id] || made[id]; // the other window makes the same: it isn't news
    });
    var waited = known.held || {};
    var out = { docs: [], taken: [], gone: [], moved: {}, both: [], apart: [], from: {}, made: [], waiting: {}, lacks: false };

    function wait(id, row) {
      // A copy: the writer goes on in the draft here, and its words aren't these until they are joined, with their date.
      out.waiting[id] = JSON.parse(JSON.stringify({ base: base[id] ? draftOf(base[id]) : null, draft: row.draft && draftOf(row.draft) }));
      out.docs.push(draftOf(here[id]));
    }
    /** Whether what the page shows would change under something that can't have it. */
    function held(id, row) {
      return Boolean(here[id]) && !row.copy && (row.taken || !row.draft) && ways.holds(id);
    }
    function put(id, row) {
      out.lacks = out.lacks || Boolean(row.lacks);
      if (held(id, row)) wait(id, row);
      else settle(id, row);
    }
    function settle(id, row) {
      if (row.draft) out.docs.push(draftOf(row.draft));
      else if (here[id]) out.gone.push(id);
      if (row.taken) out.taken.push(id);
      if (row.copy) putCopy(id, row);
    }
    function putCopy(id, row) {
      if (!row.told) {
        out.both.push(row.copy.title);
        out.apart.push(row.copy.id);
      }
      out.from[row.copy.id] = id;
      if (row.moved) out.moved[id] = row.copy.id;
      if (row.on) out.docs = out.docs.filter(function (doc) { return doc.id !== row.copy.id; }); // as it was stored: this has more
      if (row.on || (!here[row.copy.id] && !there[row.copy.id])) out.docs.push(draftOf(row.copy));
      out.made.push(draftOf(row.on ? there[row.copy.id] : row.copy));
    }

    function sidesOf(id, mine) {
      return {
        here: mine, there: there[id], base: base[id],
        seen: seen.map(function (p) { return p[id]; }),
        writes: writes.map(function (w) { return { was: w.was[id] || made[id], now: w.now[id], at: w.at, before: w.before.map(function (p) { return p[id]; }) }; })
      };
    }
    /**
     * What a held draft is to become is joined with what is stored first: that is decided with everything known
     * of the last moment, so it isn't weighed again. Gives the sides to join the draft here with it.
     */
    function meetWaiting(id) {
      var row = waited[id].draft ? joinOne(sidesOf(id, fieldsOf(waited[id].draft)), { here: here, there: there }, ways) : null;
      if (row) {
        out.lacks = out.lacks || Boolean(row.lacks);
        if (row.copy) putCopy(id, Object.assign({}, row, { moved: false }));
        there[id] = row.draft || undefined;
      }
      base[id] = waited[id].base ? fieldsOf(waited[id].base) : undefined;
      return { here: here[id], there: there[id], base: base[id], seen: [], writes: [], decided: Boolean(row) };
    }

    var ids = Object.keys(there).filter(function (id) { return !here[id]; }).concat(Object.keys(here));
    ids.forEach(function (id) {
      var sides = waited[id] ? meetWaiting(id) : sidesOf(id, here[id]);
      put(id, joinOne(sides, { here: here, there: there }, ways));
    });
    return out;
  }

  /** How a draft is marked (its folder, its tags, finished, deleted…), as text to tell whether that changed. */
  function marksOf(doc) {
    var fields = fieldsOf(doc);
    return JSON.stringify(CHOICES.map(function (key) { return key.indexOf('meta.') === 0 ? fields[key] : null; }));
  }

  /* The settings -------------------------------------------------------------------------------- */

  /**
   * A list changed on both sides since `last`: `ours` in its order, less what only went from `stored`, with
   * what was added or changed there, each after the entry it follows there. `keyOf` says which entries
   * are one, so none is kept twice (without it, those that are the same); one changed on both sides is ours.
   */
  function joinList(stored, last, ours, keyOf) {
    function at(list, item) {
      return list.findIndex(function (other) { return keyOf ? keyOf(other) === keyOf(item) : same(other, item); });
    }
    function changed(item) { return !same(last[at(last, item)], item); }
    var out = ours.filter(function (item) { return at(stored, item) !== -1 || changed(item); })
      .map(function (item) { return changed(item) ? item : stored[at(stored, item)]; });
    stored.forEach(function (item, i) {
      if (at(ours, item) !== -1 || !changed(item)) return;
      var before = stored.slice(0, i).reverse().filter(function (other) { return at(out, other) !== -1; })[0];
      out.splice(before === undefined ? 0 : at(out, before) + 1, 0, item);
    });
    return out;
  }

  function joinSetting(stored, last, ours, keyOf) {
    if (same(ours, last)) return stored;
    if (same(stored, last)) return ours;
    var all = [stored, last, ours];
    if (all.every(Array.isArray)) return joinList(stored, last, ours, keyOf);
    return all.every(isObject) && !all.some(Array.isArray) ? joinSettings(stored, last, ours) : ours;
  }

  /**
   * The settings to store: those `stored` now with what changed in this window (`ours`) since it last read or
   * wrote (`last`). `keys`: { a list's name: what makes two of its entries one }.
   */
  function joinSettings(stored, last, ours, keys) {
    var out = Object.assign({}, stored, ours);
    Object.keys(stored).forEach(function (key) { out[key] = joinSetting(stored[key], last[key], ours[key], keys && keys[key]); });
    return out;
  }

  var WriteOnWindows = {
    same: same,
    join: join,
    marksOf: marksOf,
    joinList: joinList,
    joinSettings: joinSettings
  };

  root.WriteOnWindows = WriteOnWindows;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnWindows;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
