/*
 * Write_On's paragraph read back from the page (ADR 0037; stream #188, app-split step 6 part 27): the
 * Markdown of a block's editable, which is what typing stores, and of a piece of it; Shift+Enter's hard
 * break; a paragraph cut at a selection; and a selection's place counted in the letters that show, so it
 * can be put back once the paragraph is drawn again. What draws a paragraph is src/inline-render-ui.js.
 * What these read is pinned by tests/inline-read-stored.e2e.test.js.
 * A UI part: app.js builds the app context and calls install(app) once, before init and before every
 * part that is handed one of these. It and what draws a paragraph need each other: this one is installed
 * first, and asks for the other's functions through `app` when it reads.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Emphasis = root.WriteOnEmphasis;
  var Formats = root.WriteOnFormats;
  var InlineRuns = root.WriteOnInlineRuns;
  var Notes = root.WriteOnNotes;
  var FormatMarks = root.WriteOnFormatMarks;
  var PartFormat = root.WriteOnPartFormat;
  var Ghosts = root.WriteOnGhosts;
  var Places = root.WriteOnWordPlaces;

  /** Text without the zero-width characters the page puts in for the caret. */
  function letters(text) { return (text || '').replace(/[\u200B\u2060]/g, ''); }

  function has(element, className) { return element.classList.contains(className); }

  /** The place in `classNames` of the first the element has, or -1. Asked of every element at every letter typed: most have no class. */
  function firstClass(element, classNames) {
    var own = element.classList;
    if (!own.length) return -1;
    for (var i = 0; i < classNames.length; i += 1) {
      if (own.contains(classNames[i])) return i;
    }
    return -1;
  }

  function hasAny(element, classNames) { return firstClass(element, classNames) !== -1; }

  /* What each of the page's own pieces is written as: from what it keeps, never from what it shows. */

  function kept(node, name) { return decodeURIComponent(node.getAttribute(name) || ''); }

  function takeMarkdown(node) {
    var options = [];
    try {
      options = JSON.parse(decodeURIComponent(node.getAttribute('data-options') || '%5B%5D'));
    } catch (_) {
      options = [];
    }
    var tok = { kind: 'alt', options: options, active: parseInt(node.getAttribute('data-active') || '0', 10) || 0 };
    var group = node.getAttribute('data-chord');
    if (group) tok.chordGroup = group;
    return Core.serializeInlineTokens([tok]);
  }

  function mathMarkdown(node) {
    var mark = node.getAttribute('data-math-display') === '1' ? '$$' : '$';
    return mark + kept(node, 'data-math-tex') + mark;
  }

  function imageMarkdown(node) {
    return '![' + kept(node, 'data-img-alt').replace(/[[\]\r\n]/g, ' ').trim() + '](' + kept(node, 'data-img-src') + ')';
  }

  /** The texts of ghosted words that hold letters as typed: none in a piece, in code, or escaped already. */
  function typedTexts(words) {
    return Places.textNodes(words).filter(function (text) { return !text.parentElement.closest('code, .wo-esc') && !Places.lockedRound(text, words); });
  }

  /** What is in ghosted words that can be typed in, as Markdown that can't end them (src/ghosts.js). */
  function readGhost(ghost) {
    var words = document.createElement('div');
    words.append.apply(words, Array.from(ghost.cloneNode(true).childNodes));
    words.normalize();
    partWords(words);
    var texts = typedTexts(words).map(function (text) { return { node: text, was: letters(text.data) }; });
    var shown = letters(words.textContent);
    var md = writtenAs(words, texts, Ghosts.typed);
    if (!Ghosts.leaks(md, shown)) return md;
    md = writtenAs(words, texts, Ghosts.bare);
    var flat = Ghosts.leaks(md, shown) ? writtenAs(words, texts, Ghosts.bare, true) : null;
    return flat === null || Ghosts.leaks(flat, shown) ? md : flat; // the bold goes only where that mends it
  }

  /** The words' Markdown, each of the texts typed in them (`texts`) written by `write`; `flat`, with no bold or the like. */
  function writtenAs(words, texts, write, flat) {
    texts.forEach(function (text) {
      var next = text.node.nextSibling;
      var md = next && next.nodeType === 1 && has(next, 'wo-math') ? Ghosts.beforeMath(write(text.was), kept(next, 'data-math-tex')) : write(text.was);
      text.node.data = text.node.parentElement.closest('a') ? md.replace(/\\([[\]])/g, '$1') : md; // linkMarkdown escapes a link's own brackets
      if (flat || md !== text.was) outOfLooks(text.node, words);
    });
    return serializeDomNodes(words, true);
  }

  /** A text with escaped signs out of the bold, the italic and the like it is in, which go: bold that ends in one, a letter after it, would show its backslash. */
  function outOfLooks(text, words) {
    for (var look = text.parentElement; look && look !== words; look = look.parentElement) {
      if (!RUN_TAGS[look.tagName] && !STRUCK_TAGS[look.tagName] && !scriptOf(look)) continue;
      look.replaceWith.apply(look, Array.from(look.childNodes));
      return outOfLooks(text, words);
    }
  }

  /** Whether ghosted words are no longer as they were drawn. */
  function isEdited(ghost) {
    return ghost.getAttribute('contenteditable') !== 'false' && readGhost(ghost) !== kept(ghost, ghost.hasAttribute('data-ghost-read') ? 'data-ghost-read' : 'data-ghost-text');
  }

  /** Ghosted words: as they were written, to the letter, until they are typed in. */
  function ghostMarkdown(ghost) {
    return isEdited(ghost) ? Ghosts.write(readGhost(ghost)) : '{~~' + kept(ghost, 'data-ghost-text') + '~~}';
  }

  /** What writes each piece, in the order they are looked for. */
  var PIECES = [
    ['wo-alt', takeMarkdown],
    ['wo-ghost', ghostMarkdown],
    ['wo-ghost-piece', function (node) { return kept(node, 'data-piece'); }],
    ['wo-note', function (node) { return Notes.markup(node.getAttribute('data-note-style'), kept(node, 'data-note-text')); }],
    ['wo-cite', function (node) { return kept(node, 'data-cite'); }],
    ['wo-math', mathMarkdown],
    ['wo-inline-image', imageMarkdown]
  ];
  var PIECE_CLASSES = PIECES.map(function (piece) { return piece[0]; });

  function between(mark) {
    return function (inner) { return mark + inner + mark; };
  }

  /** What each element's words are written in; one with no words is written as the spaces it holds. */
  var TAGS = {
    STRONG: between('**'), B: between('**'), EM: between('*'), I: between('*'),
    S: between('~~'), DEL: between('~~'), STRIKE: between('~~'),
    CODE: function (inner) { return Formats.codeSpan(inner); }
  };

  /** An element's words, `inner`, in the Markdown of the element. */
  function wrapped(node, inner) {
    if (node.tagName === 'A') return linkMarkdown(node, inner);
    if (!inner.trim()) return inner;
    if (TAGS[node.tagName]) return TAGS[node.tagName](inner);
    return has(node, 'wo-newthought') ? '[' + inner + ']{.newthought}' : inner;
  }

  function addressOf(node) { return node.getAttribute('data-href') || node.getAttribute('href') || ''; }

  /** A link's Markdown from the page: [words](address), brackets in the words escaped; its words alone when it has no address. */
  function linkMarkdown(node, inner) {
    var href = addressOf(node);
    if (!href || !inner.trim()) return inner;
    return '[' + inner.replace(/([[\]])/g, '\\$1') + '](' + href + ')';
  }

  /** An escaped sign, and what was typed straight after it: a link escapes its own brackets. */
  function escapedSign(node) {
    var md = Formats.escapeMarks(letters(node.textContent));
    return node.closest('a') ? md.replace(/\\([[\]])/g, '$1') : md;
  }

  /** The Markdown of one node of the paragraph and everything in it. A line break the browser put in is nothing. */
  function markdownOf(node) {
    if (node.nodeType === 3) return letters(node.nodeValue);
    if (node.nodeType !== 1) return '';
    var piece = firstClass(node, PIECE_CLASSES);
    if (piece !== -1) return PIECES[piece][1](node);
    if (node.tagName === 'BR') return has(node, 'wo-br') ? '\\\n' : '';
    if (has(node, 'wo-esc')) return escapedSign(node);
    return wrapped(node, insideOf(node));
  }

  /** What is in an element, bold and italic nested the standard way where side by side their marks would run together. */
  function insideOf(node) {
    var md = joinChildren(node);
    var nested = /\*{4}/.test(md) && keptWhole(node) ? Emphasis.write(flatten(node, PLAIN, []), Core.INLINE_ATOMS) : null;
    return nested === null ? md : nested;
  }

  var RUN_TAGS = { STRONG: 'b', B: 'b', EM: 'i', I: 'i' };
  var SCRIPT_TAGS = { SUP: 'sup', SUB: 'sub' };
  var STRUCK_TAGS = { S: true, DEL: true, STRIKE: true };
  var PLAIN = { bold: false, italic: false };

  /** 'b' for bold, 'i' for italic, '' for any other node. */
  function runTag(node) { return (node.nodeType === 1 && RUN_TAGS[node.tagName]) || ''; }

  /** Whether a run ending `out` and the next, `md`, both marked `mark` (and neither bold italic), join into one. */
  function runsJoin(out, md, mark) {
    return out.slice(-mark.length) === mark && md.slice(0, mark.length) === mark && out.slice(-3) !== '***' && md.slice(0, 3) !== '***';
  }

  /**
   * The Markdown of several struck elements side by side as one ~~run~~: the page draws one for each look
   * in the words. '' when there is only one, or one run can't hold them.
   */
  function struckRun(nodes) {
    if (nodes.length < 2) return '';
    var pieces = nodes.reduce(function (out, node) { return flatten(node, PLAIN, out); }, []);
    var inner = Emphasis.write(pieces, Core.INLINE_ATOMS);
    return inner !== null && inner.trim() && !/[~\n]/.test(inner) ? '~~' + inner + '~~' : '';
  }

  /** The struck elements side by side from the parent's child at i, blank ones only between two with words. */
  function struckFrom(parent, i) {
    var nodes = [];
    var words = 0;
    for (var node = parent.childNodes[i]; node && STRUCK_TAGS[node.tagName]; node = node.nextSibling) {
      nodes.push(node);
      if (letters(node.textContent).trim()) words = nodes.length;
      if (!words) return [];
    }
    return nodes.slice(0, words);
  }

  /** 'sup' or 'sub' for raised or lowered words, '' for any other node: a sup with a class is a note's number or a take's count. */
  function scriptOf(node) { return (!node.className && SCRIPT_TAGS[node.tagName]) || ''; }

  /** The raised (or lowered) elements side by side from the parent's child at i, as one; null when it isn't one. */
  function scriptAt(parent, i) {
    var first = parent.childNodes[i];
    if (!scriptOf(first)) return null;
    var inner = '';
    var count = 0;
    for (var node = first; node && scriptOf(node) === scriptOf(first); node = node.nextSibling) {
      inner += insideOf(node);
      count += 1;
    }
    return { md: inner.trim() ? InlineRuns.writeScript(scriptOf(first), inner) : inner, count: count };
  }

  /** The Markdown written from the parent's child at i: its own, or that of the raised, lowered or struck run it begins (`count` elements). */
  function writtenAt(parent, i) {
    var script = scriptAt(parent, i);
    if (script) return script;
    var nodes = struckFrom(parent, i);
    var run = struckRun(nodes);
    return run ? { md: run, count: nodes.length } : { md: markdownOf(parent.childNodes[i]), count: 1 };
  }

  /** A node's children's Markdown; bold (or italic) beside bold joins into one run, so a bold link in bold words stays **go [here](…)**. */
  function joinChildren(parent) {
    var out = '';
    var prevTag = '';
    for (var i = 0; i < parent.childNodes.length; i += at.count) {
      var at = writtenAt(parent, i);
      var md = at.md;
      var tag = runTag(parent.childNodes[i]);
      var mark = tag === 'b' ? '**' : '*';
      out = tag && tag === prevTag && runsJoin(out, md, mark) ? out.slice(0, -mark.length) + md.slice(mark.length) : out + md;
      prevTag = tag;
    }
    return out;
  }

  var KEPT_WHOLE = PIECE_CLASSES.concat(['wo-esc', 'wo-newthought', 'wo-br', 'wo-develop', 'wo-term']);
  var KEPT_WHOLE_TAGS = { A: true, CODE: true, S: true, DEL: true, STRIKE: true };

  /** Whether the writer keeps an element's Markdown whole rather than reading its words. */
  function keptWhole(node) { return KEPT_WHOLE_TAGS[node.tagName] || scriptOf(node) || hasAny(node, KEPT_WHOLE); }

  /**
   * The paragraph as pieces for Emphasis.write (slice M3): its words with their bold and italic,
   * and everything else (links, code, escapes, notes, takes) as the Markdown markdownOf writes for it.
   * Spans that only mark words (Find, the Lab, spelling) are looked through.
   */
  function flatten(parent, style, pieces) {
    for (var i = 0; i < parent.childNodes.length; i += 1) {
      var child = parent.childNodes[i];
      var tag = runTag(child);
      if (child.nodeType === 3) {
        pieces.push({ text: markdownOf(child), bold: style.bold, italic: style.italic });
      } else if (tag) {
        flatten(child, { bold: style.bold || tag === 'b', italic: style.italic || tag === 'i' }, pieces);
      } else if (child.nodeType === 1 && !keptWhole(child)) {
        flatten(child, style, pieces);
      } else {
        var whole = writtenAt(parent, i);
        pieces.push({ md: whole.md, bold: style.bold, italic: style.italic, thought: child.nodeType === 1 && has(child, 'wo-newthought') });
        i += whole.count - 1;
      }
    }
    return pieces;
  }


  /**
   * The Markdown of a paragraph's nodes, or of a piece of one. `standard` (a whole paragraph only)
   * writes bold and italic nested the standard way with the spaces outside the marks (slice M3);
   * a piece keeps its edge spaces inside, so pieces joined back together keep their looks.
   */
  function serializeDomNodes(rootNode, standard) {
    if (!standard) return joinChildren(rootNode);
    var pieces = flatten(rootNode, PLAIN, []);
    var written = writeAll(pieces);
    return written !== null ? written : Emphasis.writeNear(pieces, Core.INLINE_ATOMS, joinChildren(rootNode));
  }

  /** The pieces in standard Markdown: together, else, as marks in a new thought are its own, on each side of every new thought. */
  function writeAll(pieces) {
    var together = Emphasis.write(pieces, Core.INLINE_ATOMS);
    if (together !== null || !pieces.some(isOwn)) return together;
    var parts = [[]];
    pieces.forEach(function (piece) {
      if (isOwn(piece)) parts.push(piece.md, []);
      else parts[parts.length - 1].push(piece);
    });
    parts = parts.map(function (part) { return typeof part === 'string' ? part : Emphasis.write(part, Core.INLINE_ATOMS); });
    return parts.indexOf(null) === -1 ? parts.join('') : null;
  }

  function isOwn(piece) { return Boolean(piece.thought) && !piece.bold && !piece.italic; }

  /**
   * A paragraph's Markdown, in which ghosted words that were typed in are all still ghosted. A } or a ] typed in
   * them can close a { or a ^[ typed before them, and so a take or a note begin outside: those are then letters.
   */
  function withGhosts(editable) {
    var md = serializeDomNodes(editable, true);
    var edited = Places.openGhosts(editable).filter(isEdited).map(ghostMarkdown).filter(Boolean);
    if (!edited.length || Ghosts.hasAll(md, edited)) return md;
    var copy = editable.cloneNode(true);
    typedTexts(copy).filter(function (text) { return !Places.ghostRound(text); }).forEach(function (text) { text.data = Ghosts.unopened(text.data); });
    return serializeDomNodes(copy, true);
  }

  /*
   * HTML the page never draws, which a browser puts in by itself: what its own menu or dictation enters, a
   * drag by touch, what its undo brings back. Words that a block element or a plain br parts are read back
   * with a space between them. A br beside no words, or beside a space, is one browsers leave while someone
   * types, and is nothing.
   */

  /** Whether a node is an element that parts words: one on a line of its own, or a browser's own br. */
  function partsWords(node) {
    return node.tagName === 'BR' ? !has(node, 'wo-br') : Formats.onOwnLine(node.tagName);
  }

  /** Whether there is any such element in the paragraph. Asked at every letter typed: a selector of all their names takes three times as long. */
  function holdsParting(editable) {
    var all = editable.getElementsByTagName('*');
    for (var i = 0; i < all.length; i += 1) {
      if (partsWords(all[i])) return true;
    }
    return false;
  }

  /** Put a space at each place in `rootNode` where only such an element parts two words. The spaces put in. */
  function partWords(rootNode) {
    var spaces = [];
    var last = ''; // the last character before here
    var gap = null; // where the first such element since then stands
    function parted(parent, before) {
      if (/\S/.test(last) && !gap) gap = { parent: parent, before: before };
    }
    function words(text) {
      if (gap && /^\S/.test(text)) spaces.push(gap.parent.insertBefore(document.createTextNode(' '), gap.before));
      gap = null;
      last = text.slice(-1);
    }
    function walkChildren(node) {
      for (var child = node.firstChild; child; child = child.nextSibling) walk(child);
    }
    function walkElement(node) {
      if (Places.isLocked(node)) return words('.'); // any letter: a piece is read whole
      if (node.tagName === 'BR') return has(node, 'wo-br') ? words('\n') : parted(node.parentNode, node);
      var own = Formats.onOwnLine(node.tagName);
      if (own) parted(node.parentNode, node);
      walkChildren(node);
      return own && parted(node.parentNode, node.nextSibling);
    }
    function walk(node) {
      if (node.nodeType === 1) return void walkElement(node);
      var text = node.nodeType === 3 ? letters(node.nodeValue) : '';
      if (text) words(text);
    }
    walkChildren(rootNode);
    return spaces;
  }

  /** The same place, [node, offset], once `spaces` are in: one put in just there comes after it. */
  function pastSpaces(place, spaces) {
    return spaces.reduce(function (at, space) {
      var before = space.parentNode === at[0] && Array.prototype.indexOf.call(at[0].childNodes, space) < at[1];
      return before ? [at[0], at[1] + 1] : at;
    }, place);
  }

  function rangeOf(from, to) {
    var range = document.createRange();
    range.setStart(from[0], from[1]);
    range.setEnd(to[0], to[1]);
    return range;
  }

  /** The element, or, when a browser has parted words in it, a copy of it with them spaced. */
  function spacedCopy(editable) {
    if (!holdsParting(editable)) return editable;
    var copy = editable.cloneNode(true);
    partWords(copy);
    return copy;
  }

  /** The page's own piece the node is in, or null: the outermost, for a picture or an equation may be in ghosted words or a take. */
  var findAtomicTokenInEditable = Places.pieceRound;

  /**
   * The range, or one that takes in whole any piece either of its ends is inside; a caret in ghosted words goes after them.
   * With `open`, ghosted words that can be typed in are cut where the range is. What it holds past the paragraph is left out.
   */
  function roundPieces(range, editable, open) {
    var whole = range.cloneRange();
    var round = open ? Places.lockedRound : findAtomicTokenInEditable;
    if (!editable.contains(whole.endContainer)) whole.setEnd(editable, editable.childNodes.length);
    var startAtom = round(whole.startContainer, editable);
    var endAtom = round(whole.endContainer, editable);
    var inGhost = whole.collapsed && Places.ghostRound(whole.startContainer);
    if (endAtom) whole.setEndAfter(endAtom);
    if (inGhost) whole.collapse(false);
    else if (startAtom) whole.setStartBefore(startAtom);
    return whole;
  }

  var AROUND_WORDS = Object.assign({}, KEPT_WHOLE_TAGS, { STRONG: true, B: true, EM: true, I: true });

  /** Whether words cut out of the element are still in it: formats, a link, a new thought, ghosted words. */
  function goesWithWords(element) { return AROUND_WORDS[element.tagName] || scriptOf(element) || has(element, 'wo-newthought') || Places.isOpenGhost(element); }

  /** A copy of what the range holds, in the formats, the link and the new thought it is cut out of. */
  function copyInStyle(range, editable) {
    var copy = document.createElement('div');
    copy.appendChild(range.cloneContents());
    var ancestor = range.commonAncestorContainer;
    if (ancestor.nodeType !== 1) ancestor = ancestor.parentElement;
    while (ancestor && ancestor !== editable) {
      if (goesWithWords(ancestor)) {
        var wrap = ancestor.cloneNode(false);
        while (copy.firstChild) wrap.appendChild(copy.firstChild);
        copy.appendChild(wrap);
      }
      ancestor = ancestor.parentElement;
    }
    return copy;
  }

  /* The paragraph as the leaves PartFormat formats part of. */

  /** What an element puts round the leaves in it, on top of `style`. */
  function styleIn(node, style) {
    var tag = runTag(node) || STRUCK_TAGS[node.tagName];
    var own = { id: node }; // each link, new thought and code is itself: two side by side are two
    if (tag) return Object.assign({}, style, tag === 'b' ? { bold: true } : tag === 'i' ? { italic: true } : { struck: true });
    if (scriptOf(node)) return Object.assign({}, style, { script: scriptOf(node) });
    if (node.tagName === 'CODE') return Object.assign({}, style, { kind: 'code', code: own });
    if (node.tagName === 'A') return Object.assign({}, style, { link: linkOf(node, style) });
    if (has(node, 'wo-esc')) return Object.assign({}, style, { kind: 'mark' });
    return has(node, 'wo-newthought') ? Object.assign({}, style, { thought: own }) : style;
  }

  function linkOf(node, style) {
    var href = addressOf(node);
    return href ? { id: node, href: href, bold: style.bold, italic: style.italic } : null;
  }

  /** The letters, figures and marks the Markdown shows, and its takes, ghosts and notes as written: what no format may change. */
  function lettersRead(md) {
    return Core.parseInlineTokens(md).map(function (tok) {
      if (tok.kind !== 'text' && tok.kind !== 'newthought') return Core.serializeInlineTokens([tok]);
      return Core.stripMarkdownFormatting(tok.kind === 'text' ? tok.value : tok.text).replace(/[^\p{L}\p{N}*~^_`]/gu, '');
    }).join('');
  }

  var TOKENS = ['wo-alt', 'wo-ghost', 'wo-note'];
  var BARE = { kind: '', bold: false, italic: false, struck: false, script: '', link: null, thought: null, code: null };

  /** The paragraph's leaves, those in the range (never inside a piece) chosen, and none part in and part out. */
  function leavesOf(editable, range) {
    var out = [];
    var chosen = false;
    function push(style, own) { out.push(Object.assign({}, style, { chosen: chosen }, own)); }
    /** The range's ends, as they are passed. */
    function pass(node, at) {
      if (node === range.startContainer && at === range.startOffset) chosen = true;
      if (node === range.endContainer && at === range.endOffset) chosen = false;
    }
    /** An end in a line break, or in a comment a browser left, which hold no words. */
    function passIn(node) {
      if (node === range.startContainer) chosen = true;
      if (node === range.endContainer) chosen = false;
    }
    function text(node, style) {
      var value = node.nodeValue || '';
      var from = 0;
      [range.startContainer === node ? range.startOffset : 0, range.endContainer === node ? range.endOffset : value.length, value.length].forEach(function (to) {
        if (letters(value.slice(from, to))) push(style, { text: letters(value.slice(from, to)) });
        from = Math.max(from, to);
        pass(node, from);
      });
    }
    function walk(node, style) {
      if (node.nodeType === 3) return text(node, style);
      if (node.nodeType !== 1 || node.tagName === 'BR') passIn(node);
      return node.nodeType === 1 && element(node, style);
    }
    function element(node, style) {
      var whole = node.tagName === 'BR' ? 'break' : hasAny(node, TOKENS) ? 'token' : hasAny(node, PIECE_CLASSES) ? 'atom' : '';
      if (whole) return markdownOf(node) && push(whole === 'atom' ? style : BARE, { kind: whole, md: markdownOf(node), thought: style.thought });
      return children(node, node === editable ? style : styleIn(node, style));
    }
    function children(node, style) {
      for (var i = 0; i < node.childNodes.length; i += 1) {
        pass(node, i);
        walk(node.childNodes[i], style);
      }
      pass(node, node.childNodes.length);
    }
    walk(editable, BARE);
    return out;
  }

  /* A selection's place, counted in the letters that show: what is drawn beside the words isn't counted. */

  var CHROME = ['wo-alt-badge', 'wo-alt-dots', 'wo-alt-chord-tag', 'wo-inline-image-caption', 'wo-inline-image-missing', 'wo-math'];

  function isIgnoredEditableChrome(node) { return Boolean(node) && node.nodeType === 1 && hasAny(node, CHROME); }

  function isVisibleTextNodeInEditable(textNode, editable) {
    var cur = textNode.parentElement;
    while (cur && cur !== editable) {
      if (isIgnoredEditableChrome(cur)) return false;
      cur = cur.parentElement;
    }
    return true;
  }

  /** Visit the node's first `most` children until one of the visits says it is done; whether one did. */
  function visit(node, most, walk) {
    for (var i = 0; i < most && i < node.childNodes.length; i += 1) {
      if (walk(node.childNodes[i])) return true;
    }
    return false;
  }

  /** How many letters show before a place in the paragraph. */
  function measureVisibleOffsetAtBoundary(editable, targetContainer, targetOffset) {
    var count = 0;
    /** The last node, counted as far as the place. */
    function last(node) {
      if (node.nodeType === 3) count += letters((node.nodeValue || '').slice(0, targetOffset)).length;
      else visit(node, targetOffset, walk);
      return true;
    }
    function walk(node) {
      if (node === targetContainer) return last(node);
      if (node.nodeType === 3) {
        if (isVisibleTextNodeInEditable(node, editable)) count += letters(node.nodeValue).length;
        return false;
      }
      return node.nodeType === 1 && !isIgnoredEditableChrome(node) && visit(node, node.childNodes.length, walk);
    }
    walk(editable);
    return count;
  }

  /** Where in the text the letter after `want` letters that show is. */
  function offsetAfter(text, want) {
    var seen = 0;
    var at = 0;
    while (at < text.length && seen < want) {
      if (letters(text[at])) seen += 1;
      at += 1;
    }
    return at;
  }

  /** The place `targetChars` letters that show into the paragraph; past them all, the end of the last. */
  function resolveVisibleOffsetBoundary(editable, targetChars) {
    var before = 0;
    var place = { node: editable, offset: 0 };
    /** Whether the place is in this text; if not, the end of it is the best yet. */
    function inText(node) {
      var text = node.nodeValue || '';
      var shown = letters(text).length;
      var here = targetChars <= before + shown;
      place = { node: node, offset: here ? offsetAfter(text, targetChars - before) : text.length };
      before += shown;
      return here;
    }
    function walk(node) {
      if (node.nodeType === 3) return inText(node);
      return node.nodeType === 1 && !isIgnoredEditableChrome(node) && visit(node, node.childNodes.length, walk);
    }
    walk(editable);
    return place;
  }

  function install(app) {
    var pushUndoSnapshot = app.pushUndoSnapshot;
    var updateSelectionToolbar = app.updateSelectionToolbar;

    /** What a block's editable holds, as it is stored. */
    function serializeEditableDom(editable) {
      if (has(editable, 'wo-code')) return app.codeText(editable);
      var md = app.hiddenQuoteMark(editable) + app.withQuoteClosing(editable, withGhosts(spacedCopy(editable)));
      return md.replace(/(\\\n)+$/, '');
    }

    /**
     * Shift+Enter in a paragraph or quote (slice M4): a hard line break at the caret, in place of what
     * is selected, the caret after it. At the end, a plain br after it gives the new line its height;
     * the writer leaves that one out. Then the paragraph is stored as any edit stores it.
     */
    function insertHardBreak(editable) {
      var sel = window.getSelection();
      var range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
      if (!range || !editable.contains(range.startContainer)) return;
      pushUndoSnapshot();
      range.deleteContents();
      outOfSign(range);
      var br = app.hardBreakElement();
      range.insertNode(br);
      if (endsEditable(editable, br)) editable.appendChild(document.createElement('br'));
      var after = document.createRange();
      after.setStartAfter(br);
      after.collapse(true);
      sel.removeAllRanges();
      sel.addRange(after);
      editable.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertLineBreak' }));
    }

    /** A caret in a sign written with its backslash, moved beside it: a break put in it would be lost. */
    function outOfSign(range) {
      var sign = Places.signRound(range.startContainer);
      if (!sign) return;
      if (range.startOffset) range.setStartAfter(sign);
      else range.setStartBefore(sign);
      range.collapse(true);
    }

    /** Whether nothing that shows comes after node in the paragraph. */
    function endsEditable(editable, node) {
      var rest = document.createRange();
      rest.setStartAfter(node);
      rest.setEnd(editable, editable.childNodes.length);
      return rest.toString() === '' && !rest.cloneContents().querySelector('br, img, .wo-math, .wo-inline-image');
    }

    /** A paragraph's Markdown with a quote's marks, which the page doesn't show, put back. */
    function quoted(editable, md) { return app.hiddenQuoteMark(editable) + app.withQuoteClosing(editable, md); }

    /** What puts an address (`link`) on the chosen leaves, and gives the paragraph's Markdown; null when they reach no link, struck words or new thought to keep. */
    function partFormat(editable, leaves) {
      if (!PartFormat.reaches(leaves)) return null;
      var asWas = serializeDomNodes(editable, true);
      return {
        /** The changed leaves written, or, where they wouldn't read back with the same words ({~~word~~} is a ghost) or would show their marks, as they were. */
        link: function (href) {
          var md = PartFormat.write(PartFormat.linked(leaves, href));
          return quoted(editable, lettersRead(md) === lettersRead(asWas) ? md : asWas);
        }
      };
    }

    /** The paragraph's Markdown with `format` ('bold', 'italic' or 'struck') put on the chosen leaves, or taken off; null when nothing changes. */
    function toggledPart(editable, leaves, parts, format) {
      var cut = /^(\s*)([\s\S]*?)(\s*)$/.exec(parts[1]);
      var words = PartFormat.reaches(leaves) || !cut[2] ? null : cut[1] + FormatMarks.nearly(cut[2], format) + cut[3];
      var near = words && Core.joinMarkdownSegments(Core.joinMarkdownSegments(parts[0], words), parts[2]);
      var md = FormatMarks.toggled(FormatMarks.tailApart(leaves, editable.getAttribute('data-quote-tail')), format, near);
      return md === null ? null : quoted(editable, md);
    }

    /**
     * The paragraph's Markdown before the range, in it and after it, the range as it was cut (never inside a
     * piece), `from` and `to` its place in the letters that show, `toggle` for a format on it, and `format` for
     * an address that keeps the link, struck words or new thought it is in (partFormat).
     * The three joined again are what reading it whole gives, words a browser parted included.
     * `apart` is for parts that go to different places (src/drop-ui.js): the spaces at their edges stand outside
     * their bold and italic, which would else not be read as such beside other words. `open` cuts ghosted words
     * where the range is, each part of them ghosted still.
     */
    function splitEditableSelectionMarkdown(editable, range, apart, open) {
      var whole = roundPieces(range, editable, open);
      if (!holdsParting(editable)) return cutAt(editable, whole, apart);
      var from = [whole.startContainer, whole.startOffset];
      var to = [whole.endContainer, whole.endOffset];
      var spaces = partWords(editable);
      var parts = cutAt(editable, rangeOf(pastSpaces(from, spaces), pastSpaces(to, spaces)), apart);
      spaces.forEach(function (space) { space.remove(); });
      parts.range = rangeOf(from, to);
      return parts;
    }

    function cutAt(editable, normRange, apart) {
      var beforeRange = document.createRange();
      beforeRange.setStart(editable, 0);
      beforeRange.setEnd(normRange.startContainer, normRange.startOffset);

      var afterRange = document.createRange();
      afterRange.setStart(normRange.endContainer, normRange.endOffset);
      afterRange.setEnd(editable, editable.childNodes.length);

      var parts = [beforeRange.cloneContents(), copyInStyle(normRange, editable), afterRange.cloneContents()].map(function (nodes) {
        return serializeDomNodes(nodes, apart);
      });
      var leaves = leavesOf(editable, roundPieces(normRange, editable));
      return {
        beforeMd: app.hiddenQuoteMark(editable) + parts[0],
        selectedMd: parts[1],
        afterMd: app.withQuoteClosing(editable, parts[2]),
        range: normRange,
        from: measureVisibleOffsetAtBoundary(editable, normRange.startContainer, normRange.startOffset),
        to: measureVisibleOffsetAtBoundary(editable, normRange.endContainer, normRange.endOffset),
        /** The three as { beforeMd, selectedMd, afterMd }, each reading as the page shows it now, for what goes between other marks. */
        asShown: function () {
          var cut = FormatMarks.cutAsShown(leaves, parts);
          return { beforeMd: app.hiddenQuoteMark(editable) + cut[0], selectedMd: cut[1], afterMd: app.withQuoteClosing(editable, cut[2]) };
        },
        /** What stays on the page once the chosen words go, still reading as it did. */
        left: function () {
          var joined = Core.closeGap(parts[0], parts[2]);
          var left = FormatMarks.leftAsShown(leaves, joined);
          if (left === joined) return Core.closeGap(app.hiddenQuoteMark(editable) + parts[0], app.withQuoteClosing(editable, parts[2]));
          return app.hiddenQuoteMark(editable) + app.withQuoteClosing(editable, left);
        },
        toggle: function (format) { return toggledPart(editable, leaves, parts, format); },
        format: partFormat(editable, leaves)
      };
    }

    /** Select from one count of the letters that show to another; a caret when the second isn't after the first. */
    function selectPlainOffsetRangeInEditable(editable, startChars, endChars) {
      if (!editable) return;
      try {
        editable.focus();
        var startPos = resolveVisibleOffsetBoundary(editable, startChars);
        var endPos = endChars <= startChars ? startPos : resolveVisibleOffsetBoundary(editable, endChars);
        var r = document.createRange();
        r.setStart(startPos.node, startPos.offset);
        r.setEnd(endPos.node, endPos.offset);
        var sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(r);
        }
      } catch (_) {
        // ignore in headless DOM
      }
      updateSelectionToolbar();
    }

    return {
      findAtomicTokenInEditable: findAtomicTokenInEditable,
      insertHardBreak: insertHardBreak,
      isGhostEdited: isEdited,
      measureVisibleOffsetAtBoundary: measureVisibleOffsetAtBoundary,
      readGhost: readGhost,
      selectPlainOffsetRangeInEditable: selectPlainOffsetRangeInEditable,
      serializeDomNodes: serializeDomNodes,
      serializeEditableDom: serializeEditableDom,
      spacedCopy: spacedCopy,
      splitEditableSelectionMarkdown: splitEditableSelectionMarkdown
    };
  }

  root.WriteOnInlineReadUi = { install: install };
})(globalThis);
