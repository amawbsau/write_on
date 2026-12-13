/*
 * Write_On History
 * The server's history of a draft, as the page shows it on the hosted app (docs/adr/0006,
 * decision 6; slice W5): every save there is a version, listed newest first, read back, compared
 * with the text now, deleted one at a time or all but the current one, and the person's retention
 * setting. Restoring is a save of an old version's text and meta on the current head, which the
 * page does through its sync (src/sync.js), so nothing is lost. This device's own Time-Lapse is
 * untouched. Pure: the page passes in the API client (WriteOnAccount.client), so Node runs it all.
 */
(function (root) {
  'use strict';

  var MAX_DAYS = 36500;
  // Past this many cells the comparison doesn't look for kept lines in the middle (it would be slow).
  var MAX_CELLS = 4000000;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  var FAILURES = {
    not_signed_in: 'You’ve been signed out, so the server’s history can’t be shown. Sign in again.',
    not_found: 'That draft or version is no longer on the server.',
    current_version: 'The current version can’t be deleted: it’s the draft as it is now.',
    bad_retention: 'Keep versions for 1 to 36500 days, or leave it empty to keep everything.',
    too_many_requests: 'Too many tries. Wait a minute, then try again.'
  };

  function failure(result) {
    var code = result.json && result.json.error;
    var message = FAILURES[code];
    if (result.status === 0) message = 'Can’t reach Write_On’s server. Check the connection and try again.';
    if (!message) message = 'Something went wrong (' + result.status + '). Try again.';
    return { ok: false, signedOut: result.status === 401, message: message };
  }

  /** An answer of `status` 200 whose JSON has `field`, as { ok: true, <field> }; anything else, a failure. */
  function expect(field) {
    return function (result) {
      if (result.status !== 200 || !result.json || !(field in result.json)) return failure(result);
      var out = { ok: true };
      out[field] = result.json[field];
      return out;
    };
  }

  function draftQuery(draftId) {
    return '?id=' + encodeURIComponent(draftId);
  }

  function versionQuery(draftId, versionId) {
    return draftQuery(draftId) + '&version=' + encodeURIComponent(versionId);
  }

  function versions(api, draftId) {
    return api.get('/api/drafts/versions' + draftQuery(draftId)).then(expect('versions'));
  }

  function version(api, draftId, versionId) {
    return api.get('/api/drafts/version' + versionQuery(draftId, versionId)).then(expect('version'));
  }

  function removeVersion(api, draftId, versionId) {
    return api.del('/api/drafts/version' + versionQuery(draftId, versionId)).then(expect('deleted'));
  }

  /** Every version but the current one. */
  function removeOlder(api, draftId) {
    return api.del('/api/drafts/versions' + draftQuery(draftId)).then(expect('deleted'));
  }

  function retention(api) {
    return api.get('/api/settings/history').then(expect('retentionDays'));
  }

  function setRetention(api, days) {
    return api.put('/api/settings/history', { retentionDays: days }).then(expect('retentionDays'));
  }

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  function dayLabel(at, now) {
    if (sameDay(at, now)) return 'Today';
    var yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    if (sameDay(at, yesterday)) return 'Yesterday';
    return at.getDate() + ' ' + MONTHS[at.getMonth()] + ' ' + at.getFullYear();
  }

  function grouped(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /** The list's rows: { id, day, time, current, label }, the newest (the first) the current one. */
  function rows(list, now) {
    return list.map(function (v, i) {
      var at = new Date(v.createdAt);
      var row = { id: v.id, day: dayLabel(at, now), time: pad(at.getHours()) + ':' + pad(at.getMinutes()), current: i === 0 };
      var length = grouped(v.chars) + (v.chars === 1 ? ' character' : ' characters');
      row.label = row.day + ', ' + row.time + ' · ' + length + (row.current ? ' (current)' : '');
      return row;
    });
  }

  function lines(text) {
    return String(text == null ? '' : text).split('\n');
  }

  function marked(type, list) {
    return list.map(function (text) { return { type: type, text: text }; });
  }

  /** The longest run of kept lines between a and b, as a table of suffix lengths. */
  function lcsTable(a, b) {
    var width = b.length + 1;
    var table = new Uint32Array((a.length + 1) * width);
    for (var i = a.length - 1; i >= 0; i -= 1) {
      for (var j = b.length - 1; j >= 0; j -= 1) {
        table[i * width + j] = a[i] === b[j]
          ? table[(i + 1) * width + j + 1] + 1
          : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
      }
    }
    return table;
  }

  function walk(a, b, table) {
    var width = b.length + 1;
    var out = [];
    var i = 0;
    var j = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) {
        out.push({ type: 'same', text: a[i] });
        i += 1;
        j += 1;
      } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
        out.push({ type: 'del', text: a[i] });
        i += 1;
      } else {
        out.push({ type: 'add', text: b[j] });
        j += 1;
      }
    }
    return out.concat(marked('del', a.slice(i)), marked('add', b.slice(j)));
  }

  function middle(a, b) {
    if (a.length * b.length > MAX_CELLS) return marked('del', a).concat(marked('add', b));
    return walk(a, b, lcsTable(a, b));
  }

  /** Line by line, `before` (a version) against `after` (the text now): [{ type: same|del|add, text }]. */
  function diff(before, after) {
    var a = lines(before);
    var b = lines(after);
    var start = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
    var endA = a.length;
    var endB = b.length;
    while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
      endA -= 1;
      endB -= 1;
    }
    return marked('same', a.slice(0, start))
      .concat(middle(a.slice(start, endA), b.slice(start, endB)), marked('same', a.slice(endA)));
  }

  /** What the person typed for retention: empty keeps everything, else whole days from 1 to 36500. */
  function parseRetention(input) {
    var text = String(input == null ? '' : input).trim();
    if (text === '') return { ok: true, days: null };
    var days = /^\d+$/.test(text) ? Number(text) : NaN;
    if (days >= 1 && days <= MAX_DAYS) return { ok: true, days: days };
    return { ok: false, message: FAILURES.bad_retention };
  }

  function retentionText(days) {
    if (days === null) return 'Every version is kept.';
    return 'Versions older than ' + days + (days === 1 ? ' day' : ' days') + ' are deleted; each draft keeps its current one.';
  }

  var WriteOnHistory = {
    versions: versions,
    version: version,
    removeVersion: removeVersion,
    removeOlder: removeOlder,
    retention: retention,
    setRetention: setRetention,
    rows: rows,
    diff: diff,
    parseRetention: parseRetention,
    retentionText: retentionText
  };

  root.WriteOnHistory = WriteOnHistory;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnHistory;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
