/*
 * Write_On Publishing, Smart Typography & Offline KaTeX Adapter
 * - Typographic punctuation formatting (curly quotes, em/en dashes, ellipsis, symbols)
 * - Offline KaTeX LaTeX -> MathML renderer
 * - A run's HTML, for the screen, the HTML export and a drafti.ng page
 * - The draft as plain text for LinkedIn (and for "Copy the text" on a finished draft); nothing is
 *   posted from here or anywhere else in the app (the cut, docs/CUT.md)
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore || require('./core.js');
  var InlineRuns = root.WriteOnInlineRuns || require('./inline-runs.js');
  var Links = root.WriteOnLinks || require('./links.js');
  var Shown = root.WriteOnShownImages || require('./shown-images.js');
  var Formats = root.WriteOnFormats || require('./md-formats.js');
  var Tables = root.WriteOnTables || require('./tables.js');

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* --------------------------------------------------------------------------
   * Smart Typography (Curly Quotes, Dashes, Ellipsis & Editorial Symbols)
   * ------------------------------------------------------------------------*/

  function findInlineMathSpanEnd(str, startIdx) {
    // Assumes str[startIdx] === '$' and NOT '$$'
    var next = str[startIdx + 1];
    if (!next || /\s/.test(next)) return -1;
    for (var j = startIdx + 1; j < str.length; j += 1) {
      var ch = str[j];
      if (ch === '\n') return -1;
      if (ch === '\\') {
        j += 1;
        continue;
      }
      if (ch === '$') {
        if (str[j + 1] === '$') return -1;
        var prev = str[j - 1];
        if (!prev || /\s/.test(prev) || prev === '\\') return -1;
        var after = str[j + 1];
        if (after && /\d/.test(after)) return -1;
        return j + 1;
      }
    }
    return -1;
  }

  function splitProtectedTypographySegments(input) {
    var str = String(input == null ? '' : input);
    var segs = [];
    var buf = '';
    var i = 0;

    function flushProse() {
      if (buf) {
        segs.push({ protected: false, text: buf });
        buf = '';
      }
    }

    while (i < str.length) {
      // 1. HTML comments <!-- ... -->
      if (str.slice(i, i + 4) === '<!--') {
        var cEnd = str.indexOf('-->', i + 4);
        if (cEnd !== -1) {
          flushProse();
          segs.push({ protected: true, text: str.slice(i, cEnd + 3) });
          i = cEnd + 3;
          continue;
        }
      }

      // 2. Inline code `...`
      if (str[i] === '`') {
        var tickEnd = str.indexOf('`', i + 1);
        if (tickEnd !== -1 && str.slice(i + 1, tickEnd).indexOf('\n') === -1) {
          flushProse();
          segs.push({ protected: true, text: str.slice(i, tickEnd + 1) });
          i = tickEnd + 1;
          continue;
        }
      }

      // 3. Display math $$...$$
      if (str[i] === '$' && str[i + 1] === '$' && str[i - 1] !== '\\') {
        var dmEnd = str.indexOf('$$', i + 2);
        if (dmEnd !== -1 && dmEnd > i + 2) {
          flushProse();
          segs.push({ protected: true, text: str.slice(i, dmEnd + 2) });
          i = dmEnd + 2;
          continue;
        }
      }

      // 4. Inline Pandoc math $...$
      if (str[i] === '$' && str[i + 1] !== '$' && str[i - 1] !== '\\') {
        var imEnd = findInlineMathSpanEnd(str, i);
        if (imEnd !== -1) {
          flushProse();
          segs.push({ protected: true, text: str.slice(i, imEnd) });
          i = imEnd;
          continue;
        }
      }

      // 5. Markdown images ![alt](url) or links [label](url)
      if ((str[i] === '!' && str[i + 1] === '[') || str[i] === '[') {
        var mdMatch = str.slice(i).match(/^!?\[[^\]\n]*\]\([^)\n]+\)/);
        if (mdMatch) {
          flushProse();
          segs.push({ protected: true, text: mdMatch[0] });
          i += mdMatch[0].length;
          continue;
        }
      }

      // 6. Bare URLs http://, https://, wo-img://
      if (/^(?:https?:\/\/|wo-img:\/\/)/i.test(str.slice(i))) {
        var urlMatch = str.slice(i).match(/^(?:https?:\/\/|wo-img:\/\/)\S+/i);
        if (urlMatch) {
          flushProse();
          segs.push({ protected: true, text: urlMatch[0] });
          i += urlMatch[0].length;
          continue;
        }
      }

      // 7. Write_On inline markup boundaries: {~~, ~~}, {#chord:, {, }, ||, || >
      if (str.slice(i, i + 3) === '{~~' || str.slice(i, i + 3) === '~~}') {
        flushProse();
        segs.push({ protected: true, text: str.slice(i, i + 3) });
        i += 3;
        continue;
      }
      if (str[i] === '{') {
        var chMatch = str.slice(i).match(/^\{#[A-Za-z0-9_-]+:/);
        flushProse();
        if (chMatch) {
          segs.push({ protected: true, text: chMatch[0] });
          i += chMatch[0].length;
        } else {
          segs.push({ protected: true, text: '{' });
          i += 1;
        }
        continue;
      }
      if (str[i] === '}') {
        flushProse();
        segs.push({ protected: true, text: '}' });
        i += 1;
        continue;
      }
      if (str.slice(i, i + 2) === '||') {
        var pipeMatch = str.slice(i).match(/^\|\|\s*>?\s*/);
        flushProse();
        segs.push({ protected: true, text: pipeMatch ? pipeMatch[0] : '||' });
        i += pipeMatch ? pipeMatch[0].length : 2;
        continue;
      }

      buf += str[i];
      i += 1;
    }

    flushProse();
    return segs;
  }

  function isOpeningBoundaryChar(ch) {
    if (!ch) return true;
    return /[\s([{\u2014\u2013\u201c\u2018/>]/.test(ch);
  }

  function convertProseTypographySegment(prose, prevGlobalChar) {
    var s = String(prose || '')
      .replace(/---/g, '\u2014')
      .replace(/\u2013-/g, '\u2014')
      .replace(/--/g, '\u2013')
      .replace(/\.\.\./g, '\u2026')
      .replace(/\((c)\)/gi, '\u00a9')
      .replace(/\((r)\)/gi, '\u00ae')
      .replace(/\(tm\)/gi, '\u2122')
      .replace(/(\s)->(\s)/g, '$1\u2192$2')
      .replace(/(\s)<-(\s)/g, '$1\u2190$2')
      .replace(/(^|\s)\+-(\d|\s)/g, '$1\u00b1$2');

    var out = '';
    var letterRe = /[A-Za-z\u00C0-\u024F]/;
    for (var i = 0; i < s.length; i += 1) {
      var ch = s[i];
      var prev = i === 0 ? prevGlobalChar : s[i - 1];
      var next = s[i + 1] || '';

      if (ch === '"') {
        if (isOpeningBoundaryChar(prev) && (!next || /\S/.test(next))) {
          out += '\u201c';
        } else {
          out += '\u201d';
        }
        continue;
      }

      if (ch === "'") {
        // 1. Mid-word contraction / possessive (don't, writer's)
        if (prev && letterRe.test(prev) && next && letterRe.test(next)) {
          out += '\u2019';
          continue;
        }
        // 2. Leading decade/word elision ('90s, 'tis, 'twas, 'em, 'cause, 'neath, 'round, 'til)
        if (isOpeningBoundaryChar(prev)) {
          var tail = s.slice(i + 1);
          if (/^(?:\d{2}s\b|(?:tis|twas|cause|em|neath|round|til)\b)/i.test(tail)) {
            out += '\u2019';
          } else {
            out += '\u2018';
          }
          continue;
        }
        out += '\u2019';
        continue;
      }

      out += ch;
    }

    return out;
  }

  function applySmartTypography(input) {
    if (input == null) return '';
    var str = String(input);
    if (!str) return '';
    var segs = splitProtectedTypographySegments(str);
    var out = '';
    for (var i = 0; i < segs.length; i += 1) {
      var seg = segs[i];
      if (seg.protected) {
        out += seg.text;
      } else {
        var prevChar = out.length > 0 ? out[out.length - 1] : '';
        out += convertProseTypographySegment(seg.text, prevChar);
      }
    }
    return out;
  }

  /* --------------------------------------------------------------------------
   * Offline KaTeX Renderer (MathML output — works offline without CDN fonts)
   * ------------------------------------------------------------------------*/

  function getKatexInstance() {
    if (root && root.katex && typeof root.katex.renderToString === 'function') return root.katex;
    if (typeof globalThis !== 'undefined' && globalThis.katex && typeof globalThis.katex.renderToString === 'function') {
      return globalThis.katex;
    }
    if (typeof require === 'function') {
      try {
        var loaded = require('katex');
        if (loaded && typeof loaded.renderToString === 'function') return loaded;
      } catch (_) {
        // fallback below
      }
    }
    return null;
  }

  function renderLatex(tex, displayMode) {
    var cleanTex = String(tex == null ? '' : tex).trim();
    if (!cleanTex) return '';
    var katexLib = getKatexInstance();
    if (katexLib) {
      try {
        return katexLib.renderToString(cleanTex, {
          displayMode: Boolean(displayMode),
          throwOnError: false,
          output: 'mathml',
          strict: false
        });
      } catch (_) {
        // fall through to escaped fallback
      }
    }
    return '<code class="wo-math-fallback">' + escapeHtml(cleanTex) + '</code>';
  }

  /** A link run as an anchor to its address when that is safe, else its words alone. */
  function htmlLink(r, opts) {
    var words = renderHtmlRuns(r.text, opts).html;
    var href = Links.safeHref(r.href);
    return href ? '<a href="' + escapeHtml(href) + '">' + words + '</a>' : words;
  }

  /** A link in a LinkedIn post, which takes no markup: its words then its address, or the address alone. */
  function linkedinLinkText(words, href) {
    var safe = Links.safeHref(href);
    if (!safe || words === safe) return safe || words;
    return words + ' (' + safe + ')';
  }

  /** A run's HTML in its style: code, bold, italic or both. */
  function htmlStyled(r, content) {
    if (r.code) return '<code>' + content + '</code>';
    if (r.bold && r.italic) return '<strong><em>' + content + '</em></strong>';
    if (r.bold) return '<strong>' + content + '</strong>';
    if (r.italic) return '<em>' + content + '</em>';
    return content;
  }

  function imageTag(src, alt) {
    return '<img src="' + escapeHtml(src) + '" alt="' + alt + '" loading="lazy" />';
  }

  /** A picture on the app's own screen: drawn when the draft holds it, else where it is and its caption in words (docs/adr/0084). */
  function imageOnScreen(src, alt) {
    var shown = Shown.of(src);
    if (shown.uri) return imageTag(shown.uri, alt);
    return '<span class="wo-inline-image-missing">' + escapeHtml(shown.words) + (alt ? ' (' + alt + ')' : '') + '</span>';
  }

  /** The same HTML for the app's own screen, which draws only the pictures the draft holds; an export's keeps every address. */
  function renderScreenRuns(text, opts) {
    return renderHtmlRuns(text, Object.assign({}, opts, { onScreen: true }));
  }

  /** A note to develop or a term in a table's cell on the app's own screen, as a paragraph draws them (ADR 0097). */
  function markOnScreen(r, o) {
    var words = r.develop ? '<span class="wo-develop">' + escapeHtml(r.develop) + '</span>' :
      '<span class="wo-term"><span class="wo-term-mark">' + escapeHtml(r.term.open) + '</span>' + renderHtmlRuns(r.text, o).html + '<span class="wo-term-mark">]</span></span>';
    return r.strike ? '<s>' + htmlStyled(r, words) + '</s>' : htmlStyled(r, words);
  }

  function renderHtmlRuns(text, opts) {
    var o = opts || {};
    var imageUrlMap = o.imageUrlMap || {};
    var parseRuns = o.parseInlineRuns;
    var runs = parseRuns ? parseRuns(text) : [{ text: String(text || '') }];
    if (o.onScreen) runs = InlineRuns.whole(runs);
    var containsMath = false;

    var html = runs
      .map(function (r) {
        if (r.image) {
          var resolvedSrc = imageUrlMap[r.src] || r.src || '';
          var altEsc = escapeHtml(r.alt || '');
          return o.onScreen ? imageOnScreen(resolvedSrc, altEsc) : imageTag(resolvedSrc, altEsc);
        }
        if (r.math) {
          containsMath = true;
          return renderLatex(r.text, Boolean(r.display));
        }
        if (r.hardBreak) return '<br />';
        if (o.onScreen && (r.develop || r.term)) return markOnScreen(r, o);
        var content = r.link ? htmlLink(r, o) : escapeHtml(r.text);
        var words = htmlStyled(r, content);
        if (r.script) words = '<' + r.script + '>' + words + '</' + r.script + '>';
        return r.strike ? '<s>' + words + '</s>' : words;
      })
      .join('');

    return { html: html, containsMath: containsMath };
  }

  /** A line's runs for a post, which takes no markup: raised and lowered digits and signs as characters (ADR 0096). */
  function linkedinRuns(md) {
    return InlineRuns.asCharacters(Core.parseInlineRuns(md));
  }

  /** A table in a LinkedIn post, which has none (ADR 0053): a row a line, its cells parted by a bar. */
  function linkedinTable(b) {
    return Tables.text(Tables.parse(b.text), function (cell) {
      return linkedinRuns(cell).map(function (r) {
        if (r.image) return '';
        return r.link ? linkedinLinkText(InlineRuns.plainCharacters(r.text), r.href) : r.text || '';
      }).join('').trim();
    });
  }

  /** The blocks a LinkedIn post takes whole, not as a line of words: (block) → text. */
  var LINKEDIN_WHOLE = {
    hr: function () { return '---'; },
    code: function (b) { return b.text; },
    table: linkedinTable
  };

  function stripLinkedinMentionsForClipboard(text) {
    return String(text == null ? '' : text).replace(
      /@\[([^\]]+)\]\(urn:li:(?:person|organization):[A-Za-z0-9_-]+\)/g,
      '@$1'
    );
  }

  /** A block's line in a LinkedIn post: a list item bulleted or numbered, three spaces a level in; a quote in quotation marks. */
  function linkedinLine(b, cleanText, number) {
    if (Formats.isItem(b)) {
      var marker = b.type === 'ol' ? number + '. ' : '\u2022 ';
      return { text: new Array(Formats.levelOf(b) + 1).join('   ') + marker + cleanText, item: true };
    }
    if (b.type === 'quote') return { text: '\u201c' + cleanText.replace(/^["\u201c]|["\u201d]$/g, '') + '\u201d' };
    return { text: cleanText };
  }

  function formatDraftForLinkedin(doc) {
    var cleanBlocks = Core.resolveCleanBlocks(doc, { citations: 'text' });
    var firstImageRef = '';
    var lines = [];

    var nums = Formats.numbers(cleanBlocks);
    for (var i = 0; i < cleanBlocks.length; i += 1) {
      var b = cleanBlocks[i];
      if (Object.prototype.hasOwnProperty.call(LINKEDIN_WHOLE, b.type)) {
        lines.push({ text: LINKEDIN_WHOLE[b.type](b) });
        continue;
      }
      var runs = linkedinRuns(b.text);
      var textParts = [];
      runs.forEach(function (r) {
        if (r.image) {
          if (!firstImageRef && r.src) firstImageRef = r.src;
          textParts.push(''); // left out: the gap it leaves is closed
          return;
        }
        if (r.math) {
          textParts.push(r.text.trim());
          return;
        }
        textParts.push(r.link ? linkedinLinkText(InlineRuns.plainCharacters(r.text), r.href) : r.text || '');
      });
      var cleanText = Core.joinPieces(textParts, function (a, b) { return a + b; }).trim();
      if (!cleanText) continue;

      lines.push(linkedinLine(b, cleanText, nums[i]));
    }

    // Group adjacent list lines tightly, double-newline between paragraphs
    var formatted = '';
    for (var j = 0; j < lines.length; j += 1) {
      var cur = lines[j];
      if (j === 0) {
        formatted = cur.text;
      } else {
        formatted += (lines[j - 1].item && cur.item ? '\n' : '\n\n') + cur.text;
      }
    }

    return {
      text: formatted,
      firstImageRef: firstImageRef
    };
  }

  var WriteOnPublish = {
    applySmartTypography: applySmartTypography,
    renderLatex: renderLatex,
    renderHtmlRuns: renderHtmlRuns,
    renderScreenRuns: renderScreenRuns,
    stripLinkedinMentionsForClipboard: stripLinkedinMentionsForClipboard,
    formatDraftForLinkedin: formatDraftForLinkedin
  };

  root.WriteOnPublish = WriteOnPublish;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnPublish;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
