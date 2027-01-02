/*
 * Write_On's inline images, equations and smart typography (ADR 0037; stream #188, app-split step 6
 * part 18): pictures put into the draft and the card that captions, sizes and removes them, the
 * equation editor, typography as it is typed and across the whole draft.
 * A UI part: app.js builds the app context and calls install(app) once, before the right-click menu's.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Notes = root.WriteOnNotes;
  var Publish = root.WriteOnPublish;

  /* The pieces typed text is left alone inside. */
  var UNTOUCHED = ['wo-math', 'wo-alt', 'wo-ghost-piece', 'wo-note', 'wo-inline-image'];

  /* What the end of the typed text becomes: the first rule that matches takes `cut` characters for `put`. */
  var TYPED = [
    { end: /\u2013-$/, cut: 2, put: '\u2014' },
    { end: /---$/, cut: 3, put: '\u2014' },
    { end: /(?:^|[^\-\u2013\u2014])--$/, cut: 2, put: '\u2013' },
    { end: /\.\.\.$/, cut: 3, put: '\u2026' },
    { end: /\(c\)$/i, cut: 3, put: '\u00a9' },
    { end: /\(r\)$/i, cut: 3, put: '\u00ae' },
    { end: /\(tm\)$/i, cut: 4, put: '\u2122' },
    { end: /->$/, cut: 2, put: '\u2192' },
    { end: /<-$/, cut: 2, put: '\u2190' },
    { end: /\+-$/, cut: 2, put: '\u00b1' }
  ];

  /* A straight quote just typed opens after nothing or one of `after`, and closes otherwise. */
  var QUOTES = {
    '"': { after: /[\s([\u2014\u2013\u2018]/, open: '\u201c', close: '\u201d' },
    "'": { after: /[\s([\u201c\u2014\u2013]/, open: '\u2018', close: '\u2019' }
  };

  /** What the `$` at `i` opens or closes; returns the last character it used. */
  function dollar(text, i, inside) {
    if (!inside.inline && text[i + 1] === '$') {
      inside.display = !inside.display;
      return i + 1;
    }
    if (!inside.display) inside.inline = !inside.inline;
    return i;
  }

  /** Reads the character at `i` into `inside`; returns the last character used. */
  function readMark(text, i, inside) {
    var ch = text[i];
    if (ch === '\\') return i + 1;
    if (ch === '`' && !inside.display && !inside.inline) inside.code = !inside.code;
    else if (ch === '$' && !inside.code) return dollar(text, i, inside);
    return i;
  }

  function isOffsetInsideMathOrCode(textBefore) {
    var inside = { code: false, display: false, inline: false };
    for (var i = 0; i < textBefore.length; i += 1) i = readMark(textBefore, i, inside);
    return inside.code || inside.display || inside.inline;
  }

  function isUntouchedElement(node) {
    if (node.tagName === 'CODE' || node.tagName === 'PRE') return true;
    return Boolean(node.classList) && UNTOUCHED.some(function (name) { return node.classList.contains(name); });
  }

  function insideUntouched(node, editable) {
    for (var cur = node.parentElement; cur && cur !== editable; cur = cur.parentElement) {
      if (isUntouchedElement(cur)) return true;
    }
    return false;
  }

  function isTypedText(node, editable) {
    return Boolean(node) && node.nodeType === 3 && editable.contains(node) && !insideUntouched(node, editable);
  }

  /** The caret in the editable's words, when it stands alone in a text node typography may change. */
  function typingCaret(editable) {
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return null;
    var range = sel.getRangeAt(0);
    var node = range.startContainer;
    if (!isTypedText(node, editable)) return null;
    var val = node.nodeValue || '';
    var offset = range.startOffset;
    if (offset <= 0 || offset > val.length) return null;
    return { sel: sel, node: node, val: val, before: val.slice(0, offset), after: val.slice(offset) };
  }

  /** Code, maths, an address, a picture's link and a paragraph's `---` rule are left as typed. */
  function leftAsTyped(caret, block) {
    var before = caret.before;
    if (isOffsetInsideMathOrCode(before)) return true;
    if (/https?:\/\/[^\s]*$/i.test(before)) return true;
    if (/!\[[^\]]*\]\([^)]*$/.test(before)) return true;
    return Boolean(block) && block.type === 'p' && /^\s*-{1,3}$/.test(caret.val);
  }

  function curledQuote(before) {
    var quote = QUOTES[before.slice(-1)];
    if (!quote) return before;
    var prev = before.length >= 2 ? before[before.length - 2] : '';
    var opens = !prev || quote.after.test(prev);
    return before.slice(0, -1) + (opens ? quote.open : quote.close);
  }

  function typeset(before) {
    var rule = TYPED.find(function (r) { return r.end.test(before); });
    return rule ? before.slice(0, -rule.cut) + rule.put : curledQuote(before);
  }

  function replaceBeforeCaret(caret, nextBefore) {
    caret.node.nodeValue = nextBefore + caret.after;
    try {
      var nextRange = document.createRange();
      nextRange.setStart(caret.node, nextBefore.length);
      nextRange.collapse(true);
      caret.sel.removeAllRanges();
      caret.sel.addRange(nextRange);
    } catch (_) {
      // ignore selection restore error in headless DOM
    }
  }

  function plainAlt(text) {
    return String(text || '').replace(/[[\]\r\n]/g, ' ').trim();
  }

  function readFileAsDataUri(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        resolve(String(reader.result || ''));
      };
      reader.onerror = function () {
        reject(new Error('Failed to read image file.'));
      };
      reader.readAsDataURL(file);
    });
  }

  function isImageFile(f) {
    return Boolean(f && f.type) && f.type.indexOf('image/') === 0;
  }

  /* Stands for a picture's or an equation's words, to see where they are read. */
  var MARK = '\uE003';

  function marked(what, words, runs) { return [{ what: what, words: words }].concat(runs); }

  /** What the page shows of each kind of token: its runs, and a mark of its own for a take, ghost or note. */
  var SHOWN = {
    text: function (tok) { return Core.parseInlineRuns(tok.value); },
    newthought: function (tok) { return marked('newthought', '', Core.parseInlineRuns(tok.text)); },
    note: function (tok) { return marked(tok.style, '', Core.parseInlineRuns(tok.text)); },
    ghost: function (tok) { return marked('ghost', '', shownRuns(tok.text)); },
    alt: function (tok) {
      var hidden = tok.options.map(function (o, i) { return i === tok.active ? '' : o; });
      return marked('alt', hidden, Core.parseInlineRuns(tok.options[tok.active]));
    }
  };

  function shownRuns(md) {
    return Core.parseInlineTokens(md).reduce(function (runs, tok) { return runs.concat(SHOWN[tok.kind](tok)); }, []);
  }

  /** The paragraph's pictures (kind 'image') or equations ('math'), in the order the page shows them. */
  function piecesOf(md, kind) {
    return shownRuns(md).filter(function (run) { return run[kind]; });
  }

  function mathMd(tex, display) {
    return display ? '$$' + tex + '$$' : '$' + tex + '$';
  }

  function imageMd(alt, src) {
    return '![' + alt + '](' + src + ')';
  }

  function pieceMd(run, words) {
    return run.math ? mathMd(words, run.display) : imageMd(words, run.src);
  }

  /** Where `run`, if it is written at `at`, ends; a picture's address may have spaces around it. */
  function endOf(raw, run, at) {
    if (run.math) return at + pieceMd(run, run.text).length;
    var from = at + imageMd(run.alt, '').length - 1;
    var end = raw.indexOf(')', from);
    return raw.slice(from, end).trim() === run.src ? end + 1 : -1;
  }

  /**
   * Where the `index`th picture or equation on the page stands in the Markdown, or null. The same
   * characters may stand in code, a take not showing or beside it too: the one meant is the one that,
   * changed, changes that piece.
   */
  function pieceAt(raw, kind, index) {
    var run = piecesOf(raw, kind)[index];
    var opening = run && (run.math ? pieceMd(run, run.text) : '![' + run.alt + '](');
    for (var at = run ? raw.indexOf(opening) : -1; at !== -1; at = raw.indexOf(opening, at + 1)) {
      var end = endOf(raw, run, at);
      var now = end === -1 ? null : piecesOf(raw.slice(0, at) + pieceMd(run, MARK) + raw.slice(end), kind)[index];
      if (now && now.text === MARK) return { before: raw.slice(0, at), after: raw.slice(end), run: run };
    }
    return null;
  }

  /** The paragraph with `words` as the caption or the LaTeX of the piece at `place`, or null when it would not read back as typed with all else as it was. */
  function withWords(place, words) {
    function written(as) { return place.before + pieceMd(place.run, as) + place.after; }
    var wanted = shownRuns(written(MARK)).map(function (run) {
      if (run.text !== MARK) return run;
      return Object.assign({}, run, run.math ? { text: words } : { text: words, alt: words });
    });
    return JSON.stringify(shownRuns(written(words))) === JSON.stringify(wanted) ? written(words) : null;
  }

  function withCaption(place, caption) {
    return plainAlt(caption) === caption ? withWords(place, caption) : null;
  }

  var REFUSED_EQUATION = 'The draft can’t keep this equation as typed, so nothing has changed. Usually it is a $ (write \\$), a || (write \\|), ' +
    'a line break (put it on one line), or a number right after it.';

  /** Whether a saved file gives the equation back whole: a blank line, or a line that starts as a list item does, would cut it. */
  function staysWhole(equation) {
    if (equation.indexOf('\n') === -1) return true;
    var blocks = Core.parseWorkingMarkdown(equation).blocks;
    return blocks.length === 1 && blocks[0].variants[0] === equation.replace(/\s*\n\s*/g, ' ');
  }

  function refusedCaption(kept) {
    return 'The draft can’t keep this caption. It still has ' + (kept ? '“' + kept + '”' : 'none') +
      '. Usually it is a [ or ], ||, or a {, $ or ` without its pair.';
  }

  /** The words chosen in one paragraph, if they can be made an equation. */
  function hasWords(selInfo) {
    return Boolean(selInfo && selInfo.editable && selInfo.range && !selInfo.multiBlock && selInfo.text && selInfo.text.trim());
  }

  /** The part, wired to the app context. Returns what app.js calls. */
  function install(app) {
    var el = app.el;
    var state = app.state;
    var activeDoc = app.activeDoc;
    var clearBrowserSelection = app.clearBrowserSelection;
    var closeAllPopoversExcept = app.closeAllPopoversExcept;
    var expandCaretToWordIfCollapsed = app.expandCaretToWordIfCollapsed;
    var findBlock = app.findBlock;
    var findBlockIndex = app.findBlockIndex;
    var isWholeBlock = app.isWholeBlock;
    var markSessionActivity = app.markSessionActivity;
    var positionFloatingElement = app.positionFloatingElement;
    var pushUndoSnapshot = app.pushUndoSnapshot;
    var renderPageBlocks = app.renderPageBlocks;
    var renderSingleBlock = app.renderSingleBlock;
    var saveToStorage = app.saveToStorage;
    var showToast = app.showToast;
    var splitEditableSelectionMarkdown = app.splitEditableSelectionMarkdown;

    function on(id, type, listener) {
      var node = el(id);
      if (node) node.addEventListener(type, listener);
    }

    /* Smart typography */

    function applyLiveSmartTypographyAtCaret(editable, block) {
      if (!state.settings || state.settings.smartTypography === false) return;
      var caret = typingCaret(editable);
      if (!caret || leftAsTyped(caret, block)) return;
      var nextBefore = typeset(caret.before);
      if (nextBefore !== caret.before) replaceBeforeCaret(caret, nextBefore);
    }

    function formatDocumentTypography() {
      var doc = activeDoc();
      if (!doc || !Publish.applySmartTypography) return 0;
      pushUndoSnapshot();
      var changedCount = 0;
      doc.blocks.forEach(function (blk) {
        if (isWholeBlock(blk)) return; // a table's line of dashes is not prose
        blk.variants = blk.variants.map(function (v) {
          var nextV = Publish.applySmartTypography(v);
          if (nextV !== v) changedCount += 1;
          return nextV;
        });
      });
      renderPageBlocks();
      saveToStorage();
      showToast(changedCount > 0 ? 'Formatted typography in ' + changedCount + ' block(s)' : 'Typography already crisp');
      return changedCount;
    }

    /* Inline images */

    /** The paragraph the picture goes in: the anchor if it is empty, or else a new one after it. */
    function placeImage(doc, mdToken, anchorId) {
      var anchorIdx = anchorId ? findBlockIndex(doc, anchorId) : -1;
      var anchorBlk = anchorIdx !== -1 ? doc.blocks[anchorIdx] : null;
      if (anchorBlk && anchorBlk.type === 'p' && !(anchorBlk.variants[anchorBlk.activeVariant] || '').trim()) {
        anchorBlk.variants[anchorBlk.activeVariant] = mdToken;
        return anchorBlk;
      }
      var destBlk = Core.createBlock('p', [mdToken]);
      var insertIdx = anchorIdx !== -1 ? anchorIdx + 1 : doc.blocks.length;
      doc.blocks.splice(insertIdx, 0, destBlk);
      return destBlk;
    }

    function insertImageDataUri(dataUri, filename, altText, targetBlockId, said) {
      var doc = activeDoc();
      if (!doc || !dataUri) return null;
      pushUndoSnapshot();

      var imgId = Core.nextId('img');
      var cleanName = String(filename || 'image.png').replace(/[^A-Za-z0-9._-]/g, '_');
      var safeAlt = plainAlt(altText);
      doc.meta.images[imgId] = {
        id: imgId,
        filename: cleanName,
        dataUri: dataUri,
        cardWidth: 'regular',
        alt: safeAlt
      };

      var imgRef = 'wo-img://' + imgId;
      var destBlk = placeImage(doc, '![' + safeAlt + '](' + imgRef + ')', targetBlockId || state.activeBlockId);

      state.activeBlockId = destBlk.id;
      state.sessionTouchedBlocks[destBlk.id] = true;
      markSessionActivity(destBlk.id, 'drafted');
      renderPageBlocks();
      saveToStorage();
      showToast(said || 'Inserted inline image');
      return { id: imgId, ref: imgRef, blockId: destBlk.id };
    }

    async function insertImageFiles(fileList, targetBlockId) {
      var files = Array.prototype.slice.call(fileList || []).filter(isImageFile);
      if (files.length === 0) {
        showToast('Choose a PNG, JPEG, GIF, or WebP image file');
        return [];
      }
      var inserted = [];
      var curAnchor = targetBlockId || state.activeBlockId;
      for (var i = 0; i < files.length; i += 1) {
        var dataUri = await readFileAsDataUri(files[i]);
        var defaultAlt = String(files[i].name || '').replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim();
        var res = insertImageDataUri(dataUri, files[i].name, defaultAlt, curAnchor);
        if (res) {
          inserted.push(res);
          curAnchor = res.blockId;
        }
      }
      if (inserted.length) app.focusBlock(curAnchor, true); // typing goes on after the picture
      return inserted;
    }

    /** The picture taken out of its paragraph; a paragraph it leaves empty goes too, unless it is the only one. */
    function removeImage(doc, blk, place) {
      pushUndoSnapshot();
      blk.variants[blk.activeVariant] = Core.closeGap(place.before, place.after);
      if (blk.variants.length === 1 && !blk.variants[0] && doc.blocks.length > 1) {
        doc.blocks.splice(findBlockIndex(doc, blk.id), 1);
        renderPageBlocks();
      } else {
        renderSingleBlock(blk.id);
      }
      saveToStorage();
    }

    /** The caption as typed: one Undo until the writer leaves it. One the draft can't keep stays in the field, marked, and is said. */
    function captionImage(doc, blk, place) {
      var input = el('imgCaptionInput');
      var caption = input.value.trim();
      var next = withCaption(place, caption);
      var refusedBefore = input.hasAttribute('aria-invalid');
      if (next === null) {
        input.setAttribute('aria-invalid', 'true');
        if (!refusedBefore) showToast(refusedCaption(place.run.alt));
        return;
      }
      input.removeAttribute('aria-invalid');
      if (next === blk.variants[blk.activeVariant]) return;
      app.beginTakeEdit(input);
      blk.variants[blk.activeVariant] = next;
      var image = doc.meta.images[state.imageTarget.imgId];
      if (image) image.alt = caption;
      renderSingleBlock(blk.id);
      saveToStorage();
    }

    /** `change`, given the open card's paragraph and the picture's place in it, if it is still there. */
    function changeImage(change) {
      var t = state.imageTarget;
      var doc = activeDoc();
      var blk = t ? findBlock(doc, t.blockId) : null;
      var place = blk ? pieceAt(blk.variants[blk.activeVariant] || '', 'image', t.index) : null;
      if (place && place.run.src === t.imgSrc) change(doc, blk, place);
    }

    /** The paragraph's elements on the page that match, in order. */
    function shownPieces(blockId, selector) {
      var blockEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"]');
      return blockEl ? Array.from(blockEl.querySelectorAll(selector)) : [];
    }

    /** The picture a span on the page shows: its link, caption, id and what the draft keeps of it. */
    function shownImage(doc, imgSpan) {
      var src = decodeURIComponent(imgSpan.getAttribute('data-img-src') || '');
      var id = imgSpan.getAttribute('data-img-id') || (src.indexOf('wo-img://') === 0 ? src.slice('wo-img://'.length) : '');
      var meta = id && doc.meta.images[id] ? doc.meta.images[id] : null;
      return {
        src: src,
        alt: decodeURIComponent(imgSpan.getAttribute('data-img-alt') || ''),
        id: id,
        meta: meta,
        width: (meta && meta.cardWidth) || imgSpan.getAttribute('data-card-width') || 'regular'
      };
    }

    function markWidth(buttons, width) {
      for (var i = 0; i < buttons.length; i += 1) {
        buttons[i].classList.toggle('is-current', buttons[i].getAttribute('data-width') === width);
      }
    }

    function sayFeature(isFeature) {
      el('imgSetFeatureBtn').textContent = isFeature ? 'Feature image ✓' : 'Set as feature image';
    }

    function showPopover(id, span) {
      el(id).classList.remove('wo-hidden');
      if (typeof span.getBoundingClientRect === 'function') {
        positionFloatingElement(el(id), span.getBoundingClientRect(), false);
      }
    }

    function openImagePopover(blockId, imgSpan) {
      app.finishTakeEdit(); // the caption of the picture open until now
      closeAllPopoversExcept('imagePopover');
      var doc = activeDoc();
      if (!doc || !imgSpan) return;

      var image = shownImage(doc, imgSpan);
      state.imageTarget = {
        blockId: blockId,
        imgSrc: image.src,
        imgId: image.id,
        index: shownPieces(blockId, '.wo-inline-image').indexOf(imgSpan)
      };

      el('imgCaptionInput').value = image.alt;
      el('imgCaptionInput').removeAttribute('aria-invalid');
      markWidth(el('imagePopover').querySelectorAll('.js-img-width'), image.width);
      sayFeature(doc.meta.featureImageRef === image.src);
      app.drawingUi.syncFigureControls(image.meta); // the drawing part is installed later

      showPopover('imagePopover', imgSpan);
    }

    function chooseWidth(button, widthBtns) {
      var t = state.imageTarget;
      var nextW = button.getAttribute('data-width') || 'regular';
      if (!t || !t.imgId) return;
      var img = activeDoc().meta.images[t.imgId];
      if (!img || img.cardWidth === nextW) return;
      pushUndoSnapshot(); // a step of its own, as its caption is: no other step's Undo takes it
      img.cardWidth = nextW;
      markWidth(widthBtns, nextW);
      renderSingleBlock(t.blockId);
      saveToStorage();
    }

    function toggleFeatureImage() {
      var t = state.imageTarget;
      if (!t) return;
      var doc = activeDoc();
      doc.meta.featureImageRef = doc.meta.featureImageRef === t.imgSrc ? '' : t.imgSrc;
      sayFeature(doc.meta.featureImageRef === t.imgSrc);
      saveToStorage();
      showToast(doc.meta.featureImageRef ? 'Set as Ghost feature image' : 'Cleared Ghost feature image');
    }

    function deleteImage() {
      if (!state.imageTarget) return;
      changeImage(removeImage);
      closeAllPopoversExcept(null);
      showToast('Removed inline image');
    }

    /** The inline image card's controls. */
    function bindImage() {
      on('imgCloseBtn', 'click', function () {
        closeAllPopoversExcept(null);
      });
      on('imgCaptionInput', 'input', function () { changeImage(captionImage); });
      on('imgCaptionInput', 'blur', app.finishTakeEdit);
      var widthBtns = document.querySelectorAll('.js-img-width');
      for (var w = 0; w < widthBtns.length; w += 1) {
        widthBtns[w].addEventListener('click', function () { chooseWidth(this, widthBtns); });
      }
      on('imgSetFeatureBtn', 'click', toggleFeatureImage);
      on('imgDeleteBtn', 'click', deleteImage);
    }

    /* Equations */

    function refreshMathPreviewBox() {
      var box = el('mathPreviewBox');
      var input = el('mathInput');
      var chk = el('mathDisplayCheck');
      if (!box || !input) return;
      var tex = input.value.trim();
      if (!tex) {
        box.innerHTML = '<span class="wo-setting-status">Type LaTeX to preview…</span>';
        return;
      }
      box.innerHTML = Publish.renderLatex ? Publish.renderLatex(tex, Boolean(chk && chk.checked)) : tex;
    }

    function openMathPopover(blockId, mathSpan) {
      closeAllPopoversExcept('mathPopover');
      if (!mathSpan) return;
      var mathIndex = Math.max(0, shownPieces(blockId, '.wo-math').indexOf(mathSpan));
      var tex = decodeURIComponent(mathSpan.getAttribute('data-math-tex') || '');
      var isDisplay = mathSpan.getAttribute('data-math-display') === '1';

      state.mathTarget = {
        blockId: blockId,
        mathIndex: mathIndex
      };

      el('mathInput').value = tex;
      el('mathInput').removeAttribute('aria-invalid');
      el('mathDisplayCheck').checked = isDisplay;
      refreshMathPreviewBox();
      showPopover('mathPopover', mathSpan);
      el('mathInput').focus();
    }

    /** The paragraph with the equation as the editor holds it, or without one removed or emptied; null when the draft can't keep it. */
    function withEditedEquation(place, removeToken) {
      var tex = el('mathInput').value.trim();
      if (removeToken || !tex) return Core.closeGap(place.before, place.after);
      var display = Boolean(el('mathDisplayCheck').checked);
      if (!staysWhole(mathMd(tex, display))) return null;
      return withWords(Object.assign({}, place, { run: { math: true, display: display } }), tex);
    }

    function applyMathPopoverChanges(removeToken) {
      var target = state.mathTarget;
      if (!target) return false;
      var blk = findBlock(activeDoc(), target.blockId);
      if (!blk) return false;

      var place = pieceAt(blk.variants[blk.activeVariant] || '', 'math', target.mathIndex);
      if (!place) return false;

      var next = withEditedEquation(place, removeToken);
      if (next === null) {
        el('mathInput').setAttribute('aria-invalid', 'true');
        showToast(REFUSED_EQUATION);
        return false;
      }
      pushUndoSnapshot();
      blk.variants[blk.activeVariant] = next;

      closeAllPopoversExcept(null);
      renderSingleBlock(target.blockId);
      saveToStorage();
      return true;
    }

    /** The editor, opened on the paragraph's equation at `index` (its last, if there are fewer). */
    function openNewMath(blockId, index) {
      var spans = shownPieces(blockId, '.wo-math');
      var span = spans[index] || spans[spans.length - 1];
      if (span) openMathPopover(blockId, span);
    }

    function wrapAsMath(blk, selInfo) {
      var parts = splitEditableSelectionMarkdown(selInfo.editable, selInfo.range);
      var cleanTex = Core.stripMarkdownFormatting(Notes.withoutThoughts(parts.selectedMd)).replace(/^\$+|\$+$/g, '').trim() || 'E = mc^2';
      var next = withWords({ before: parts.beforeMd, after: parts.afterMd, run: { math: true, display: false } }, cleanTex);
      if (next === null) {
        showToast(REFUSED_EQUATION);
        return null;
      }
      pushUndoSnapshot();
      var priorCount = piecesOf(parts.beforeMd, 'math').length;
      blk.variants[blk.activeVariant] = next;
      el('selectionToolbar').classList.add('wo-hidden');
      state.selectionState = null;
      clearBrowserSelection();
      renderSingleBlock(blk.id);
      saveToStorage();
      openNewMath(blk.id, priorCount);
      return blk.id;
    }

    /** A new equation at the end of the paragraph asked for, or of a new one where that can't take it. */
    function appendMath(doc, explicitBlockId) {
      var bid = explicitBlockId || state.activeBlockId || (doc.blocks[0] && doc.blocks[0].id);
      var blk = findBlock(doc, bid);
      if (!blk || isWholeBlock(blk)) {
        blk = Core.createBlock('p', ['']);
        doc.blocks.push(blk);
        bid = blk.id;
      }

      pushUndoSnapshot();
      var existing = blk.variants[blk.activeVariant] || '';
      var prefixCount = piecesOf(existing, 'math').length;
      var spacer = existing && !/\s$/.test(existing) ? ' ' : '';
      blk.variants[blk.activeVariant] = existing + spacer + '$E = mc^2$';
      renderPageBlocks();
      saveToStorage();
      openNewMath(bid, prefixCount);
      return bid;
    }

    function chosenSelection(explicitSelInfo) {
      var held = state.selectionState && !state.selectionState.multiBlock ? state.selectionState : null;
      return explicitSelInfo || held || expandCaretToWordIfCollapsed();
    }

    function insertOrWrapMathSelection(explicitBlockId, explicitSelInfo) {
      var doc = activeDoc();
      if (!doc) return null;
      var selInfo = chosenSelection(explicitSelInfo);
      var blkSel = hasWords(selInfo) ? findBlock(doc, selInfo.blockId) : null;
      if (blkSel) return wrapAsMath(blkSel, selInfo);
      return appendMath(doc, explicitBlockId);
    }

    /** The equation editor's controls. */
    function bindMath() {
      on('mathCloseBtn', 'click', function () {
        closeAllPopoversExcept(null);
      });
      on('mathInput', 'input', function () {
        el('mathInput').removeAttribute('aria-invalid');
        refreshMathPreviewBox();
      });
      on('mathInput', 'keydown', function (ev) {
        if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
          ev.preventDefault();
          applyMathPopoverChanges(false);
        }
      });
      on('mathDisplayCheck', 'change', refreshMathPreviewBox);
      on('mathApplyBtn', 'click', function () {
        applyMathPopoverChanges(false);
      });
      on('mathDeleteBtn', 'click', function () {
        applyMathPopoverChanges(true);
      });
    }

    return {
      applyLiveSmartTypographyAtCaret: applyLiveSmartTypographyAtCaret,
      bindImage: bindImage,
      bindMath: bindMath,
      formatDocumentTypography: formatDocumentTypography,
      insertImageDataUri: insertImageDataUri,
      insertImageFiles: insertImageFiles,
      insertOrWrapMathSelection: insertOrWrapMathSelection,
      openImagePopover: openImagePopover,
      openMathPopover: openMathPopover
    };
  }

  root.WriteOnMediaUi = { install: install };
})(typeof window !== 'undefined' ? window : globalThis);
