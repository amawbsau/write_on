/*
 * What a signed-in writer's account holds, in words (stream #259, slice K3; HE-06, docs/adr/0006): the drafts
 * kept there, the published pages, and the keys by name only, for the list in Settings' Account tab; and what
 * "Sync now" says when it is done. Pure: src/account-holds-ui.js reads what the page already knows and draws it.
 * Nothing of a key but its provider's name is ever given to this module.
 */
(function (root) {
  'use strict';

  var DraftLists = root.WriteOnDraftLists || (typeof require === 'function' ? require('./draft-lists.js') : null);
  var AiKeys = root.WriteOnAiKeys || (typeof require === 'function' ? require('./ai-keys.js') : null);

  var UNREAD = 'Not read from the server yet.';
  var SOURCE_OPEN = 'Source is open: leave it, and what you typed there is synced with the rest.';
  var NOT_NOW = 'Not just now: another window of drafti.ng is busy with your drafts. Try again in a moment.';

  function counted(n, one, many) {
    return n + ' ' + (n === 1 ? one : many);
  }

  function joined(names) {
    return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }

  /**
   * This device's drafts by where the account has them: { read, kept, deleted, waiting }. `read` is whether a sync has
   * brought all the account holds here since signing in: until then what this device knows is no count of it. `map` is the sync book's (the
   * drafts sent, by their id here); `items` what a sync would send, so `waiting` counts those never sent or changed since.
   */
  function drafts(docs, map, items, read) {
    var there = (docs || []).filter(function (doc) { return Boolean(map[doc.id]); });
    return {
      read: Boolean(read),
      kept: there.length,
      deleted: there.filter(function (doc) { return DraftLists.listOf(doc) === 'deleted'; }).length,
      waiting: (items || []).filter(function (item) {
        return !item.skip && (!map[item.id] || map[item.id].sum !== item.sum);
      }).length
    };
  }

  function draftsKept(d) {
    var deleted = d.deleted ? '; ' + d.deleted + ' of them in Recently deleted' : '';
    return (d.kept ? counted(d.kept, 'draft', 'drafts') : 'None yet') + deleted + '.';
  }

  function draftsLine(d) {
    var waiting = d.waiting ? ' ' + counted(d.waiting, 'draft here has', 'drafts here have') + ' words still to send.' : '';
    return (d.read ? draftsKept(d) : UNREAD) + waiting;
  }

  /** `kept` as the server last said it: { handle, index, pages }; null until it has. A page taken down is not there. */
  function pagesLine(kept) {
    if (!kept) return UNREAD;
    var live = kept.pages.filter(function (p) { return p.state === 'published'; }).length;
    var name = kept.handle ? '@' + kept.handle : '';
    if (!live) return 'None' + (name ? '; your @name is ' + name : '') + '.';
    return counted(live, 'page', 'pages') + ' at ' + name + (kept.index ? ', listed on your index' : '') + '.';
  }

  /** The names of what is kept, never more of it: the AI providers' and Readwise's. Null in either is not read yet. */
  function keysLine(keys, readwise) {
    if (!keys || !readwise) return UNREAD;
    var names = AiKeys.names(keys).map(function (name) { return name + ' key'; }).concat(readwise.connected ? 'Readwise token' : []);
    return names.length ? 'Your ' + joined(names) + '. Encrypted, and never shown again.' : 'None.';
  }

  /** The list's rows: { label, text }. `held` is { drafts, pages, keys, readwise }, as above. */
  function rows(held) {
    return [
      { label: 'Drafts', text: draftsLine(held.drafts) },
      { label: 'Published pages', text: pagesLine(held.pages) },
      { label: 'Keys', text: keysLine(held.keys, held.readwise) }
    ];
  }

  /**
   * What "Sync now" adds once its pass is done: `run` is the pass (null when none was made), `waiting` how many
   * drafts still have words to send, `source` whether Source is open. '' where the pass has said its own trouble.
   */
  function syncedLine(run, waiting, source) {
    if (!run) return source ? SOURCE_OPEN : NOT_NOW;
    if (run.status !== 'ok' || run.failed || run.full || run.busy) return '';
    return waiting ? 'Synced. What you’ve written since goes in a moment.' : 'Synced: everything here is in your account.';
  }

  var WriteOnAccountHolds = { drafts: drafts, rows: rows, syncedLine: syncedLine };

  root.WriteOnAccountHolds = WriteOnAccountHolds;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnAccountHolds;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
