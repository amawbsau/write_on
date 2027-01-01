/*
 * Write_On Table UI part (docs/adr/0037-a-ui-part-per-place.md; docs/adr/0053)
 * A table block on the page: a real table whose cells are typed in. A cell shows its words as
 * they will read and, while the caret is in it, its Markdown. Tab and Shift+Tab step through the
 * cells (Tab in the last adds a row), Enter and the arrows move by row, and the block menu's table
 * tools add, remove and move the caret's row and column and align the column. The rules are in
 * src/tables.js; app.js draws the block around the table and calls in here.
 */
(function (root) {
  'use strict';

  var Tables = root.WriteOnTables;
  var Core = root.WriteOnCore;
  var Publish = root.WriteOnPublish;
  var FormatMarks = root.WriteOnFormatMarks;

  /** What each of the block menu's table tools does to the table at cell `at`: the new table and where the caret goes. */
  var OPS = {
    'row-above': function (m, at) { return { model: Tables.addRow(m, at.r), r: Math.max(1, at.r), c: at.c }; },
    'row-below': function (m, at) { return { model: Tables.addRow(m, at.r + 1), r: at.r + 1, c: at.c }; },
    'row-up': function (m, at) { return { model: Tables.moveRow(m, at.r, -1), r: at.r - 1, c: at.c }; },
    'row-down': function (m, at) { return { model: Tables.moveRow(m, at.r, 1), r: at.r + 1, c: at.c }; },
    'row-delete': function (m, at) { return { model: Tables.removeRow(m, at.r), r: at.r, c: at.c }; },
    'col-left': function (m, at) { return { model: Tables.addColumn(m, at.c), r: at.r, c: at.c }; },
    'col-right': function (m, at) { return { model: Tables.addColumn(m, at.c + 1), r: at.r, c: at.c + 1 }; },
    'col-move-left': function (m, at) { return { model: Tables.moveColumn(m, at.c, -1), r: at.r, c: at.c - 1 }; },
    'col-move-right': function (m, at) { return { model: Tables.moveColumn(m, at.c, 1), r: at.r, c: at.c + 1 }; },
    'col-delete': function (m, at) { return { model: Tables.removeColumn(m, at.c), r: at.r, c: at.c }; },
    'align-none': function (m, at) { return { model: Tables.setAlign(m, at.c, ''), r: at.r, c: at.c }; },
    'align-left': function (m, at) { return { model: Tables.setAlign(m, at.c, 'left'), r: at.r, c: at.c }; },
    'align-center': function (m, at) { return { model: Tables.setAlign(m, at.c, 'center'), r: at.r, c: at.c }; },
    'align-right': function (m, at) { return { model: Tables.setAlign(m, at.c, 'right'), r: at.r, c: at.c }; }
  };

  var FORMAT_MARKS = { formatBold: '**', formatItalic: '*' };

  function install(app) {
    var state = app.state;
    var el = app.el;
    var current = null; // { blockId, r, c }: the cell the caret was last in, which the block menu's tools act on

    function tableBlock(blockId) {
      var block = app.findBlock(app.activeDoc(), blockId);
      return block && block.type === 'table' ? block : null;
    }

    function modelOf(block) {
      return Tables.parse(Core.shownVariant(block));
    }

    function store(block, model) {
      block.variants[block.activeVariant] = Tables.serialize(model);
    }

    function blockNode(blockId) {
      return el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"]');
    }

    function cellBox(blockId, r, c) {
      var node = blockNode(blockId);
      return node ? node.querySelector('.wo-cell[data-r="' + r + '"][data-c="' + c + '"]') : null;
    }

    /** The draft's images by their wo-img:// address, so one in a cell shows. */
    function imageMap() {
      var images = app.activeMeta().images || {};
      var map = {};
      Object.keys(images).forEach(function (id) { map['wo-img://' + id] = images[id].dataUri; });
      return map;
    }

    /** A cell's words as they will read: its takes settled, its Markdown as an export renders it; its notes to develop and terms marked, as no export has them. */
    function shownHtml(source) {
      return Publish.renderScreenRuns(Core.citationsAsText(Core.resolveInlineClean(source, { keepMarks: true }), app.activeDoc()), { parseInlineRuns: Core.parseInlineRuns, imageUrlMap: imageMap() }).html;
    }

    /** A cell's Markdown in the draft, or '' once its table has gone or changed shape. */
    function sourceOf(blockId, r, c) {
      var block = tableBlock(blockId);
      var row = block ? modelOf(block).rows[r] : null;
      return row && row[c] !== undefined ? row[c] : '';
    }

    function caretToEnd(box) {
      try {
        var range = document.createRange();
        range.selectNodeContents(box);
        range.collapse(false);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      } catch (_) {
        // a headless DOM without ranges
      }
    }

    /** The caret arrives: the cell shows its Markdown (only a cell with marks changes, and its caret goes to the end). */
    function enter(box, blockId, r, c) {
      state.activeBlockId = blockId;
      app.markCaretBlock(blockId);
      current = { blockId: blockId, r: r, c: c };
      var source = sourceOf(blockId, r, c);
      if (box.textContent === source) return;
      box.textContent = source;
      caretToEnd(box);
    }

    /** The caret leaves: the cell shows its words as they will read. */
    function leave(box, blockId, r, c) {
      if (box.isConnected) box.innerHTML = shownHtml(sourceOf(blockId, r, c));
    }

    function typed(box, blockId, r, c) {
      var block = tableBlock(blockId);
      if (!block) return;
      app.typeInBlock(blockId, function () {
        store(block, Tables.setCell(modelOf(block), r, c, app.spacedCopy(box).textContent.replace(/\u00a0/g, ' ')));
      });
    }

    /** A cell of the page as a drop has it (src/drop-ui.js): its Markdown, and how to store it again, with the caret `caret` letters in when one is given. */
    function cellAt(box) {
      var blockId = box.closest('.wo-block').getAttribute('data-block-id');
      var r = Number(box.getAttribute('data-r'));
      var c = Number(box.getAttribute('data-c'));
      return {
        text: sourceOf(blockId, r, c),
        put: function (text, caret) {
          var block = tableBlock(blockId);
          store(block, Tables.setCell(modelOf(block), r, c, text));
          redraw(blockNode(blockId), block);
          app.blockChanged(blockId);
          if (caret === undefined) return;
          focusCell(blockId, r, c);
          app.placeCaretAt(cellBox(blockId, r, c), caret);
        }
      };
    }

    function focusCell(blockId, r, c) {
      var box = cellBox(blockId, r, c);
      if (!box) return false;
      box.focus();
      caretToEnd(box);
      return true;
    }

    /** A table's first cell, or its last when arriving from below. False for any other block. */
    function focus(blockId, atEnd) {
      var block = tableBlock(blockId);
      if (!block) return false;
      var model = modelOf(block);
      return atEnd ? focusCell(blockId, model.rows.length - 1, model.aligns.length - 1) : focusCell(blockId, 0, 0);
    }

    /** A table changed in its shape: remembered for Undo, stored, drawn again, the caret put in cell `at`. */
    function change(block, model, at) {
      app.pushUndoSnapshot();
      store(block, model);
      redraw(blockNode(block.id), block);
      focusCell(block.id, at.r, at.c);
      app.blockChanged(block.id);
    }

    /** Out of the table to the block above or below, rules stepped over; `make` adds a paragraph when the table ends the draft. */
    function leaveTable(ev, blockId, delta, make) {
      var doc = app.activeDoc();
      var at = doc.blocks.indexOf(app.findBlock(doc, blockId)) + delta;
      while (doc.blocks[at] && doc.blocks[at].type === 'hr') at += delta;
      if (!doc.blocks[at] && !make) return;
      ev.preventDefault();
      if (!doc.blocks[at]) {
        app.pushUndoSnapshot();
        doc.blocks.push(Core.createBlock('p', ['']));
        app.renderPageBlocks();
        app.scheduleSave();
      }
      app.focusBlock(doc.blocks[at].id, delta < 0);
    }

    function vertical(ev, blockId, r, c, delta, make) {
      var rows = modelOf(tableBlock(blockId)).rows.length;
      if (r + delta < 0 || r + delta >= rows) return leaveTable(ev, blockId, delta, make);
      ev.preventDefault();
      return focusCell(blockId, r + delta, c);
    }

    /** Tab and Shift+Tab: the next or the last cell; Tab in the last cell adds a row; Shift+Tab in the first leaves the table. */
    function tab(ev, blockId, r, c, delta) {
      var block = tableBlock(blockId);
      var model = modelOf(block);
      var next = Tables.step(model, r, c, delta);
      if (!next && delta < 0) return;
      ev.preventDefault();
      if (next) focusCell(blockId, next.r, next.c);
      else change(block, Tables.addRow(model, model.rows.length), { r: model.rows.length, c: 0 });
    }

    var KEYS = {
      Tab: function (ev, blockId, r, c) { tab(ev, blockId, r, c, ev.shiftKey ? -1 : 1); },
      Enter: function (ev, blockId, r, c) { vertical(ev, blockId, r, c, 1, true); },
      ArrowDown: function (ev, blockId, r, c) { vertical(ev, blockId, r, c, 1, false); },
      ArrowUp: function (ev, blockId, r, c) { vertical(ev, blockId, r, c, -1, false); }
    };

    function key(ev, blockId, r, c) {
      var move = Object.prototype.hasOwnProperty.call(KEYS, ev.key) ? KEYS[ev.key] : null;
      if (!move || ev.isComposing || ev.ctrlKey || ev.metaKey || ev.altKey || !tableBlock(blockId)) return;
      move(ev, blockId, r, c);
    }

    /** The cell of this table that holds the caret or the selection, or null. */
    function caretCell(blockId) {
      var sel = window.getSelection();
      var node = sel.rangeCount ? sel.getRangeAt(0).startContainer : null;
      var element = node && node.nodeType === 3 ? node.parentElement : node;
      var box = element && element.closest ? element.closest('.wo-cell') : null;
      return box && blockNode(blockId) && blockNode(blockId).contains(box) ? box : null;
    }

    /** Pasted words go in the caret's cell as plain text on one line, whatever was copied, as one undo step. Whether they went in. */
    function pasteInCell(blockId, text) {
      var box = caretCell(blockId);
      if (!text || !box) return false;
      app.pushUndoSnapshot();
      var words = text.replace(/\s*\n\s*/g, ' ');
      if (!putOverGhosts(box, words)) {
        var range = window.getSelection().getRangeAt(0);
        range.deleteContents();
        range.insertNode(document.createTextNode(words));
        range.collapse(false);
      }
      typed(box, blockId, Number(box.getAttribute('data-r')), Number(box.getAttribute('data-c')));
      return true;
    }

    /**
     * In Write, words in place of what is chosen in a cell, the ghosted words among it left, as in a paragraph
     * (src/paragraph-breaks-ui.js), and the caret after them. Whether there were any to leave.
     */
    function putOverGhosts(box, words) {
      var over = app.currentViewMode() === 'write' ? chosenIn(box) : null;
      var next = over && Tables.putOver(box.textContent, over.start, over.end, words);
      if (!next) return false;
      box.textContent = next.text;
      app.placeCaretAt(box, next.caret);
      return true;
    }

    /** Letters about to be typed over what is chosen. */
    function typeOver(ev, box, blockId, r, c) {
      var letters = ev.cancelable ? app.breaksUi.lettersOf(ev) : null;
      if (!letters || !putOverGhosts(box, letters)) return;
      ev.preventDefault();
      typed(box, blockId, r, c);
    }

    function beforeInput(ev, box, blockId, r, c) {
      if (app.breaksUi.deleteSeveral(ev)) return;
      format(ev, box, blockId, r, c);
      typeOver(ev, box, blockId, r, c);
    }

    function paste(ev, blockId) {
      ev.preventDefault();
      pasteInCell(blockId, ev.clipboardData ? String(ev.clipboardData.getData('text/plain') || '') : '');
    }

    /** The selection when it has words and is this cell's: { start, end } in the cell's text; else null. */
    function chosenIn(box) {
      var sel = window.getSelection();
      var range = sel.rangeCount ? sel.getRangeAt(0) : null;
      if (!range || !box.contains(range.commonAncestorContainer) || !range.toString().trim()) return null;
      var before = document.createRange();
      before.selectNodeContents(box);
      before.setEnd(range.startContainer, range.startOffset);
      var start = before.toString().length;
      return { start: start, end: start + range.toString().length };
    }

    /**
     * Bold and italic (Ctrl+B, Ctrl+I) put their Markdown marks round the selected words, or take them
     * off when the words have them (fq-40; the rule is Source's, FormatMarks.inSource): the same words
     * stay selected, so the key again undoes it. A cell takes no other formatting from the browser.
     */
    function format(ev, box, blockId, r, c) {
      var mark = FORMAT_MARKS[ev.inputType];
      if (String(ev.inputType).indexOf('format') !== 0) return;
      ev.preventDefault();
      var words = mark ? chosenIn(box) : null;
      if (!words) return;
      var next = FormatMarks.inSource(box.textContent, words.start, words.end, mark);
      box.textContent = next.text;
      var range = document.createRange();
      range.setStart(box.firstChild, next.start);
      range.setEnd(box.firstChild, next.end);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
      typed(box, blockId, r, c);
    }

    function cellLabel(model, r, c) {
      var column = 'Column ' + (c + 1);
      if (r === 0) return column + ' heading';
      return (model.rows[0][c].trim() || column) + ', row ' + r;
    }

    function cellNode(block, model, r, c) {
      var cell = document.createElement(r === 0 ? 'th' : 'td');
      if (r === 0) cell.setAttribute('scope', 'col');
      if (model.aligns[c]) cell.setAttribute('data-align', model.aligns[c]);
      var box = document.createElement('div');
      box.className = 'wo-cell';
      box.setAttribute('contenteditable', 'true');
      box.setAttribute('role', 'textbox');
      box.setAttribute('spellcheck', state.settings.spellcheck !== false ? 'true' : 'false');
      box.setAttribute('aria-label', cellLabel(model, r, c));
      app.finishUi.mark(box);
      box.setAttribute('data-r', String(r));
      box.setAttribute('data-c', String(c));
      box.innerHTML = shownHtml(model.rows[r][c]);
      var id = block.id;
      box.addEventListener('focus', function () { enter(box, id, r, c); });
      box.addEventListener('blur', function () { leave(box, id, r, c); });
      box.addEventListener('input', function () { typed(box, id, r, c); });
      box.addEventListener('keydown', function (ev) { key(ev, id, r, c); });
      box.addEventListener('paste', function (ev) { paste(ev, id); });
      box.addEventListener('beforeinput', function (ev) { beforeInput(ev, box, id, r, c); });
      // An input method's word: what is chosen goes before it begins, as its `beforeinput` can't be stopped.
      box.addEventListener('compositionstart', function () { if (putOverGhosts(box, '')) typed(box, id, r, c); });
      // The editor never follows a link itself.
      box.addEventListener('click', function (ev) { if (ev.target.closest('a')) ev.preventDefault(); });
      cell.appendChild(box);
      return cell;
    }

    function section(tag, block, model, from, to) {
      var part = document.createElement(tag);
      for (var r = from; r < to; r += 1) {
        var row = document.createElement('tr');
        for (var c = 0; c < model.aligns.length; c += 1) row.appendChild(cellNode(block, model, r, c));
        part.appendChild(row);
      }
      return part;
    }

    /** A table block's table, in a container that scrolls sideways so the page never does. */
    function build(block) {
      var model = modelOf(block);
      var wrap = document.createElement('div');
      wrap.className = 'wo-table-wrap';
      var table = document.createElement('table');
      table.className = 'wo-table';
      table.setAttribute('aria-label', Tables.label(model));
      table.setAttribute('aria-describedby', 'blkTableKeys'); // how its keys work, the Down arrow that leaves it included (OQ-01 A)
      table.appendChild(section('thead', block, model, 0, 1));
      if (model.rows.length > 1) table.appendChild(section('tbody', block, model, 1, model.rows.length));
      wrap.appendChild(table);
      return wrap;
    }

    /** A table block's table drawn again in its place (its text changed elsewhere: a take, Undo, the menu). */
    function redraw(blockEl, block) {
      var old = blockEl.querySelector('.wo-table-wrap');
      if (old) blockEl.replaceChild(build(block), old);
    }

    function isEmptyParagraph(block) {
      return Boolean(block) && block.type === 'p' && !block.ghosted && block.variants.length === 1 && !block.variants[0].trim();
    }

    /** A new table shown with the caret in cell (r, 0); a paragraph follows it, so there is somewhere to write on. */
    function show(doc, block, r) {
      if (doc.blocks[doc.blocks.length - 1] === block) doc.blocks.push(Core.createBlock('p', ['']));
      app.renderPageBlocks();
      focusCell(block.id, r, 0);
      app.blockChanged(block.id);
    }

    /** Tools › Insert › Table: three columns and two rows after the caret's block, or in place of an empty paragraph. */
    function insert() {
      var doc = app.activeDoc();
      if (!doc) return;
      app.pushUndoSnapshot();
      var made = Core.createBlock('table', [Tables.serialize(Tables.blank(3, 2))]);
      var at = doc.blocks.indexOf(app.findBlock(doc, state.activeBlockId));
      if (isEmptyParagraph(doc.blocks[at])) doc.blocks.splice(at, 1, made);
      else doc.blocks.splice(at === -1 ? doc.blocks.length : at + 1, 0, made);
      show(doc, made, 0);
    }

    /** A paragraph that is a typed row of pipes becomes a table at Enter, the caret in its first empty row. True when it did. */
    function startFromTyped(typedIn, text, roomFor) {
      var table = Tables.fromTyped(text);
      if (!table) return false;
      app.pushUndoSnapshot();
      var block = roomFor(typedIn);
      block.type = 'table';
      block.variants[block.activeVariant] = table;
      show(app.activeDoc(), block, 1);
      return true;
    }

    /** The cell the menu's tools act on: the caret's last cell in this table, or its last cell. */
    function menuCell(block, model) {
      var at = current && current.blockId === block.id ? current : { r: model.rows.length - 1, c: model.aligns.length - 1 };
      return Tables.clamp(model, at.r, at.c);
    }

    function eachTool(fn) {
      Array.prototype.forEach.call(el('blkTableTools').querySelectorAll('[data-table-op]'), function (btn) {
        fn(btn, btn.getAttribute('data-table-op'));
      });
    }

    /** The block menu for this block: the table tools for a table (in place of the block formats), each one off where it would change nothing. */
    function syncMenu(block) {
      var isTable = block.type === 'table';
      el('blkTableTools').classList.toggle('wo-hidden', !isTable);
      el('blkTypesRow').classList.toggle('wo-hidden', isTable);
      if (!isTable) return;
      var model = modelOf(block);
      var at = menuCell(block, model);
      var was = Tables.serialize(model);
      el('blkTableWhere').textContent = (at.r === 0 ? 'Heading row' : 'Row ' + at.r) + ', column ' + (at.c + 1);
      eachTool(function (btn, op) {
        var same = Tables.serialize(OPS[op](model, at).model) === was;
        if (op.indexOf('align-') === 0) btn.setAttribute('aria-pressed', same ? 'true' : 'false');
        else btn.disabled = same;
      });
    }

    function run(op) {
      var block = tableBlock(state.blockMenuId);
      if (!block) return;
      var model = modelOf(block);
      var made = OPS[op](model, menuCell(block, model));
      app.modal.closePopovers();
      change(block, made.model, Tables.clamp(made.model, made.r, made.c));
    }

    function bind() {
      el('insertTableBtn').addEventListener('click', function () { insert(); });
      eachTool(function (btn, op) {
        btn.addEventListener('click', function () { run(op); });
      });
    }

    return { build: build, cellAt: cellAt, redraw: redraw, focus: focus, insert: insert, pasteInCell: pasteInCell, startFromTyped: startFromTyped, syncMenu: syncMenu, bind: bind };
  }

  root.WriteOnTableUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
