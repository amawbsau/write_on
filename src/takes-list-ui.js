/*
 * Write_On's takes list (ADR 0037; stream #188, app-split step 6 parts 9 and 10): drawing it,
 * choosing a take and editing one, "Write another take", the width the word holds, Return, the keys at the foot, the
 * page's preview of a take being typed. A UI part: app.js builds the app context and calls
 * install(app) once. Opening the popover, placing it and cycling its takes are takes-popover-ui.js;
 * what is done with the open take is takes-ui.js.
 */
(function (root) {
  'use strict';

  var Alternatives = root.WriteOnAlternatives;
  var Audio = root.WriteOnAudio;
  var Commands = root.WriteOnCommands;
  var Core = root.WriteOnCore;

  /** The part, wired to the app context. Returns what app.js, the popover, its buttons and keys run. */
  function install(app) {
    var el = app.el;
    var state = app.state;
    var activeDoc = app.activeDoc;
    var activeMeta = app.activeMeta;
    var autoSizeAllAltTextareas = app.autoSizeAllAltTextareas;
    var altAnchorEl = app.altAnchorEl;
    var autoSizeAltTextarea = app.autoSizeAltTextarea;
    var beginTakeEdit = app.beginTakeEdit;
    var commitChosenTake = app.commitChosenTake;
    var commitInlineTokens = app.commitInlineTokens;
    var countDistinctCleanOptions = app.countDistinctCleanOptions;
    var findBlock = app.findBlock;
    var finishTakeEdit = app.finishTakeEdit;
    var getAltTokenContext = app.getAltTokenContext;
    var makeSentenceTakes = app.makeSentenceTakes;
    var positionAltPopover = app.positionAltPopover;
    var pushUndoSnapshot = app.pushUndoSnapshot;
    var removeAltOption = app.removeAltOption;
    var renderSingleBlock = app.renderSingleBlock;
    var refreshStatsAndLabIndicators = app.refreshStatsAndLabIndicators;
    var scheduleSave = app.scheduleSave;
    var shownSentence = app.shownSentence;
    var shownThemeHas = app.shownThemeHas;
    var shortcutLabel = app.shortcutLabel;
    var shorterTakeUi = app.shorterTakeUi;
    var showToast = app.showToast;
    var suggestOffered = app.suggestOffered;

    /** Show a word's take at `idx`; the index shown, or null when nothing changed. */
    function chooseInWord(target, idx) {
      var ctx = getAltTokenContext(target.blockId, target.altId);
      if (!ctx) return null;
      var activeIdx = Math.max(0, Math.min(idx, ctx.token.options.length - 1));
      if (ctx.token.active === activeIdx) return null;
      ctx.token.active = activeIdx;
      commitChosenTake(target.blockId, ctx.tokens, ctx.domOrder);
      return activeIdx;
    }

    /** The same for a paragraph's take. */
    function chooseInParagraph(target, idx) {
      var blk = findBlock(activeDoc(), target.blockId);
      if (!blk) return null;
      var activeIdx = Math.max(0, Math.min(idx, blk.variants.length - 1));
      if (blk.activeVariant === activeIdx) return null;
      blk.activeVariant = activeIdx;
      renderSingleBlock(target.blockId);
      scheduleSave();
      return activeIdx;
    }

    function activateAltOptionInPlace(idx) {
      var target = state.altTarget;
      if (!target) return;
      var activeIdx = target.mode === 'inline' ? chooseInWord(target, idx) : chooseInParagraph(target, idx);
      if (activeIdx === null) return;

      if (Audio) Audio.playTick(activeIdx);
      if (target.mode === 'block' && !el('altOptionsList').contains(document.activeElement)) renderAltPopoverContent();
      else markShowingTake(activeIdx);
      holdAltWidth();
      positionAltPopover();
    }

    /** Mark the take on the page as showing, and name it on the Keep button. */
    function markShowingTake(activeIdx) {
      var rows = el('altOptionsList').querySelectorAll('.wo-alt-option-row');
      for (var r = 0; r < rows.length; r += 1) {
        var showing = r === activeIdx;
        rows[r].classList.toggle('is-active', showing);
        rows[r].querySelector('.wo-alt-radio').setAttribute('aria-checked', showing ? 'true' : 'false');
        var prov = rows[r].querySelector('.wo-alt-prov');
        prov.textContent = Alternatives.takeLabel(rows[r].getAttribute('data-source'), showing);
        if (showing) el('altSettleBtn').textContent = Alternatives.keepLabel(storedWords(rows[r].querySelector('.wo-alt-option-input')));
      }
      shorterTakeUi.dress();
    }

    function activateAltIndex(idx) {
      var target = state.altTarget;
      if (!target) return;
      if (target.mode === 'inline') {
        var ctx = getAltTokenContext(target.blockId, target.altId);
        if (!ctx) return;
        ctx.token.active = Math.max(0, Math.min(idx, ctx.token.options.length - 1));
        commitChosenTake(target.blockId, ctx.tokens, ctx.domOrder);
      } else {
        var blk = findBlock(activeDoc(), target.blockId);
        if (!blk) return;
        blk.activeVariant = Math.max(0, Math.min(idx, blk.variants.length - 1));
        renderSingleBlock(target.blockId);
        scheduleSave();
      }
      if (Audio) Audio.playTick(idx);
      renderAltPopoverContent();
    }

    /*
     * Words a take can't hold (takes-marks; the rule is Core.takeHolds). They never reach the draft:
     * the field keeps them, marked aria-invalid with a note under it, until they can be stored. When
     * the field goes first, they go to Overflow, so nothing typed is lost.
     */
    var heldIn = null; // the id of the draft they were typed in
    var notes = 0;

    function isHeld(input) {
      return input.hasAttribute('aria-invalid');
    }

    /** What the draft has for a field: its words, or, while they can't be stored, the last that were. */
    function storedWords(input) {
      return isHeld(input) ? input.getAttribute('data-kept') : input.value;
    }

    /** Say by the field that its words aren't in the draft, which has `kept` (null on the new take line). */
    function holdWords(input, kept) {
      if (isHeld(input)) return;
      heldIn = activeDoc().id;
      notes += 1;
      var note = document.createElement('p');
      note.id = 'altHeld' + notes;
      note.className = 'wo-alt-held';
      note.textContent = Alternatives.heldNote(kept);
      input.closest('.wo-alt-option-row, form').insertAdjacentElement('afterend', note);
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', note.id);
      input.setAttribute('data-kept', kept || '');
      el('altHeldStatus').textContent = note.textContent;
      positionAltPopover();
    }

    function letGo(input) {
      if (!isHeld(input)) return;
      el(input.getAttribute('aria-describedby')).remove();
      ['aria-invalid', 'aria-describedby', 'data-kept'].forEach(function (name) { input.removeAttribute(name); });
      el('altHeldStatus').textContent = '';
      positionAltPopover();
    }

    /** The fields in `place` are about to go: words they still hold go to Overflow, as one undo step. */
    function setAsideHeld(place) {
      var fields = Array.from(place.querySelectorAll('[aria-invalid]'));
      if (!fields.length) return;
      var wordings = fields.map(function (input) {
        var words = input.value.trim();
        input.value = storedWords(input);
        letGo(input);
        return words;
      });
      var doc = state.docs.find(function (d) { return d.id === heldIn; });
      if (!doc) return;
      if (doc === activeDoc()) pushUndoSnapshot();
      else app.noteStepsLeft(doc);
      wordings.forEach(function (words) {
        doc.overflow.unshift({ id: Core.nextId('ov'), text: words, createdAt: Date.now() });
      });
      refreshStatsAndLabIndicators();
      scheduleSave();
      showToast(Alternatives.movedNote(wordings));
    }

    /** Whether the new take line's words can be a take of the open word; "??" asks for suggestions instead. */
    function newTakeHolds(words) {
      var target = state.altTarget;
      var ctx = target && target.mode === 'inline' ? getAltTokenContext(target.blockId, target.altId) : null;
      if (!ctx || !Alternatives.typedPreview(words)) return true;
      ctx.token.options.push(words);
      return Core.takeHolds(ctx.tokens, ctx.tokenIndex, ctx.token.options.length - 1, words);
    }

    /** The new take line on Return: whether it keeps its words, because a take can't hold them. */
    function holdNewTake() {
      var line = el('altNewInput');
      if (newTakeHolds(line.value)) return false;
      holdWords(line, null);
      return true;
    }

    el('altNewInput').addEventListener('input', function (ev) {
      if (isHeld(ev.target) && newTakeHolds(ev.target.value)) letGo(ev.target);
    });
    // Suggest takes the line's words as what to ask for.
    el('altAiSuggestBtn').addEventListener('click', function () { letGo(el('altNewInput')); });

    function updateAltOptionText(idx, input) {
      var text = input.value;
      var target = state.altTarget;
      if (!target) return;
      var optionsRef = null;
      if (target.mode === 'inline') {
        var ctx = getAltTokenContext(target.blockId, target.altId);
        if (!ctx) return;
        if (!Core.takeHolds(ctx.tokens, ctx.tokenIndex, idx, text)) {
          holdWords(input, ctx.token.options[idx]);
          return;
        }
        letGo(input);
        beginTakeEdit(input);
        ctx.token.options[idx] = text;
        optionsRef = ctx.token.options;
        commitInlineTokens(target.blockId, ctx.tokens, ctx.domOrder);
      } else {
        var blk = findBlock(activeDoc(), target.blockId);
        if (!blk) return;
        beginTakeEdit(input);
        blk.variants[idx] = text;
        optionsRef = blk.variants;
        renderSingleBlock(target.blockId);
        scheduleSave();
      }
      dressBlindButton(optionsRef);
    }

    /** Edit opens a paragraph take's raw text, the markup included (slice U11a, 1A). */
    function editTakeButton(row, input) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-alt-edit-btn';
      btn.textContent = 'Edit';
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        openTakeEditor(row, input);
      });
      return btn;
    }

    function openTakeEditor(row, input) {
      row.classList.add('is-editing');
      row.querySelector('.wo-alt-read').classList.add('wo-hidden');
      input.classList.remove('wo-hidden');
      el('altParaHint').classList.remove('wo-hidden');
      autoSizeAltTextarea(input);
      try { input.focus(); } catch (_) {}
      positionAltPopover();
    }

    /** "Write another take": a copy of the paragraph to change, or the sentence made a take. */
    function writeAnotherVersion() {
      var target = state.altTarget;
      if (!target) return;
      if (state.altSentenceOffer) {
        state.altSentenceOffer = false;
        if (makeSentenceTakes() === false) {
          state.altSentenceOffer = true;
          return;
        }
      } else {
        var blk = findBlock(activeDoc(), target.blockId);
        if (!blk) return;
        pushUndoSnapshot();
        blk.variants.push(blk.variants[blk.activeVariant] || blk.variants[0] || '');
        renderSingleBlock(target.blockId);
        scheduleSave();
        renderAltPopoverContent();
      }
      var rows = el('altOptionsList').querySelectorAll('.wo-alt-option-row');
      var last = rows[rows.length - 1];
      var input = last.querySelector('.wo-alt-option-input');
      if (target.mode === 'block') openTakeEditor(last, input);
      else input.focus();
    }

    /**
     * While the popover is open, a word's alternative keeps the width of its longest take, so the
     * text after it doesn't move as ↑/↓ try each take (slice U11a, 5C1). Released on close.
     */
    function holdAltWidth() {
      releaseAltWidth();
      var target = state.altTarget;
      if (!target || target.mode !== 'inline' || el('altPopover').classList.contains('wo-hidden')) return;
      var span = altAnchorEl();
      var ctx = getAltTokenContext(target.blockId, target.altId);
      var editable = span && span.closest('.wo-editable');
      if (!ctx || !editable || !span.getBoundingClientRect().width) return;
      var widest = widestTake(span, ctx.token.options);
      if (widest > editable.clientWidth * 0.6) return;
      span.classList.add('is-held');
      span.style.minWidth = widest + 'px';
    }

    function releaseAltWidth() {
      var held = el('editorContainer').querySelectorAll('.wo-alt.is-held');
      for (var i = 0; i < held.length; i += 1) {
        held[i].classList.remove('is-held');
        held[i].style.minWidth = '';
      }
    }

    /** The widest the alternative's span would be with each take showing, measured off screen. */
    function widestTake(span, options) {
      var probe = span.cloneNode(true);
      probe.classList.add('is-held', 'wo-alt-probe');
      probe.style.position = 'absolute';
      probe.style.visibility = 'hidden';
      span.parentNode.insertBefore(probe, span);
      var label = probe.querySelector('.wo-alt-label') || probe;
      var widest = 0;
      options.forEach(function (opt) {
        label.textContent = Core.stripMarkdownFormatting(opt);
        widest = Math.max(widest, probe.getBoundingClientRect().width);
      });
      probe.remove();
      return Math.ceil(widest);
    }

    /**
     * Whether `ev`, in a take, is a Return (slice U10, Alternatives.isReturn). A held Enter's keydown
     * is noted until its line break's beforeinput, which follows in the same task, has passed.
     */
    function takeReturn(ev) {
      if (ev.type === 'keydown' && Alternatives.heldEnter(ev)) {
        state.heldEnter = true;
        setTimeout(function () { state.heldEnter = false; }, 0);
      }
      return Alternatives.isReturn(ev, state.heldEnter);
    }

    /**
     * Return in a take opens the new take line (slice U10); in a paragraph's take too, where
     * Shift+Return makes a line break (slice U11a, the owner's decision of 13 December 2026).
     */
    function bindTakeReturn(input) {
      input.addEventListener('keydown', returnToNewTake);
      input.addEventListener('beforeinput', returnToNewTake);
    }

    /** Return in a word's or a sentence's take: the caret goes to the new take line under the takes. */
    function returnToNewTake(ev) {
      if (!takeReturn(ev)) return;
      ev.preventDefault();
      el('altNewInput').focus();
    }

    /**
     * Return on the new take line adds it (slice U10). Done here, not left to the form: Safari's
     * on-screen keyboard may send only a beforeinput, and in Midnight blue the form's buttons are
     * hidden, so the browser's own submit on Return can't be counted on.
     */
    function returnAddsTake(ev) {
      if (!takeReturn(ev)) return;
      ev.preventDefault();
      el('altAddForm').dispatchEvent(new Event('submit', { cancelable: true }));
    }

    /**
     * One take so far (slice U11a, 1A): a paragraph with one take, or the Sentence tab opened on a
     * word, shows the text once and offers "Write another take"; nothing is added until then.
     */
    function showOneTake(target, ctx, options) {
      var offer = Boolean(state.altSentenceOffer);
      var single = offer || (target.mode === 'block' && options.length < 2);
      var pop = el('altPopover');
      pop.classList.toggle('is-one-take', single);
      pop.classList.toggle('is-offer', offer);
      el('altOneTake').classList.toggle('wo-hidden', !single);
      el('altReadKey').classList.toggle('wo-hidden', target.mode !== 'block' || single);
      el('altParaHint').classList.add('wo-hidden');
      if (!offer) return;
      var row = document.createElement('div');
      row.className = 'wo-alt-option-row is-active is-multiline';
      var read = document.createElement('div');
      read.className = 'wo-alt-read';
      read.textContent = Core.stripMarkdownFormatting(shownSentence(ctx));
      row.appendChild(read);
      el('altOptionsList').appendChild(row);
      positionAltPopover();
    }

    /** A paragraph's take as it will print, or, for the showing take, with its inline choices dotted. */
    function blockTakeBody(raw, showingRaw, isShowing, input) {
      var body = document.createElement('div');
      body.className = 'wo-alt-take';
      var read = document.createElement('div');
      read.className = 'wo-alt-read';
      if (isShowing) readShowingTake(read, raw);
      else readOtherTake(read, raw, showingRaw);
      input.classList.add('wo-hidden');
      read.addEventListener('click', function () { openTakeEditor(body.closest('.wo-alt-option-row'), input); });
      body.appendChild(read);
      body.appendChild(input);
      return body;
    }

    function plainTake(raw) {
      return Core.stripMarkdownFormatting(Core.resolveInlineClean(raw));
    }

    function readShowingTake(read, raw) {
      Core.parseInlineTokens(raw).forEach(function (tok) {
        if (tok.kind === 'text') read.appendChild(document.createTextNode(Core.stripMarkdownFormatting(tok.value)));
        if (tok.kind !== 'alt') return;
        var choice = document.createElement('span');
        choice.className = 'wo-alt-read-choice';
        choice.textContent = Core.stripMarkdownFormatting(tok.options[tok.active] || tok.options[0] || '');
        read.appendChild(choice);
      });
    }

    var DIFF_TAGS = { added: 'mark', cut: 'del' };

    function readOtherTake(read, raw, showingRaw) {
      Alternatives.wordDiff(plainTake(showingRaw), plainTake(raw)).forEach(function (seg, i) {
        if (i > 0) read.appendChild(document.createTextNode(' '));
        if (seg.change === 'same') {
          read.appendChild(document.createTextNode(seg.text));
          return;
        }
        var mark = document.createElement(DIFF_TAGS[seg.change]);
        mark.className = seg.change === 'added' ? 'wo-alt-diff' : 'wo-alt-cut';
        mark.textContent = seg.text;
        read.appendChild(mark);
      });
    }

    /**
     * More's two items in plain words, each with its note (slice U11a, 5B1): linking applies to a
     * word or a sentence; setting aside names the take kept and the takes it moves to Overflow.
     */
    function describeMoreItems(target, ctx, takes, active) {
      var inline = target.mode === 'inline' && Boolean(ctx && ctx.token);
      el('altChordBtn').classList.toggle('wo-hidden', !inline);
      if (inline) {
        el('altChordLabel').textContent = Alternatives.chordLabel(ctx.token.chordGroup);
        el('altChordNote').textContent = Alternatives.chordNote(ctx.token.chordGroup);
        el('altChordBtn').classList.toggle('is-active', Boolean(ctx.token.chordGroup));
      }
      var others = takes.filter(function (t, i) { return i !== active; });
      el('altStashNote').textContent = Alternatives.asideNote(takes[active], others);
    }

    /** The words of the sentence either side of a take, read but not edited. */
    function altContext(text) {
      var span = document.createElement('span');
      span.className = 'wo-alt-context';
      span.textContent = text;
      return span;
    }

    /** The keys, listed at the popover's foot from the registry. */
    function renderAltKeys() {
      var settle = Commands.COMMANDS.filter(function (c) { return c.id === 'alt.settle'; })[0];
      var parts = [[['↑', '↓'], 'try in place'], [[shortcutLabel(settle.keys)], 'keep'], [['Esc'], 'close']];
      var foot = el('altKeys');
      foot.textContent = '';
      parts.forEach(function (part) {
        var item = document.createElement('span');
        part[0].forEach(function (key) { item.appendChild(keyCap(key)); });
        item.appendChild(document.createTextNode(' ' + part[1]));
        foot.appendChild(item);
      });
    }

    var RETURN_KEY = '\u21A9\uFE0E';

    /**
     * A key as a <kbd>; Return's arrow is drawn as a small line in the key's ink, so no browser can
     * draw it as an emoji keycap (slice U11a, 4A). The text stays for reading aloud.
     */
    function keyCap(key) {
      var kbd = document.createElement('kbd');
      var at = key.indexOf(RETURN_KEY);
      if (at === -1) {
        kbd.textContent = key;
        return kbd;
      }
      kbd.appendChild(document.createTextNode(key.slice(0, at)));
      var said = document.createElement('span');
      said.className = 'wo-sr-only';
      said.textContent = RETURN_KEY;
      kbd.appendChild(said);
      kbd.insertAdjacentHTML('beforeend', '<svg class="wo-key-return" viewBox="0 0 12 12" aria-hidden="true"><path d="M10 2.5v4H2.5M5 4L2.5 6.5 5 9" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>');
      kbd.appendChild(document.createTextNode(key.slice(at + RETURN_KEY.length)));
      return kbd;
    }

    /*
     * A take typed in the takes list's last row (slice 15f). In Midnight blue the page shows it as
     * it's typed, as the reference does; only the page's look changes, and the take is added on
     * Return as before. A word's take fills the word's label; a paragraph's take shows in a copy
     * of the paragraph laid over it, so nothing the editor reads from the page is touched.
     */
    var takePreview = null; // { span, label, html } or { editable, node }

    function previewShowsWhileTyping() {
      return shownThemeHas('previewWhileTyping');
    }

    function clearTakePreview() {
      var p = takePreview;
      takePreview = null;
      if (!p) return;
      if (p.span) {
        p.span.classList.remove('is-previewing');
        p.label.innerHTML = p.html;
        return;
      }
      p.editable.classList.remove('is-previewed');
      if (p.node.parentNode) p.node.parentNode.removeChild(p.node);
    }

    function startWordPreview(blockEl, altId) {
      var span = blockEl.querySelector('.wo-alt[data-alt-id="' + altId + '"]');
      var label = span ? span.querySelector('.wo-alt-label') : null;
      if (!label) return null;
      span.classList.add('is-previewing');
      return { span: span, label: label, html: label.innerHTML };
    }

    function startParagraphPreview(blockEl) {
      var editable = blockEl.querySelector('.wo-editable');
      if (!editable) return null;
      var node = editable.cloneNode(false);
      ['contenteditable', 'id', 'data-block-id', 'spellcheck', 'role', 'tabindex', 'aria-label', 'aria-multiline'].forEach(function (name) {
        node.removeAttribute(name);
      });
      node.classList.add('wo-take-preview');
      node.setAttribute('aria-hidden', 'true');
      editable.classList.add('is-previewed');
      editable.parentNode.insertBefore(node, editable.nextSibling);
      return { editable: editable, node: node };
    }

    function startTakePreview(target) {
      var blockEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + target.blockId + '"]');
      if (!blockEl) return null;
      return target.mode === 'inline' ? startWordPreview(blockEl, target.altId) : startParagraphPreview(blockEl);
    }

    /** The preview on the page, started afresh if a render has replaced the one there was. */
    function livePreview() {
      if (takePreview && !(takePreview.span || takePreview.editable).isConnected) clearTakePreview();
      if (!takePreview) takePreview = startTakePreview(state.altTarget);
      return takePreview;
    }

    function showTakePreview(typed) {
      var text = previewShowsWhileTyping() && state.altTarget ? Alternatives.typedPreview(typed) : '';
      if (!text) {
        clearTakePreview();
        return;
      }
      var preview = livePreview();
      if (preview) (preview.label || preview.node).textContent = text;
    }

    /** The open takes and the one showing; null, with the popover closed, when what held them has gone. */
    function openTakes(target) {
      var inline = target.mode === 'inline';
      var held = inline ? getAltTokenContext(target.blockId, target.altId) : findBlock(activeDoc(), target.blockId);
      if (!held) {
        el('altPopover').classList.add('wo-hidden');
        return null;
      }
      if (!inline) return { target: target, ctx: null, options: held.variants, active: held.activeVariant };
      return { target: target, ctx: held, options: held.token.options, active: held.token.active };
    }

    /** The tab the takes are shown under: a long word take reads as a sentence. */
    function takesTab(view) {
      if (state.altSentenceOffer) return 'sentence';
      if (view.target.mode === 'block') return 'paragraph';
      var showing = Core.stripMarkdownFormatting(view.options[view.active] || view.options[0] || '');
      return (showing.match(/\S+/g) || []).length > 4 ? 'sentence' : 'word';
    }

    var TAB_IDS = { word: 'altTabWord', sentence: 'altTabSentence', paragraph: 'altTabParagraph' };

    function markTakesTab(active) {
      Object.keys(TAB_IDS).forEach(function (tab) {
        var button = el(TAB_IDS[tab]);
        if (button) button.classList.toggle('is-active', tab === active);
      });
    }

    function takeInput(view, text, idx) {
      var long = view.target.mode === 'block' || view.target.shorter;
      var input = document.createElement(long ? 'textarea' : 'input');
      if (long) input.rows = 1;
      else input.type = 'text';
      input.className = 'wo-alt-option-input' + (long ? ' wo-alt-option-textarea' : '');
      input.value = text;
      if (view.around) input.size = Math.max(3, String(text).length + 1);
      input.setAttribute('aria-label', 'Take ' + (idx + 1));
      input.addEventListener('focus', function () {
        activateAltOptionInPlace(idx);
      });
      input.addEventListener('click', function (ev) {
        ev.stopPropagation();
        activateAltOptionInPlace(idx);
      });
      bindTakeReturn(input);
      input.addEventListener('input', function () {
        if (input.rows) autoSizeAltTextarea(input);
        else input.size = Math.max(3, input.value.length + 1);
        updateAltOptionText(idx, input);
      });
      input.addEventListener('blur', finishTakeEdit);
      return input;
    }

    function takeRadio(idx, title) {
      var radio = document.createElement('button');
      radio.type = 'button';
      radio.className = 'wo-alt-radio';
      radio.setAttribute('role', 'radio');
      radio.setAttribute('aria-label', 'Show take ' + (idx + 1));
      radio.title = title;
      radio.addEventListener('click', function (ev) {
        ev.stopPropagation();
        activateAltIndex(idx);
      });
      return radio;
    }

    function removeTakeButton(idx) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-icon-btn wo-icon-btn-sm';
      btn.title = 'Remove option';
      btn.textContent = '×';
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        removeAltOption(idx);
      });
      return btn;
    }

    /** A row's words: a paragraph's take as it prints, or a field, in its sentence where there is one. */
    function takeContent(view, text, idx, input) {
      if (view.target.mode === 'block') return blockTakeBody(text, view.options[view.active], idx === view.active, input);
      if (!view.around) return input;
      var sentence = document.createElement('span');
      sentence.className = 'wo-alt-sentence';
      sentence.appendChild(altContext(view.around.before));
      sentence.appendChild(input);
      sentence.appendChild(altContext(view.around.after));
      return sentence;
    }

    function takeRow(view, text, idx, source) {
      var block = view.target.mode === 'block';
      var row = document.createElement('div');
      row.className = 'wo-alt-option-row' + (idx === view.active ? ' is-active' : '') + (block ? ' is-multiline' : '');
      row.setAttribute('data-source', source);

      var prov = document.createElement('span');
      prov.className = 'wo-alt-prov' + (source !== 'you' ? ' is-bot' : '');
      prov.title = Alternatives.takeTitle(source);
      var input = takeInput(view, text, idx);

      row.addEventListener('click', function (ev) {
        if (ev.target && ev.target.closest && (ev.target.closest('.wo-icon-btn') || ev.target.closest('.wo-alt-radio'))) return;
        activateAltOptionInPlace(idx);
        if (ev.target !== input) {
          try { input.focus(); } catch (_) {}
        }
      });

      row.appendChild(takeRadio(idx, prov.title));
      row.appendChild(takeContent(view, text, idx, input));
      row.appendChild(prov);
      if (block) row.appendChild(editTakeButton(row, input));
      if (view.options.length > 1) row.appendChild(removeTakeButton(idx));
      return row;
    }

    /** A row for each take; returns whether any shown came from the bot. */
    function drawTakeRows(view, list, fresh) {
      var botMap = activeMeta().botOptions || {};
      var hasBot = false;
      view.options.forEach(function (text, idx) {
        if (fresh && idx === 1) return;
        var source = Alternatives.takeSource(botMap[String(text || '').trim()]);
        if (source !== 'you') hasBot = true;
        list.appendChild(takeRow(view, text, idx, source));
      });
      return hasBot;
    }

    /** Blind A/B needs two takes that read differently. */
    function dressBlindButton(options) {
      var button = el('altBlindSettleBtn');
      if (!button) return;
      var distinct = countDistinctCleanOptions(options);
      button.disabled = distinct < 2;
      button.title = distinct < 2 ? 'Add or edit a second distinct option to compare' : 'Compare shuffled variations without bias';
    }

    /** The buttons and the new take line under the rows. */
    function dressListFoot(view, hasBot) {
      var options = view.options;
      if (el('altClearBotBtn')) {
        el('altClearBotBtn').classList.toggle('wo-hidden', !(hasBot && options.length > 1));
      }
      var takes = view.target.mode === 'inline' ? options : options.map(function (v) { return Core.resolveInlineClean(v); });
      var offered = suggestOffered(takes[view.active] || takes[0], takes);
      el('altAiSuggestBtn').classList.toggle('wo-hidden', !offered);
      el('altNewInput').placeholder = Alternatives.addPlaceholder(offered);
      describeMoreItems(view.target, view.ctx, takes, view.active);
      dressBlindButton(options);
      el('altSettleBtn').disabled = options.length < 2;
      shorterTakeUi.dress();
    }

    /** A paragraph's fields take their words' height, once the popover is on show to be measured. */
    function fitTakeFields(target) {
      if (target.mode === 'block' && !el('altPopover').classList.contains('wo-hidden')) autoSizeAllAltTextareas();
    }

    /** Draw the open takes afresh: the tab, a row for each, and what can be done with them. */
    function renderAltPopoverContent() {
      var target = state.altTarget;
      if (!target) return;

      var list = el('altOptionsList');
      setAsideHeld(list);
      list.innerHTML = '';

      var view = openTakes(target);
      if (!view) return;
      markTakesTab(takesTab(view));
      showOneTake(target, view.ctx, view.options);
      if (state.altSentenceOffer) return;
      var word = target.mode === 'inline' && !target.shorter;
      view.around = word ? Alternatives.sentenceAround(view.ctx.tokens, view.ctx.tokenIndex, Core.stripMarkdownFormatting) : null;
      // A word's new take shows the word once, over the box for the take to come (ED-05).
      var fresh = word && Alternatives.isUntouched(view.options, view.ctx.token.chordGroup);

      var hasBot = drawTakeRows(view, list, fresh);
      markShowingTake(fresh ? 0 : view.active);
      dressListFoot(view, hasBot);
      fitTakeFields(target);
      holdAltWidth();
      positionAltPopover();
    }

    return {
      activateAltIndex: activateAltIndex,
      activateAltOptionInPlace: activateAltOptionInPlace,
      altContext: altContext,
      bindTakeReturn: bindTakeReturn,
      blockTakeBody: blockTakeBody,
      clearTakePreview: clearTakePreview,
      describeMoreItems: describeMoreItems,
      editTakeButton: editTakeButton,
      holdAltWidth: holdAltWidth,
      holdNewTake: holdNewTake,
      markShowingTake: markShowingTake,
      openTakeEditor: openTakeEditor,
      releaseAltWidth: releaseAltWidth,
      renderAltKeys: renderAltKeys,
      renderAltPopoverContent: renderAltPopoverContent,
      returnAddsTake: returnAddsTake,
      setAsideHeld: setAsideHeld,
      showOneTake: showOneTake,
      showTakePreview: showTakePreview,
      updateAltOptionText: updateAltOptionText,
      writeAnotherVersion: writeAnotherVersion
    };
  }

  root.WriteOnTakesListUi = { install: install };
})(globalThis);
