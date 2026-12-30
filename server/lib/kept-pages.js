'use strict';

// What is left of published pages (docs/CUT.md, "cut: the server's page routes"). Nothing publishes or serves a
// page now, but the rows a writer made before stay, and "Export everything" still holds them (account.js).
// Reading only. Deleting the account takes them with it (db.js, ON DELETE CASCADE), and the database keeps the
// @names from being claimed again, as before (docs/adr/0088).

var EXTENSIONS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };

var SQL = {
  writer: 'SELECT handle, display_name, index_on, typeface FROM handles WHERE user_id = ?',
  oldHandles: 'SELECT handle FROM handle_redirects WHERE user_id = ? ORDER BY created_at, handle',
  list: 'SELECT draft_id FROM pages WHERE user_id = ? ORDER BY updated_at DESC, slug',
  page: 'SELECT * FROM pages WHERE user_id = ? AND draft_id = ?',
  oldSlugs: 'SELECT slug FROM slug_redirects WHERE user_id = ? AND draft_id = ? ORDER BY created_at, slug',
  images: 'SELECT hash, type, data FROM page_images WHERE user_id = ? AND draft_id = ? ORDER BY hash'
};

// A writer who never claimed an @name: what their export says.
var NO_WRITER = { handle: null, display_name: '', index_on: 0, typeface: 'serif' };

/** An image as exported: the path it had, its type, and its bytes as a data URI (the export is JSON). */
function exportedImage(row) {
  return { path: '/@/images/' + row.hash + '.' + EXTENSIONS[row.type], type: row.type, data: 'data:' + row.type + ';base64,' + Buffer.from(row.data).toString('base64') };
}

function createKeptPages(options) {
  var q = {};
  Object.keys(SQL).forEach(function (name) { q[name] = options.db.prepare(SQL[name]); });

  /** A page as exported: the address it had, its old ones, its HTML (null once taken down) and its images. */
  function exportedPage(userId, draftId) {
    var row = q.page.get(userId, draftId);
    return {
      draftId: row.draft_id, slug: row.slug, path: '/@' + row.handle + '/' + row.slug, title: row.title, state: row.state,
      hideFromSearch: row.hide_from_search === 1, publishedAt: row.published_at, updatedAt: row.updated_at, handle: row.handle,
      oldSlugs: q.oldSlugs.all(userId, draftId).map(function (r) { return r.slug; }),
      html: row.state === 'published' ? row.html : null,
      images: q.images.all(userId, draftId).map(exportedImage)
    };
  }

  /** Each of the person's pages, one at a time, the latest changed first: their images can be large. */
  function* exportedPages(userId) {
    var drafts = q.list.all(userId).map(function (row) { return row.draft_id; });
    for (var i = 0; i < drafts.length; i += 1) yield exportedPage(userId, drafts[i]);
  }

  return {
    /** Everything of the person's pages: { handle, name, oldHandles, index, typeface, pages }, pages read as they're taken. */
    exported: function (userId) {
      var writer = q.writer.get(userId) || NO_WRITER;
      return {
        handle: writer.handle,
        name: writer.display_name,
        oldHandles: q.oldHandles.all(userId).map(function (r) { return r.handle; }),
        index: writer.index_on === 1,
        typeface: writer.typeface,
        pages: exportedPages(userId)
      };
    }
  };
}

module.exports = { createKeptPages: createKeptPages };
