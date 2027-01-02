/*
 * Write_On's paragraph as the page draws it (ADR 0037; stream #188, app-split step 6 part 26): a
 * block's editable, a quote's marks, code, the runs of words with their links, equations and pictures,
 * takes, ghosted words and notes, and the marks the checks, a trim and read aloud lay over them.
 * Drawing stores nothing. What it draws is pinned by tests/inline-render-stored.e2e.test.js.
 * A UI part: app.js builds the app context and calls install(app) once, before init and before every
 * part that is handed one of these. What app.js installs later is asked through `app` when it draws.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var FlowMarks = root.WriteOnFlowMarks;
  var InlineRuns = root.WriteOnInlineRuns;
  var Links = root.WriteOnLinks;
  var Notes = root.WriteOnNotes;
  var Shown = root.WriteOnShownImages;
  var Formats = root.WriteOnFormats;
  var LabView = root.WriteOnLabView;
  var Guides = root.WriteOnGuides;
  var Publish = root.WriteOnPublish;
  var Quotes = root.WriteOnQuotes;
  var DraftLists = root.WriteOnDraftLists;

  function install(app) {
    var state = app.state;
    var activeDoc = app.activeDoc;
    var findBlockIndex = app.findBlockIndex;
    var isCaretAtEnd = app.isCaretAtEnd;
    var serializeDomNodes = app.serializeDomNodes;
    var caretOffsetIn = app.caretOffsetIn;
    var placeCaretAt = app.placeCaretAt;

    function hashSeed(str) {
      var s = String(str || '');
      var h = 0;
      for (var i = 0; i < s.length; i += 1) {
        h = (h * 31 + s.charCodeAt(i)) | 0;
      }
      return Math.abs(h) % 6;
    }

    function createEditableContent(block) {
      var spellOn = state.settings.spellcheck !== false;
      var editable = document.createElement('div');
      editable.className = 'wo-editable';
      editable.setAttribute('contenteditable', 'true');
      editable.setAttribute('spellcheck', spellOn ? 'true' : 'false');
      editable.spellcheck = spellOn;
      editable.setAttribute('data-block-id', block.id);
      editable.setAttribute('role', 'textbox');
      editable.setAttribute('aria-multiline', 'true');
      var blockPosition = findBlockIndex(activeDoc(), block.id) + 1;
      var kind = blockKind(block.type);
      editable.setAttribute('aria-label', kind + ' ' + Math.max(1, blockPosition));
      app.finishUi.mark(editable);
      if (block.type === 'code') {
        makeCodeEditable(editable, block);
        return editable;
      }
      if (block.type === 'h1') editable.setAttribute('data-placeholder', blockPosition === 1 ? DraftLists.UNTITLED : 'Title…');
      else if (block.type === 'p') editable.setAttribute('data-placeholder', 'Write something…');

      renderBlockText(editable, block);
      return editable;
    }

    /**
     * A block's text on the page. A quote's typed opening and closing marks are kept on the editable
     * and not shown, as the page draws its own pair (U20, U22): the text, and so every export, keeps them.
     * Punctuation after the closing mark stays on screen, before the drawn mark.
     */
    function renderBlockText(editable, block) {
      var text = block.variants[block.activeVariant] || '';
      var parts = block.type === 'quote' ? Formats.quoteMarks(text) : null;
      keepQuoteMarks(editable, parts);
      renderRawVariantIntoElement(editable, parts ? parts.words + parts.tail : text);
    }

    var QUOTE_MARK_ATTRS = { open: 'data-quote-open', close: 'data-quote-close', tail: 'data-quote-tail' };

    function keepQuoteMarks(editable, parts) {
      Object.keys(QUOTE_MARK_ATTRS).forEach(function (key) {
        if (parts && parts[key]) editable.setAttribute(QUOTE_MARK_ATTRS[key], parts[key]);
        else editable.removeAttribute(QUOTE_MARK_ATTRS[key]);
      });
    }

    /** The opening mark a quote's editable keeps but doesn't show (U20); '' for anything else. */
    function hiddenQuoteMark(node) {
      return (node.getAttribute && node.getAttribute('data-quote-open')) || '';
    }

    /**
     * The Markdown shown at the end of a quote's editable with its kept closing mark put back (U22):
     * before the punctuation that followed it while that is still there, else after everything, as the
     * drawn mark shows. Anything else is returned as it is.
     */
    function withQuoteClosing(node, md) {
      var mark = node.getAttribute && node.getAttribute('data-quote-close');
      if (!mark) return md;
      var tail = node.getAttribute('data-quote-tail') || '';
      var cut = tail && spaced(md.slice(-tail.length)) === spaced(tail) ? md.length - tail.length : md.length;
      return md.slice(0, cut) + mark + md.slice(cut);
    }

    /**
     * Punctuation typed at the very end of a quote with a kept closing mark goes after that mark, as
     * the writer typed it (U22): “Gulls waited”. stays so. Words typed there go inside the marks.
     */
    function followQuoteClosing(editable, ev) {
      var tail = editable.getAttribute('data-quote-tail') || '';
      var typed = ev && ev.inputType === 'insertText' ? String(ev.data || '') : '';
      if (!editable.hasAttribute('data-quote-close') || !/^[.,;:!?\s]+$/.test(typed) || !isCaretAtEnd(editable)) return;
      if (spaced(serializeDomNodes(editable).slice(-(tail + typed).length)) !== spaced(tail + typed)) return;
      editable.setAttribute('data-quote-tail', tail + typed);
    }

    /** Text with the browser's no-break spaces (a space typed at the end of an editable) as spaces. */
    function spaced(text) {
      return text.replace(/\u00A0/g, ' ');
    }

    /** A quote's marks, just typed or with their words just deleted, hidden or shown again; the caret keeps its place. */
    function syncQuoteMarks(editable, text) {
      var parts = Formats.quoteMarks(text);
      var before = hiddenQuoteMark(editable);
      var same = Object.keys(QUOTE_MARK_ATTRS).every(function (key) {
        return (editable.getAttribute(QUOTE_MARK_ATTRS[key]) || '') === parts[key];
      });
      if (same) return;
      keepQuoteMarks(editable, parts);
      var shown = parts.words + parts.tail;
      if (serializeDomNodes(editable) === shown) return;
      var caret = caretOffsetIn(editable);
      renderRawVariantIntoElement(editable, shown);
      if (caret >= 0) placeCaretAt(editable, Math.max(0, caret + before.length - parts.open.length));
    }

    var BLOCK_KINDS = { h1: 'Heading', h2: 'Heading', h3: 'Heading', h4: 'Heading', h5: 'Heading', h6: 'Heading', quote: 'Quotation', code: 'Code' };

    /*
     * A code block (slice M2): its text as it is, in monospace, nothing in it read as Markdown. The
     * text ends with one extra line break so an empty last line shows and takes the caret; codeText
     * leaves it out again.
     */
    function makeCodeEditable(editable, block) {
      editable.classList.add('wo-code');
      editable.setAttribute('spellcheck', 'false');
      editable.spellcheck = false;
      if (block.lang) editable.setAttribute('data-lang', block.lang);
      renderCodeInto(editable, block.variants[block.activeVariant] || '');
    }

    function renderCodeInto(editable, text) {
      editable.textContent = String(text) + '\n';
    }

    /** A code block's text from the page: line breaks as the browser left them, less the extra one at the end. */
    function codeText(editable) {
      var text = codeOf(editable).replace(/[\u200B\u2060]/g, '');
      return text.slice(-1) === '\n' ? text.slice(0, -1) : text;
    }

    function codeOf(node) {
      if (node.nodeType === 3) return node.nodeValue;
      return node.tagName === 'BR' ? '\n' : codeLines(node);
    }

    /** What an element of the code holds: an element that stands on its own line starts one, and so does what follows it. */
    function codeLines(parent) {
      var out = '';
      var closed = false;
      Array.prototype.forEach.call(parent.childNodes, function (child, i) {
        var inner = codeOf(child);
        var own = Formats.onOwnLine(child.tagName);
        if (i > 0 && (own || (closed && /[^\n]$/.test(out) && /^[^\n]/.test(inner)))) out += '\n';
        out += inner;
        closed = own;
      });
      return out;
    }

    function appendFormattedRuns(parent, text) {
      var runs = InlineRuns.whole(Core.parseInlineRuns(text));
      var doc = activeDoc();
      var imgs = (doc && doc.meta && doc.meta.images) || {};
      for (var i = 0; i < runs.length; i += 1) {
        var r = runs[i];
        if (!r.text && !r.image && !r.math && !r.develop) continue;
        if (r.strike) {
          var struck = document.createElement('s');
          appendLook(struck, Object.assign({}, r, { strike: false }), imgs, besideRun(runs, i), runs[i - 1]);
          parent.appendChild(struck);
        } else {
          appendLook(parent, r, imgs, besideRun(runs, i), runs[i - 1]);
        }
      }
    }

    function sameLook(a, b) {
      return Boolean(a) && ['script', 'bold', 'italic', 'strike'].every(function (look) { return (a[look] || '') === (b[look] || ''); });
    }

    /** The runs either side of the words run i is one piece of. */
    function besideRun(runs, i) {
      var from = i;
      var to = i;
      while (sameLook(runs[from], runs[i])) from -= 1;
      while (sameLook(runs[to], runs[i])) to += 1;
      return [runs[from], runs[to]];
    }

    /**
     * A run in its place: raised or lowered words in an element of their own, one for the pieces of the same
     * words (an escaped mark among them). Bold and italic go round it when a run `beside` has them too, as in
     * **m^2^**; else inside, where marks beside a letter always read (^**2**^a).
     */
    function appendLook(parent, r, imgs, beside, before) {
      if (!r.script) return void appendRun(parent, r, imgs);
      var last = sameLook(before, r) ? parent.lastElementChild : null;
      var script = last && (last.closest(r.script) || last.querySelector(r.script));
      var round = { bold: goesRound(r, 'bold', beside), italic: goesRound(r, 'italic', beside) };
      if (!script) {
        script = document.createElement(r.script);
        var outer = round.italic ? wrapIn('em', script) : script;
        parent.appendChild(round.bold ? wrapIn('strong', outer) : outer);
      }
      appendRun(script, Object.assign({}, r, { script: '', bold: r.bold && !round.bold, italic: r.italic && !round.italic }), imgs);
    }

    function goesRound(r, look, beside) {
      return Boolean(r[look]) && beside.some(function (other) { return Boolean(other && other[look]); });
    }

    /** One run of words, a link, an equation or an image, as the page shows it. */
    function appendRun(parent, r, imgs) {
      if (r.math) parent.appendChild(mathElement(r));
      else if (r.image) parent.appendChild(imageElement(r, imgs));
      else if (r.develop) parent.appendChild(inLooks(r, noteElement(r.develop)));
      else if (r.term) parent.appendChild(inLooks(r, termElement(r)));
      else if (r.link) parent.appendChild(linkElement(r));
      else if (r.code) parent.appendChild(codeElement(r.text));
      else if (r.hardBreak) parent.appendChild(hardBreakElement());
      else parent.appendChild(app.citationUi.words(r, styledWords, parent)); // a citation among the words is (Author, year), ADR 0055
    }

    /** A note to develop as typed, brackets and all, dimmed by the stylesheet: what the page holds is what is stored (ADR 0097). */
    function noteElement(note) {
      var span = document.createElement('span');
      span.className = 'wo-develop';
      span.title = 'A note to develop: left out of the word count and every export';
      span.textContent = note;
      return span;
    }

    /** A term: its words, marked, between its brackets, which the stylesheet shows only while the caret is in the paragraph. */
    function termElement(r) {
      var span = document.createElement('span');
      span.className = 'wo-term';
      span.appendChild(termMark(r.term.open));
      appendFormattedRuns(span, r.text);
      span.appendChild(termMark(']'));
      return span;
    }

    /** The bracket that closes the one open at the text's end, in the text nodes after it: { node, at }, or null. Elements between have pairs of their own. */
    function closingAfter(opening) {
      var depth = 1;
      for (var node = opening.nextSibling; node; node = node.nextSibling) {
        if (node.nodeType !== 3) continue;
        for (var i = 0; i < node.data.length; i += 1) {
          if (node.data[i] === '[') depth += 1;
          else if (node.data[i] === ']' && --depth === 0) return { node: node, at: i };
        }
      }
      return null;
    }

    /** A term that holds a take, ghosted words or a side note (Core.termsAcross): its brackets, still words on either side, and all between them, put in one element. */
    function gatherTerm(editable, open) {
      var before = Array.from(editable.childNodes).find(function (node) { return node.nodeType === 3 && node.data.indexOf(open) !== -1; });
      if (!before) return;
      var inside = before.splitText(before.data.lastIndexOf(open));
      var words = inside.splitText(open.length);
      var close = closingAfter(inside);
      if (!close) return;
      close.node.splitText(close.at).splitText(1).previousSibling.remove();
      var span = document.createElement('span');
      span.className = 'wo-term';
      inside.replaceWith(span);
      span.appendChild(termMark(open));
      while (words) {
        var next = words === close.node ? null : words.nextSibling;
        span.appendChild(words);
        words = next;
      }
      span.appendChild(termMark(']'));
    }

    function termMark(text) {
      var mark = document.createElement('span');
      mark.className = 'wo-term-mark';
      mark.textContent = text;
      return mark;
    }

    function mathElement(r) {
      var mSpan = document.createElement('span');
      mSpan.className = 'wo-math' + (r.display ? ' is-display' : '');
      mSpan.setAttribute('contenteditable', 'false');
      mSpan.setAttribute('data-math-tex', encodeURIComponent(r.text));
      mSpan.setAttribute('data-math-display', r.display ? '1' : '0');
      mSpan.setAttribute(
        'title',
        (r.display ? '$$' + r.text + '$$' : '$' + r.text + '$') + ' — Click to edit equation'
      );
      mSpan.innerHTML = Publish.renderLatex ? Publish.renderLatex(r.text, Boolean(r.display)) : r.text;
      return mSpan;
    }

    function imageElement(r, imgs) {
      var rawSrc = String(r.src || '').trim();
      var rawAlt = String(r.alt || '');
      var imgId = rawSrc.indexOf('wo-img://') === 0 ? rawSrc.slice('wo-img://'.length) : '';
      var imgMeta = imgId && imgs[imgId] ? imgs[imgId] : null;
      var iSpan = document.createElement('span');
      iSpan.className = 'wo-inline-image';
      iSpan.setAttribute('contenteditable', 'false');
      iSpan.setAttribute('data-img-src', encodeURIComponent(rawSrc));
      iSpan.setAttribute('data-img-alt', encodeURIComponent(rawAlt));
      iSpan.setAttribute('data-img-id', imgId);
      iSpan.setAttribute('data-card-width', (imgMeta && imgMeta.cardWidth) || 'regular');
      appendPicture(iSpan, rawSrc, rawAlt, imgMeta);
      if (rawAlt.trim()) {
        var cap = document.createElement('span');
        cap.className = 'wo-inline-image-caption';
        cap.textContent = rawAlt;
        iSpan.appendChild(cap);
      }
      return iSpan;
    }

    /** The picture itself, or the words in its place: only a picture the draft holds is drawn (ADR 0084). */
    function appendPicture(iSpan, rawSrc, rawAlt, imgMeta) {
      var shown = Shown.of((imgMeta && imgMeta.dataUri) || rawSrc);
      if (shown.uri) {
        var imgEl = document.createElement('img');
        imgEl.src = shown.uri;
        imgEl.alt = rawAlt;
        imgEl.draggable = false;
        iSpan.appendChild(imgEl);
        app.drawingUi.show(iSpan, imgEl, imgMeta); // a drawing is shown on the theme's paper (ADR 0071)
      } else {
        var miss = document.createElement('span');
        miss.className = 'wo-inline-image-missing';
        miss.textContent = shown.words;
        iSpan.appendChild(miss);
      }
    }

    function codeElement(text) {
      var code = document.createElement('code');
      code.textContent = text;
      return code;
    }

    /** A hard line break on the page (slice M4): a br the writer knows from a browser's own. */
    function hardBreakElement() {
      var br = document.createElement('br');
      br.className = 'wo-br';
      return br;
    }

    /**
     * A run's words in their style (strong around em for both). An escaped mark (slice M3) is a
     * wo-esc span, so it is written back with its backslash.
     */
    function styledWords(r) {
      var node = document.createTextNode(r.text);
      if (r.escaped) {
        node = wrapIn('span', node);
        node.className = 'wo-esc';
      }
      if (r.italic) node = wrapIn('em', node);
      return r.bold ? wrapIn('strong', node) : node;
    }

    /**
     * A link on the page (slice M1): an anchor to its address when that is safe, opening in a new
     * tab, its words formatted as in the draft. The address as written is kept in data-href.
     */
    function linkElement(r) {
      var a = document.createElement('a');
      a.className = 'wo-link';
      a.setAttribute('data-href', r.href);
      var href = Links.safeHref(r.href);
      if (href) {
        a.setAttribute('href', href);
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer');
        a.title = href;
      }
      appendFormattedRuns(a, r.text);
      return inLooks(r, a);
    }

    /** An element in the bold and italic of its run. */
    function inLooks(r, element) {
      var node = r.italic ? wrapIn('em', element) : element;
      return r.bold ? wrapIn('strong', node) : node;
    }

    function wrapIn(tag, child) {
      var wrap = document.createElement(tag);
      wrap.appendChild(child);
      return wrap;
    }

    /** Words as they show, ghosted or on a card. `whole`, for words that are typed in: a take or a note among them is a piece that keeps all it holds. */
    function appendGhostDisplayRuns(parent, rawMd, whole) {
      var tokens = Core.parseInlineTokens(rawMd);
      for (var i = 0; i < tokens.length; i += 1) {
        var tok = tokens[i];
        if (tok.kind === 'text') {
          appendFormattedRuns(parent, tok.value);
        } else if (whole && (tok.kind === 'alt' || tok.kind === 'note')) {
          parent.appendChild(ghostPiece(tok));
        } else if (tok.kind === 'alt') {
          appendFormattedRuns(parent, tok.options[tok.active] || '');
        } else if (tok.kind === 'ghost') {
          appendFormattedRuns(parent, tok.text);
        } else if (tok.kind === 'newthought') {
          parent.appendChild(thoughtElement(tok));
        }
      }
    }

    /** A take's words: part of a new thought is still one there (part-of-a-link). */
    function appendTakeRuns(parent, md) {
      var rest = Notes.split(md).reduce(function (before, seg) {
        if (seg.kind !== 'newthought') return before + (seg.kind === 'text' ? seg.value : Notes.serialize(seg));
        appendFormattedRuns(parent, before);
        parent.appendChild(thoughtElement(seg));
        return '';
      }, '');
      appendFormattedRuns(parent, rest);
    }

    function renderRawVariantIntoElement(editable, rawVariant) {
      editable.innerHTML = '';
      var tokens = Core.parseInlineTokens(rawVariant);
      for (var i = 0; i < tokens.length; i += 1) appendToken(editable, tokens, i);
      Core.termsAcross(String(rawVariant || '')).forEach(function (term) { gatherTerm(editable, FlowMarks.partsOf(term).open); });
      gapAll(editable);
    }

    /**
     * One token on the page. A take, ghosted words or a note at the paragraph's end has a zero-width
     * space after it, and a take or ghost at its start one before, so the caret can go there.
     */
    function appendToken(editable, tokens, i) {
      var tok = tokens[i];
      if (tok.kind === 'text') {
        appendFormattedRuns(editable, tok.value);
        return;
      }
      if (i === 0 && (tok.kind === 'alt' || tok.kind === 'ghost')) editable.appendChild(document.createTextNode('\u200B'));
      editable.appendChild(tokenElement(tokens, i));
      if (i === tokens.length - 1 && tok.kind !== 'newthought') editable.appendChild(document.createTextNode('\u200B'));
    }

    function tokenElement(tokens, i) {
      var tok = tokens[i];
      if (tok.kind === 'alt') return takeElement(tokens, i);
      if (tok.kind === 'ghost') return ghostElement(tok);
      if (tok.kind === 'note') return app.notesUi.noteSpan(tok);
      return thoughtElement(tok);
    }

    function thoughtElement(tok) {
      var nt = document.createElement('span');
      nt.className = 'wo-newthought';
      appendFormattedRuns(nt, tok.text);
      return nt;
    }

    /** A word's takes: the one showing, its count, a dot for each and the name of its link. */
    function takeElement(tokens, i) {
      var tok = tokens[i];
      var span = document.createElement('span');
      span.className = 'wo-alt';
      span.setAttribute('contenteditable', 'false');
      span.setAttribute('data-alt-id', tok.id);
      span.setAttribute('data-active', String(tok.active));
      span.setAttribute('data-seed', String(hashSeed(tok.options[0] || '')));
      span.setAttribute('data-options', encodeURIComponent(JSON.stringify(tok.options)));
      if (tok.chordGroup) {
        span.setAttribute('data-chord', tok.chordGroup);
      }

      var label = document.createElement('span');
      label.className = 'wo-alt-label';
      var displayOpt = Guides.adaptOptionCaseForContext
        ? Guides.adaptOptionCaseForContext(tokens, i, tok.options[tok.active] || '')
        : tok.options[tok.active] || '';
      appendTakeRuns(label, displayOpt);

      var plainOpt = Core.stripMarkdownFormatting(displayOpt).trim();
      if (plainOpt && !/\s/.test(plainOpt)) {
        span.classList.add('wo-alt-nowrap');
      }

      var badge = document.createElement('sup');
      badge.className = 'wo-alt-badge';
      // Drawn by the stylesheet from this attribute, so the count is no part of the page's text: a
      // heading with a take is not named "The quay2/2 by the sea" to a screen reader (fq-33).
      badge.setAttribute('data-count', tok.active + 1 + '/' + tok.options.length);
      badge.setAttribute('aria-hidden', 'true');
      // Said once, as the take's own description, never in the name of the heading or paragraph it is in.
      span.setAttribute('aria-description', 'take ' + (tok.active + 1) + ' of ' + tok.options.length);

      span.appendChild(label);
      span.appendChild(badge);
      span.appendChild(takeDots(tok));
      if (tok.chordGroup) {
        var cTag = document.createElement('sup');
        cTag.className = 'wo-alt-chord-tag';
        cTag.textContent = '#' + tok.chordGroup;
        span.appendChild(cTag);
      }
      return span;
    }

    function takeDots(tok) {
      var dotsWrap = document.createElement('span');
      dotsWrap.className = 'wo-alt-dots';
      dotsWrap.setAttribute('aria-hidden', 'true');
      dotsWrap.appendChild(document.createTextNode('\u2060'));
      for (var d = 0; d < tok.options.length; d += 1) {
        var dot = document.createElement('i');
        dot.className = 'wo-alt-dot';
        if (d === tok.active) {
          dot.classList.add('is-active');
          if (tok.active > 0) dot.classList.add('is-variation');
        }
        dotsWrap.appendChild(dot);
      }
      return dotsWrap;
    }

    /** A take or a note in ghosted words: one piece the caret stays out of, its words shown, or a mark for a note, which shows none. */
    function ghostPiece(tok) {
      var span = document.createElement('span');
      span.className = 'wo-ghost-piece' + (tok.kind === 'note' ? ' is-note' : '');
      span.setAttribute('contenteditable', 'false');
      span.setAttribute('data-piece', encodeURIComponent(Core.serializeInlineTokens([tok])));
      if (tok.kind === 'note') span.title = (tok.style === 'margin' ? 'Margin note: ' : 'Side note: ') + Core.stripMarkdownFormatting(tok.text);
      else appendFormattedRuns(span, tok.options[tok.active] || '');
      return span;
    }

    /**
     * Ghosted words (ADR 0098): typed in like any others, but in Write, where they are out of sight. They keep what they were written as, for as long as what is read back from
     * them (app.readGhost) is what was first drawn.
     */
    function ghostElement(tok) {
      var gSpan = document.createElement('span');
      gSpan.className = 'wo-ghost';
      if (app.currentViewMode() === 'write') gSpan.setAttribute('contenteditable', 'false');
      gSpan.setAttribute('data-ghost-id', tok.id);
      gSpan.setAttribute('data-ghost-text', encodeURIComponent(tok.text));
      appendGhostDisplayRuns(gSpan, tok.text, true);
      var read = app.readGhost(gSpan);
      if (read !== tok.text) gSpan.setAttribute('data-ghost-read', encodeURIComponent(read));
      return gSpan;
    }

    /**
     * One space beside a ghost goes into its own span, which Write hides with the ghost (DR4), so
     * "up front, {~~…~~} and" reads "up front, and" there. The page's text, and so the draft, is
     * unchanged: the span is read back as the space it holds.
     */
    function gapBesideGhost(ghost) {
      var prev = ghost.previousSibling;
      var next = ghost.nextSibling;
      var prevText = prev && prev.nodeType === 3 ? prev.nodeValue.replace(/\u200B/g, '') : '';
      var nextSpace = next && next.nodeType === 3 && next.nodeValue.charAt(0) === ' ';
      var gap = document.createElement('span');
      gap.className = 'wo-ghost-gap';
      gap.textContent = ' ';
      if (/ $/.test(prevText) && (nextSpace || !next)) {
        prev.nodeValue = prev.nodeValue.replace(/ (\u200B*)$/, '$1');
        ghost.parentNode.insertBefore(gap, ghost);
      } else if (!prevText && nextSpace) {
        next.nodeValue = next.nodeValue.slice(1);
        ghost.parentNode.insertBefore(gap, next);
      }
    }

    function gapAll(editable) { Array.prototype.forEach.call(editable.querySelectorAll('.wo-ghost'), gapBesideGhost); }

    /** Every space beside a ghost put where it goes now, as letters may have been typed in one or its ghost be gone: in Write they would be hidden with it. */
    function gapAgain(editable) {
      Array.prototype.forEach.call(editable.querySelectorAll('.wo-ghost-gap'), function (gap) {
        var beside = gap.parentNode;
        gap.replaceWith.apply(gap, Array.from(gap.childNodes));
        beside.normalize();
      });
      gapAll(editable);
    }

    /** What a phrase mark never reaches into: the page's own pieces, and words already marked. */
    var UNMARKED = ['wo-alt', 'wo-ghost', 'wo-note', 'wo-math', 'wo-inline-image', 'wo-lens-mark', 'wo-trim-dim', 'wo-develop', 'wo-term-mark'];

    function leftUnmarked(node) {
      return Boolean(node.classList) && UNMARKED.some(function (name) { return node.classList.contains(name); });
    }

    /** The text nodes under node that a phrase may be marked in, in order. */
    function collectWords(node, textNodes) {
      if (node.nodeType === 3) {
        if (node.nodeValue) textNodes.push(node);
        return;
      }
      if (node.nodeType !== 1 || leftUnmarked(node)) return;
      for (var c = 0; c < node.childNodes.length; c += 1) collectWords(node.childNodes[c], textNodes);
    }

    /** Where phrase is in one run of words: as typed, else whatever its case; a check looks outside quotations only. */
    function phraseIndex(val, phrase, outsideQuotes) {
      if (outsideQuotes) return Quotes.unquotedIndexOf(val, phrase);
      var idx = val.indexOf(phrase);
      return idx === -1 ? val.toLowerCase().indexOf(phrase.toLowerCase()) : idx;
    }

    /** The text node cut in three, the middle one, `length` long from `idx`, in a mark. */
    function markAt(tn, idx, length, className, titleText) {
      var val = tn.nodeValue;
      var before = val.slice(0, idx);
      var after = val.slice(idx + length);
      var wrap = document.createElement('span');
      wrap.className = className;
      wrap.textContent = val.slice(idx, idx + length);
      if (titleText) wrap.title = titleText;
      var parent = tn.parentNode;
      if (before) parent.insertBefore(document.createTextNode(before), tn);
      parent.insertBefore(wrap, tn);
      if (after) parent.insertBefore(document.createTextNode(after), tn);
      parent.removeChild(tn);
    }

    /**
     * Wrap the first use of phrase in the paragraph. A check's finding (outsideQuotes) never marks
     * words inside a quotation, which the checks leave alone.
     */
    function wrapPhraseMatchesInEditable(editable, phrase, className, titleText, outsideQuotes) {
      if (!editable || !phrase || phrase.length < 2) return;
      var textNodes = [];
      collectWords(editable, textNodes);
      for (var i = 0; i < textNodes.length; i += 1) {
        var tn = textNodes[i];
        var idx = phraseIndex(tn.nodeValue || '', phrase, outsideQuotes);
        if (idx !== -1 && tn.parentNode) {
          markAt(tn, idx, phrase.length, className, titleText);
          return;
        }
      }
    }

    /** Dim each proposed cut in this block, as a ghost would be; the current one is also picked out. */
    function dimTrimCutsInBlock(editable, blockId) {
      state.trimProposals.forEach(function (cut, idx) {
        if (cut.blockId !== blockId) return;
        var current = idx === state.walkthroughIndex;
        wrapPhraseMatchesInEditable(editable, cut.phrase, 'wo-trim-dim' + (current ? ' wo-walk-spotlight' : ''), cut.reason || '');
      });
    }

    function applyDecorativeOverlaysToBlock(editable, block) {
      if (!editable || !block || block.type === 'hr') return;

      // 1. Spine View split (dim supporting sentences on paragraphs)
      splitSpine(editable, block);
      // 2. Lab Guide inline lens marks
      markLensFindings(editable, block);
      // 2b. Style Guide inline editorial marks
      markStyleFindings(editable, block);
      // 3. A trim's cuts, dimmed rather than rewritten, the one being walked through picked out
      if (state.walkthroughActive) dimTrimCutsInBlock(editable, block.id);
      // 4. The sentence being read aloud
      app.earPassUi.markCue(editable, block.id);
    }

    function spanOf(className, text) {
      var span = document.createElement('span');
      span.className = className;
      span.textContent = text;
      return span;
    }

    /** In Outline & reorder, a paragraph's opening sentence apart from the rest. */
    function splitSpine(editable, block) {
      if (!state.spineView || block.type !== 'p' || block.ghosted) return;
      var cleanPlain = Core.stripMarkdownFormatting(Core.resolveInlineClean(block.variants[block.activeVariant] || ''));
      var sents = Core.splitSentences(cleanPlain);
      if (sents.length >= 2) splitAfter(editable, sents[0]);
    }

    /** The editable's first words cut after its opening sentence, where they begin with it. */
    function splitAfter(editable, firstSent) {
      var origNode = editable.firstChild;
      if (!origNode || origNode.nodeType !== 3) return;
      var v = origNode.nodeValue || '';
      if (v.indexOf(firstSent) !== 0 || v.length <= firstSent.length) return;
      var leadSpan = spanOf('wo-spine-lead', firstSent);
      var bodySpan = spanOf('wo-spine-body', v.slice(firstSent.length));
      editable.insertBefore(leadSpan, origNode);
      editable.insertBefore(bodySpan, origNode);
      editable.removeChild(origNode);
      wrapLaterWords(editable, leadSpan, bodySpan);
    }

    /** The editable's other words dimmed with the rest of the paragraph. */
    function wrapLaterWords(editable, leadSpan, bodySpan) {
      for (var s = editable.childNodes.length - 1; s >= 0; s -= 1) {
        var sib = editable.childNodes[s];
        if (sib !== leadSpan && sib !== bodySpan && sib.nodeType === 3) {
          var bodyWrap = document.createElement('span');
          bodyWrap.className = 'wo-spine-body';
          editable.insertBefore(bodyWrap, sib);
          bodyWrap.appendChild(sib);
        }
      }
    }

    function markLensFindings(editable, block) {
      if (!state.activeLabLenses || !state.activeLabLenses.length || !state.labLensReport) return;
      state.labLensReport.findings.forEach(function (f) {
        if (f.blockId !== block.id) return;
        var lensLine = LabView.legend([f.lensId])[0];
        wrapPhraseMatchesInEditable(editable, f.phrase, 'wo-lens-mark ' + LabView.lensClass(f.lensId), lensLine ? lensLine.text + ': ' + f.message : f.message, true);
      });
    }

    function markStyleFindings(editable, block) {
      if (!state.activeStyleGuides || !state.activeStyleGuides.length) return;
      if (!state.styleReport || !Array.isArray(state.styleReport.findings)) return;
      state.styleReport.findings.forEach(function (f) {
        if (f.blockId === block.id && f.phrase) markStyleFinding(editable, f);
      });
    }

    function markStyleFinding(editable, f) {
      var tip = (f.guideName || 'Style') + ': ' + (f.message || f.ruleLabel || '') + (f.suggestion ? ' -> ' + f.suggestion : '');
      wrapPhraseMatchesInEditable(editable, f.phrase, 'wo-lens-mark wo-style-mark ' + LabView.lensClass('style'), tip, true);
    }

    /** What kind of block this is, as the page names it. */
    function blockKind(type) { return BLOCK_KINDS[type] || 'Paragraph'; }

    return {
      appendFormattedRuns: appendFormattedRuns,
      appendGhostDisplayRuns: appendGhostDisplayRuns,
      applyDecorativeOverlaysToBlock: applyDecorativeOverlaysToBlock,
      blockKind: blockKind,
      codeText: codeText,
      createEditableContent: createEditableContent,
      followQuoteClosing: followQuoteClosing,
      gapAgain: gapAgain,
      hardBreakElement: hardBreakElement,
      hiddenQuoteMark: hiddenQuoteMark,
      linkElement: linkElement,
      renderBlockText: renderBlockText,
      renderCodeInto: renderCodeInto,
      renderRawVariantIntoElement: renderRawVariantIntoElement,
      syncQuoteMarks: syncQuoteMarks,
      withQuoteClosing: withQuoteClosing,
      wrapPhraseMatchesInEditable: wrapPhraseMatchesInEditable
    };
  }

  root.WriteOnInlineRenderUi = { install: install };
})(globalThis);
