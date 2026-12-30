'use strict';

// Rows in the page tables as a server from before the cut left them (docs/CUT.md): nothing publishes now, so a
// test writes them itself. One writer's @name (and an old one), their settings, a published page with an image and
// an old address, and a page taken down.
var crypto = require('node:crypto');

var PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
var HASH = crypto.createHash('sha256').update(PNG).digest('hex');
var TABLES = ['handles', 'pages', 'page_images', 'slug_redirects', 'handle_redirects', 'reserved_handles'];

function run(store, sql, values) {
  var statement = store.prepare(sql);
  statement.run.apply(statement, values);
}

/** The rows for `userId` under the @name `handle`, which was `handle + '-was'` before. */
function seed(store, userId, handle) {
  run(store, 'INSERT INTO handles (user_id, handle, created_at, index_on, typeface, display_name) VALUES (?, ?, 1, 1, ?, ?)', [userId, handle, 'alegreya-sans', 'Bo Byline']);
  run(store, 'INSERT INTO handle_redirects (handle, user_id, created_at) VALUES (?, ?, 2)', [handle + '-was', userId]);
  var page = 'INSERT INTO pages (user_id, handle, slug, draft_id, title, html, hide_from_search, published_at, updated_at, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
  run(store, page, [userId, handle, 'cats', 'd-1', 'Cats', '<p>A cat <img src="/@/images/' + HASH + '.png" alt="A cat"></p>', 0, 10, 20, 'published']);
  run(store, page, [userId, handle, 'dogs', 'd-2', '', '', 1, 5, 15, 'gone']);
  run(store, 'INSERT INTO page_images (user_id, draft_id, hash, type, data) VALUES (?, ?, ?, ?, ?)', [userId, 'd-1', HASH, 'image/png', PNG]);
  run(store, 'INSERT INTO slug_redirects (user_id, slug, draft_id, created_at) VALUES (?, ?, ?, 3)', [userId, 'kittens', 'd-1']);
}

/** Every row of every page table, to compare before and after. */
function rows(store) {
  return TABLES.reduce(function (all, table) {
    all[table] = store.prepare('SELECT * FROM ' + table + ' ORDER BY ' + (table === 'reserved_handles' ? '1' : '1, 2')).all();
    return all;
  }, {});
}

module.exports = { seed: seed, rows: rows, TABLES: TABLES, PNG: PNG, HASH: HASH };
