/*
 * Write_On References
 * What a draft's citations show and the list at its end (docs/adr/0055), in one plain author-date
 * style after APA's seventh edition, without its finer rules: (Author, year) in the text, "Author
 * (year)" for an @key in running text, and "Author, A. (Year). Title. Where." in the list. There is
 * no citation-style processor: this one style is all. A reference is written as a line of the
 * app's Markdown, so every export sets it with the code it already has. Also here: the index of a
 * draft's BibTeX (src/bibtex.js), the search the citation picker uses, and the section of a .md
 * that carries the BibTeX. Pure.
 */
(function (root) {
  'use strict';

  var Bibtex = root.WriteOnBibtex || require('./bibtex.js');

  var MARKER = '<!-- references -->';
  var LABEL_MAX = 30;
  // Entries whose title is a part of something larger, so it is set plain and the larger thing in italics.
  var PARTS = { article: true, incollection: true, inproceedings: true, inbook: true, conference: true };
  var THESES = { phdthesis: 'Doctoral thesis', mastersthesis: 'Master\u2019s thesis', thesis: 'Thesis' };
  var REPORTS = { techreport: true, report: true };

  /* The index ------------------------------------------------------------------------------- */

  function yearOf(entry) {
    var m = /\d{4}/.exec((entry.fields.year || '') + ' ' + (entry.fields.date || ''));
    return m ? m[0] : 'n.d.';
  }

  function people(entry) {
    return entry.authors.length ? entry.authors : entry.editors;
  }

  function shortTitle(entry) {
    var title = entry.fields.title || entry.key;
    if (title.length <= LABEL_MAX) return title;
    return title.slice(0, title.lastIndexOf(' ', LABEL_MAX)) + '\u2026';
  }

  /** Who a citation names: one family name, two joined by `and`, or the first and "et al.". */
  function labelOf(entry, and) {
    var who = people(entry).filter(function (p) { return !p.others; });
    if (!who.length) return shortTitle(entry);
    if (who.length === 2 && people(entry).length === 2) return who[0].family + ' ' + and + ' ' + who[1].family;
    return who[0].family + (people(entry).length > 1 ? ' et al.' : '');
  }

  function compare(a, b) {
    return a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0;
  }

  /** Entries with the same authors and year get a, b, c after the year, in the list's order. */
  function letterYears(entries) {
    var groups = {};
    entries.forEach(function (e) {
      var id = e.label + '|' + e.year;
      (groups[id] = groups[id] || []).push(e);
    });
    Object.keys(groups).forEach(function (id) {
      if (groups[id].length < 2 || groups[id][0].year === 'n.d.') return;
      groups[id].forEach(function (e, i) { e.year += String.fromCharCode(97 + i); });
    });
  }

  function build(text) {
    var read = Bibtex.parse(text);
    var byKey = Object.create(null);
    var entries = read.entries.map(function (e) {
      var made = Object.assign({}, e, { label: labelOf(e, '&'), narrative: labelOf(e, 'and'), year: yearOf(e) });
      made.sortKey = [made.label.toLowerCase(), made.year, (e.fields.title || '').toLowerCase()].join('\u0001');
      byKey[e.key] = made;
      return made;
    }).sort(compare);
    letterYears(entries);
    return {
      entries: entries,
      unread: read.unread,
      has: function (key) { return key in byKey; },
      entry: function (key) { return byKey[key] || null; }
    };
  }

  var EMPTY = build('');
  var last = { text: '', index: EMPTY };

  /** The index of a BibTeX text: its entries in the list's order, each with its label and year. Read once per text. */
  function index(text) {
    var str = typeof text === 'string' ? text : '';
    if (!str) return EMPTY; // most drafts have none: they never push another draft's out of memory
    if (last.text !== str) last = { text: str, index: build(str) };
    return last.index;
  }

  /** The index of a draft's references (its meta.references). */
  function of(doc) {
    return index(doc && doc.meta ? doc.meta.references : '');
  }

  /* In the text ----------------------------------------------------------------------------- */

  function itemText(it, entry) {
    var core = !entry ? it.key + '?' : it.noAuthor ? entry.year : entry.label + ', ' + entry.year;
    return (it.prefix ? it.prefix + ' ' : '') + core + (it.locator ? ', ' + it.locator : '');
  }

  /** A citation as the pieces a page draws: { open, close, sep, items: [{ key, text, missing }] }. */
  function parts(cite, idx) {
    var first = idx.entry(cite.items[0].key);
    if (cite.inText && first) {
      var when = first.year + (cite.items[0].locator ? ', ' + cite.items[0].locator : '');
      return { open: first.narrative + ' (', close: ')', sep: '', items: [{ key: first.key, text: when, missing: false }] };
    }
    return {
      open: '(', close: ')', sep: '; ',
      items: cite.items.map(function (it) {
        return { key: it.key, text: itemText(it, idx.entry(it.key)), missing: !idx.has(it.key) };
      })
    };
  }

  /** A citation as it reads in the text: (Smith, 2020, p. 12), or Smith (2020) in running text. */
  function inText(cite, idx) {
    var p = parts(cite, idx);
    return p.open + p.items.map(function (it) { return it.text; }).join(p.sep) + p.close;
  }

  /** A citation as the counts and the Lab read it: in running text its author, in brackets nothing. */
  function prose(cite, idx) {
    var entry = idx.entry(cite.items[0].key);
    return cite.inText && entry ? entry.narrative : '';
  }

  /* The list -------------------------------------------------------------------------------- */

  /** Field text as Markdown that reads as itself. */
  function esc(text) {
    return String(text || '').replace(/([\\*_[\]<>$`~{}|])/g, '\\$1');
  }

  function italic(text) {
    return text ? '*' + esc(text) + '*' : '';
  }

  /** A piece of a reference with a full stop, unless it ends in one, a ? or a !; '' stays ''. */
  function stop(text) {
    return !text || /[.?!]$/.test(text) ? text : text + '.';
  }

  function initials(given) {
    return given.split(/\s+/).filter(Boolean).map(function (word) {
      return word.split('-').filter(Boolean).map(function (p) { return p[0].toUpperCase() + '.'; }).join('-');
    }).join(' ');
  }

  function listName(p) {
    return esc(p.family) + (p.given ? ', ' + initials(p.given) : '');
  }

  function runName(p) {
    return (p.given ? initials(p.given) + ' ' : '') + esc(p.family);
  }

  /** Names in a row: "A, B, & C" at the head of a reference (serial), "A & B" inside one. */
  function row(list, write, serial) {
    var named = list.filter(function (p) { return !p.others; }).map(write);
    if (named.length < list.length) return named.join(', ') + ', et al.';
    if (named.length < 2) return named.join('');
    var comma = serial || named.length > 2 ? ',' : '';
    return named.slice(0, -1).join(', ') + comma + ' & ' + named[named.length - 1];
  }

  function editorMark(list) {
    return list.length > 1 ? '(Eds.)' : '(Ed.)';
  }

  function head(entry) {
    if (entry.authors.length) return stop(row(entry.authors, listName, true));
    if (entry.editors.length) return row(entry.editors, listName, true) + ' ' + editorMark(entry.editors) + '.';
    return '';
  }

  function thesisNote(entry) {
    var f = entry.fields;
    var kind = entry.type === 'thesis' && f.type ? f.type : THESES[entry.type];
    return ' \\[' + esc([kind, f.school || f.institution].filter(Boolean).join(', ')) + '\\]';
  }

  function reportNote(entry) {
    var f = entry.fields;
    var words = [f.type, f.number ? 'No. ' + f.number : ''].filter(Boolean).join(' ');
    return words ? ' (' + esc(words) + ')' : '';
  }

  /** What follows a whole work's title inside its sentence. */
  function titleNote(entry) {
    if (THESES[entry.type]) return thesisNote(entry);
    return REPORTS[entry.type] ? reportNote(entry) : '';
  }

  function title(entry) {
    var t = entry.fields.title;
    if (!t) return '';
    return stop(PARTS[entry.type] ? esc(t) : italic(t) + titleNote(entry));
  }

  function pagesNote(pages) {
    if (!pages) return '';
    return ' (' + (/[\u2013,-]/.test(pages) ? 'pp. ' : 'p. ') + esc(pages) + ')';
  }

  /** "In E. Editor (Ed.), *Book* (pp. 1–20)." for a chapter or a paper in proceedings. */
  function inBook(entry) {
    var f = entry.fields;
    if (!f.booktitle) return '';
    var eds = entry.authors.length && entry.editors.length ? row(entry.editors, runName, false) + ' ' + editorMark(entry.editors) + ', ' : '';
    return 'In ' + eds + italic(f.booktitle) + pagesNote(f.pages) + '.';
  }

  function inJournal(f) {
    var issue = (f.volume || '') + (f.number ? '(' + f.number + ')' : '');
    return stop([italic(f.journal), esc(issue), esc(f.pages)].filter(Boolean).join(', '));
  }

  /** Where a work is found: its journal, the book it is in, or who put it out. */
  function where(entry) {
    var f = entry.fields;
    if (entry.type === 'article') return [inJournal(f)];
    var maker = THESES[entry.type] ? '' : f.publisher || f.institution || f.organization || f.howpublished || '';
    return [inBook(entry), stop(esc(maker))];
  }

  function link(f) {
    var address = f.doi ? (/^https?:/.test(f.doi) ? f.doi : 'https://doi.org/' + f.doi) : f.url || '';
    if (!address) return '';
    return /[<>\s]/.test(address) ? esc(address) : '<' + address + '>';
  }

  /** One reference as a line of Markdown. */
  function entryText(entry) {
    var who = head(entry);
    var when = '(' + entry.year + ').';
    var lead = who ? [who, when, title(entry)] : [title(entry), when];
    return lead.concat(where(entry), [link(entry.fields)]).filter(Boolean).join(' ');
  }

  /** Cited keys, each once: { found, missing }. */
  function sort(keys, idx) {
    var out = { found: [], missing: [] };
    keys.forEach(function (key) {
      var list = idx.has(key) ? out.found : out.missing;
      if (list.indexOf(key) === -1) list.push(key);
    });
    return out;
  }

  function citedEntries(keys, idx) {
    var found = sort(keys, idx).found;
    return idx.entries.filter(function (e) { return found.indexOf(e.key) !== -1; });
  }

  /** The reference list as blocks for an export: a heading and a paragraph a work; none when nothing cited is known. */
  function listBlocks(keys, idx) {
    var cited = citedEntries(keys, idx);
    if (!cited.length) return [];
    return [{ id: 'references-heading', type: 'h2', text: 'References' }].concat(cited.map(function (e) {
      return { id: 'reference-' + e.key, type: 'p', text: entryText(e) };
    }));
  }

  /** The cited works for a bibliography written into a .tex: [{ key, label, text }], label as natbib reads it. */
  function bibitems(keys, idx) {
    return citedEntries(keys, idx).map(function (e) {
      return { key: e.key, label: e.label + '(' + e.year + ')', text: entryText(e) };
    });
  }

  /* The picker and the dialog ---------------------------------------------------------------- */

  function haystack(e) {
    var names = e.authors.concat(e.editors).map(function (p) { return (p.family || '') + ' ' + (p.given || ''); });
    return [e.key, e.year, e.fields.title || ''].concat(names).join(' ').toLowerCase();
  }

  /** The entries that have every word of the query in their key, authors, year or title; all of them for no words. */
  function search(idx, query) {
    var wanted = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    return idx.entries.filter(function (e) {
      var hay = haystack(e);
      return wanted.every(function (w) { return hay.indexOf(w) !== -1; });
    });
  }

  /** An entry in a line: who, when, what. */
  function summary(entry) {
    return entry.label + ' (' + entry.year + '). ' + (entry.fields.title || entry.key);
  }

  function count(n, one, many) {
    return n + ' ' + (n === 1 ? one : many);
  }

  /** The dialog's line: how many references, how many unread, which cited keys have none. */
  function status(counts) {
    if (!counts.entries && !counts.unread && !counts.missing.length) return 'No references yet.';
    var out = [count(counts.entries, 'reference', 'references') + '.'];
    if (counts.unread) {
      out.push(count(counts.unread, 'entry', 'entries') + ' could not be read and ' + (counts.unread === 1 ? 'is kept as it is.' : 'are kept as they are.'));
    }
    if (counts.missing.length) {
      out.push(count(counts.missing.length, 'citation has', 'citations have') + ' no reference: ' + counts.missing.join(', ') + '.');
    }
    return out.join(' ');
  }

  /* The section of a .md ---------------------------------------------------------------------- */

  /** The BibTeX as the section a .md carries it in: the marker, then a fenced block longer than any fence inside. */
  function section(text) {
    var body = String(text || '').replace(/\s+$/, '');
    if (!body.trim()) return '';
    var longest = (body.match(/`{3,}/g) || []).reduce(function (n, run) { return Math.max(n, run.length); }, 2);
    var fence = new Array(longest + 2).join('`');
    return MARKER + '\n\n' + fence + 'bibtex\n' + body + '\n' + fence;
  }

  /** The BibTeX from what follows the marker: inside its fence, or all of it when there is none. */
  function fromSection(text) {
    var str = String(text || '').trim();
    var open = /^(`{3,})bibtex\n/.exec(str);
    if (!open || str.slice(-open[1].length - 1) !== '\n' + open[1]) return str;
    return str.slice(open[0].length, -open[1].length - 1);
  }

  var WriteOnReferences = {
    MARKER: MARKER,
    index: index,
    of: of,
    parts: parts,
    inText: inText,
    prose: prose,
    entryText: entryText,
    sort: sort,
    listBlocks: listBlocks,
    bibitems: bibitems,
    search: search,
    summary: summary,
    status: status,
    section: section,
    fromSection: fromSection
  };

  root.WriteOnReferences = WriteOnReferences;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnReferences;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
