/*
 * Write_On Tags
 * What a draft is about (writing help WH19, #91 item 1 "Tags and folders", ADR 0014). A draft has
 * any number of tags: `doc.meta.tags`, a list of short names, compared without regard to case. They
 * travel with the draft (stored with it, synced as meta, kept through a Source round trip) and are
 * separate from its folder (src/folders.js) and from Finished and Recently deleted
 * (src/draft-shelf.js). The tags offered are the ones drafts already use; chips filter the Drafts
 * list, a draft showing when it has every chosen tag. A `.md` export carries them as front matter,
 * `tags: [a, b]`, and an import reads them back.
 * Pure: src/app.js draws the chips and does the storing.
 */
(function (root) {
  'use strict';

  var MAX_TAG = 40;
  var YAML_WORDS = /^(true|false|null|yes|no|on|off|y|n|~)$/i;
  var PLAIN = /^[\p{L}][\p{L}\p{N} _.-]*$/u;

  function key(name) {
    return String(name).toLowerCase();
  }

  /** A tag as typed: one trimmed line, no leading #, no commas or brackets, at most 40 characters; '' if nothing is left. */
  function cleanTag(name) {
    var text = String(name == null ? '' : name).replace(/[,[\]]+/g, ' ').replace(/\s+/g, ' ').trim();
    return text.replace(/^#+\s*/, '').slice(0, MAX_TAG).trim();
  }

  /** Clean names, each once whatever its case, the first spelling kept. */
  function unique(names) {
    var out = [];
    var seen = {};
    names.forEach(function (n) {
      var name = typeof n === 'string' ? cleanTag(n) : '';
      if (!name || seen[key(name)]) return;
      seen[key(name)] = true;
      out.push(name);
    });
    return out;
  }

  /** The draft's tags, or [] when it has none. */
  function tagsOf(doc) {
    var tags = doc && doc.meta && doc.meta.tags;
    return Array.isArray(tags) ? unique(tags) : [];
  }

  function indexIn(names, name) {
    var k = key(name);
    for (var i = 0; i < names.length; i += 1) if (key(names[i]) === k) return i;
    return -1;
  }

  function setTags(doc, tags) {
    if (tags.length) doc.meta.tags = tags;
    else delete doc.meta.tags;
  }

  /** Adds what was typed (several split on commas) to the draft; a tag already used keeps its spelling. Returns those added. */
  function addTo(doc, typed, used) {
    if (!doc.meta) doc.meta = {};
    var known = used || [];
    var tags = tagsOf(doc);
    var added = [];
    String(typed == null ? '' : typed).split(',').forEach(function (piece) {
      var name = cleanTag(piece);
      if (!name || indexIn(tags, name) !== -1) return;
      var at = indexIn(known, name);
      var spelt = at === -1 ? name : known[at];
      tags.push(spelt);
      added.push(spelt);
    });
    setTags(doc, tags);
    return added;
  }

  /** Takes a tag off the draft, whatever its case. */
  function removeFrom(doc, name) {
    if (!doc.meta) return;
    setTags(doc, tagsOf(doc).filter(function (t) { return key(t) !== key(name); }));
  }

  /** The tags drafts use: [{ name, count }], sorted by name. */
  function used(docs) {
    var byKey = {};
    var out = [];
    docs.forEach(function (d) {
      tagsOf(d).forEach(function (t) {
        var entry = byKey[key(t)];
        if (!entry) {
          entry = byKey[key(t)] = { name: t, count: 0 };
          out.push(entry);
        }
        entry.count += 1;
      });
    });
    return out.sort(function (a, b) { return key(a.name) < key(b.name) ? -1 : 1; });
  }

  /** The tags to suggest for a draft: those used, less its own. */
  function suggest(docs, doc) {
    var own = tagsOf(doc);
    return used(docs).map(function (u) { return u.name; }).filter(function (t) { return indexIn(own, t) === -1; });
  }

  /** The rows whose draft (`row.doc`) has every chosen tag; none chosen keeps them all. */
  function filter(rows, chosen) {
    return rows.filter(function (r) {
      var own = tagsOf(r.doc);
      return chosen.every(function (t) { return indexIn(own, t) !== -1; });
    });
  }

  /** The chosen chips, with this one chosen if it wasn't, dropped if it was. */
  function toggle(chosen, name) {
    var list = Array.isArray(chosen) ? chosen.slice() : [];
    var at = indexIn(list, name);
    if (at === -1) list.push(name);
    else list.splice(at, 1);
    return list;
  }

  /** The chosen chips that some draft still uses. */
  function keepUsed(chosen, docs) {
    var names = used(docs).map(function (u) { return u.name; });
    return chosen.filter(function (t) { return indexIn(names, t) !== -1; });
  }

  /** Deletes a tag: it comes off every draft, and no draft is deleted. Returns [{ id, tag }] to put it back. */
  function removeEverywhere(docs, name) {
    var had = [];
    docs.forEach(function (d) {
      var own = tagsOf(d);
      var at = indexIn(own, name);
      if (at === -1) return;
      had.push({ id: d.id, tag: own[at] });
      removeFrom(d, name);
    });
    return had;
  }

  /** The tags field, for a Source round trip that rebuilds meta. */
  function metaFields(meta) {
    var tags = tagsOf({ meta: meta });
    return tags.length ? { tags: tags } : {};
  }

  function yamlItem(tag) {
    return PLAIN.test(tag) && !YAML_WORDS.test(tag) ? tag : JSON.stringify(tag);
  }

  /** The front matter a `.md` export starts with: `tags: [a, b]`, or '' with no tags. */
  function frontMatter(tags) {
    if (!tags.length) return '';
    return '---\ntags: [' + tags.map(yamlItem).join(', ') + ']\n---\n\n';
  }

  function unquote(item) {
    var text = item.trim();
    if (/^"(?:[^"\\]|\\.)*"$/.test(text)) return JSON.parse(text);
    if (/^'(?:[^']|'')*'$/.test(text)) return text.slice(1, -1).replace(/''/g, '\'');
    return text;
  }

  function inlineItems(value) {
    var inner = value.trim().replace(/^\[([\s\S]*)\]$/, '$1');
    return inner.match(/"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,]+/g) || [];
  }

  /** The tags key's lines in the front matter: { at, count, items }, or null without one. */
  function tagsEntry(inner) {
    for (var at = 0; at < inner.length; at += 1) {
      var m = /^tags\s*:(.*)$/i.exec(inner[at]);
      if (!m) continue;
      if (m[1].trim()) return { at: at, count: 1, items: inlineItems(m[1]) };
      var items = [];
      for (var i = at + 1; i < inner.length && /^\s*-\s+/.test(inner[i]); i += 1) items.push(inner[i].replace(/^\s*-\s+/, ''));
      return { at: at, count: items.length + 1, items: items };
    }
    return null;
  }

  function closingLine(lines) {
    if (lines[0].trim() !== '---') return -1;
    for (var i = 1; i < lines.length; i += 1) if (/^(---|\.\.\.)$/.test(lines[i].trim())) return i;
    return -1;
  }

  /**
   * Reads a `.md` file's front matter: { tags, text }. The tags lines leave the text; the block goes
   * too when they were all it held. Text without front matter, or with none naming tags, comes back as it was.
   */
  function readFrontMatter(text) {
    var raw = String(text == null ? '' : text);
    var lines = raw.split(/\r?\n/);
    var end = closingLine(lines);
    var inner = lines.slice(1, Math.max(end, 1));
    var entry = end === -1 ? null : tagsEntry(inner);
    if (!entry) return { tags: [], text: raw };
    inner.splice(entry.at, entry.count);
    var body = lines.slice(end + 1);
    var rest = inner.join('\n').trim() ? ['---'].concat(inner, '---', body) : body;
    return { tags: unique(entry.items.map(unquote)), text: rest.join('\n').replace(/^\n+/, '') };
  }

  var WriteOnTags = {
    MAX_TAG: MAX_TAG,
    cleanTag: cleanTag,
    tagsOf: tagsOf,
    addTo: addTo,
    removeFrom: removeFrom,
    used: used,
    suggest: suggest,
    filter: filter,
    toggle: toggle,
    keepUsed: keepUsed,
    removeEverywhere: removeEverywhere,
    metaFields: metaFields,
    frontMatter: frontMatter,
    readFrontMatter: readFrontMatter
  };

  root.WriteOnTags = WriteOnTags;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnTags;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
