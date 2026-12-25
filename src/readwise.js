/*
 * Write_On Readwise
 * The Readwise connection as the page uses it on the hosted app (docs/adr/0070, amending 0006;
 * stream #293, slice C3). Signed in there, a writer gives their Readwise access token once; the
 * server checks it with Readwise, keeps it encrypted, and makes every call to Readwise itself.
 * The page talks only to its own origin and learns only whether the account is connected and two
 * counts: the token never comes back. The offline page and the desktop app show none of it.
 * Pure: the page passes in the API client (WriteOnAccount.client).
 */
(function (root) {
  'use strict';

  var Account = root.WriteOnAccount || (typeof require === 'function' ? require('./account.js') : null);

  // Where a writer copies their token from: shown as a link that opens in a new tab. The page itself never asks Readwise anything.
  var TOKEN_PAGE = 'https://readwise.io/access_token';

  // What the server takes for a token (server/lib/readwise.js): 8 to 200 printable characters, no spaces.
  var TOKEN_RULE = /^[\x21-\x7e]{8,200}$/;

  var FAILURES = {
    not_signed_in: 'You’ve been signed out, so Readwise can’t be reached from here. Sign in again.',
    bad_token: 'That doesn’t look like a Readwise access token: it is one line of letters and digits, with no spaces. Copy it again and try once more.',
    readwise_refused: 'Readwise refused this token. Copy it again from readwise.io/access_token and try once more.',
    readwise_busy: 'Readwise is asking for a pause. Wait a minute, then try again.',
    readwise_unreachable: 'Write_On’s server couldn’t reach Readwise. Try again in a moment.',
    readwise_timeout: 'Readwise didn’t answer in time. Try again in a moment.',
    readwise_failed: 'Readwise answered with something Write_On couldn’t read. Try again in a moment.',
    not_connected: 'Readwise isn’t connected. Connect it in Settings, Connections.',
    too_many_requests: 'Too many tries. Wait a minute, then try again.'
  };

  var EMPTY = 'Paste your Readwise access token first.';
  var OFFLINE = 'Can’t reach Write_On’s server.'; // no "try again": the app retries (DR12)

  var KEPT = 'Kept on the server, encrypted. Never sent back to this page. Disconnect removes it';

  var failure = Account.failureWith({
    offline: OFFLINE,
    signedOut: FAILURES.not_signed_in,
    rateLimited: FAILURES.too_many_requests,
    codes: FAILURES,
    other: function (status) { return 'Something went wrong (' + status + '). Try again.'; }
  });

  var read = Account.expect('readwise', failure);

  function refused(text) {
    return Promise.resolve({ ok: false, signedOut: false, message: text });
  }

  /** Whether the account is connected, and its counts: { ok, readwise: { connected, sources?, highlights? } }. */
  function status(api) {
    return api.get('/api/readwise').then(read);
  }

  /** Gives the server `token` to check with Readwise and keep; one it would refuse unread isn't sent. */
  function connect(api, token) {
    var clean = String(token || '').trim();
    if (!clean) return refused(EMPTY);
    if (!TOKEN_RULE.test(clean)) return refused(FAILURES.bad_token);
    return api.put('/api/readwise', { token: clean }).then(read);
  }

  /** Removes the token from the server. */
  function disconnect(api) {
    return api.del('/api/readwise').then(read);
  }

  /** 1284 as "1,284". */
  function grouped(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function counted(n, one, many) {
    return grouped(n) + ' ' + (n === 1 ? one : many);
  }

  function isCount(n) {
    return typeof n === 'number' && n >= 0;
  }

  /** "Connected · 1,284 highlights in 212 sources"; "Connected" alone until the library has been counted. */
  function line(readwise) {
    if (!isCount(readwise.sources) || !isCount(readwise.highlights)) return 'Connected';
    return 'Connected · ' + counted(readwise.highlights, 'highlight', 'highlights') + ' in ' + counted(readwise.sources, 'source', 'sources');
  }

  /**
   * What Settings, Connections shows of Readwise: `connected` (the line and Disconnect in place of
   * the token's box), its `line`, and what is said of where the token is kept.
   */
  function view(readwise) {
    var connected = Boolean(readwise && readwise.connected);
    return { connected: connected, line: connected ? line(readwise) : '', kept: connected ? KEPT + '; the cards in your essays stay.' : KEPT + '.' };
  }

  var WriteOnReadwise = {
    TOKEN_PAGE: TOKEN_PAGE,
    FAILURES: FAILURES,
    status: status,
    connect: connect,
    disconnect: disconnect,
    line: line,
    view: view
  };

  root.WriteOnReadwise = WriteOnReadwise;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnReadwise;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
