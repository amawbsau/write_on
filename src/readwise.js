/*
 * Write_On Readwise
 * The Readwise connection as the page uses it on the hosted app (docs/adr/0070, amending 0006;
 * stream #293, slice C3). Signed in there, a writer gives their Readwise access token once; the
 * server checks it with Readwise, keeps it encrypted, and makes every call to Readwise itself.
 * The page talks only to its own origin and learns only whether the account is connected and two
 * counts: the token never comes back. The offline page and the desktop app show none of it.
 * Here too (slice C3b) the picker's rules: the two reads of the writer's library through the
 * server, the words for each thing that can go wrong with one, what the picker says of a search, a
 * source and a highlight, and what a chosen highlight becomes: a source card (src/source-cards.js,
 * ADR 0069) that is a copy, knows where it is from (`card.from`) and is never imported twice.
 * Pure: the page passes in the API client (WriteOnAccount.client).
 */
(function (root) {
  'use strict';

  var Account = root.WriteOnAccount || (typeof require === 'function' ? require('./account.js') : null);
  var Cards = root.WriteOnSourceCards || (typeof require === 'function' ? require('./source-cards.js') : null);

  // Where a writer copies their token from: shown as a link that opens in a new tab. The page itself never asks Readwise anything.
  var TOKEN_PAGE = 'https://readwise.io/access_token';

  // What the server takes for a token (server/lib/readwise.js): 8 to 200 printable characters, no spaces.
  var TOKEN_RULE = /^[\x21-\x7e]{8,200}$/;

  var FAILURES = {
    not_signed_in: 'You’ve been signed out, so Readwise can’t be reached from here. Sign in again.',
    bad_token: 'That doesn’t look like a Readwise access token: it is one line of letters and digits, with no spaces. Copy it again and try once more.',
    readwise_refused: 'Readwise refused this token. Copy it again from readwise.io/access_token and try once more.',
    readwise_busy: 'Readwise is asking for a pause. Wait a minute, then try again.',
    readwise_unreachable: 'drafti.ng’s server couldn’t reach Readwise. Try again in a moment.',
    readwise_timeout: 'Readwise didn’t answer in time. Try again in a moment.',
    readwise_failed: 'Readwise answered with something drafti.ng couldn’t read. Try again in a moment.',
    not_connected: 'Readwise isn’t connected. Connect it in Settings, Connections.',
    too_many_requests: 'Too many tries. Wait a minute, then try again.'
  };

  var EMPTY = 'Paste your Readwise access token first.';
  var OFFLINE = 'Can’t reach drafti.ng’s server.'; // no "try again": the app retries (DR12)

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

  /* The picker's reads (slice C3b) --------------------------------------------------------------- */

  // A read's own words where Connect's would mislead: the token is kept already, and a source can have gone.
  var GONE = 'Readwise no longer has this source. Search again.';
  var READ_FAILURES = Object.assign({}, FAILURES, {
    readwise_refused: 'Readwise no longer takes the token kept for you. Disconnect in Settings, Connections, then connect again.',
    not_found: GONE,
    bad_source: GONE
  });
  // The failures Settings, Connections puts right: the picker leads there.
  var LEADS_TO_CONNECT = { not_connected: true, readwise_refused: true };

  var readFailure = Account.failureWith({
    offline: OFFLINE,
    signedOut: FAILURES.not_signed_in,
    rateLimited: FAILURES.too_many_requests,
    codes: READ_FAILURES,
    other: function (status) { return 'Something went wrong (' + status + '). Try again.'; }
  });

  /** How long Readwise asks for, in words: "30 seconds", "10 minutes"; "a minute" when it did not say. */
  function waitWords(retryAfter) {
    var seconds = /^\d{1,6}$/.test(String(retryAfter)) ? Number(retryAfter) : 0;
    if (!seconds) return 'a minute';
    return seconds < 120 ? counted(seconds, 'second', 'seconds') : counted(Math.ceil(seconds / 60), 'minute', 'minutes');
  }

  function errorCode(result) {
    return (result.json && result.json.error) || '';
  }

  /** A failed read in words: { ok: false, signedOut, connect, message }; `connect` when Connections puts it right. */
  function readFailed(result) {
    var out = readFailure(result);
    var code = result.status === 401 ? '' : errorCode(result);
    out.connect = Boolean(LEADS_TO_CONNECT[code]);
    if (code === 'readwise_busy') out.message = 'Readwise asks us to wait ' + waitWords(result.retryAfter) + '. Then try again.';
    return out;
  }

  /** A read's answer: { ok: true } with the fields named, or its failure in words. */
  function reading(fields) {
    return function (result) {
      var json = result.status === 200 && result.json ? result.json : null;
      if (!json || !fields.every(function (name) { return name in json; })) return readFailed(result);
      return fields.reduce(function (out, name) {
        out[name] = json[name];
        return out;
      }, { ok: true });
    };
  }

  /** The writer's sources whose title and author hold every word of `q` (the first 50; all of them for none): { ok, sources, matched, total }. */
  function sources(api, q) {
    return api.get('/api/readwise/sources?q=' + encodeURIComponent(String(q || '').trim())).then(reading(['sources', 'matched', 'total']));
  }

  /** One source and its highlights: { ok, source, highlights }. */
  function highlights(api, sourceId) {
    return api.get('/api/readwise/highlights?source=' + encodeURIComponent(String(sourceId))).then(reading(['source', 'highlights']));
  }

  /* What the picker says ------------------------------------------------------------------------- */

  var KINDS = { books: 'book', articles: 'article', tweets: 'tweet', supplementals: 'supplement', podcasts: 'podcast' };
  var NO_HIGHLIGHTS = 'This source has no highlights in Readwise now.';

  function cutLine(shown, result, query) {
    var of = 'Showing ' + grouped(shown) + ' of ' + grouped(result.matched) + ' sources';
    return query ? of + ' that match \u201c' + query + '\u201d' : of + '. Search to find the others.';
  }

  /** The line over the list of sources, for a search's answer and the words searched. */
  function matchLine(result, q) {
    var query = String(q || '').trim();
    var shown = result.sources.length;
    if (!result.total) return 'Your Readwise library has no highlights yet.';
    if (!result.matched) return 'Nothing in your Readwise library matches \u201c' + query + '\u201d.';
    if (result.matched > shown) return cutLine(shown, result, query);
    if (!query) return counted(shown, 'source', 'sources') + ' in your Readwise library';
    return counted(shown, 'source matches', 'sources match') + ' \u201c' + query + '\u201d';
  }

  /** A source in the list: "Rebecca Solnit · book · 6 highlights". */
  function sourceLine(source) {
    return [source.author, KINDS[source.category], counted(source.highlights, 'highlight', 'highlights')].filter(Boolean).join(' \u00b7 ');
  }

  /** Over a source's highlights: who it is by and how many there are, or that there are none. */
  function headLine(source, count) {
    return [source.author, count ? counted(count, 'highlight', 'highlights') : NO_HIGHLIGHTS].filter(Boolean).join(' \u00b7 ');
  }

  /** "p. 14", only where Readwise says the highlight's location is a page: its other kinds are positions, not pages. */
  function place(highlight) {
    return highlight.locationType === 'page' && highlight.location !== null ? 'p. ' + highlight.location : '';
  }

  function chosenLine(n) {
    return n ? counted(n, 'highlight chosen', 'highlights chosen') : 'No highlights chosen';
  }

  function addLabel(n) {
    return n ? 'Add ' + counted(n, 'card', 'cards') : 'Add cards';
  }

  function addedLine(n) {
    return counted(n, 'card added', 'cards added');
  }

  /* What a highlight becomes --------------------------------------------------------------------- */

  /**
   * Readwise's author as a reference writes names (BibTeX, as a source keeps it): several, which
   * Readwise joins with commas, "&" or "and", are joined with " and ". One name written family first
   * ("Solnit, Rebecca": one comma, a word each side) is left as it is.
   */
  function author(text) {
    var given = String(text || '').trim();
    if (/^[^\s,;&]+,\s*[^\s,;&]+$/.test(given)) return given;
    return given.split(/\s*[;,&]\s*(?:and\s+)?|\s+and\s+/).filter(Boolean).join(' and ');
  }

  /** What Cards.add is given for a highlight of `source`: a copy, its source's details and where it is from. */
  function cardInput(source, highlight) {
    return {
      excerpt: highlight.text,
      page: place(highlight),
      note: highlight.note || '',
      source: { title: source.title, author: author(source.author), year: '', url: source.url || '', readwise: String(source.id) },
      from: { kind: 'readwise', id: String(highlight.id), url: highlight.url || '' }
    };
  }

  function isFrom(card) {
    return Boolean(card.from) && card.from.kind === 'readwise';
  }

  /** The highlights already cards, { highlightId: true }: known from where each card is from. */
  function taken(cards) {
    return cards.filter(isFrom).reduce(function (out, card) {
      out[card.from.id] = true;
      return out;
    }, {});
  }

  /** Where "Open in Readwise" goes: the card's link back, only when it is an https address. */
  function openUrl(card) {
    return isFrom(card) && /^https:\/\//i.test(card.from.url || '') ? card.from.url : '';
  }

  /** The picks ({ source, highlight, at }) a source at a time, sources in the order first chosen, highlights in the source's own (`at`). */
  function ordered(picks) {
    var firsts = [];
    picks.forEach(function (pick) { if (firsts.indexOf(pick.source.id) === -1) firsts.push(pick.source.id); });
    return picks.slice().sort(function (a, b) {
      return firsts.indexOf(a.source.id) - firsts.indexOf(b.source.id) || a.at - b.at;
    });
  }

  /** The chosen highlights as cards of `doc`, never one that is a card already: the cards made. */
  function importInto(doc, picks, now, newId) {
    return ordered(picks).map(function (pick) {
      if (taken(Cards.read(doc).cards)[pick.highlight.id]) return null;
      return Cards.add(doc, cardInput(pick.source, pick.highlight), now, newId);
    }).filter(Boolean);
  }

  var WriteOnReadwise = {
    TOKEN_PAGE: TOKEN_PAGE,
    FAILURES: FAILURES,
    status: status,
    connect: connect,
    disconnect: disconnect,
    line: line,
    view: view,
    sources: sources,
    highlights: highlights,
    matchLine: matchLine,
    sourceLine: sourceLine,
    headLine: headLine,
    place: place,
    chosenLine: chosenLine,
    addLabel: addLabel,
    addedLine: addedLine,
    author: author,
    cardInput: cardInput,
    isFrom: isFrom,
    taken: taken,
    openUrl: openUrl,
    importInto: importInto
  };

  root.WriteOnReadwise = WriteOnReadwise;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnReadwise;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
