'use strict';

// A published page's HTML (issue #158, PP1; docs/adr/0023). The page sends the article as the notes
// export renders it; this rebuilds it from an allowlist of what that renderer makes, so every `<`
// kept is one written here, every attribute is checked and escaped again, and anything else is
// dropped (its text stays, as text). An image is kept only when its src is one the server gave it
// (PP2, docs/adr/0024: the draft's wo-img://id, mapped to the copy kept at /@/images/). page() puts the server's own page around it: no script, one
// inline stylesheet allowed by its hash, light, dark or the reader's setting without script.
// The page itself, its stylesheet and typefaces are page-shell.js's, which the app's build copies for its preview.
var crypto = require('node:crypto');
var pageShell = require('./page-shell.js');

var escapeText = pageShell.escapeText;
var escapeAttr = pageShell.escapeAttr;
var styleFor = pageShell.styleFor;
var shell = pageShell.shell;
var writerOf = pageShell.writerOf;

var TAG = /^<(\/?)([A-Za-z][A-Za-z0-9]*)((?:\s+[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/;
var ATTR = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
var ENTITY = /^&(?:[A-Za-z][A-Za-z0-9]{1,31}|#[0-9]{1,7}|#[xX][0-9A-Fa-f]{1,6});/;
var PLAIN = /[^<>&]+/y;
var MATHML = 'http://www.w3.org/1998/Math/MathML';
var MATH_VALUE = /^[A-Za-z0-9 .#%+-]{0,40}$/;
var NAME = /^[A-Za-z0-9-]{1,40}$/;
// How deep elements may nest (docs/adr/0083): far past anything the renderer makes, and about where browsers stop.
var DEPTH_MAX = 500;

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

/** An image's tag as written: a drawing's (its PNG is one the server kept an SVG for, docs/adr/0077) inside its picture. */
function imageTag(kept, pictures) {
  var tag = openTag('img', kept, true);
  var src = kept.filter(function (a) { return a[0] === 'src'; })[0][1];
  return has(pictures, src) ? pageShell.drawing(tag, pictures[src].svg, pictures[src].dark) : tag;
}

function createWriter(srcs, pictures) {
  var out = [];
  var open = [];
  // How many of each element are open, so a closing tag with none is dropped without a look through the stack
  // (docs/adr/0083); and how many were left out for being too deep, whose closing tags are left out too.
  var count = {};
  var tooDeep = {};

  function closeLast() {
    var name = open.pop();
    count[name] -= 1;
    out.push('</' + name + '>');
    return name;
  }

  function opened(element) {
    count[element] = (count[element] || 0) + 1;
    open.push(element);
  }

  /** Closes the last one open, and whatever is open inside it: each is closed once, so the whole reading is one pass. */
  function close(element) {
    if (tooDeep[element]) tooDeep[element] -= 1;
    else if (count[element]) while (closeLast() !== element);
  }

  function start(element, attrText, selfClosing) {
    var kept = attributesOf(element, attrText, srcs);
    if (!complete(element, kept)) return;
    if (element === 'img') return out.push(imageTag(kept, pictures));
    if (VOID[element]) return out.push(openTag(element, kept, true));
    if (open.length >= DEPTH_MAX) {
      if (!selfClosing) tooDeep[element] = (tooDeep[element] || 0) + 1;
      return;
    }
    out.push(openTag(element, kept, false));
    if (selfClosing) out.push('</' + element + '>');
    else opened(element);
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
      while (open.length) closeLast();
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
 * each image the server keeps ('wo-img://id') to its address; any other image is left out. `pictures` maps the address
 * of a drawing's PNG to its SVGs' ({ svg, dark }, docs/adr/0077): that image is written as a drawing, by the server alone.
 */
function sanitise(html, srcs, pictures) {
  var source = String(html == null ? '' : html);
  var writer = createWriter(srcs || {}, pictures || {});
  var i = 0;
  while (i < source.length) i += step(source, i, writer);
  return writer.done();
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

// Each typeface's policy allows its own stylesheet, the style element's whole text, by its hash (PP5, docs/adr/0028).
var POLICIES = {};
pageShell.ids().forEach(function (face) { POLICIES[face] = policyOf(styleFor(face)); });

/** The page's policy for a typeface: it allows that typeface's stylesheet and nothing else. */
function cspFor(face) {
  return POLICIES[pageShell.faceOf(face)];
}

var STYLE = styleFor(pageShell.DEFAULT);
var CSP = cspFor(pageShell.DEFAULT);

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

module.exports = { sanitise: sanitise, canonicalOf: pageShell.canonicalOf, meta: pageShell.meta, writerOf: writerOf, page: pageShell.page, frame: pageShell.frame, missing: missing, shell: shell, escapeText: escapeText, escapeAttr: escapeAttr, dateOf: pageShell.dateOf, CSP: CSP, STYLE: STYLE, cspFor: cspFor, styleFor: styleFor };
