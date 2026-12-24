/*
 * Write_On page keys UI part (docs/adr/0037-a-ui-part-per-place.md; docs/adr/0062)
 * The page for the keyboard and a screen reader (review of 23 December 2026, ED-07, ED-08, ED-09):
 * the page is one Tab stop, on the paragraph the caret was last in; each paragraph's handle is
 * out of the Tab order, named for the paragraph it acts on, and its menu opens from the paragraph
 * with a key; a heading block is a heading of its level round its text box; and the view switch is
 * a radio group the arrows move. app.js draws the page and calls in here.
 */
(function (root) {
  'use strict';

  var Keys = root.WriteOnPageKeys;

  /** Where the caret can be on the page: a paragraph's text, or a table's cell. */
  var STOPS = '.wo-editable, .wo-cell';
  /** A block's own controls beside its text, for the pointer and touch: never a Tab stop. */
  var BLOCK_CONTROLS = '.wo-block-gutter button, .wo-spine-controls button';
  /** The view switches: the top bar's, and the More sheet's row. */
  var SWITCHES = ['viewModeSwitch', 'mobileViewModeSwitch'];

  function all(node, selector) {
    return Array.prototype.slice.call(node.querySelectorAll(selector));
  }

  function install(app) {
    var state = app.state;
    var el = app.el;
    var menuFor = null; // { blockId, range }: the paragraph whose menu the key opened, and where its caret was

    function page() {
      return el('editorContainer');
    }

    function blockNode(blockId) {
      return page().querySelector('.wo-block[data-block-id="' + blockId + '"]');
    }

    /* One Tab stop (ED-07) ----------------------------------------------------------------------- */

    /** The page's one stop: where the focus is, else the paragraph the caret was last in, else the first. */
    function stopNode(stops) {
      var focused = document.activeElement;
      if (stops.indexOf(focused) !== -1) return focused;
      var last = state.activeBlockId ? blockNode(state.activeBlockId) : null;
      return (last && last.querySelector(STOPS)) || stops[0] || null;
    }

    function syncTabStops() {
      var stops = all(page(), STOPS);
      var stop = stopNode(stops);
      stops.forEach(function (node) { node.tabIndex = node === stop ? 0 : -1; });
      all(page(), BLOCK_CONTROLS).forEach(function (btn) { btn.tabIndex = -1; });
    }

    /* Handles named (ED-07) ---------------------------------------------------------------------- */

    function nameHandle(blockEl, position) {
      var handle = blockEl.querySelector('.wo-gutter-btn');
      var block = app.findBlock(app.activeDoc(), blockEl.getAttribute('data-block-id'));
      if (!handle || !block) return;
      handle.setAttribute('aria-label', Keys.handleName(app.blockKind(block.type), position, block.activeVariant + 1, block.variants.length));
    }

    /* Headings (ED-09) --------------------------------------------------------------------------- */

    /** A heading block's text box sits in a heading of its level, so the draft's sections can be listed and jumped between. */
    function wrapHeading(blockEl) {
      var level = Keys.headingLevel(blockEl.getAttribute('data-type'));
      var editable = blockEl.querySelector('.wo-editable');
      if (!level || !editable || editable.parentNode.classList.contains('wo-heading')) return;
      var heading = document.createElement('div');
      heading.className = 'wo-heading';
      heading.setAttribute('role', 'heading');
      heading.setAttribute('aria-level', String(level));
      editable.parentNode.insertBefore(heading, editable);
      heading.appendChild(editable);
    }

    /** After the page is drawn: its headings, its handles' names and its one Tab stop. */
    function afterRender() {
      all(page(), '.wo-block').forEach(function (blockEl, i) {
        wrapHeading(blockEl);
        nameHandle(blockEl, i + 1);
      });
      syncTabStops();
    }

    /** After one paragraph is drawn again: its handle's name (its takes may have changed) and the stops. */
    function afterBlock(blockEl) {
      nameHandle(blockEl, all(page(), '.wo-block').indexOf(blockEl) + 1);
      syncTabStops();
    }

    /* The handle's menu from the paragraph (ED-07; Alt+Enter, ADR 0062) -------------------------- */

    function menuItems() {
      return all(el('blockMenu'), 'button:not([disabled])').filter(function (item) {
        return !item.closest('.wo-hidden');
      });
    }

    function caretRange() {
      var sel = root.getSelection();
      return sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    }

    /** Open the menu of the paragraph the caret is in, with the focus on its first action. */
    function openMenu() {
      var blockId = state.activeBlockId;
      var blockEl = blockId ? blockNode(blockId) : null;
      if (!blockEl) return false;
      var range = caretRange();
      app.openBlockMenu(blockId, blockEl.querySelector('.wo-gutter-btn'));
      menuFor = { blockId: blockId, range: range && blockEl.contains(range.startContainer) ? range : null };
      var items = menuItems();
      if (items.length) items[0].focus();
      return true;
    }

    /** The text box or cell a remembered caret is in, while it is still on the page. */
    function stopOf(range) {
      var node = range ? range.startContainer : null;
      if (!node || !node.isConnected) return null;
      return (node.nodeType === 1 ? node : node.parentNode).closest(STOPS);
    }

    /** Back to the paragraph the menu was opened from, the caret where it was. */
    function backToParagraph() {
      var from = menuFor;
      menuFor = null;
      if (!blockNode(from.blockId)) return;
      var stop = stopOf(from.range);
      if (!stop) {
        app.focusBlock(from.blockId, true);
        return;
      }
      stop.focus();
      var sel = root.getSelection();
      sel.removeAllRanges();
      sel.addRange(from.range);
    }

    /** Whether the menu showing is the one the key opened (a click on a handle opens it too, and keeps the pointer's ways). */
    function openedByKey() {
      if (menuFor && menuFor.blockId !== state.blockMenuId && !el('blockMenu').classList.contains('wo-hidden')) menuFor = null;
      return Boolean(menuFor);
    }

    function onMenuKeydown(ev) {
      if (!openedByKey()) return;
      if (ev.key === 'Escape' || ev.key === 'Tab') {
        ev.preventDefault();
        ev.stopPropagation();
        app.modal.closePopovers();
        backToParagraph();
        return;
      }
      var items = menuItems();
      var next = Keys.stepFor(Keys.MENU_KEYS, ev.key, items.indexOf(document.activeElement), items.length);
      if (next === -1) return;
      ev.preventDefault();
      items[next].focus();
    }

    /** An action chosen by key closes the menu: the focus goes back to the paragraph unless the action took it. */
    function onMenuClick() {
      if (!openedByKey() || !el('blockMenu').classList.contains('wo-hidden')) return;
      var focused = document.activeElement;
      if (focused !== document.body && !el('blockMenu').contains(focused)) {
        menuFor = null;
        return;
      }
      backToParagraph();
    }

    /* The view switch (ED-08) -------------------------------------------------------------------- */

    function radios(group) {
      return all(group, '[role="radio"]');
    }

    /** One Tab stop in each switch, on the chosen view. */
    function syncRadios() {
      SWITCHES.forEach(function (id) {
        var list = radios(el(id));
        var chosen = list.filter(function (r) { return r.getAttribute('aria-checked') === 'true'; })[0] || list[0];
        list.forEach(function (r) { r.tabIndex = r === chosen ? 0 : -1; });
      });
    }

    function onRadioKeydown(ev) {
      var radio = ev.target.closest('[role="radio"]');
      if (!radio || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      var list = radios(ev.currentTarget);
      var next = Keys.stepFor(Keys.RADIO_KEYS, ev.key, list.indexOf(radio), list.length);
      if (next === -1) return;
      ev.preventDefault();
      list[next].click();
      list[next].focus();
    }

    function bind() {
      page().addEventListener('focusin', function (ev) {
        if (ev.target.matches(STOPS)) syncTabStops();
      });
      el('blockMenu').addEventListener('keydown', onMenuKeydown);
      el('blockMenu').addEventListener('click', onMenuClick);
      SWITCHES.forEach(function (id) {
        el(id).addEventListener('keydown', onRadioKeydown);
      });
    }

    return {
      bind: bind,
      afterRender: afterRender,
      afterBlock: afterBlock,
      syncRadios: syncRadios,
      openMenu: openMenu
    };
  }

  root.WriteOnPageKeysUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
