/*
 * Write_On's drawn caret at a full line (src/hung-caret.js, stream #420). While the caret is after a space that
 * hangs past its paragraph's or cell's column, the browser's is made clear and one is drawn at the start of the
 * next line, with room made for that line. Nothing in the text is touched, so the draft, the words' places, an
 * input method's composition and paper are as they were.
 * A UI part (ADR 0037): app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var HungCaret = root.WriteOnHungCaret;
  var Places = root.WriteOnWordPlaces;

  var HUNG = 'is-hung';

  function number(value) { return parseFloat(value) || 0; }

  /** The browser's caret after a space in the place that has the focus, and that place; null anywhere else. */
  function afterSpace() {
    var sel = window.getSelection();
    var range = sel.rangeCount && sel.isCollapsed ? sel.getRangeAt(0) : null;
    var box = range && Places.placeOf(range.startContainer);
    if (!box || box !== document.activeElement) return null;
    if (!/ $/.test(Places.rangeOf(box, 0, range.startContainer, range.startOffset).toString())) return null;
    var rect = range.getClientRects ? range.getClientRects()[0] : null;
    return rect ? { box: box, rect: rect } : null;
  }

  /** The part of a box its words are in. */
  function columnOf(box, look) {
    var rect = box.getBoundingClientRect();
    return {
      left: rect.left + number(look.borderLeftWidth) + number(look.paddingLeft),
      right: rect.right - number(look.borderRightWidth) - number(look.paddingRight),
      bottom: rect.bottom - number(look.borderBottomWidth) - number(look.paddingBottom)
    };
  }

  function install(app) {
    var held = null; // { box, caret }: the place whose caret is drawn, and the one drawn

    function clear() {
      if (!held) return;
      held.box.classList.remove(HUNG);
      held.box.style.paddingBottom = '';
      held.caret.remove();
      held = null;
    }

    function draw(box, spot, look) {
      var block = box.closest('.wo-block');
      var from = block.getBoundingClientRect();
      var caret = document.createElement('span');
      caret.className = 'wo-hung-caret';
      caret.setAttribute('aria-hidden', 'true');
      caret.style.left = (spot.left - from.left - block.clientLeft) + 'px';
      caret.style.top = (spot.top - from.top - block.clientTop) + 'px';
      caret.style.height = spot.height + 'px';
      caret.style.backgroundColor = look.caretColor && look.caretColor !== 'auto' ? look.caretColor : look.color;
      if (spot.room) box.style.paddingBottom = (number(look.paddingBottom) + spot.room) + 'px';
      box.classList.add(HUNG);
      block.appendChild(caret);
      held = { box: box, caret: caret };
      if (caret.scrollIntoView) caret.scrollIntoView({ block: 'nearest' });
    }

    /** The caret, or the room the page has for it, may have changed. */
    function follow() {
      clear();
      var at = afterSpace();
      if (!at) return;
      var look = window.getComputedStyle(at.box);
      var lineHeight = number(look.lineHeight) || at.rect.height * 1.2; // `normal` is no number
      var spot = HungCaret.spot(at.rect, columnOf(at.box, look), lineHeight, look.textAlign);
      if (spot) draw(at.box, spot, look);
    }

    function bind() {
      var page = app.el('editorContainer');
      ['input', 'focusin', 'focusout'].forEach(function (type) { page.addEventListener(type, follow); });
      document.addEventListener('selectionchange', follow);
      window.addEventListener('resize', follow);
    }

    return { bind: bind, follow: follow };
  }

  root.WriteOnHungCaretUi = { install: install };
})(globalThis);
