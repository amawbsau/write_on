'use strict';

// A stand-in for Readwise's API for the tests (server/test/readwise*.test.js, and the page's
// Chromium journey): a real HTTP server on this machine, and the `fetch` the server under test is
// given, which takes only https://readwise.io addresses and sends them here. No test reaches
// readwise.io. It answers the three calls the server makes, as Readwise's documentation describes
// them (issue #293, "What Readwise offers"): the token's check (204), the list of sources a page at
// a time, and one source with its highlights. Every token is made when the test runs.
//
//   state.tokens      the tokens it takes; any other is 401
//   state.books       the library: [{ id, title, author, category, num_highlights, source_url, highlights: [...] }]
//   state.pageSize    the most sources a page holds, whatever is asked for (to make the list page)
//   state.busy        how many of the next requests answer 429, with Retry-After state.retryAfter
//   state.slowMs      how long each answer waits
//   state.broken      answer 500 | 'html' (a 200 that is not JSON)
//   state.asked       every request it got: { path, query, authorization }
var crypto = require('node:crypto');
var http = require('node:http');

var UPSTREAM = 'https://readwise.io';

function newToken() {
  return 'DUMMY-NOT-A-TOKEN-' + crypto.randomBytes(12).toString('hex');
}

/** A library with a highlight of each kind of location, a source with no author, and one with nothing highlighted. */
function library() {
  return [
    { id: 101, title: 'Wanderlust: A History of Walking', author: 'Rebecca Solnit', category: 'books', source_url: null, highlights: [
      { id: 9001, text: 'Thinking is usually counted as doing nothing, and doing nothing is hard to do.', note: '', location: 5, location_type: 'page', readwise_url: 'https://readwise.io/open/9001' },
      { id: 9002, text: 'Walking keeps the body busy enough that the mind is left free to wander.', note: 'For the opening.', location: 14, location_type: 'page', readwise_url: 'https://readwise.io/open/9002' },
      { id: 9003, text: 'A city walked through is a city read, one street at a time.', note: '', location: 2210, location_type: 'location', readwise_url: 'https://readwise.io/open/9003' },
      { id: 9004, text: 'A highlight the writer deleted.', note: '', location: 9, location_type: 'page', readwise_url: 'https://readwise.io/open/9004', is_deleted: true }
    ] },
    { id: 102, title: 'A Philosophy of Walking', author: 'Frédéric Gros', category: 'books', source_url: null, highlights: [
      { id: 9101, text: 'Slowness stretches the hours.', note: '', location: 3, location_type: 'order', readwise_url: 'https://readwise.io/open/9101' },
      { id: 9102, text: 'A day on foot holds more than a day spent hurrying.', note: '', location: 1840, location_type: 'offset', readwise_url: 'https://readwise.io/open/9102' }
    ] },
    { id: 103, title: 'Notes on Walking to Work', author: null, category: 'articles', source_url: 'https://towpath.example/walking-to-work', highlights: [
      { id: 9201, text: 'The towpath is slower and I arrive with an idea.', note: '', location: null, location_type: 'none', readwise_url: 'https://readwise.io/open/9201' },
      { id: 9202, text: 'Said at the twelfth minute.', note: '', location: 720, location_type: 'time_offset', readwise_url: 'javascript:alert(1)' }
    ] },
    { id: 104, title: 'An Unread Book', author: 'Nobody Yet', category: 'books', source_url: null, highlights: [] }
  ];
}

function listed(book) {
  return { id: book.id, title: book.title, author: book.author, category: book.category, source: 'kindle', num_highlights: book.highlights.filter(function (h) { return !h.is_deleted; }).length,
    cover_image_url: 'https://images.example/cover.jpg', highlights_url: UPSTREAM + '/bookreview/' + book.id, source_url: book.source_url, asin: null, tags: [] };
}

function exported(book) {
  return { user_book_id: book.id, title: book.title, author: book.author, readable_title: book.title, source: 'kindle', category: book.category,
    cover_image_url: 'https://images.example/cover.jpg', source_url: book.source_url, readwise_url: UPSTREAM + '/bookreview/' + book.id,
    highlights: book.highlights.map(function (h) { return Object.assign({ book_id: book.id, color: 'yellow', tags: [], highlighted_at: '2026-11-02T08:00:00Z' }, h); }) };
}

function listPage(state, url) {
  var size = Math.min(Number(url.searchParams.get('page_size')) || 100, state.pageSize);
  var page = Number(url.searchParams.get('page')) || 1;
  var from = (page - 1) * size;
  var more = from + size < state.books.length;
  return { count: state.books.length, next: more ? UPSTREAM + '/api/v2/books/?page=' + (page + 1) : null, previous: null, results: state.books.slice(from, from + size).map(listed) };
}

function exportPage(state, url) {
  var ids = String(url.searchParams.get('ids') || '').split(',').map(Number);
  var books = state.books.filter(function (b) { return ids.indexOf(b.id) !== -1; }).map(exported);
  // With state.splitExport, a source's highlights come two at a time, as Readwise pages a long export.
  if (!state.splitExport || !books.length) return { count: books.length, nextPageCursor: null, results: books };
  var at = Number(url.searchParams.get('pageCursor')) || 0;
  var book = books[0];
  var part = Object.assign({}, book, { highlights: book.highlights.slice(at, at + 2) });
  return { count: 1, nextPageCursor: at + 2 < book.highlights.length ? at + 2 : null, results: [part] };
}

function answer(state, req) {
  var url = new URL(req.url, 'http://x');
  var authorization = req.headers.authorization || '';
  state.asked.push({ path: url.pathname, query: url.search, authorization: authorization });
  if (req.method !== 'GET') return [405, {}];
  if (state.busy > 0) {
    state.busy -= 1;
    return [429, { detail: 'Request was throttled.' }, state.retryAfter === null ? {} : { 'Retry-After': String(state.retryAfter) }];
  }
  if (state.broken === 500) return [500, { detail: 'Server error' }];
  if (state.tokens.indexOf(authorization.replace(/^Token /, '')) === -1 || !/^Token /.test(authorization)) return [401, { detail: 'Invalid token.' }];
  if (url.pathname === '/api/v2/auth/') return [204, null];
  if (state.broken === 'html') return [200, '<html>maintenance</html>'];
  if (url.pathname === '/api/v2/books/') return [200, listPage(state, url)];
  if (url.pathname === '/api/v2/export/') return [200, exportPage(state, url)];
  return [404, { detail: 'Not found.' }];
}

/** Starts the stand-in: { state, fetch, token, close }. `token` is one it takes. */
async function fakeReadwise() {
  var token = newToken();
  var state = { tokens: [token], books: library(), pageSize: 1000, busy: 0, retryAfter: 30, slowMs: 0, broken: null, splitExport: false, asked: [] };
  var server = http.createServer(function (req, res) {
    var reply = answer(state, req);
    setTimeout(function () {
      var body = reply[1] === null ? '' : typeof reply[1] === 'string' ? reply[1] : JSON.stringify(reply[1]);
      res.writeHead(reply[0], Object.assign({ 'Content-Type': 'application/json' }, reply[2]));
      res.end(body);
    }, state.slowMs);
  });
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  var local = 'http://127.0.0.1:' + server.address().port;

  /** What the server under test is given for fetch: only readwise.io, over HTTPS, is ever asked. */
  function fetchReadwise(url, init) {
    var address = String(url);
    if (address.indexOf(UPSTREAM + '/') !== 0) return Promise.reject(new TypeError('the tests reach only ' + UPSTREAM + ', not ' + address));
    return fetch(local + address.slice(UPSTREAM.length), init);
  }

  return {
    state: state,
    fetch: fetchReadwise,
    token: token,
    newToken: newToken,
    close: function () {
      return new Promise(function (resolve) {
        server.close(resolve);
        server.closeAllConnections();
      });
    }
  };
}

module.exports = { fakeReadwise: fakeReadwise, newToken: newToken, library: library };
