'use strict';

// A published page's HTML (issue #158, PP1; docs/adr/0023). The page sends the article as the notes
// export renders it; this rebuilds it from an allowlist of what that renderer makes, so every `<`
// kept is one written here, every attribute is checked and escaped again, and anything else is
// dropped (its text stays, as text). An image is kept only when its src is one the server gave it
// (PP2, docs/adr/0024: the draft's wo-img://id, mapped to the copy kept at /@/images/). page() puts the server's own page around it: no script, one
// inline stylesheet allowed by its hash, light, dark or the reader's setting without script.
var crypto = require('node:crypto');
var pageFonts = require('./page-fonts.js');

var TAG = /^<(\/?)([A-Za-z][A-Za-z0-9]*)((?:\s+[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/;
var ATTR = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
var ENTITY = /^&(?:[A-Za-z][A-Za-z0-9]{1,31}|#[0-9]{1,7}|#[xX][0-9A-Fa-f]{1,6});/;
var PLAIN = /[^<>&]+/y;
var MATHML = 'http://www.w3.org/1998/Math/MathML';
var MATH_VALUE = /^[A-Za-z0-9 .#%+-]{0,40}$/;
var NAME = /^[A-Za-z0-9-]{1,40}$/;

function exactly(value) {
  return function (v) { return v === value; };
}

function matches(re) {
  return function (v) { return re.test(v); };
}

/** A link's address, decoded: only the web, mail and this page's own fragments. */
function safeHref(v) {
  return /^(?:https?:\/\/|mailto:|#)/i.test(v);
}

var CHECKS = {
  class: matches(/^[A-Za-z0-9_+#.-]+(?: [A-Za-z0-9_+#.-]+)*$/),
  id: matches(NAME),
  for: matches(NAME),
  type: exactly('checkbox'),
  start: matches(/^[0-9]{1,6}$/),
  href: safeHref,
  xmlns: exactly(MATHML),
  display: matches(/^(?:block|inline)$/),
  encoding: exactly('application/x-tex'),
  alt: matches(/^[^]{0,1000}$/),
  loading: exactly('lazy'),
  align: matches(/^(?:left|center|right)$/)
};

var MATH_ATTRS = ['mathvariant', 'stretchy', 'fence', 'separator', 'lspace', 'rspace', 'width', 'height', 'depth',
  'linethickness', 'accent', 'accentunder', 'minsize', 'maxsize', 'movablelimits', 'displaystyle', 'scriptlevel',
  'columnalign', 'rowspacing', 'columnspacing', 'notation', 'symmetric', 'largeop', 'voffset'];

// What the renderer makes (src/notes.js, src/md-formats.js, src/publishing.js), and each one's attributes.
var ELEMENTS = {
  h1: [], h2: [], h3: [], h4: [], h5: [], h6: [], p: [], blockquote: [], ul: [], ol: ['start'], li: [], pre: [], hr: [], br: [],
  em: [], strong: [], s: [], del: [], sup: [], sub: [], code: ['class'], a: ['href'],
  div: ['class'], span: ['class'], label: ['for', 'class'], input: ['type', 'id', 'class'], img: ['src', 'alt', 'loading'],
  math: ['xmlns', 'display'], annotation: ['encoding'],
  // A table (docs/adr/0053, src/tables.js): its six elements, and nothing on them but a cell's alignment.
  table: [], thead: [], tbody: [], tr: [], th: ['align'], td: ['align']
};
['semantics', 'mrow', 'mi', 'mo', 'mn', 'ms', 'mtext', 'mspace', 'msup', 'msub', 'msubsup', 'mfrac', 'msqrt', 'mroot',
  'mover', 'munder', 'munderover', 'mtable', 'mtr', 'mtd', 'mstyle', 'mpadded', 'mphantom', 'menclose'].forEach(function (name) {
  ELEMENTS[name] = MATH_ATTRS;
});
var VOID = { hr: true, br: true, input: true, img: true };
// An element kept only with these attributes: a note's toggle is a checkbox and nothing else; an image has its copy.
var REQUIRED = { input: ['type'], img: ['src'] };

function has(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function escapeText(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(text) {
  return escapeText(text).replace(/"/g, '&quot;');
}

var NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };

function codePoint(n) {
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '�';
}

/** An attribute's value as a browser reads it, entities decoded (with or without their `;`). */
function decode(value) {
  return value.replace(/&(#[0-9]+|#[xX][0-9a-fA-F]+|amp|lt|gt|quot|apos);?/g, function (all, ref) {
    if (ref[0] !== '#') return NAMED[ref];
    return codePoint(ref[1] === 'x' || ref[1] === 'X' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10));
  });
}

function checkFor(element, name) {
  if (ELEMENTS[element].indexOf(name) === -1) return null;
  return has(CHECKS, name) ? CHECKS[name] : matches(MATH_VALUE);
}

/** An attribute's value as kept, or null: an image's src only as the address the server gave it. */
function keptValue(element, name, value, srcs) {
  var check = checkFor(element, name);
  if (!check) return null;
  if (name === 'src') return has(srcs, value) ? srcs[value] : null;
  return check(value) ? value : null;
}

/** The attributes kept, in their order: [[name, decoded value]]. */
function attributesOf(element, text, srcs) {
  var kept = [];
  ATTR.lastIndex = 0;
  var m;
  while ((m = ATTR.exec(text))) {
    var name = m[1].toLowerCase();
    var value = keptValue(element, name, decode(m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] || ''), srcs);
    if (value !== null && !kept.some(function (a) { return a[0] === name; })) kept.push([name, value]);
  }
  return kept;
}

function complete(element, kept) {
  return (REQUIRED[element] || []).every(function (name) { return kept.some(function (a) { return a[0] === name; }); });
}

function openTag(element, kept, selfClosing) {
  var attrs = kept.map(function (a) { return ' ' + a[0] + '="' + escapeAttr(a[1]) + '"'; }).join('');
  return '<' + element + attrs + (selfClosing ? '/>' : '>');
}

function createWriter(srcs) {
  var out = [];
  var open = [];

  function closeFrom(at) {
    open.splice(at).reverse().forEach(function (name) { out.push('</' + name + '>'); });
  }

  function close(element) {
    var at = open.lastIndexOf(element);
    if (at !== -1) closeFrom(at);
  }

  function start(element, attrText, selfClosing) {
    var kept = attributesOf(element, attrText, srcs);
    if (!complete(element, kept)) return;
    if (VOID[element]) return out.push(openTag(element, kept, true));
    out.push(openTag(element, kept, false));
    if (selfClosing) out.push('</' + element + '>');
    else open.push(element);
  }

  return {
    text: function (s) { out.push(s); },
    tag: function (m) {
      var element = m[2].toLowerCase();
      if (!has(ELEMENTS, element)) return;
      if (m[1]) close(element);
      else start(element, m[3], m[4] === '/');
    },
    done: function () {
      closeFrom(0);
      return out.join('');
    }
  };
}

/** One step of the reading: what it wrote and how far it read. */
function step(source, i, writer) {
  var ch = source[i];
  if (ch === '<') {
    var tag = TAG.exec(source.slice(i));
    if (!tag) return writer.text('&lt;') || 1;
    writer.tag(tag);
    return tag[0].length;
  }
  if (ch === '>') return writer.text('&gt;') || 1;
  if (ch === '&') {
    var entity = ENTITY.exec(source.slice(i, i + 40));
    writer.text(entity ? entity[0] : '&amp;');
    return entity ? entity[0].length : 1;
  }
  PLAIN.lastIndex = i;
  var plain = PLAIN.exec(source)[0];
  writer.text(plain);
  return plain.length;
}

/**
 * The fragment rebuilt from the allowlist: safe to put in a page, whatever it was given. `srcs` maps
 * each image the server keeps ('wo-img://id') to its address; any other image is left out.
 */
function sanitise(html, srcs) {
  var source = String(html == null ? '' : html);
  var writer = createWriter(srcs || {});
  var i = 0;
  while (i < source.length) i += step(source, i, writer);
  return writer.done();
}

// Write_On's typography: the notes export's layout (src/notes.js) in the editor's serif, which the
// reader's device has, so nothing is fetched. Colours follow the reader or the switch at the head.
var CSS = [
  ':root{--bg:#fffff8;--ink:#1d1d1b;--soft:#6b6658;--rule:#d9d4c3;--link:#7a3e12;color-scheme:light}',
  '@media (prefers-color-scheme: dark){:root{--bg:#18191b;--ink:#e6e2d8;--soft:#a29d90;--rule:#3a3a3d;--link:#f0b07a;color-scheme:dark}}',
  ':root:has(#wo-theme-light:checked){--bg:#fffff8;--ink:#1d1d1b;--soft:#6b6658;--rule:#d9d4c3;--link:#7a3e12;color-scheme:light}',
  ':root:has(#wo-theme-dark:checked){--bg:#18191b;--ink:#e6e2d8;--soft:#a29d90;--rule:#3a3a3d;--link:#f0b07a;color-scheme:dark}',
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
  'article img{max-width:100%;height:auto}',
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
  var extra = pageFonts.css(face);
  return '\n' + CSS + (extra ? '\n' + extra : '') + '\n';
}

// No script, no connection, no form, no frame: the page can only show itself (docs/adr/0023, 2).
function policyOf(style) {
  return [
    "default-src 'none'",
    "style-src 'sha256-" + crypto.createHash('sha256').update(style).digest('base64') + "'",
    // 'self' for its images (/@/images/…); data: for the page's own empty icon only: the allowlist keeps
    // an <img> only at an address the server gave it.
    "img-src 'self' data:",
    // The writer's typeface, if not the reader's own serif (/@/fonts/…).
    "font-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    'sandbox'
  ].join('; ');
}

var STYLES = {};
var POLICIES = {};
pageFonts.ids().forEach(function (face) {
  STYLES[face] = styleOf(face);
  POLICIES[face] = policyOf(STYLES[face]);
});

/** The stylesheet for a typeface (the default for any other value). */
function styleFor(face) {
  return STYLES[pageFonts.faceOf(face)];
}

/** The page's policy for a typeface: it allows that typeface's stylesheet and nothing else. */
function cspFor(face) {
  return POLICIES[pageFonts.faceOf(face)];
}

var STYLE = styleFor(pageFonts.DEFAULT);
var CSP = cspFor(pageFonts.DEFAULT);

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
    '<footer class="wo-page-foot">' + (o.foot || 'Published with Write_On.') + '</footer>\n</body>\n</html>\n';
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

var MISSING = {
  gone: ['Page taken down', 'This page has been taken down by its writer.'],
  none: ['Page not found', 'There’s no page at this address.']
};

/**
 * The small page a reader gets where there is no page to read (HO-14, docs/adr/0061): taken down (`gone`) or never
 * there, in the pages' own typography and under their policy, with a way on to the writer's index when given one
 * ({ handle, name, typeface }: only a writer whose index is on, pages.js); `home` is '' on their subdomain.
 */
function missing(o) {
  var words = MISSING[o.gone ? 'gone' : 'none'];
  var writer = o.writer;
  var href = writer && (o.home === undefined ? '/@' + writer.handle : o.home || '/');
  var more = writer ? '\n<p><a href="' + escapeAttr(href) + '">More from ' + escapeText(writerOf(writer)) + '</a></p>' : '';
  return shell({ typeface: writer ? writer.typeface : undefined, title: words[0], noindex: true, byline: '',
    body: '<main class="wo-index">\n<h1>' + words[0] + '</h1>\n<p>' + words[1] + '</p>' + more + '\n</main>' });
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

module.exports = { sanitise: sanitise, canonicalOf: canonicalOf, writerOf: writerOf, page: page, frame: frame, missing: missing, shell: shell, escapeText: escapeText, escapeAttr: escapeAttr, dateOf: dateOf, CSP: CSP, STYLE: STYLE, cspFor: cspFor, styleFor: styleFor };
