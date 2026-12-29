/*
 * Write_On: stored values that are damaged, and the copies kept of them (docs/adr/0082). A value is
 * damaged when something in it wouldn't be there once the app had read it and stored it again: it
 * can't be parsed, isn't the right shape, or holds a part that isn't. A copy is
 *   { id, of: 'docs' | 'settings' | 'log' | 'starters' | 'place', at, raw, cleared?, who? }
 * with the value as it was found; `cleared` when a key or a password was taken out of it first; `who`,
 * the account whose turn it was, which alone is shown it (docs/adr/0086). The copies are one list, `LIMIT` at most, on this device only. Pure: src/damaged-ui.js reads, stores and says.
 */
(function (root) {
  'use strict';

  /** A module of the page's, or the file itself in Node. */
  function part(name, file) {
    return root[name] || require(file);
  }

  var Core = part('WriteOnCore', './core.js');
  var Jargon = part('WriteOnJargon', './jargon.js');
  var LawWeek = part('WriteOnLawWeek', './law-week.js');
  var LeftOff = part('WriteOnLeftOff', './left-off.js');
  var Policy = part('WriteOnStoragePolicy', './storage-policy.js');
  var Positioning = part('WriteOnPositioning', './positioning.js');
  var ProblemLog = part('WriteOnProblemLog', './problem-log.js');
  var Shelves = part('WriteOnShelves', './shelves.js');
  var Starter = part('WriteOnStarter', './starter.js');
  var Sync = part('WriteOnSync', './sync.js');
  var SyncedLists = part('WriteOnSyncedLists', './synced-lists.js');
  var WritingLog = part('WriteOnWritingLog', './writing-log.js');

  var KEY = 'writeon_damaged_v1';
  var LIMIT = 10;

  var NAMES = { docs: 'your drafts', settings: 'your settings', log: 'your writing log', starters: 'the starters you kept', place: 'where you left off' };
  var FILES = { docs: 'drafts', settings: 'settings', log: 'writing-log', starters: 'starters', place: 'where-you-left-off' };

  /* What is damaged ------------------------------------------------------------------------------ */

  function isObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  /** Whether there is anything in a value to lose. */
  function holds(value) {
    if (value && typeof value === 'object') return Object.keys(value).some(function (key) { return holds(value[key]); });
    return typeof value === 'string' ? value.trim() !== '' : Boolean(value);
  }

  /** A part that should be an object (or a list, by `right`) and holds something as another kind. */
  function wrong(value, right) {
    return holds(value) && !(right || isObject)(value);
  }

  function entries(list) {
    return Array.isArray(list) ? list.filter(holds) : [];
  }

  /** Whether any part of an object, by name, is lost: `loses(part, name)`. */
  function somePart(object, loses) {
    return Object.keys(object || {}).some(function (name) { return holds(object[name]) && loses(object[name], name); });
  }

  function draftLoses(draft) {
    if (!Policy.soundDraft(draft) || wrong(draft.meta)) return true;
    var read = Core.storedDraft(draft).meta;
    return somePart(draft.meta, function (part, name) { return read[name] !== part; });
  }

  function docsLose(stored) {
    return wrong(stored.docs, Array.isArray) || !('docs' in stored) || entries(stored.docs).some(draftLoses);
  }

  function words(list) {
    return list.filter(function (item) { return typeof item === 'string'; });
  }

  /** The six synced lists, each read as it is carried: none of its entries is dropped (src/synced-lists.js). */
  function carried() {
    var out = {};
    SyncedLists.NAMES.forEach(function (name) { out[name] = SyncedLists.list; });
    return out;
  }

  // The settings that hold the writer's own words, each with its reader; an entry its reader drops is
  // lost. A synced list is checked though its screen is gone: one that isn't a list would sync as emptied.
  var LISTS = Object.assign(carried(), {
    proofShelf: Shelves.proofShelf, customerWords: Shelves.customerWords, swipeFile: Shelves.swipeFile,
    problemLog: ProblemLog.list, positioning: Positioning.list, lawWeek: LawWeek.list, jargonGlossary: Jargon.stored,
    draftFolders: words, phraseWatchList: words, phraseNeverCheck: words, customDictionary: words,
    linkedinContacts: function (list) { return list.filter(isObject); }
  });

  function settingsLose(stored) {
    return wrong(stored.ghost) || wrong(stored.linkedin) || Object.keys(LISTS).some(function (name) {
      var list = stored[name];
      if (wrong(list, Array.isArray)) return true;
      return entries(list).some(function (entry) { return !LISTS[name]([entry]).length; });
    });
  }

  function dayLoses(day, read) {
    if (!read || wrong(day.drafts) || wrong(day.sprints, Array.isArray)) return true;
    return (holds(day.words) && read.words !== day.words) || entries(day.sprints).length > (read.sprints || []).length ||
      somePart(day.drafts, function (count, id) { return read.drafts[id] !== count; });
  }

  function logLoses(stored, raw) {
    if (wrong(stored.days)) return true;
    var read = WritingLog.parse(raw).days;
    return somePart(stored.days, function (day, key) { return dayLoses(day, read[key]); });
  }

  function startersLose(stored, raw) {
    return wrong(stored.kept, Array.isArray) || entries(stored.kept).length > Starter.parse(raw).kept.length;
  }

  function placesLose(stored, raw) {
    if (wrong(stored.places)) return true;
    var read = LeftOff.parse(raw).places;
    return somePart(stored.places, function (place, id) { return !read[id]; });
  }

  var LOSES = { docs: docsLose, settings: settingsLose, log: logLoses, starters: startersLose, place: placesLose };

  /** Whether the value `raw`, stored as `of`, holds something the app would lose by reading it and storing it again. */
  function isDamaged(of, raw) {
    if (!holds(raw)) return false;
    var stored;
    try {
      stored = JSON.parse(raw);
    } catch (_) {
      return true;
    }
    if (!holds(stored)) return false;
    return !isObject(stored) || LOSES[of](stored, raw);
  }

  /* Credentials ---------------------------------------------------------------------------------- */

  // Settings never hold a credential (src/settings.js), but a damaged value is only text, and might be from
  // before that was so. A value is known by its name, however escaped and though the text ends in it…
  var NAMED = /((?:key|secret|token|password)[\w-]{0,40}\\*["']\s*:\s*\\*["'])((?:(?!\\*["'])[^])+)/gi;
  // …or, where its name is damaged too, by its look: a known start, Ghost's two halves, or letters and digits too long for a word.
  var KEY_LIKE = /\b(?:(?:sk|gsk|xai)[-_][\w-]{16,}|AQ[\w-]{40,}|AIza[\w-]{30,}|[0-9a-f]{24}:[0-9a-f]{32,}|(?=\w*\d)(?=\w*[a-z])\w{32,})/gi;

  /** A settings value with every credential in it taken out; any other value as it is. */
  function safe(of, raw) {
    return of === 'settings' ? raw.replace(NAMED, '$1').replace(KEY_LIKE, '') : raw;
  }

  /* The list of copies --------------------------------------------------------------------------- */

  /** The copy of `raw`, found at `at`. */
  function copyOf(of, raw, at) {
    var text = safe(of, raw);
    var copy = { id: of + '-' + Sync.sum(text), of: of, at: at, raw: text }; // the same value has the same id, whenever it is found
    if (text !== raw) copy.cleared = true;
    return copy;
  }

  /** The stored list. One that is damaged itself throws: it is never written over. */
  function read(text) {
    if (!text) return [];
    var list = JSON.parse(text);
    if (!Array.isArray(list)) throw new Error('not a list of copies');
    return list;
  }

  /**
   * The list with `copies`, each kept once: { list, added: those that are new, full: whether one had
   * no room }. One already there is never replaced, and none goes to make room.
   */
  function add(list, copies) {
    var out = { list: list.slice(), added: [], full: false };
    copies.forEach(function (copy) {
      if (out.list.some(function (kept) { return kept.id === copy.id; })) return;
      if (out.list.length >= LIMIT) {
        out.full = true;
        return;
      }
      out.list.push(copy);
      out.added.push(copy);
    });
    return out;
  }

  /** The copies without their text: what localStorage says of those kept in the database. */
  function index(list) {
    return list.map(function (copy) { return { id: copy.id, of: copy.of, at: copy.at }; });
  }

  /** Whether a damaged value `of` was found after `at`, by any window. */
  function foundSince(list, of, at) {
    return list.some(function (copy) { return copy.of === of && copy.at > at; });
  }

  /* Words ---------------------------------------------------------------------------------------- */

  /** "your drafts, your settings and your writing log": each once. */
  function names(ofs) {
    var list = Object.keys(NAMES).filter(function (of) { return ofs.indexOf(of) !== -1; }).map(function (of) { return NAMES[of]; });
    return list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1] : list[0];
  }

  /** What the writer is told of values whose copies were kept, or of values left as they are because none could be. */
  function message(ofs, held) {
    var found = 'Something drafti.ng had stored on this device was damaged and couldn’t all be read: ' + names(ofs) + '. ';
    return found + (held
      ? 'There was no room to put a copy aside, so it is left as it is and nothing is saved over it until you choose, in Settings, what to do with it.'
      : 'A copy is kept as it was found. You can save it as a file, or delete it, in Settings.');
  }

  function fileName(copy, day) {
    return 'drafting-damaged-' + FILES[copy.of] + '-' + day + '.txt';
  }

  function size(copy) {
    var kb = copy.raw.length / 1000;
    return kb < 1000 ? Math.ceil(kb) + ' KB' : (kb / 1000).toFixed(1) + ' MB';
  }

  /** A copy's line in Settings, `when` being the moment it was found, in words. */
  function line(copy, when) {
    var name = NAMES[copy.of];
    return name.charAt(0).toUpperCase() + name.slice(1) + ', found ' + when + ' (' + size(copy) + ')' + (copy.cleared ? '. A key or password in it was taken out.' : '');
  }

  var WriteOnDamaged = {
    KEY: KEY,
    LIMIT: LIMIT,
    isDamaged: isDamaged,
    safe: safe,
    copyOf: copyOf,
    read: read,
    add: add,
    index: index,
    foundSince: foundSince,
    message: message,
    fileName: fileName,
    line: line
  };

  root.WriteOnDamaged = WriteOnDamaged;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnDamaged;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
