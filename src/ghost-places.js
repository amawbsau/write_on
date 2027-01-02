/*
 * Write_On's places in and beside ghosted words that can be typed in (ADR 0098). A browser takes the last place
 * in an element and the first one after it for one, and the last before it and the first in it for another, and
 * types on the side it likes. Here they are two places each, and a zero-width space between the caret and the
 * edge holds the caret on its side, for keys and for an input method alike. Places are counted in what shows:
 * each letter, each of the page's own pieces, each line break. Every node is passed in.
 */
(function (root) {
  'use strict';

  var Places = root.WriteOnWordPlaces;

  var HOLD = '\u200B'; // keeps the caret on its side of an edge
  var PIECE = '\uFFFC';
  var LOOKS = /^(?:STRONG|EM|B|I|S)$/;
  /** What no space stands before, where one is left over: another, a full stop or the like, the end of the line. */
  var ENDS_SPACE = /^[ ,.;:?!)\n]?$/;
  /** What none stands after: an opening bracket, the start of the line. */
  var BEGINS_LINE = /^[(\n]?$/;

  function isBreak(node) { return node.tagName === 'BR' && node.classList.contains('wo-br'); }

  /* ---- What shows ---- */

  /** Each text, piece and line break under a node, in order: { node, text }, `text` what it shows. */
  function leavesOf(node, out) {
    Array.from(node.childNodes).forEach(function (child) {
      if (child.nodeType === 3) out.push({ node: child, text: child.data });
      else if (child.nodeType !== 1) return;
      else if (isBreak(child)) out.push({ node: child, text: '\n' });
      else if (Places.isLocked(child)) out.push({ node: child, text: PIECE });
      else leavesOf(child, out);
    });
    return out;
  }

  function signsOf(node) { return Places.letters(leavesOf(node, []).map(function (leaf) { return leaf.text; }).join('')); }

  function shown(range) { return signsOf(range.cloneContents()); }

  function between(from, to) { return shown(Places.rangeOf(from[0], from[1], to[0], to[1])); }

  /** What shows of an element in a range. */
  function shownOf(element, range) {
    if (!range.intersectsNode(element)) return '';
    var part = range.cloneRange();
    if (!element.contains(part.startContainer)) part.setStart(element, 0);
    if (!element.contains(part.endContainer)) part.setEnd(element, element.childNodes.length);
    return shown(part);
  }

  function indexOf(node) { return Array.prototype.indexOf.call(node.parentNode.childNodes, node); }

  function beforeNode(node) { return [node.parentNode, indexOf(node)]; }

  function afterNode(node) { return [node.parentNode, indexOf(node) + 1]; }

  function startOf(node) { return [node, 0]; }

  function endOf(node) { return [node, node.childNodes.length]; }

  /** Where a place is beside another: -1 before it, 0 the same, 1 after. */
  function compare(a, b) { return Places.rangeOf(b[0], b[1], b[0], b[1]).comparePoint(a[0], a[1]); }

  function isOneSign(text) {
    if (!text) return false;
    if (typeof Intl.Segmenter !== 'function') return Array.from(text).length === 1;
    return Array.from(new Intl.Segmenter().segment(text)).length === 1;
  }

  function firstSign(text) {
    if (typeof Intl.Segmenter !== 'function') return Array.from(text)[0];
    return new Intl.Segmenter().segment(text)[Symbol.iterator]().next().value.segment;
  }

  function lastSign(text) {
    if (typeof Intl.Segmenter !== 'function') return Array.from(text).pop();
    return Array.from(new Intl.Segmenter().segment(text.slice(-40))).pop().segment;
  }

  /* ---- The edges ---- */

  function textPlace(node, at) { return [node, at]; }

  /** A hold at the start of a text, or the one there already; the place after it. */
  function heldAt(text, held) {
    if (text.data[0] !== HOLD) {
      text.insertData(0, HOLD);
      held.push(text);
    }
    return textPlace(text, 1);
  }

  /** A text of its own for the caret, before `next` in `parent`. */
  function ownText(parent, next, held) {
    var text = parent.insertBefore(parent.ownerDocument.createTextNode(HOLD), next);
    held.push(text);
    return textPlace(text, 1);
  }

  function startIn(parent, next, held) {
    return next && next.nodeType === 3 ? heldAt(next, held) : ownText(parent, next, held);
  }

  /** The end of the text a node ends in, through bold and the like, as letters typed there go on in them; or a text of its own. */
  function endIn(parent, last, held) {
    var node = last;
    while (node && node.nodeType === 1 && LOOKS.test(node.tagName) && node.lastChild) node = node.lastChild;
    if (node && node.nodeType === 3) return node.length ? textPlace(node, node.length) : heldAt(node, held);
    return ownText(parent, last ? last.nextSibling : null, held);
  }

  /**
   * The place at an edge of ghosted words: `side` -1 their start, 1 their end; `inside` them or beside them. Each
   * text given a hold for it is added to `held`, so it can be taken out once the caret has gone.
   */
  function atEdge(ghost, side, inside, held) {
    if (inside) return side < 0 ? startIn(ghost, ghost.firstChild, held) : endIn(ghost, ghost.lastChild, held);
    if (side > 0) return startIn(ghost.parentNode, ghost.nextSibling, held);
    return endIn(ghost.parentNode, ghost.previousSibling, held);
  }

  /** The holds taken out of their texts, but the one the caret is just after; those left. */
  function letGo(held, caret) {
    return held.filter(function (text) {
      if (!text.isConnected) return false;
      var at = text.data.indexOf(HOLD);
      if (caret && caret[0] === text && at !== -1 && caret[1] === at + 1) return true;
      if (at !== -1) text.deleteData(at, 1);
      if (!text.length) text.remove();
      return false;
    });
  }

  /** The ghosted words next to a place outside them, on the side `dir` points, or null. */
  function nextGhost(box, place, dir) {
    var ghosts = Places.openGhosts(box).filter(function (ghost) {
      return dir > 0 ? compare(beforeNode(ghost), place) >= 0 : compare(afterNode(ghost), place) <= 0;
    });
    return (dir > 0 ? ghosts[0] : ghosts[ghosts.length - 1]) || null;
  }

  function fromTo(place, other, dir) { return dir > 0 ? between(place, other) : between(other, place); }

  /** The edge a place is nearest to on the side `dir` points, and what shows between: { ghost, side, inside, text }, or null. */
  function edgeAhead(box, place, dir) {
    var ghost = Places.ghostRound(place[0]);
    if (ghost) return { ghost: ghost, side: dir, inside: true, text: fromTo(place, dir > 0 ? endOf(ghost) : startOf(ghost), dir) };
    ghost = nextGhost(box, place, dir);
    return ghost && { ghost: ghost, side: -dir, inside: false, text: fromTo(place, dir > 0 ? beforeNode(ghost) : afterNode(ghost), dir) };
  }

  /** Where Left (-1) or Right (1) goes from a place beside an edge: across it, one side at a time, or one letter up to it. Null where the browser's own step is right. */
  function step(box, place, dir, held) {
    var edge = edgeAhead(box, place, dir);
    if (!edge || (edge.text && !isOneSign(edge.text))) return null;
    return atEdge(edge.ghost, edge.side, edge.text ? edge.inside : !edge.inside, held);
  }

  function standsByLetter(place) { return place[0].nodeType === 3 && place[1] > 0; }

  function isHeld(place) { return standsByLetter(place) && place[0].data[place[1] - 1] === HOLD; }

  /** The edge a place is at on the side `dir` points, or null. */
  function besideEdge(box, place, dir) {
    var edge = edgeAhead(box, place, dir);
    return edge && !edge.text ? edge : null;
  }

  /** Whether a place is straight after a line break that ghosted words end at, with no letter next: a browser would type on the line before, in them. */
  function opensLine(box, place) {
    var nodes = place[0].nodeType === 1 ? place[0].childNodes : [];
    var line = nodes[place[1] - 1];
    var next = nodes[place[1]];
    if (!line || !isBreak(line) || (next && next.nodeType === 3 && next.length)) return false;
    var edge = edgeAhead(box, place, -1);
    return Boolean(edge) && edge.text === '\n';
  }

  /** A place that stands at an edge, on the side its own node says, held there: in ghosted words at their start, or by something in them that is no text; just after them; or before them with no letter to stand by. Null where nothing need hold it. */
  function held(box, place, holds) {
    if (place[0].nodeType === 1 && Places.ghostRound(place[0])) return startIn(place[0], place[0].childNodes[place[1]] || null, holds);
    var edge = isHeld(place) ? null : besideEdge(box, place, -1) || (standsByLetter(place) ? null : besideEdge(box, place, 1));
    if (edge) return atEdge(edge.ghost, edge.side, edge.inside, holds);
    return opensLine(box, place) ? ownText(place[0], place[0].childNodes[place[1]] || null, holds) : null;
  }

  /** Whether one letter, or none, is between a place and the next edge either way: a letter deleted there is not left to the browser. */
  function isByEdge(box, place) {
    return [-1, 1].some(function (dir) {
      var edge = edgeAhead(box, place, dir);
      return Boolean(edge) && (!edge.text || isOneSign(edge.text));
    });
  }

  /* ---- Letters beside a place ---- */

  /** The part of a leaf's text on the side of a place that `dir` points: [from, to]. */
  function partOf(leaf, place, dir) {
    if (leaf.node === place[0]) return dir > 0 ? [place[1], leaf.node.length] : [0, place[1]];
    var ahead = compare(beforeNode(leaf.node), place);
    return (dir > 0 ? ahead >= 0 : ahead < 0) ? [0, leaf.text.length] : [0, 0];
  }

  /** The letter, piece or line break next to a place: { range, sign }, or null at the end. */
  function neighbour(box, place, dir) {
    var leaves = leavesOf(box, []);
    if (dir < 0) leaves.reverse();
    for (var i = 0; i < leaves.length; i += 1) {
      var leaf = leaves[i];
      var part = partOf(leaf, place, dir);
      if (Places.letters(leaf.text.slice(part[0], part[1]))) return leaf.node.nodeType === 3 ? signIn(leaf, part, dir) : wholeLeaf(leaf);
    }
    return null;
  }

  function wholeLeaf(leaf) {
    var from = beforeNode(leaf.node);
    return { range: Places.rangeOf(from[0], from[1], from[0], from[1] + 1), sign: leaf.text };
  }

  function signIn(leaf, part, dir) {
    var from = part[0];
    var to = part[1];
    while (dir > 0 && !Places.letters(leaf.text[from])) from += 1;
    while (dir < 0 && !Places.letters(leaf.text[to - 1])) to -= 1;
    var text = leaf.text.slice(from, to);
    var sign = dir > 0 ? firstSign(text) : lastSign(text);
    if (dir > 0) to = from + sign.length;
    else from = to - sign.length;
    return { range: Places.rangeOf(leaf.node, from, leaf.node, to), sign: sign };
  }

  /* ---- A place counted, and found again ---- */

  /** A place in a box as what shows before it, and whether it is in ghosted words. */
  function counted(box, place) {
    return { at: between(startOf(box), place).length, inside: Boolean(Places.ghostRound(place[0])) };
  }

  /** Where in a text the letter after `want` letters is. */
  function offsetIn(text, want) {
    var at = 0;
    for (var seen = 0; seen < want; at += 1) if (Places.letters(text[at])) seen += 1;
    return at;
  }

  /** The place counted so in a box, on the same side of an edge where it is at one; its end when it has fewer letters. */
  function found(box, count) {
    var before = 0;
    var places = leavesOf(box, []).reduce(function (out, leaf) {
      var length = Places.letters(leaf.text).length;
      var want = count.at - before;
      before += length;
      if (want < 0 || want > length) return out;
      if (leaf.node.nodeType === 3) return out.concat([textPlace(leaf.node, offsetIn(leaf.text, want))]);
      return out.concat([want ? afterNode(leaf.node) : beforeNode(leaf.node)]);
    }, []);
    var onSide = places.find(function (place) { return Boolean(Places.ghostRound(place[0])) === count.inside; });
    return onSide || places[0] || endOf(box);
  }

  /* ---- What editing leaves ---- */

  /** Ghosted words with no letters left go, those that `isEdited` says were typed in. A place, [node, offset], or where it is now if it was in one of them. */
  function dropBlank(box, place, isEdited) {
    return Places.openGhosts(box).filter(function (ghost) { return !signsOf(ghost).trim() && isEdited(ghost); }).reduce(function (at, ghost) {
      var out = ghost.contains(at[0]) ? beforeNode(ghost) : at;
      var inParent = out[0] === ghost.parentNode && out[1] > indexOf(ghost);
      ghost.remove();
      return inParent ? [out[0], out[1] - 1] : out;
    }, place);
  }

  /** The ghosted words a place is between, in or at the end of that touch those after them: which of the paragraph's, or -1. */
  function touching(box, place) {
    return Places.openGhosts(box).findIndex(function (ghost, n, ghosts) {
      var next = ghosts[n + 1];
      return next && compare(startOf(ghost), place) <= 0 && compare(place, endOf(next)) <= 0 && !between(afterNode(ghost), beforeNode(next));
    });
  }

  /** Those, when letters between them have gone, made one: the place in them, or null when none touch. */
  function mended(box, place) {
    var ghosts = Places.openGhosts(box);
    var i = touching(box, place);
    return i === -1 ? null : mergedInto(ghosts[i], ghosts[i + 1]);
  }

  function mergedInto(ghost, next) {
    while (ghost.nextSibling && ghost.nextSibling !== next) ghost.nextSibling.remove();
    var seam = endIn(ghost, ghost.lastChild, []);
    ghost.append.apply(ghost, Array.from(next.childNodes));
    next.remove();
    return seam;
  }

  /** The space left over where a piece went from between two words, before a full stop or at the paragraph's end or start: its range, or null. */
  function looseSpace(box, place) {
    var before = neighbour(box, place, -1);
    var after = neighbour(box, place, 1);
    var signs = [before, after].map(function (beside) { return beside ? beside.sign.replace('\u00A0', ' ') : ''; });
    if (signs[0] === ' ' && ENDS_SPACE.test(signs[1])) return before.range;
    return signs[1] === ' ' && BEGINS_LINE.test(signs[0]) ? after.range : null;
  }

  /** Whether a range takes all of some ghosted words, and more after them. */
  function goesPast(ghost, range) {
    return !between(startOf(ghost), [range.startContainer, range.startOffset]) && compare([range.endContainer, range.endOffset], afterNode(ghost)) >= 0 &&
      Boolean(between(afterNode(ghost), [range.endContainer, range.endOffset]));
  }

  /** The range from its first letter on, so that what goes in its place goes where that letter is: in ghosted words, unless it takes them all and more. */
  function fromFirst(box, range) {
    var first = neighbour(box, [range.startContainer, range.startOffset], 1);
    var out = range.cloneRange();
    if (first && compare([first.range.startContainer, first.range.startOffset], [range.endContainer, range.endOffset]) < 0) out.setStart(first.range.startContainer, first.range.startOffset);
    var ghost = Places.ghostRound(out.startContainer);
    if (ghost && goesPast(ghost, out)) out.setStartBefore(ghost);
    return out;
  }

  /** Whether a gap (the one space beside ghosted words that Write hides with them) is no longer that. */
  function isStale(gap) {
    return !/^[ \u00A0]$/.test(Places.letters(gap.textContent)) || ![gap.previousSibling, gap.nextSibling].some(function (beside, i) {
      var node = beside;
      while (node && node.nodeType === 3 && !Places.letters(node.data)) node = i ? node.nextSibling : node.previousSibling;
      return Boolean(node) && node.nodeType === 1 && node.classList.contains('wo-ghost');
    });
  }

  function hasStaleGap(box) { return Array.from(box.querySelectorAll('.wo-ghost-gap')).some(isStale); }

  function touches(box, range) { return Places.openGhosts(box).some(function (ghost) { return range.intersectsNode(ghost); }); }

  root.WriteOnGhostPlaces = {
    atEdge: atEdge,
    compare: compare,
    counted: counted,
    dropBlank: dropBlank,
    edgeAhead: edgeAhead,
    found: found,
    before: function (box, ghost) { return between(startOf(box), beforeNode(ghost)).length; },
    between: between,
    fromFirst: fromFirst,
    hasStaleGap: hasStaleGap,
    held: held,
    isByEdge: isByEdge,
    letGo: letGo,
    looseSpace: looseSpace,
    mended: mended,
    neighbour: neighbour,
    shownOf: shownOf,
    step: step,
    touches: touches,
    touching: touching
  };
})(globalThis);
