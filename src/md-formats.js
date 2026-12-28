/*
 * Write_On Markdown formats (slice M2, issue #21)
 * The rules for the formats M2 adds to the working .md, pure and shared by the parser, the page
 * and every export: fenced code blocks, lists nested up to three levels (Tab and Shift+Tab), a
 * numbered list's own start number, and strikethrough. A block may carry `indent` (1 or 2, absent
 * at the top level), `start` (on the first item of a numbered list, absent when it is 1) and
 * `lang` (a code block's language). Nothing here touches the page.
 */
(function (root) {
  'use strict';

  var MAX_LEVEL = 2;
  var INDENT = '    ';
  var BULLET = /^([ \t]*)[-*+][ \t]+(.*)$/;
  var NUMBERED = /^([ \t]*)(\d{1,9})[.)][ \t]+(.*)$/;
  var FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`]*)[^`]*$/;
  var FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;

  /* Lists --------------------------------------------------------------------------------- */

  function isItem(b) {
    return Boolean(b) && (b.type === 'ul' || b.type === 'ol');
  }

  /** A block's list level: 0, 1 or 2. */
  function levelOf(b) {
    var n = Number(b && b.indent) || 0;
    return Math.max(0, Math.min(MAX_LEVEL, Math.floor(n)));
  }

  function setLevel(b, level) {
    if (level > 0) b.indent = level;
    else delete b.indent;
  }

  /** How far a line is indented, a tab counting four. */
  function leadOf(spaces) {
    return spaces.replace(/\t/g, INDENT).length;
  }

  /** A list line read: { lead, type, number, text }, or null when it is no list item. */
  /** Inline code as Markdown: fenced by the fewest backticks no run inside it has, a space inside where it starts or ends with one (slice M3). */
  function codeSpan(text) {
    var str = String(text == null ? '' : text);
    var runs = str.match(/`+/g) || [];
    var n = 1;
    while (runs.indexOf('`'.repeat(n)) !== -1) n += 1;
    var fence = '`'.repeat(n);
    var pad = /^`|`$/.test(str) ? ' ' : '';
    return fence + pad + str + pad + fence;
  }

  /** Text as Markdown that shows it as it is: a backslash before each ASCII punctuation mark (slice M3). */
  function escapeMarks(text) {
    return String(text == null ? '' : text).replace(/[!-/:-@[-`{-~]/g, '\\$&');
  }

  function listItem(line) {
    var str = String(line == null ? '' : line);
    var m = NUMBERED.exec(str);
    if (m) return { lead: leadOf(m[1]), type: 'ol', number: parseInt(m[2], 10), text: m[3] };
    m = BULLET.exec(str);
    if (m) return { lead: leadOf(m[1]), type: 'ul', number: 0, text: m[2] };
    return null;
  }

  /**
   * An item's level from its indent, given the indents of the items open above it (`stack`,
   * kept between calls): two spaces or more past its parent's nest it, so two- and four-space
   * nesting read alike. Three levels at most.
   */
  function levelFor(stack, lead) {
    while (stack.length && stack[stack.length - 1] > lead - 2) stack.pop();
    var level = Math.min(stack.length, MAX_LEVEL);
    stack.length = level;
    stack.push(lead);
    return level;
  }

  function startOf(b) {
    return typeof b.start === 'number' && b.start >= 0 ? b.start : 1;
  }

  /** The counter an item takes up: the open one at its level if it is of the same kind, else a new one. */
  function counterFor(counters, b, level) {
    counters.length = Math.min(counters.length, level + 1);
    var cur = counters[level];
    if (cur && cur.type === b.type) return { cur: cur, first: false };
    return { cur: { type: b.type, n: b.type === 'ol' ? startOf(b) - 1 : 0 }, first: true };
  }

  /**
   * Each block's number: null for any block that isn't a numbered item, else { n, first }, first
   * when it begins its list. Lists count per level from their first item's start; anything that
   * isn't a list item, or a change between wide and not, ends them. A skipped block (`skip`, such
   * as a ghosted one) shows the number it would have and neither counts nor ends a list.
   */
  function numbering(blocks, skip) {
    var counters = [];
    var wide = null;
    return blocks.map(function (b) {
      if (!isItem(b) || Boolean(b.fullwidth) !== wide) {
        counters = [];
        wide = isItem(b) ? Boolean(b.fullwidth) : null;
      }
      if (!isItem(b)) return null;
      var level = levelOf(b);
      var at = counterFor(counters, b, level);
      if (!(skip && skip(b))) {
        at.cur.n += 1;
        counters[level] = at.cur;
        return b.type === 'ol' ? { n: at.cur.n, first: at.first } : null;
      }
      return b.type === 'ol' ? { n: at.cur.n + 1, first: at.first } : null;
    });
  }

  /** Each block's number, or null when it isn't a numbered item. */
  function numbers(blocks, skip) {
    return numbering(blocks, skip).map(function (x) { return x ? x.n : null; });
  }

  /** Keep `start` only on a numbered item that begins its list, and only when it isn't 1. */
  function settleStarts(blocks) {
    var marks = numbering(blocks);
    blocks.forEach(function (b, i) {
      if (!marks[i] || !marks[i].first || startOf(b) === 1) delete b.start;
    });
    return blocks;
  }

  /**
   * Tab (+1) or Shift+Tab (-1) on the item at i: a level deeper, but never more than one under
   * the item before it, nor past three levels; or a level back. True when it moved.
   */
  function indent(blocks, i, delta) {
    var b = blocks[i];
    if (!isItem(b)) return false;
    var level = levelOf(b);
    var next = level + (delta > 0 ? 1 : -1);
    if (next < 0 || next > MAX_LEVEL) return false;
    if (delta > 0 && !(isItem(blocks[i - 1]) && levelOf(blocks[i - 1]) >= level)) return false;
    setLevel(b, next);
    return true;
  }

  /** The leading spaces a list item at this level is written with: four a level. */
  function indentText(level) {
    return new Array(Math.max(0, level) + 1).join(INDENT);
  }

  function sameRun(a, b) {
    return isItem(b) && Boolean(a.fullwidth) === Boolean(b.fullwidth);
  }

  /** Read one list at `level` from items[i]: { lists, next }, deeper items nested in the item above them. */
  function buildLists(items, i, level, end) {
    var lists = [];
    var levels = items.map(levelOf);
    while (i < end && levels[i] >= level) {
      var b = items[i];
      var last = lists[lists.length - 1];
      if (!last || last.type !== b.type) {
        last = { type: b.type, start: startOf(b), items: [] };
        lists.push(last);
      }
      var entry = { block: b, lists: [] };
      last.items.push(entry);
      i += 1;
      if (i < end && levels[i] > level) {
        var sub = buildLists(items, i, level + 1, end);
        entry.lists = sub.lists;
        i = sub.next;
      }
    }
    return { lists: lists, next: i };
  }

  /** Lists as markup; `path` is the kinds of the lists around them, outermost first. */
  function renderLists(lists, level, fmt, path) {
    return lists.map(function (list) {
      var inner = list.items.map(function (entry) {
        return fmt.item(entry.block, renderLists(entry.lists, level + 1, fmt, path.concat(list.type)), level);
      }).join(fmt.joiner || '');
      return fmt.list(list.type, list.start, level, inner, path);
    }).join(fmt.joiner || '');
  }

  /** The end (exclusive) of the run of list items that starts at i. */
  function runEnd(blocks, i) {
    var j = i;
    while (j < blocks.length && sameRun(blocks[i], blocks[j])) j += 1;
    return j;
  }

  /** Clamp each item to at most one level under the item before it, so every nested item has a parent. */
  function clampLevels(items) {
    var prev = -1;
    return items.map(function (b) {
      var level = Math.min(levelOf(b), prev + 1);
      prev = level;
      return level === levelOf(b) ? b : Object.assign({}, b, { indent: level });
    });
  }

  /**
   * The run of list items from blocks[i] rendered as nested lists: fmt.list(type, start, level,
   * inner, path) and fmt.item(block, children, level) give the markup, joined by fmt.joiner
   * (none by default). { text, next }.
   */
  function renderList(blocks, i, fmt) {
    var end = runEnd(blocks, i);
    var items = clampLevels(blocks.slice(i, end));
    return { text: renderLists(buildLists(items, 0, 0, items.length).lists, 0, fmt, []), next: end };
  }

  function escapeHtml(text) {
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /**
   * The run of list items from blocks[i] as nested HTML lists, an <ol> with its start: { text,
   * next }. `inline` renders an item's words; `nl` ('\n' or none) goes between tags.
   */
  function htmlList(blocks, i, inline, nl) {
    var sep = nl || '';
    return renderList(blocks, i, {
      joiner: sep,
      list: function (type, start, level, inner) {
        return '<' + type + (type === 'ol' && start !== 1 ? ' start="' + start + '"' : '') + '>' + sep + inner + sep + '</' + type + '>';
      },
      item: function (b, children) {
        return '<li>' + inline(b.text) + (children ? sep + children : '') + '</li>';
      }
    });
  }

  /* Code blocks ---------------------------------------------------------------------------- */

  /** A code fence's opening line: { mark, lang }, or null. A backtick fence's language has no backtick. */
  function fenceOpen(line) {
    var m = FENCE_OPEN.exec(String(line == null ? '' : line));
    return m ? { mark: m[1], lang: m[2] } : null;
  }

  /** Whether the line closes the fence `open` ({ mark }): the same character, at least as many. */
  function closes(open, line) {
    var m = FENCE_CLOSE.exec(line);
    return Boolean(m) && m[1][0] === open.mark[0] && m[1].length >= open.mark.length;
  }

  /** The code block whose fence opens at lines[i]: { lang, text, next }; with no closing fence it runs to the end. */
  function collectFence(lines, i) {
    var open = fenceOpen(lines[i]);
    var pad = /^ */.exec(lines[i])[0].length;
    var body = [];
    var j = i + 1;
    while (j < lines.length && !closes(open, lines[j])) {
      body.push(lines[j].replace(new RegExp('^ {0,' + pad + '}'), ''));
      j += 1;
    }
    return { lang: open.lang, text: body.join('\n'), next: Math.min(j + 1, lines.length) };
  }

  /** Code in the .md: fenced with backticks, a longer fence than any the code holds. */
  function fence(text, lang) {
    var code = String(text == null ? '' : text);
    var longest = (code.match(/`{3,}/g) || []).reduce(function (n, run) { return Math.max(n, run.length); }, 2);
    var mark = new Array(longest + 2).join('`');
    return mark + (lang || '') + '\n' + code + '\n' + mark;
  }

  /** A code block in HTML, its language as a class for a highlighter to read. */
  function htmlCode(b) {
    var cls = b.lang ? ' class="language-' + escapeHtml(b.lang) + '"' : '';
    return '<pre><code' + cls + '>' + escapeHtml(b.text) + '</code></pre>';
  }

  /** A paragraph that is only "```" and a language, as typed before Enter: { lang }, or null. */
  function codeTrigger(text) {
    var m = /^```[ \t]*([\w+#.-]*)[ \t]*$/.exec(String(text == null ? '' : text));
    return m ? { lang: m[1] } : null;
  }

  /** What a paragraph's first letters make of it as they are typed, and the type they make: a heading's (null) is by how many there are. */
  var PREFIXES = [
    { at: /^(#{1,6})\s/, type: null },
    { at: /^>\s/, type: 'quote' },
    { at: /^[-*]\s/, type: 'ul' },
    { at: /^(\d{1,9})\.\s/, type: 'ol' }
  ];

  /** The kind of block a paragraph that begins so becomes: { type, rest, start }, `rest` its words without the marks, `start` a numbered item's number; or null. */
  function typedPrefix(text) {
    if (/^---\s*$/.test(text)) return { type: 'hr', rest: '---' };
    var prefix = PREFIXES.find(function (one) { return one.at.test(text); });
    if (!prefix) return null;
    var m = prefix.at.exec(text);
    var out = { type: prefix.type || 'h' + m[1].length, rest: text.slice(m[0].length) };
    if (out.type === 'ol') out.start = Number(m[1]);
    return out;
  }

  /**
   * A block made another kind: code's lines join into one when it stops being code; a list item
   * keeps its level, a numbered one its start, and anything else loses both. A table stays a table
   * (ADR 0053): its rows are no one line of text.
   */
  function retype(b, type) {
    if (b.type === 'table') return b;
    if (b.type === 'code' && type !== 'code') {
      b.variants = b.variants.map(function (v) { return String(v).split('\n').join(' ').replace(/\s+/g, ' ').trim(); });
    }
    if (type !== 'code') delete b.lang;
    if (type !== 'ul' && type !== 'ol') delete b.indent;
    if (type !== 'ol') delete b.start;
    b.type = type;
    return b;
  }

  /* Strikethrough -------------------------------------------------------------------------- */

  /** The selected Markdown struck through, or, when every word in it already is (bold or not), not. */
  function toggleStrike(md) {
    var str = String(md == null ? '' : md);
    var unstruck = str.replace(/~~[^~]+~~/g, '');
    if (str.indexOf('~~') !== -1 && !/[^\s*_]/.test(unstruck)) return str.replace(/~~/g, '');
    return '~~' + str.replace(/~~/g, '') + '~~';
  }

  /* A quote's opening mark (slice U20) ---------------------------------------------------- */

  var QUOTE_OPENING = /^\s*[\u201C"\u2018'\u00AB\u201E]\s*(?=\S)/;

  /**
   * A quote's text split into the opening mark it starts with (with the spaces round it) and the
   * words after it. The page draws its own mark, so it shows `rest` and keeps `mark` in the text.
   * A mark with no words after it, or one inside formatting or a take, is not set apart.
   */
  function quoteOpening(text) {
    var str = String(text == null ? '' : text);
    var m = QUOTE_OPENING.exec(str);
    return m ? { mark: m[0], rest: str.slice(m[0].length) } : { mark: '', rest: str };
  }

  /* A quote's closing mark (slice U22) ---------------------------------------------------- */

  var QUOTE_CLOSING = /([ \u00A0\u202F]?\u00BB|[\u201D"\u2019'])([.,;:!?\s]*)$/;
  var QUOTE_PAIRS = { '\u201D': '\u201C', '\u2019': '\u2018', '\u00BB': '\u00AB' };

  function count(str, ch) {
    return str.split(ch).length - 1;
  }

  /** Whether `mark`, after `before`, closes a quotation that opens inside `before`. */
  function closesInner(before, mark) {
    var ch = mark.trim();
    if (ch === '"') return count(before, '"') % 2 === 1;
    var opener = QUOTE_PAIRS[ch];
    return Boolean(opener) && count(before, opener) > count(before, ch);
  }

  /**
   * A quote's text split into its words, the closing mark it ends with (a guillemet with the space before it)
   * and the punctuation and spaces after that mark. The page draws its own closing mark, so it shows
   * `rest` then `tail` and keeps `mark` in the text. A mark with no words before it, one inside
   * formatting, a take or after a backslash, or one closing a quotation inside the quote, is not set apart.
   */
  function quoteClosing(text) {
    var str = String(text == null ? '' : text);
    var m = QUOTE_CLOSING.exec(str);
    var rest = m ? str.slice(0, m.index) : '';
    if (!m || !/\S/.test(rest) || /\\$/.test(rest) || closesInner(rest, m[1])) return { rest: str, mark: '', tail: '' };
    return { rest: rest, mark: m[1], tail: m[2] };
  }

  /** A quote's text as the page shows it: the typed marks it keeps apart, and the words between them. */
  function quoteMarks(text) {
    var opening = quoteOpening(text);
    var closing = quoteClosing(opening.rest);
    return { open: opening.mark, words: closing.rest, close: closing.mark, tail: closing.tail };
  }

  /** The elements HTML from elsewhere puts its lines and cells in, less the plain br. None of them is ever drawn in a paragraph. */
  var LINE_TAGS = ['address', 'article', 'aside', 'blockquote', 'caption', 'dd', 'div', 'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'footer', 'form',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul'];
  var IS_LINE_TAG = LINE_TAGS.reduce(function (set, tag) {
    set[tag.toUpperCase()] = true;
    return set;
  }, {});

  /** Whether an element of this name stands on lines of its own. */
  function onOwnLine(tagName) { return IS_LINE_TAG[tagName] === true; }

  var WriteOnFormats = {
    onOwnLine: onOwnLine,
    MAX_LEVEL: MAX_LEVEL,
    isItem: isItem,
    levelOf: levelOf,
    codeSpan: codeSpan,
    escapeMarks: escapeMarks,
    listItem: listItem,
    levelFor: levelFor,
    numbering: numbering,
    numbers: numbers,
    settleStarts: settleStarts,
    indent: indent,
    indentText: indentText,
    renderList: renderList,
    htmlList: htmlList,
    htmlCode: htmlCode,
    fenceOpen: fenceOpen,
    closesFence: closes,
    collectFence: collectFence,
    fence: fence,
    codeTrigger: codeTrigger,
    typedPrefix: typedPrefix,
    retype: retype,
    toggleStrike: toggleStrike,
    quoteOpening: quoteOpening,
    quoteClosing: quoteClosing,
    quoteMarks: quoteMarks
  };

  root.WriteOnFormats = WriteOnFormats;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnFormats;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
