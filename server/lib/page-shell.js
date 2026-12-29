'use strict';

// The published pages' own shell (issue #158; docs/adr/0023, 0028, 0054): their one stylesheet, the typefaces a
// writer may choose and each one's rules, and the page the server puts around an article. It is the one source
// of how a page looks, read in two places: the server makes every page and index with it (page-html.js,
// page-index.js), and the app's build copies this file, byte for byte, into write_on.html
// (scripts/build-single-html.js; stream #259 Q5), so the preview before publishing is made in the browser
// with nothing asked of the server and cannot drift from the page the server will make. So this file stands
// alone: it requires nothing and uses nothing a browser lacks (the policy that allows the stylesheet by its
// hash needs Node's hashing, and is page-html.js's).

// The typefaces a writer may choose for their published pages and index (PP5; docs/adr/0028): the reader's own
// serif (the default: nothing to fetch), or one of the app's embedded faces that suit reading (SIL OFL 1.1, as
// in src/fonts.css). Each face's CSS is fixed here, so each has its own stylesheet hash in the page's policy.
var DEFAULT = 'serif';
var LATIN = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
// The Welsh letters the app embeds as a subset of their own (ŵ ŷ ẁ ẃ ẅ ẞ ỳ…).
var CY = 'U+0174-0177, U+1E80-1E85, U+1E9E, U+1EF2-1EF3';
var FACE_RULE = /@font-face\s*\{([^}]*)\}/g;

/** A face's files: each style and weight it has, in each subset it has. */
function filesOf(id, family, cuts, subsets) {
  var files = [];
  cuts.forEach(function (cut) {
    subsets.forEach(function (subset) {
      var name = id + '-' + cut[1] + (cut[0] === 'italic' ? '-italic' : '') + (subset === CY ? '-cy' : '') + '.woff2';
      files.push({ name: name, family: family, style: cut[0], weight: cut[1], range: subset });
    });
  });
  return files;
}

var REGULAR_BOLD = [['normal', 400], ['italic', 400], ['normal', 700], ['italic', 700]];

// The faces, in the order the setting offers them. Alegreya Sans SC (small capitals only) and Caveat
// (a hand, in one weight) are embedded too, but neither suits a whole piece.
var FACES = {
  serif: { files: [], body: '' },
  'alegreya-sans': {
    files: filesOf('alegreya-sans', 'Alegreya Sans', REGULAR_BOLD, [LATIN, CY]),
    body: 'body{font-family:"Alegreya Sans","Gill Sans","Gill Sans MT",Calibri,sans-serif}'
  },
  'ibm-plex-mono': {
    files: filesOf('ibm-plex-mono', 'IBM Plex Mono', REGULAR_BOLD.slice(0, 3), [LATIN]),
    body: 'body{font-family:"IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:1.05rem}'
  }
};

function has(object, key) {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(object, key);
}

function isFace(id) {
  return has(FACES, id);
}

/** The face a stored value names, or the default for anything else. */
function faceOf(id) {
  return isFace(id) ? id : DEFAULT;
}

function fontFace(file) {
  return '@font-face{font-family:"' + file.family + '";font-style:' + file.style + ';font-weight:' + file.weight +
    ';font-display:swap;src:url(/@/fonts/' + file.name + ') format("woff2");unicode-range:' + file.range + '}';
}

/** The CSS a face adds to the pages' stylesheet: its files from this origin, then the text set in it ('' for the default). */
function css(id) {
  var face = FACES[faceOf(id)];
  return face.files.map(fontFace).concat(face.body ? [face.body] : []).join('\n');
}

function allFiles() {
  return Object.keys(FACES).reduce(function (all, id) { return all.concat(FACES[id].files); }, []);
}

/** A rule's property as written, or ''. */
function property(rule, name) {
  var m = new RegExp('(?:^|[;{\\s])' + name + ':\\s*([^;]*);').exec(rule);
  return m ? m[1].trim().replace(/^'|'$/g, '') : '';
}

/** The known file a page's @font-face rule holds, or null. */
function fileFor(rule) {
  var family = property(rule, 'font-family');
  var style = property(rule, 'font-style');
  var weight = Number(property(rule, 'font-weight'));
  var range = property(rule, 'unicode-range');
  return allFiles().filter(function (f) { return f.family === family && f.style === style && f.weight === weight && f.range === range; })[0] || null;
}

/**
 * The known faces' files a page's stylesheet holds (the app's build embeds them, base64 in its @font-face rules):
 * { name: base64 }, by the fixed names the pages ask for. The server serves them from this (page-fonts.js); the
 * app's preview puts them in its frame, so the frame asks for nothing.
 */
function embedded(text) {
  var held = {};
  FACE_RULE.lastIndex = 0;
  for (var m = FACE_RULE.exec(text); m; m = FACE_RULE.exec(text)) {
    var known = fileFor(m[1]);
    var data = /url\(data:font\/woff2;base64,([A-Za-z0-9+/=]+)\)/.exec(m[1]);
    if (known && data) held[known.name] = data[1];
  }
  return held;
}

function escapeText(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(text) {
  return escapeText(text).replace(/"/g, '&quot;');
}

// Write_On's typography: the notes export's layout (src/notes.js) in the editor's serif, which the
// reader's device has, so nothing is fetched. Colours follow the reader or the switch at the head.
// A drawing (docs/adr/0077): on a dark page it is turned as the canvas's own dark mode turns it (the app's filter,
// src/styles/figures.css, ADR 0071), ink and any colour the writer gave the canvas together; one that holds a picture
// has a second SVG for a dark page, the picture turned back inside it, and the page shows the one that suits.
var DRAW_LIGHT = '--draw:none;--draw-light:inline;--draw-dark:none';
var DRAW_DARK = '--draw:invert(93%) hue-rotate(180deg);--draw-light:none;--draw-dark:inline';
var CSS = [
  ':root{--bg:#fffff8;--ink:#1d1d1b;--soft:#6b6658;--rule:#d9d4c3;--link:#7a3e12;' + DRAW_LIGHT + ';color-scheme:light}',
  '@media (prefers-color-scheme: dark){:root{--bg:#18191b;--ink:#e6e2d8;--soft:#a29d90;--rule:#3a3a3d;--link:#f0b07a;' + DRAW_DARK + ';color-scheme:dark}}',
  ':root:has(#wo-theme-light:checked){--bg:#fffff8;--ink:#1d1d1b;--soft:#6b6658;--rule:#d9d4c3;--link:#7a3e12;' + DRAW_LIGHT + ';color-scheme:light}',
  ':root:has(#wo-theme-dark:checked){--bg:#18191b;--ink:#e6e2d8;--soft:#a29d90;--rule:#3a3a3d;--link:#f0b07a;' + DRAW_DARK + ';color-scheme:dark}',
  'body{margin:0;background:var(--bg);color:var(--ink);font:1.2rem/1.6 Charter,"Iowan Old Style","Sitka Text","Palatino Linotype",Georgia,serif;counter-reset:sidenote}',
  'a{color:var(--link)}',
  '.wo-page-head{width:87.5%;max-width:1400px;margin:0 auto;padding:1.25rem 0 0;display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap;font-size:.85rem;color:var(--soft)}',
  '.wo-theme{display:flex;gap:.25rem;border:0;margin:0;padding:0}',
  '.wo-theme legend{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}',
  '.wo-theme input{position:absolute;opacity:0;width:1px;height:1px}',
  '.wo-theme label{padding:.1rem .55rem;border:1px solid var(--rule);border-radius:1rem;cursor:pointer}',
  '.wo-theme input:checked+label{background:var(--ink);color:var(--bg);border-color:var(--ink)}',
  '.wo-theme input:focus-visible+label{outline:2px solid var(--link);outline-offset:2px}',
  'article{width:87.5%;max-width:1400px;margin:0 auto;padding:2rem 0 4rem}',
  'article>*:not(.fullwidth),.fullwidth>*{max-width:55%}',
  '.fullwidth,.fullwidth>*{max-width:none;width:90%}',
  'h1{font-weight:400;font-size:2.6rem;line-height:1.1}',
  'blockquote{margin-left:1.5rem;font-style:italic}',
  'hr{border:0;border-top:1px solid var(--rule)}',
  'pre{overflow-x:auto;font-size:.85em}',
  ':not(pre)>code{white-space:pre-wrap}',
  'article img{max-width:100%;height:auto}',
  '.wo-drawing img{filter:var(--draw)}',
  '.wo-drawing-light{display:var(--draw-light)}',
  '.wo-drawing-dark{display:var(--draw-dark)}',
  '.table-scroll{overflow-x:auto}',
  'table{border-collapse:collapse;font-size:1.05rem;line-height:1.35;border-top:2px solid var(--ink);border-bottom:2px solid var(--ink)}',
  'th,td{padding:.35rem .9rem .35rem 0;text-align:left;vertical-align:top}',
  'th{border-bottom:1px solid var(--ink);font-weight:400;font-style:italic}',
  'th[align=center],td[align=center]{text-align:center}',
  'th[align=right],td[align=right]{text-align:right}',
  '.inline-note{font-size:.85em}',
  '.newthought{font-variant:small-caps;font-size:1.15em;letter-spacing:.03em}',
  '.sidenote,.marginnote{float:right;clear:right;margin-right:-60%;width:50%;margin-top:.3rem;margin-bottom:0;font-size:1rem;line-height:1.3;vertical-align:baseline;position:relative;color:var(--soft)}',
  '.sidenote-number{counter-increment:sidenote}',
  '.sidenote-number:after,.sidenote:before{content:counter(sidenote);font-size:.8rem;position:relative;vertical-align:baseline;top:-.5rem;left:.1rem}',
  '.sidenote:before{content:counter(sidenote) " ";left:0}',
  'input.margin-toggle,label.margin-toggle:not(.sidenote-number){display:none}',
  '.wo-page-foot{width:87.5%;max-width:1400px;margin:0 auto;padding:0 0 3rem;font-size:.85rem;color:var(--soft)}',
  '.wo-page-head a{color:inherit}',
  '.wo-index{width:87.5%;max-width:1400px;margin:0 auto;padding:2rem 0 4rem}',
  '.wo-index>*{max-width:55%}',
  '.wo-index ol{list-style:none;margin:0;padding:0}',
  '.wo-index li{margin:0 0 2.2rem}',
  '.wo-index-title{font-size:1.45rem;line-height:1.25;text-decoration:none}',
  '.wo-index-title:hover,.wo-index-title:focus-visible{text-decoration:underline}',
  '.wo-index time{display:block;margin-top:.2rem;font-size:.85rem;color:var(--soft)}',
  '.wo-index li p{margin:.4rem 0 0}',
  '@media (max-width:760px){.wo-page-head,article,.wo-page-foot,.wo-index{width:90%}article>*:not(.fullwidth),.wo-index>*{max-width:100%}',
  // A note's toggle is a real control here (HO-04): its checkbox out of sight but in the tab order, its number a 24 px target that shows focus.
  'label.margin-toggle,label.margin-toggle:not(.sidenote-number){display:inline-block;min-width:24px;min-height:24px;text-align:center;cursor:pointer}',
  'input.margin-toggle{display:inline;position:absolute;opacity:0;width:1px;height:1px;margin:0}',
  'label.margin-toggle:has(+input.margin-toggle:focus-visible){outline:2px solid var(--link);outline-offset:1px;border-radius:3px}',
  '.sidenote,.marginnote{display:none}',
  '.margin-toggle:checked+.sidenote,.margin-toggle:checked+.marginnote{display:block;float:left;clear:both;width:95%;margin:1rem 2.5%}}'
].join('\n');

// The style element's whole text for each typeface (PP5, docs/adr/0028: the default, then the face's own
// rules), which is what its hash must match; and the policy allowing that one stylesheet.
function styleOf(face) {
  var extra = css(face);
  return '\n' + CSS + (extra ? '\n' + extra : '') + '\n';
}

var STYLES = {};
Object.keys(FACES).forEach(function (face) { STYLES[face] = styleOf(face); });

/** The stylesheet for a typeface (the default for any other value). */
function styleFor(face) {
  return STYLES[faceOf(face)];
}
var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function dateOf(ms) {
  var d = new Date(ms);
  return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
}

function when(page) {
  var published = dateOf(page.publishedAt);
  var updated = dateOf(page.updatedAt);
  return updated === published ? published : published + ', updated ' + updated;
}

var THEMES = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']];

function themeSwitch() {
  return '<fieldset class="wo-theme"><legend>Colours</legend>' + THEMES.map(function (t, i) {
    return '<input type="radio" name="wo-theme" id="wo-theme-' + t[0] + '" value="' + t[0] + '"' + (i === 0 ? ' checked' : '') +
      '/><label for="wo-theme-' + t[0] + '">' + t[1] + '</label>';
  }).join('') + '</fieldset>';
}

/**
 * The server's own page around a body: { title, noindex, head (extra, already safe), byline (already
 * escaped), body (already safe), typeface (PP5) }. The pages and the index (page-index.js) share it and its stylesheet.
 */
function shell(o) {
  return '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8" />\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1" />\n' +
    (o.noindex ? '<meta name="robots" content="noindex" />\n' : '') + '<title>' + escapeText(o.title) + '</title>\n' +
    '<link rel="icon" href="data:," />\n' + (o.head || '') + '<style>' + styleFor(o.typeface) + '</style>\n</head>\n<body>\n<header class="wo-page-head"><span>' + o.byline +
    '</span>' + themeSwitch() + '</header>\n' + o.body + '\n' +
    '<footer class="wo-page-foot">' + (o.foot || 'Published with drafti.ng.') + '</footer>\n</body>\n</html>\n';
}

/** A page's canonical address, when it has one (issue #175: a writer's subdomain). */
function canonicalOf(address) {
  return address ? '<link rel="canonical" href="' + escapeAttr(address) + '" />\n' : '';
}

/** Who a page is by: the name its writer gave for their pages (HE-02), else their @name. */
function writerOf(o) {
  return o.name || '@' + o.handle;
}

/** The writer at a page's head: a link to their index when it is on (PP3), at home ('' on their subdomain). */
function bylineOf(p) {
  var name = escapeText(writerOf(p));
  var href = p.home === undefined ? '/@' + p.handle : p.home || '/';
  return p.index ? '<a href="' + escapeAttr(href) + '">' + name + '</a>' : name;
}

/** One line of a head's metadata, or '' when it has nothing to say. */
function meta(key, name, content) {
  return content ? '<meta ' + key + '="' + name + '" content="' + escapeAttr(content) + '" />\n' : '';
}

/** The writer's feed, linked from a page's head while their index is on (HE-03), as the index links it. */
function feedOf(p) {
  if (!p.index) return '';
  var home = p.home === undefined ? '/@' + p.handle : p.home;
  return '<link rel="alternate" type="application/rss+xml" title="' + escapeAttr(writerOf(p)) + '" href="' + escapeAttr(home + '/feed.xml') + '" />\n';
}

/**
 * What a link preview is made from (HE-03, docs/adr/0054): the page's opening line as its description, its author,
 * its address, title, kind and dates, and its first image by its whole address. Every value is escaped here; nothing is fetched.
 */
function previewMeta(p) {
  return meta('name', 'description', p.opening) + meta('name', 'author', writerOf(p)) + canonicalOf(p.canonical) + feedOf(p) +
    meta('property', 'og:type', 'article') + meta('property', 'og:title', p.title) + meta('property', 'og:description', p.opening) +
    meta('property', 'og:url', p.canonical) + meta('property', 'og:image', p.image) +
    meta('property', 'article:published_time', new Date(p.publishedAt).toISOString()) +
    meta('property', 'article:modified_time', new Date(p.updatedAt).toISOString()) +
    meta('name', 'twitter:card', p.image ? 'summary_large_image' : 'summary');
}

function picture(img, svg, kind) {
  return '<picture class="wo-drawing' + kind + '"><source type="image/svg+xml" srcset="' + escapeAttr(svg) + '"/>' + img + '</picture>';
}

/**
 * A drawing on a page (docs/adr/0077): `img` is its PNG's tag, already safe, which a link preview, a feed reader and
 * anything that shows no SVG take; around it the SVG a browser shows, at `svg`, and, for one that holds a picture,
 * the SVG for a dark page at `dark`. The server writes this at its own addresses, the app's preview at the draft's own data.
 */
function drawing(img, svg, dark) {
  return dark ? picture(img, svg, ' wo-drawing-light') + picture(img, dark, ' wo-drawing-dark') : picture(img, svg, '');
}

// A note's toggle as sanitise() keeps the renderer's (src/notes.js): a side note's id starts sn-, a margin note's mn-.
var NOTE_TOGGLE = /<input type="checkbox" id="(sn|mn)-[A-Za-z0-9-]*" class="margin-toggle"\/>/g;

/**
 * Each note's toggle with a name (HO-04): "Note 1" as its number reads, in the page's order; "Margin note" for
 * one without a number. Written as the page is served, so pages published before have it too.
 */
function namedNotes(html) {
  var n = 0;
  return html.replace(NOTE_TOGGLE, function (tag, kind) {
    var name = kind === 'sn' ? 'Note ' + (n += 1) : 'Margin note';
    return tag.slice(0, -2) + ' aria-label="' + name + '"/>';
  });
}

/**
 * The whole page for a published fragment: { title, html (already sanitised), handle, name, publishedAt,
 * updatedAt, hideFromSearch, index, typeface, opening, image and canonical (whole addresses) }, and on a writer's subdomain home ('').
 */
function page(p) {
  return shell({ typeface: p.typeface, title: p.title, noindex: p.hideFromSearch, head: previewMeta(p),
    byline: (p.handle ? bylineOf(p) + ' · ' : '') + when(p), body: '<article>\n' + namedNotes(p.html) + '\n</article>' });
}

// Where the article goes in a frame: nothing page() writes holds it (every `<` there is a tag's, and no comment).
var ARTICLE_HERE = '<!--article-->';

/**
 * A page with no article, in two parts around where one goes (HE-04, docs/adr/0054): { before, after }, for the app to
 * show a draft as its page would look, in a frame of its own, before anything is sent. { handle (null before an @name:
 * the byline is then the date alone), name, index, typeface, publishedAt, updatedAt }.
 */
function frame(o) {
  var parts = page(Object.assign({}, o, { title: 'Preview', html: ARTICLE_HERE, hideFromSearch: true })).split(ARTICLE_HERE);
  return { before: parts[0], after: parts[1] };
}

module.exports = {
  DEFAULT: DEFAULT,
  ids: function () { return Object.keys(FACES); },
  names: function () { return allFiles().map(function (f) { return f.name; }); },
  isFace: isFace, faceOf: faceOf, css: css, embedded: embedded,
  escapeText: escapeText, escapeAttr: escapeAttr, styleFor: styleFor, dateOf: dateOf, shell: shell,
  canonicalOf: canonicalOf, meta: meta, writerOf: writerOf, drawing: drawing, page: page, frame: frame
};
