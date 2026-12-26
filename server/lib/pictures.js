'use strict';

// Pictures kept once per draft (docs/adr/0085). A save carries every picture of its draft, and
// every save is a version, so a version's text is stored without its large pictures: each is
// sealed once in `pictures`, bound to its writer and draft, and the versions that show it name it
// (`version_pictures`; the database drops a picture with the last version that does, db.js).
//
// The cut is made in the version's JSON as text, never in its values: joining puts back exactly
// what was cut, whatever the draft holds. A version stored so reads
//   P [[position, picture id], ...] newline, then the JSON with its pictures left out
// and one stored whole (before this, or with no large picture) starts with `{`, as JSON does.
var crypto = require('node:crypto');
var tokens = require('./tokens.js');
var encryption = require('./encryption.js');

var START = '"data:';
var MIN = 1024;
var MARK = 'P';
// Pictures are large: a reseal holds only a few at a time.
var RESEAL_BATCH = 8;

var SQL = {
  named: 'SELECT id FROM pictures WHERE user_id = ? AND draft_id = ? AND name = ?',
  insert: 'INSERT INTO pictures (id, user_id, draft_id, name, scheme, key_id, body) VALUES (?, ?, ?, ?, ?, ?, ?)',
  picture: 'SELECT * FROM pictures WHERE user_id = ? AND draft_id = ? AND id = ?',
  link: 'INSERT INTO version_pictures (version_id, picture_id) VALUES (?, ?)',
  unlink: 'DELETE FROM version_pictures WHERE version_id = ?'
};

/** `text` (JSON) without its large pictures: { rest, found: [{ at, text }] }, each `at` its place in `rest`. */
function cut(text) {
  var rest = '';
  var found = [];
  var from = 0;
  var at = text.indexOf(START);
  while (at !== -1) {
    var end = text.indexOf('"', at + 1);
    var picture = end === -1 ? '' : text.slice(at + 1, end);
    if (picture.length >= MIN && picture.indexOf('\\') === -1) {
      rest += text.slice(from, at + 1);
      found.push({ at: rest.length, text: picture });
      from = end;
    }
    at = text.indexOf(START, Math.max(end, at + 1));
  }
  return { rest: rest + text.slice(from), found: found };
}

/** `rest` with each [position, text] put back. */
function join(rest, pieces) {
  var from = 0;
  return pieces.map(function (piece) {
    var before = rest.slice(from, piece[0]);
    from = piece[0];
    return before + piece[1];
  }).join('') + rest.slice(from);
}

function isPacked(stored) {
  return stored[0] === MARK;
}

/** A stored version's text, each picture given by `textOf(id)`. */
function unpackWith(stored, textOf) {
  if (!isPacked(stored)) return stored;
  var line = stored.indexOf('\n');
  var marks = JSON.parse(stored.slice(MARK.length, line));
  return join(stored.slice(line + 1), marks.map(function (m) { return [m[0], textOf(m[1])]; }));
}

function createPictures(options) {
  var db = options.db;
  var keys = options.keys;
  var q = {};
  Object.keys(SQL).forEach(function (name) { q[name] = db.prepare(SQL[name]); });
  var table = encryption.sealedTable({
    db: db, sealer: encryption.createSealer(keys), table: 'pictures', keyColumns: ['id'],
    context: function (row) { return row.user_id + '/' + row.draft_id + '/picture/' + row.id; }
  });
  // A picture's stored name finds it again in its draft. It is a keyed hash, so the database alone
  // can't say whether a draft holds a known picture. The current key first, then the older ones.
  var naming = [keys.current].concat(Object.keys(keys.byId).filter(function (id) { return id !== keys.current; })).map(function (id) {
    return Buffer.from(crypto.hkdfSync('sha256', keys.byId[id], '', 'write_on picture names', 32));
  });

  function namesOf(userId, draftId, text) {
    var digest = crypto.createHash('sha256').update(text).digest('hex');
    return naming.map(function (key) { return crypto.createHmac('sha256', key).update(userId + '/' + draftId + '/' + digest).digest('hex'); });
  }

  /** The id of a picture in its draft, stored now unless it already is. */
  function keep(userId, draftId, text) {
    var names = namesOf(userId, draftId, text);
    var known = names.map(function (name) { return q.named.get(userId, draftId, name); }).filter(Boolean)[0];
    if (known) return known.id;
    var id = tokens.randomToken(16);
    var sealed = table.seal(text, { id: id, user_id: userId, draft_id: draftId });
    q.insert.run(id, userId, draftId, names[0], sealed.scheme, sealed.keyId, sealed.body);
    return id;
  }

  return {
    /** A version's text as it is stored, and the pictures it names: { stored, ids }. The draft's row must be there. */
    pack: function (userId, draftId, text) {
      var parts = cut(text);
      if (!parts.found.length) return { stored: text, ids: [] };
      var marks = parts.found.map(function (f) { return [f.at, keep(userId, draftId, f.text)]; });
      return { stored: MARK + JSON.stringify(marks) + '\n' + parts.rest, ids: marks.map(function (m) { return m[1]; }) };
    },
    /** Records which pictures a stored version names, in place of any before. */
    link: function (versionId, ids) {
      q.unlink.run(versionId);
      new Set(ids).forEach(function (id) { q.link.run(versionId, id); });
    },
    /** A stored version's text, as it was saved. */
    unpack: function (userId, draftId, stored) {
      return unpackWith(stored, function (id) {
        var row = q.picture.get(userId, draftId, id);
        if (!row) throw new Error('A version\'s picture ' + id + ' is missing');
        return table.open(row);
      });
    },
    /** After a key rotation: reseals up to `limit` pictures under the current key. */
    reseal: function (limit) { return table.reseal(limit || RESEAL_BATCH); }
  };
}

module.exports = {
  createPictures: createPictures, cut: cut, join: join, isPacked: isPacked,
  /** A stored version's JSON with its pictures left empty: enough for its title. */
  withoutPictures: function (stored) { return unpackWith(stored, function () { return ''; }); }
};
