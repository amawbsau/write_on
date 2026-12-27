/*
 * Write_On links (slice M1, issue #21)
 * Links in the working .md are Markdown's own, [words](address). Pure: reads and writes that
 * syntax, tidies an address someone typed or pasted, and says which addresses are safe to put on
 * a page (web, mail, phone and in-page ones; never script). Nothing here touches the page.
 */
(function (root) {
  'use strict';

  var SAFE = /^(?:https?:\/\/|mailto:|tel:|#)/i;
  var SCHEME = /^[a-z][a-z0-9+.-]*:/i;
  var EMAIL = /^[^\s@/]+@[^\s@/]+\.[a-z]{2,}$/i;
  var HOST = /^(?:www\.|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})(?:[/?#:]|$)/i;
  var LABEL_ESCAPE = /([[\]\\])/g;

  /** The address with control characters taken out, as a browser would read it. */
  function bare(url) {
    return Array.from(String(url == null ? '' : url)).filter(function (ch) {
      var code = ch.charCodeAt(0);
      return code > 31 && code !== 127 && !/\s/.test(ch);
    }).join('');
  }

  /** The address itself when a page may link to it (web, mail, phone, in-page), else ''. */
  function safeHref(url) {
    var u = bare(url);
    return SAFE.test(u) ? u : '';
  }

  function escapeUrl(u) {
    return u.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
  }

  /** What someone typed or pasted as a link's address, made into one: https for a bare host, mailto for an email; '' when it isn't an address. */
  function normalizeUrl(input) {
    var u = String(input == null ? '' : input).trim();
    if (!u) return '';
    if (SAFE.test(u)) return escapeUrl(u);
    if (SCHEME.test(u) && !HOST.test(u)) return '';
    if (EMAIL.test(u)) return 'mailto:' + u;
    if (HOST.test(u) && !/\s/.test(u)) return 'https://' + escapeUrl(u);
    return '';
  }

  /** True when the text, trimmed, is one web address and nothing else. */
  function looksLikeUrl(text) {
    var t = String(text == null ? '' : text).trim();
    if (!t || /\s/.test(t)) return false;
    return /^https?:\/\//i.test(t) || /^www\./i.test(t);
  }

  /** A link in the working .md: [words](address), brackets in the words escaped. */
  function markdown(label, url) {
    var words = String(label == null ? '' : label) || url;
    return '[' + words.replace(LABEL_ESCAPE, '\\$1') + '](' + url + ')';
  }

  /** The ] that closes the [ at open (a backslash escapes the next character), or -1. */
  function closeOf(str, open) {
    for (var i = open + 1; i < str.length; i += 1) {
      var ch = str[i];
      if (ch === '\\') i += 1;
      else if (ch === '\n' || ch === '[') return -1;
      else if (ch === ']') return i;
    }
    return -1;
  }

  /** The link that starts at the [ at i, or null. */
  function linkAt(str, i) {
    var close = closeOf(str, i);
    if (close === -1 || str[close + 1] !== '(') return null;
    var m = /^\(([^()\s]+)\)/.exec(str.slice(close + 1));
    if (!m) return null;
    var label = str.slice(i + 1, close).replace(/\\([[\]\\])/g, '$1');
    return { start: i, end: close + 1 + m[0].length, label: label, href: m[1] };
  }

  /** Where code spans run, so a [ inside one isn't read as a link. */
  function skipCode(str, i) {
    var end = str.indexOf('`', i + 1);
    return end === -1 ? i : end;
  }

  /** Every link in the raw text, in order: { start, end, label, href }. Images, code and escaped brackets are not links. */
  function find(raw) {
    var str = String(raw == null ? '' : raw);
    var out = [];
    for (var i = 0; i < str.length; i += 1) {
      var ch = str[i];
      if (ch === '\\') { i += 1; continue; }
      if (ch === '`') { i = skipCode(str, i); continue; }
      if (ch !== '[' || str[i - 1] === '!') continue;
      var link = linkAt(str, i);
      if (link) {
        out.push(link);
        i = link.end - 1;
      }
    }
    return out;
  }

  /** The text cut into words and links, in order: { text } and { text, href }. */
  function split(text) {
    var str = String(text == null ? '' : text);
    var out = [];
    var at = 0;
    find(str).forEach(function (l) {
      if (l.start > at) out.push({ text: str.slice(at, l.start) });
      out.push({ text: l.label, href: l.href });
      at = l.end;
    });
    if (at < str.length) out.push({ text: str.slice(at) });
    return out;
  }

  /** The address of words that are all one link, whatever marks are round it; '' for any others. */
  function wholeHref(raw) {
    var str = String(raw == null ? '' : raw).trim();
    var links = find(str);
    var rest = links.length === 1 ? str.slice(0, links[0].start) + str.slice(links[0].end) : ' ';
    return /^[*_]*$/.test(rest) ? links[0].href : '';
  }

  /** The raw text with its nth link's [words](address) replaced by what `make` returns for it. */
  function rewrite(raw, n, make) {
    var str = String(raw == null ? '' : raw);
    var link = find(str)[n];
    if (!link) return str;
    return str.slice(0, link.start) + make(link) + str.slice(link.end);
  }

  /** The raw text with its nth link pointing somewhere else. */
  function replace(raw, n, url) {
    return rewrite(raw, n, function (l) { return markdown(l.label, url); });
  }

  /** The raw text with its nth link's words left and the link taken away. */
  function unlink(raw, n) {
    return rewrite(raw, n, function (l) { return l.label; });
  }

  /** Which of the raw text's links (an index into find) is the kth with these words and address; -1 when there is none. */
  function nth(raw, label, href, k) {
    var seen = 0;
    var list = find(raw);
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].label !== label || list[i].href !== href) continue;
      if (seen === k) return i;
      seen += 1;
    }
    return -1;
  }

  /** What a paste does: 'link' (an address over a selection), 'blocks' (several lines), 'text' or 'none'. */
  function pasteKind(text, hasSelection) {
    var t = String(text == null ? '' : text);
    if (!t) return 'none';
    if (/\r?\n/.test(t.trim())) return 'blocks';
    if (hasSelection && looksLikeUrl(t)) return 'link';
    return 'text';
  }

  var BARE_BEFORE = /(^|[\s([])((?:https?:\/\/|www\.)[^\s<>()[\]]*[^\s<>()[\].,;:!?'"\u2019\u201d])[.,;:!?'"\u2019\u201d)\]]*\s$/;

  /**
   * The bare web address just finished in text typed up to the caret (slice M2): the text ends in
   * the space typed after it, and its closing punctuation is not part of it. { start, end, href },
   * or null.
   */
  function bareBefore(text) {
    var m = BARE_BEFORE.exec(String(text == null ? '' : text));
    var href = m ? normalizeUrl(m[2]) : '';
    if (!href) return null;
    var start = m.index + m[1].length;
    return { start: start, end: start + m[2].length, href: href };
  }

  var WriteOnLinks = {
    normalizeUrl: normalizeUrl,
    safeHref: safeHref,
    looksLikeUrl: looksLikeUrl,
    markdown: markdown,
    find: find,
    split: split,
    replace: replace,
    unlink: unlink,
    nth: nth,
    wholeHref: wholeHref,
    pasteKind: pasteKind,
    bareBefore: bareBefore
  };

  root.WriteOnLinks = WriteOnLinks;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnLinks;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
