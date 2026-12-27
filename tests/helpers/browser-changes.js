'use strict';

// Changes to a paragraph on the page, made from a seeded `random` (tests/helpers/made-up-paragraphs.js)
// the way browsers make them while someone types, pastes, deletes and presses Enter
// (tests/inline-read-stored.e2e.test.js): text nodes split, joined, typed in and emptied; b, i and
// span style nested and left empty; div, p and br put in; marks, notes and takes deleted in part.

var TYPED = ['a', ' ', '  ', '\u00A0', ' \u00A0', '\u200B', '\u2060', '*', '**', '_', '~~', '`', '“', '”', '"', '.', ',', '\n', ' gulls ', 'שלום',
  '🌊', '{', '~~}', '||', '[', ']', '\\', '$', '^['];
var WRAPPERS = ['b', 'strong', 'strong', 'i', 'em', 'em', 'span', 'span', 'font', 'u', 's', 'del', 'strike', 'code', 'div', 'p', 'a', 'sup'];
var PASTED = [
  '<span style="font-weight: 700; white-space: pre-wrap;">the tide</span>',
  '<b style="font-weight:normal"><span>Docs</span><i>  </i></b>',
  '<!--StartFragment--><p class="MsoNormal">Word<o:p></o:p></p><!--EndFragment-->',
  '<ul><li>one</li><li><em>two</em></li></ul>',
  '<a href="https://example.com/pasted">a [link]</a>',
  '<a name="here">no address</a>',
  '<h2>Head<br></h2>',
  '<strong>a<strong>b</strong></strong><strong>c</strong>',
  '<em>a</em><em><strong>b</strong></em><strong><em>c</em></strong>',
  '<span class="wo-esc">*</span>',
  '<span class="wo-newthought"> </span>',
  '<br><br>',
  '<br class="wo-br">',
  '<table><tbody><tr><td>x</td><td>y</td></tr></tbody></table>'
];

function all(root, test) {
  var out = [];
  (function walk(node) {
    Array.from(node.childNodes).forEach(function (child) {
      if (test(child)) out.push(child);
      walk(child);
    });
  })(root);
  return out;
}

function isText(node) { return node.nodeType === 3; }
function isElement(node) { return node.nodeType === 1; }

/** A place in the paragraph: in a text node, or between an element's children. */
function place(r, root) {
  var node = r.pick(all(root, function (n) { return isText(n) || isElement(n); }).concat([root]));
  var most = isText(node) ? node.nodeValue.length : node.childNodes.length;
  return { node: node, offset: r.int(most + 1) };
}

/** A range between two places, in document order. */
function range(r, root) {
  var a = place(r, root);
  var b = r.chance(0.2) ? a : place(r, root);
  var out = root.ownerDocument.createRange();
  out.setStart(a.node, a.offset);
  if (out.comparePoint(b.node, b.offset) >= 0) out.setEnd(b.node, b.offset);
  else out.setStart(b.node, b.offset);
  return out;
}

function make(root, tag, r) {
  var el = root.ownerDocument.createElement(tag);
  if (tag === 'span' || tag === 'font') el.setAttribute('style', r.pick(['font-weight: bold', 'color: red', 'background-color: var(--x)']));
  if (tag === 'a' && r.chance(0.8)) el.setAttribute('href', 'https://example.com/w');
  return el;
}

function insertAt(r, root, node) {
  var at = place(r, root);
  if (isText(at.node)) at.node.parentNode.insertBefore(node, at.node.splitText(at.offset));
  else at.node.insertBefore(node, at.node.childNodes[at.offset] || null);
}

function wrap(r, root, from, count, tag) {
  var el = make(root, tag, r);
  from.parentNode.insertBefore(el, from);
  for (var i = 0; i < count && el.nextSibling; i += 1) el.appendChild(el.nextSibling);
}

var CHANGES = [
  function typeWords(r, root) {
    var texts = all(root, isText);
    if (!texts.length) return void root.appendChild(root.ownerDocument.createTextNode(r.pick(TYPED)));
    var node = r.pick(texts);
    var at = r.pick([0, node.nodeValue.length, r.int(node.nodeValue.length + 1)]);
    node.nodeValue = node.nodeValue.slice(0, at) + r.pick(TYPED) + node.nodeValue.slice(at);
  },
  function deleteLetters(r, root) {
    var texts = all(root, isText);
    if (!texts.length) return;
    var node = r.pick(texts);
    var at = r.chance(0.3) ? 0 : r.int(node.nodeValue.length + 1);
    var n = r.chance(0.3) ? node.nodeValue.length : 1 + r.int(5);
    node.nodeValue = node.nodeValue.slice(0, at) + node.nodeValue.slice(at + n);
  },
  function splitText(r, root) {
    var texts = all(root, isText);
    if (texts.length) (function (node) { node.splitText(r.int(node.nodeValue.length + 1)); })(r.pick(texts));
  },
  function joinText(r, root) { r.pick(all(root, isElement).concat([root])).normalize(); },
  function wrapNodes(r, root) {
    var nodes = all(root, function (n) { return isText(n) || isElement(n); });
    if (nodes.length) wrap(r, root, r.pick(nodes), 1 + r.int(3), r.pick(WRAPPERS));
  },
  function wrapLine(r, root) {
    if (root.childNodes.length) wrap(r, root, root.childNodes[r.int(root.childNodes.length)], root.childNodes.length, r.pick(['div', 'p']));
  },
  function emptyElement(r, root) {
    var el = make(root, r.pick(WRAPPERS), r);
    var roll = r.int(4);
    if (roll === 1) el.appendChild(root.ownerDocument.createTextNode(r.pick(['\u200B', ' ', '\u00A0', ''])));
    if (roll === 2) el.appendChild(root.ownerDocument.createElement('br'));
    if (roll === 3) el.appendChild(make(root, r.pick(WRAPPERS), r));
    insertAt(r, root, el);
  },
  function putBreak(r, root) {
    var br = root.ownerDocument.createElement('br');
    if (r.chance(0.4)) br.className = 'wo-br';
    if (r.chance(0.3)) root.appendChild(br);
    else insertAt(r, root, br);
  },
  function splitElement(r, root) {
    var els = all(root, function (n) { return isElement(n) && n.childNodes.length > 0; });
    if (!els.length) return;
    var el = r.pick(els);
    var second = el.cloneNode(false);
    var from = r.int(el.childNodes.length + 1);
    while (el.childNodes[from]) second.appendChild(el.childNodes[from]);
    el.parentNode.insertBefore(second, el.nextSibling);
  },
  function unwrap(r, root) {
    var els = all(root, isElement);
    if (!els.length) return;
    var el = r.pick(els);
    while (el.firstChild) el.parentNode.insertBefore(el.firstChild, el);
    el.remove();
  },
  function deleteRange(r, root) {
    var over = range(r, root);
    if (r.chance(0.7) || over.toString().length < 12) over.deleteContents();
  },
  function deleteInMark(r, root) {
    var marks = root.querySelectorAll('.wo-alt, .wo-ghost, .wo-note, .wo-cite, .wo-math, .wo-inline-image, .wo-esc, .wo-newthought, .wo-lens-mark, a, code');
    if (marks.length) range(r, r.pick(Array.from(marks))).deleteContents();
  },
  function pasteHtml(r, root) {
    var holder = root.ownerDocument.createElement('div');
    holder.innerHTML = r.pick(PASTED);
    var piece = root.ownerDocument.createDocumentFragment();
    while (holder.firstChild) piece.appendChild(holder.firstChild);
    insertAt(r, root, piece);
  },
  function copyNode(r, root) {
    var els = all(root, isElement);
    if (els.length) insertAt(r, root, r.pick(els).cloneNode(true));
  },
  function loseClass(r, root) {
    var els = Array.from(root.querySelectorAll('[class]'));
    if (els.length && r.chance(0.3)) r.pick(els).removeAttribute('class');
  }
];

/** One change to the paragraph `root`. */
function change(r, root) { r.pick(CHANGES)(r, root); }

module.exports = { change: change, place: place, range: range };
