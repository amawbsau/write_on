/*
 * Write_On: whose the drafts on this device are (docs/adr/0086). A browser two people use keeps each
 * account's own drafts and lists: they are shown and synced only while it is that account's turn, from
 * its sign-in until another account signs in. A draft is an account's when its sync book (src/sync.js)
 * has it; one in no book is nobody's, and goes to the next account to sign in. What no book said is in
 * `here`, one record in each book, on this device only and never sent:
 *   { turn: 'in' (signed in) | 'out' (signed out, and no one else in since) | 'away',
 *     drafts: [ids of its drafts not sent yet], gone: [ids taken out of the Library while signed out],
 *     things: { settings, log, starters }, its lists as it left them, while 'out' or 'away' }
 * Pure: src/whose-ui.js reads, stores and draws.
 */
(function (root) {
  'use strict';

  function part(name, file) {
    return root[name] || require(file);
  }

  var Goals = part('WriteOnGoalsSync', './goals-sync.js');
  var LogSync = part('WriteOnLogSync', './log-sync.js');
  var Settings = part('WriteOnSettings', './settings.js');
  var ShelfSync = part('WriteOnShelfSync', './shelf-sync.js');
  var Sync = part('WriteOnSync', './sync.js');

  // The lists a person makes: the shelves, which sync, and those that stay on the device.
  var LISTS = ShelfSync.NAMES.concat(['draftFolders', 'draftFoldersClosed', 'jargonGlossary', 'phraseWatchList', 'phraseNeverCheck', 'customDictionary', 'linkedinContacts']);
  // What a person chose or connected, one value each. The look of the page is the device's.
  var CHOICES = Goals.FIELDS.concat(['provider', 'model', 'azureEndpoint', 'azureApiVersion', 'ghost', 'linkedin', 'backup']);

  function copy(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function same(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function has(list, item) {
    return (list || []).indexOf(item) !== -1;
  }

  /* Whose turn, and whose draft ------------------------------------------------------------------ */

  /** One account's record, made when it's missing. */
  function hereOf(books, userId) {
    var b = Sync.book(books, userId);
    if (!b.here) b.here = { turn: '', drafts: [], gone: [] };
    return b.here;
  }

  function here(books, userId) {
    return (books[userId] && books[userId].here) || {};
  }

  /** Whose turn it is: { id, signedIn }, or null for no one's. */
  function turn(books) {
    var id = Object.keys(books).filter(function (userId) { return ['in', 'out'].indexOf(here(books, userId).turn) !== -1; })[0];
    return id === undefined ? null : { id: id, signedIn: here(books, id).turn === 'in' };
  }

  /** Whether a turn has been noted on this device yet. */
  function noted(books) {
    return Object.keys(books).some(function (userId) { return Boolean(here(books, userId).turn); });
  }

  /** The accounts that have a draft. */
  function owners(books, docId) {
    return Object.keys(books).filter(function (userId) {
      var b = Sync.book(books, userId);
      return Object.prototype.hasOwnProperty.call(b.map, docId) || has(here(books, userId).drafts, docId);
    });
  }

  /** Whether a draft is shown now: nobody's, or that of the account whose turn it is. */
  function shows(books, docId) {
    var who = owners(books, docId);
    var now = turn(books);
    if (!who.length) return true;
    if (now) return has(who, now.id) && !has(here(books, now.id).gone, docId);
    return !noted(books) && !who.some(function (userId) { return has(here(books, userId).gone, docId); });
  }

  /** The drafts among `ids` that no account has become `userId`'s. */
  function claim(books, userId, ids) {
    var own = hereOf(books, userId);
    own.drafts = own.drafts.concat(ids.filter(function (id) { return !owners(books, id).length; }));
  }

  /** A version of the draft `from` kept apart as `to` is the same account's, unless that account syncs it itself now. */
  function copied(books, from, to) {
    owners(books, from).forEach(function (userId) {
      if (!shows(books, from)) claim(books, userId, [to]);
    });
  }

  /**
   * A draft deleted for good here: true if it is to go, and the account's copy with it. Signed out, a draft
   * an account has only leaves the Library: false, and it waits for its account.
   */
  function letGo(books, docId) {
    var now = turn(books);
    var who = owners(books, docId);
    if (who.length && !(now && now.signedIn)) {
      who.forEach(function (userId) { hereOf(books, userId).gone.push(docId); });
      return false;
    }
    if (now) {
      Sync.forget(books, docId, now.id);
      hereOf(books, now.id).drafts = hereOf(books, now.id).drafts.filter(function (id) { return id !== docId; });
    }
    return true;
  }

  /* The lists that go with an account ------------------------------------------------------------- */

  /** What of the settings goes with an account, copied and never a credential, with the writing log and the kept starters. */
  function thingsOf(settings, log, starters) {
    var own = Settings.forStorage(settings);
    var out = {};
    LISTS.concat(CHOICES).forEach(function (name) { if (name in own) out[name] = own[name]; });
    return copy({ settings: out, log: log, starters: starters });
  }

  function keyOf(name) {
    return ShelfSync.KEYS[name] || JSON.stringify;
  }

  /** `list` less what `other` has too. */
  function less(list, other, key) {
    var had = (other || []).map(key);
    return (list || []).filter(function (item) { return had.indexOf(key(item)) === -1; });
  }

  function idOf(starter) {
    return starter.id;
  }

  /** The words and sprints of a day not in `had`, or null for none. */
  function lessDay(day, had) {
    if (!had) return day;
    var out = Object.assign({}, day, { words: Math.max(0, day.words - had.words), drafts: {} });
    Object.keys(day.drafts).forEach(function (id) {
      var words = day.drafts[id] - (had.drafts[id] || 0);
      if (words > 0) out.drafts[id] = words;
    });
    if (day.sprints) out.sprints = less(day.sprints, had.sprints, JSON.stringify);
    return out.words || (out.sprints || []).length ? out : null;
  }

  function lessLog(log, had) {
    var out = { days: {}, celebrated: log.celebrated === had.celebrated ? '' : log.celebrated };
    Object.keys(log.days).forEach(function (key) {
      var day = lessDay(log.days[key], had.days[key]);
      if (day) out.days[key] = day;
    });
    if (log.recapShown && log.recapShown !== had.recapShown) out.recapShown = log.recapShown;
    return out;
  }

  /** What is here now less what an account had: made since by nobody. A choice left as it was is a new writer's again. */
  function minus(now, had) {
    var out = copy(now);
    var fresh = Settings.defaults();
    LISTS.forEach(function (name) { out.settings[name] = less(now.settings[name], had.settings[name], keyOf(name)); });
    CHOICES.forEach(function (name) {
      if (name in had.settings && same(now.settings[name], had.settings[name])) out.settings[name] = fresh[name];
    });
    out.log = lessLog(now.log, had.log);
    out.starters.kept = less(now.starters.kept, had.starters.kept, idOf);
    return out;
  }

  /** An account's own things as it left them, with what nobody has made since. */
  function plus(own, since) {
    if (!own) return since;
    var out = copy(since);
    LISTS.forEach(function (name) {
      out.settings[name] = since.settings[name].concat(less(own.settings[name], since.settings[name], keyOf(name)));
    });
    CHOICES.forEach(function (name) { if (name in own.settings) out.settings[name] = own.settings[name]; });
    out.log = LogSync.merge(own.log, [{ device: 'since', log: since.log, updatedAt: 1 }]);
    out.starters.kept = since.starters.kept.concat(less(own.starters.kept, since.starters.kept, idOf));
    return out;
  }

  /** The same account back, no one else in between: what went from its shelves while it was signed out is there again. */
  function again(now, own) {
    var out = copy(now);
    ShelfSync.NAMES.forEach(function (name) {
      out.settings[name] = now.settings[name].concat(less(own.settings[name], now.settings[name], keyOf(name)));
    });
    return out;
  }

  /* The first turn noted, on a device that has books already ------------------------------------------ */

  /** The shelf entries that only other accounts' books have. */
  function othersEntries(books, userId, name) {
    function last(id) {
      var shelves = books[id].shelves;
      return ShelfSync.pick(shelves && shelves.last)[name];
    }
    return Object.keys(books).filter(function (id) { return id !== userId; }).reduce(function (all, id) {
      return all.concat(less(last(id), last(userId), keyOf(name)));
    }, []);
  }

  /** A log without the words of the drafts that only other accounts have. */
  function ownLog(books, userId, log) {
    var others = { days: {}, celebrated: '' };
    Object.keys(log.days).forEach(function (key) {
      var day = { words: 0, drafts: {} };
      Object.keys(log.days[key].drafts).forEach(function (id) {
        var who = owners(books, id);
        if (!who.length || has(who, userId)) return;
        day.drafts[id] = log.days[key].drafts[id];
        day.words += day.drafts[id];
      });
      others.days[key] = day;
    });
    return lessLog(log, others);
  }

  /** Each account with a book here has a copy of what is here, less what is plainly another's. */
  function noteAll(books, now) {
    Object.keys(books).forEach(function (userId) {
      var own = copy(now);
      Sync.book(books, userId);
      ShelfSync.NAMES.forEach(function (name) {
        own.settings[name] = less(own.settings[name], othersEntries(books, userId, name), keyOf(name));
      });
      own.log = ownLog(books, userId, now.log);
      Object.assign(hereOf(books, userId), { turn: 'away', things: own });
    });
  }

  /**
   * Each draft here that is in the books of `userId` and of another account becomes one
   * account's: an account that has the words as they are gets its own copy from the server again, and one
   * that hasn't keeps a copy here. `ways`: { sumOf(doc), copyId(docId, userId) }. Gives the copies.
   */
  function unshare(books, docs, userId, ways) {
    var copies = [];
    docs.forEach(function (doc) {
      var others = owners(books, doc.id).filter(function (id) { return id !== userId; });
      var mine = Sync.book(books, userId).map;
      if (!others.length || !mine[doc.id]) return;
      var sum = ways.sumOf(doc);
      function sent(id) { return (books[id].map[doc.id] || {}).sum === sum; }
      if (!sent(userId) && others.some(sent)) return void delete mine[doc.id];
      others.forEach(function (id) {
        var map = books[id].map;
        if (!sent(id)) {
          var apart = Object.assign(copy(doc), { id: ways.copyId(doc.id, id), filePath: null });
          map[apart.id] = map[doc.id];
          copies.push(apart);
        }
        delete map[doc.id];
      });
    });
    return copies;
  }

  /* Turns ----------------------------------------------------------------------------------------- */

  /** `userId` has signed out, or its session ended: all stays as it is, noted as its own. `ids`: the drafts shown. */
  function leave(books, userId, now, ids) {
    if (here(books, userId).turn !== 'in') return false;
    claim(books, userId, ids);
    var own = hereOf(books, userId);
    own.drafts = own.drafts.filter(function (id) { return !books[userId].map[id]; });
    Object.assign(own, { turn: 'out', things: now });
    return true;
  }

  /** What is here that no account had: `ids` are those whose things may be among it. */
  function nobodys(books, now, ids) {
    return ids.map(function (id) { return here(books, id).things; }).filter(Boolean).reduce(minus, now);
  }

  /** `userId` has signed in: its turn. Gives the things to be here from now on. `ids`: the drafts shown. */
  function arrive(books, userId, now, ids) {
    var was = turn(books);
    var among = was ? [was.id] : noted(books) ? [] : Object.keys(books);
    if (was && was.id !== userId) leave(books, was.id, now, ids);
    if (!noted(books)) noteAll(books, now);
    var own = hereOf(books, userId);
    var things = was && was.id === userId ? again(now, own.things || now) : plus(own.things, nobodys(books, now, among));
    if (was) books[was.id].here.turn = 'away';
    delete own.things;
    Object.assign(own, { turn: 'in', gone: [] });
    return copy(things);
  }

  /**
   * The signed-out account's drafts `ids` taken off this device, all of them being in the account, and with
   * them its shelves, which are there too. What only this device may have stays in the book. Gives the things left here, nobody's.
   */
  function takeAway(books, userId, ids, now) {
    var own = hereOf(books, userId);
    var left = minus(now, own.things);
    ids.forEach(function (id) { delete books[userId].map[id]; });
    delete books[userId].shelves;
    ShelfSync.NAMES.forEach(function (name) { delete own.things.settings[name]; });
    Object.assign(own, { turn: 'away', drafts: own.drafts.concat(ids) }); // still its own, should another window store one again
    return left;
  }

  /* A damaged copy (ADR 0082) ---------------------------------------------------------------------- */

  function draftsIn(raw) {
    try {
      return JSON.parse(raw).docs.filter(function (doc) { return doc && typeof doc.id === 'string'; });
    } catch (_) {
      return [];
    }
  }

  /** What of a damaged copy may be read now, as text; null for one that is another account's, or can't be told apart. */
  function readable(books, damaged) {
    var now = turn(books);
    var others = Boolean(damaged.who) && !(now && now.id === damaged.who);
    if (damaged.of !== 'docs') return others ? null : damaged.raw;
    var known = Object.keys(books).reduce(function (ids, userId) {
      return ids.concat(Object.keys(Sync.book(books, userId).map), here(books, userId).drafts || []);
    }, []);
    var mixed = known.some(function (id) { return !shows(books, id) && damaged.raw.indexOf(id) !== -1; });
    if (!others && !mixed) return damaged.raw;
    var own = draftsIn(damaged.raw).filter(function (doc) { return shows(books, doc.id) && (!others || owners(books, doc.id).length); });
    return own.length ? JSON.stringify({ docs: own }) : null;
  }

  /* The words --------------------------------------------------------------------------------------- */

  function counted(n) {
    return n + (n === 1 ? ' draft' : ' drafts');
  }

  /** Under the Library's lists, while drafts of another account are here. */
  function note(n) {
    if (!n) return '';
    return counted(n) + ' of another account ' + (n === 1 ? 'is' : 'are') + ' kept on this device, out of this list. ' +
      (n === 1 ? 'It comes' : 'They come') + ' back when that account signs in here.';
  }

  /** What a backup holds: `n` drafts here, `apart` of another account. */
  function backedUp(n, apart, filename) {
    return 'Backed up ' + n + ' drafts' + (filename ? ' (' + filename + ')' : '') +
      (apart ? '. The ' + counted(apart) + ' kept here for another account ' + (apart === 1 ? 'is' : 'are') + ' not in it.' : '');
  }

  var WriteOnWhose = {
    LISTS: LISTS,
    CHOICES: CHOICES,
    turn: turn,
    noted: noted,
    owners: owners,
    shows: shows,
    claim: claim,
    copied: copied,
    letGo: letGo,
    thingsOf: thingsOf,
    unshare: unshare,
    leave: leave,
    arrive: arrive,
    takeAway: takeAway,
    readable: readable,
    note: note,
    backedUp: backedUp
  };

  root.WriteOnWhose = WriteOnWhose;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnWhose;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
