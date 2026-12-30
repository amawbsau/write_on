'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function createDom(storageSnapshot, urlOverride) {
  return appDom.open({ url: urlOverride || 'http://localhost:8765/', storage: storageSnapshot }).dom;
}

function createSimulatedUser(dom) {
  var win = dom.window;
  var doc = win.document;

  function resolveEl(target) {
    return typeof target === 'string' ? doc.querySelector(target) : target;
  }

  function isVisible(target) {
    var node = resolveEl(target);
    if (!node || !doc.body.contains(node)) return false;
    var cur = node;
    while (cur && cur.nodeType === 1) {
      if (cur.classList && cur.classList.contains('wo-hidden')) return false;
      cur = cur.parentElement;
    }
    return true;
  }

  function click(target, opts) {
    var o = opts || {};
    var node = resolveEl(target);
    assert.ok(node, 'Expected clickable target: ' + String(target));
    assert.ok(isVisible(node), 'Expected target to be visible before click: ' + String(target));
    assert.ok(!node.disabled, 'Expected target not to be disabled before click: ' + String(target));

    var prevActive = doc.activeElement;
    var mdown = new win.MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
      button: 0,
      shiftKey: Boolean(o.shiftKey),
      altKey: Boolean(o.altKey),
      ctrlKey: Boolean(o.ctrlKey)
    });
    node.dispatchEvent(mdown);

    if (!mdown.defaultPrevented && prevActive && prevActive !== node) {
      var focusable =
        /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(node.tagName) ||
        node.isContentEditable ||
        node.getAttribute('contenteditable') === 'true';
      if (focusable) {
        prevActive.dispatchEvent(new win.FocusEvent('focusout', { bubbles: true, relatedTarget: node }));
        prevActive.dispatchEvent(new win.FocusEvent('blur', { bubbles: false, relatedTarget: node }));
        node.focus();
        node.dispatchEvent(new win.FocusEvent('focus', { bubbles: false, relatedTarget: prevActive }));
        node.dispatchEvent(new win.FocusEvent('focusin', { bubbles: true, relatedTarget: prevActive }));
      }
    }

    node.dispatchEvent(
      new win.MouseEvent('mouseup', {
        bubbles: true,
        cancelable: true,
        button: 0,
        shiftKey: Boolean(o.shiftKey),
        altKey: Boolean(o.altKey)
      })
    );
    if (typeof node.click === 'function') {
      node.click();
    } else {
      node.dispatchEvent(
        new win.MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          shiftKey: Boolean(o.shiftKey),
          altKey: Boolean(o.altKey)
        })
      );
    }
    return node;
  }

  function focusEditable(blockIdx, atEnd) {
    var eds = doc.querySelectorAll('.wo-block .wo-editable');
    var ed = eds[blockIdx];
    assert.ok(ed, 'Expected .wo-editable at index ' + blockIdx);
    ed.focus();
    ed.dispatchEvent(new win.FocusEvent('focus', { bubbles: false }));
    var sel = win.getSelection();
    var r = doc.createRange();
    r.selectNodeContents(ed);
    r.collapse(!atEnd);
    sel.removeAllRanges();
    sel.addRange(r);
    doc.dispatchEvent(new win.Event('selectionchange'));
    return ed;
  }

  function typeIntoActiveEditable(text) {
    for (var i = 0; i < text.length; i += 1) {
      var ch = text[i];
      var ed = doc.activeElement;
      assert.ok(ed && ed.classList && ed.classList.contains('wo-editable'), 'Active element must be .wo-editable while typing');
      var sel = win.getSelection();
      if (!sel || sel.rangeCount === 0) {
        var initR = doc.createRange();
        initR.selectNodeContents(ed);
        initR.collapse(false);
        sel.removeAllRanges();
        sel.addRange(initR);
      }
      var range = sel.getRangeAt(0);
      if (!range.collapsed) range.deleteContents();

      ed.dispatchEvent(
        new win.InputEvent('beforeinput', {
          bubbles: true,
          cancelable: true,
          data: ch,
          inputType: 'insertText'
        })
      );

      var sc = range.startContainer;
      var so = range.startOffset;
      if (sc.nodeType === 3) {
        var v = sc.nodeValue || '';
        sc.nodeValue = v.slice(0, so) + ch + v.slice(so);
        var nextR = doc.createRange();
        nextR.setStart(sc, so + 1);
        nextR.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nextR);
      } else {
        var tn = doc.createTextNode(ch);
        sc.insertBefore(tn, sc.childNodes[so] || null);
        var nextR2 = doc.createRange();
        nextR2.setStart(tn, 1);
        nextR2.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nextR2);
      }

      ed.dispatchEvent(
        new win.InputEvent('input', {
          bubbles: true,
          data: ch,
          inputType: 'insertText'
        })
      );
    }
  }

  function typeIntoInput(target, text) {
    var inp = resolveEl(target);
    assert.ok(inp, 'Expected input target: ' + String(target));
    assert.ok(isVisible(inp), 'Input must be visible: ' + String(target));
    inp.focus();
    inp.dispatchEvent(new win.FocusEvent('focus', { bubbles: false }));
    inp.value = '';
    for (var i = 0; i < text.length; i += 1) {
      inp.value += text[i];
      inp.dispatchEvent(new win.Event('input', { bubbles: true }));
    }
    inp.dispatchEvent(new win.Event('change', { bubbles: true }));
    return inp;
  }

  function submitForm(target) {
    var form = resolveEl(target);
    assert.ok(form, 'Expected form target: ' + String(target));
    form.dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  }

  function findTextPosition(root, needle, charOffset) {
    var nodes = [];
    function collect(n) {
      if (n.nodeType === 3) {
        if (n.nodeValue) nodes.push(n);
      } else if (n.nodeType === 1) {
        for (var i = 0; i < n.childNodes.length; i += 1) collect(n.childNodes[i]);
      }
    }
    collect(root);
    for (var i = 0; i < nodes.length; i += 1) {
      var val = nodes[i].nodeValue || '';
      var idx = val.indexOf(needle);
      if (idx !== -1) {
        return { node: nodes[i], start: idx, end: idx + needle.length, caret: idx + (charOffset || 0) };
      }
    }
    return null;
  }

  function selectTextInBlock(blockIdx, substring) {
    var ed = doc.querySelectorAll('.wo-block .wo-editable')[blockIdx];
    assert.ok(ed, 'Expected .wo-editable at index ' + blockIdx);
    ed.focus();
    var pos = findTextPosition(ed, substring, 0);
    assert.ok(pos, 'Could not find "' + substring + '" in block ' + blockIdx);
    var r = doc.createRange();
    r.setStart(pos.node, pos.start);
    r.setEnd(pos.node, pos.end);
    var sel = win.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    doc.dispatchEvent(new win.Event('selectionchange'));
    doc.dispatchEvent(new win.MouseEvent('mouseup', { bubbles: true }));
    return ed;
  }

  function placeCaretInBlock(blockIdx, substring, offsetInside) {
    var ed = doc.querySelectorAll('.wo-block .wo-editable')[blockIdx];
    assert.ok(ed, 'Expected .wo-editable at index ' + blockIdx);
    ed.focus();
    var pos = findTextPosition(ed, substring, offsetInside);
    assert.ok(pos, 'Could not find "' + substring + '" for caret placement in block ' + blockIdx);
    var r = doc.createRange();
    r.setStart(pos.node, pos.caret);
    r.collapse(true);
    var sel = win.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    doc.dispatchEvent(new win.Event('selectionchange'));
    return ed;
  }

  function dragAcrossBlocks(startIdx, endIdx) {
    var blocks = doc.querySelectorAll('.wo-block .wo-editable');
    var lo = Math.min(startIdx, endIdx);
    var hi = Math.max(startIdx, endIdx);
    blocks[startIdx].dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, button: 0 }));
    for (var i = lo; i <= hi; i += 1) {
      blocks[i].dispatchEvent(new win.MouseEvent('mousemove', { bubbles: true }));
    }
    blocks[endIdx].dispatchEvent(new win.MouseEvent('mousemove', { bubbles: true }));
    doc.dispatchEvent(new win.MouseEvent('mouseup', { bubbles: true }));
  }

  function rightClick(target, opts) {
    var o = opts || {};
    var node = resolveEl(target);
    assert.ok(node, 'Expected context-menu target: ' + String(target));
    assert.ok(isVisible(node), 'Expected context-menu target visible: ' + String(target));
    node.dispatchEvent(
      new win.MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        button: 2,
        clientX: typeof o.clientX === 'number' ? o.clientX : 120,
        clientY: typeof o.clientY === 'number' ? o.clientY : 120,
        shiftKey: Boolean(o.shiftKey)
      })
    );
    return node;
  }

  function pressKey(key, mods) {
    var m = mods || {};
    var target = doc.activeElement || doc.body;
    target.dispatchEvent(
      new win.KeyboardEvent('keydown', {
        key: key,
        code: m.code || '',
        ctrlKey: Boolean(m.ctrlKey),
        metaKey: Boolean(m.metaKey),
        shiftKey: Boolean(m.shiftKey),
        altKey: Boolean(m.altKey),
        bubbles: true,
        cancelable: true
      })
    );
  }

  return {
    win: win,
    doc: doc,
    isVisible: isVisible,
    click: click,
    focusEditable: focusEditable,
    typeIntoActiveEditable: typeIntoActiveEditable,
    typeIntoInput: typeIntoInput,
    submitForm: submitForm,
    selectTextInBlock: selectTextInBlock,
    placeCaretInBlock: placeCaretInBlock,
    dragAcrossBlocks: dragAcrossBlocks,
    rightClick: rightClick,
    pressKey: pressKey
  };
}

/** Which take shows, of how many: "2 / 3", read from the takes' radios (the pager is gone, slice U11a). */
function showingTake(doc) {
  var radios = Array.prototype.slice.call(doc.querySelectorAll('#altOptionsList .wo-alt-radio'));
  var at = radios.findIndex(function (r) { return r.getAttribute('aria-checked') === 'true'; });
  return at + 1 + ' / ' + radios.length;
}

test('E2E Workflow 1: Simulated user exercises inline & paragraph alternatives with Style Guides active (no false duplicate or stale clicks)', async function () {
  var dom = createDom();
  var App = dom.window.WriteOnApp;
  var user = createSimulatedUser(dom);
  var doc = user.doc;

  // Enable Orwell Style Guide & Filler Lab Lens first (previously triggered stale blur re-render bug)
  App.toggleStyleGuide('orwell', true);
  App.toggleLabLens('filler', true);

  // User opens Drafts menu & creates a fresh draft via UI & types the exact sentence from their report
  user.click('#draftsMenuBtn');
  user.click('#newDraftBtn');
  user.focusEditable(1, false);
  user.typeIntoActiveEditable('This is a test of a completely fresh draft.');
  assert.equal(App.getDoc().blocks[1].variants[0], 'This is a test of a completely fresh draft.');

  // Select "completely" and click "+ Take" (which blurs editable -> #altNewInput)
  user.selectTextInBlock(1, 'completely');
  user.click('#selAltBtn');
  assert.ok(user.isVisible('#altPopover'));
  assert.equal(showingTake(doc), '1 / 1', 'a new take shows the word once (ED-05)');

  // Enter "test" and click Add — must NOT give false "That option is already in the list"
  user.typeIntoInput('#altNewInput', 'test');
  user.click('#altAddForm button[type="submit"]');
  assert.ok(!doc.getElementById('toastContainer').textContent.includes('already in the list'));
  assert.equal(showingTake(doc), '2 / 2');
  assert.equal(doc.querySelector('.wo-alt .wo-alt-label').textContent, 'test');

  // Click choice 1 text input ("completely"), then click choice 2 row body ("test"), then radio button 1
  var optionInputs = doc.querySelectorAll('#altOptionsList .wo-alt-option-input');
  user.click(optionInputs[0]);
  assert.equal(showingTake(doc), '1 / 2');
  assert.equal(doc.querySelector('.wo-alt .wo-alt-label').textContent, 'completely');

  var optionRows = doc.querySelectorAll('#altOptionsList .wo-alt-option-row');
  user.click(optionRows[1]);
  assert.equal(showingTake(doc), '2 / 2');
  assert.equal(doc.querySelector('.wo-alt .wo-alt-label').textContent, 'test');

  user.click(doc.querySelectorAll('#altOptionsList .wo-alt-radio')[0]);
  assert.equal(showingTake(doc), '1 / 2');

  // Add "entirely" (3 / 3)
  user.typeIntoInput('#altNewInput', 'entirely');
  user.submitForm('#altAddForm');
  assert.equal(showingTake(doc), '3 / 3');
  assert.equal(doc.querySelector('.wo-alt .wo-alt-label').textContent, 'entirely');

  // Test TRUE duplicate handling ("Entirely") -> notifies user & focuses existing slot
  user.typeIntoInput('#altNewInput', 'Entirely');
  user.submitForm('#altAddForm');
  assert.ok(doc.getElementById('toastContainer').textContent.includes('That option is already in the list'));

  // Add another distinct option "utterly" -> 4 / 4, stepper Next/Prev, Paragraph tab & Settle
  user.typeIntoInput('#altNewInput', 'utterly');
  user.submitForm('#altAddForm');
  assert.equal(showingTake(doc), '4 / 4');
  doc.activeElement.blur();
  doc.body.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
  assert.equal(showingTake(doc), '3 / 4');
  doc.body.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  assert.equal(showingTake(doc), '4 / 4');

  // Switch to Paragraph tab & compare Blind A/B then settle with Ctrl+Enter
  user.click('#altTabParagraph');
  assert.ok(user.isVisible('#altOneTake'), 'one version so far: the tab adds no copy (slice U11a)');
  assert.equal(App.getDoc().blocks[1].variants.length, 1);
  user.typeIntoInput('#altNewInput', 'A distinct second paragraph take for comparison.');
  user.submitForm('#altAddForm');
  assert.equal(App.getDoc().blocks[1].variants.length, 2);
  user.pressKey('Enter', { ctrlKey: true });
  assert.ok(!user.isVisible('#altPopover'));
  assert.equal(App.getDoc().blocks[1].variants.length, 1);

  await new Promise(function (r) { setTimeout(r, 140); });
  dom.window.close();
});

test('E2E Workflow 2: Bold (Ctrl+B) and Italic (Ctrl+I) keyboard shortcuts across selection, live caret typing, bullets & Source Mode', async function () {
  var dom = createDom();
  var App = dom.window.WriteOnApp;
  var Core = dom.window.WriteOnCore;
  var user = createSimulatedUser(dom);
  var doc = user.doc;

  user.click('#draftsMenuBtn');
  user.click('#newDraftBtn');
  var curDoc = App.getDoc();
  curDoc.blocks = [
    Core.createBlock('h1', ['Shortcuts']),
    Core.createBlock('p', ['A bright spark here.']),
    Core.createBlock('p', ['']),
    Core.createBlock('ul', ['First bullet']),
    Core.createBlock('ul', ['Second bullet'])
  ];
  App.switchDraft(curDoc.id);

  // 1. Chain Ctrl+B -> Ctrl+I -> Ctrl+B -> Ctrl+I on selected word WITHOUT re-selecting
  user.selectTextInBlock(1, 'bright');
  user.pressKey('b', { ctrlKey: true });
  assert.equal(App.getDoc().blocks[1].variants[0], 'A **bright** spark here.');
  assert.equal(doc.querySelectorAll('.wo-block')[1].querySelector('strong').textContent, 'bright');

  user.pressKey('i', { ctrlKey: true });
  assert.equal(App.getDoc().blocks[1].variants[0], 'A ***bright*** spark here.');
  assert.ok(doc.querySelectorAll('.wo-block')[1].querySelector('strong em'));

  user.pressKey('b', { ctrlKey: true });
  assert.equal(App.getDoc().blocks[1].variants[0], 'A *bright* spark here.');

  user.pressKey('i', { ctrlKey: true });
  assert.equal(App.getDoc().blocks[1].variants[0], 'A bright spark here.');

  // 2. Collapsed caret inside word "spark" toggles italic on and off
  user.placeCaretInBlock(1, 'spark', 2);
  user.pressKey('i', { ctrlKey: true });
  assert.equal(App.getDoc().blocks[1].variants[0], 'A bright *spark* here.');
  user.pressKey('i', { ctrlKey: true });
  assert.equal(App.getDoc().blocks[1].variants[0], 'A bright spark here.');

  // 3. Collapsed caret live typing mode in empty paragraph (enter/exit Ctrl+B and Ctrl+I)
  user.focusEditable(2, false);
  user.typeIntoActiveEditable('Start ');
  user.pressKey('b', { ctrlKey: true });
  user.typeIntoActiveEditable('bold');
  user.pressKey('b', { ctrlKey: true });
  user.typeIntoActiveEditable(' and ');
  user.pressKey('i', { ctrlKey: true });
  user.typeIntoActiveEditable('ital');
  user.pressKey('i', { ctrlKey: true });
  user.typeIntoActiveEditable(' end.');

  assert.equal(App.getDoc().blocks[2].variants[0], 'Start **bold** and *ital* end.');
  assert.equal(doc.querySelectorAll('.wo-block')[2].querySelector('strong').textContent, 'bold');
  assert.equal(doc.querySelectorAll('.wo-block')[2].querySelector('em').textContent, 'ital');

  // 4. Multi-block bullet selection with Ctrl+B
  user.dragAcrossBlocks(3, 4);
  user.pressKey('b', { ctrlKey: true });
  assert.equal(App.getDoc().blocks[3].variants[0], '**First bullet**');
  assert.equal(App.getDoc().blocks[4].variants[0], '**Second bullet**');
  user.pressKey('b', { ctrlKey: true });
  assert.equal(App.getDoc().blocks[3].variants[0], 'First bullet');
  assert.equal(App.getDoc().blocks[4].variants[0], 'Second bullet');

  // 5. Native beforeinput formatBold in editable
  user.selectTextInBlock(1, 'bright');
  doc.querySelectorAll('.wo-block .wo-editable')[1].dispatchEvent(
    new dom.window.InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'formatBold' })
  );
  assert.equal(App.getDoc().blocks[1].variants[0], 'A **bright** spark here.');

  // 6. Raw Source Mode Ctrl+B & Ctrl+I around selected markdown
  user.click('#sourceToggleBtn');
  var ta = doc.getElementById('sourceTextarea');
  ta.value = '# Shortcuts\n\nPlain source phrase.';
  ta.focus();
  var srcIdx = ta.value.indexOf('phrase');
  ta.setSelectionRange(srcIdx, srcIdx + 6);
  user.pressKey('b', { ctrlKey: true });
  assert.ok(ta.value.includes('**phrase**'));
  user.pressKey('i', { ctrlKey: true });
  assert.ok(ta.value.includes('***phrase***'));
  user.click('#applySourceBtn');
  assert.equal(App.getDoc().blocks[1].variants[0], 'Plain source ***phrase***.');

  await new Promise(function (r) { setTimeout(r, 140); });
  dom.window.close();
});

test('E2E Workflow 3: Full app user journey (Smart Typography, Ghost without margin badge, Overflow, Lab, Math, Image, Exports & Publish)', async function () {
  var dom = createDom();
  var App = dom.window.WriteOnApp;
  var Core = dom.window.WriteOnCore;
  var user = createSimulatedUser(dom);
  var doc = user.doc;

  user.click('#draftsMenuBtn');
  user.click('#newDraftBtn');
  user.typeIntoInput('#docTitleInput', 'Field Notes');

  // 1. Live Smart Typography during real typing
  user.focusEditable(1, false);
  user.typeIntoActiveEditable('Said "clarity--always---yes..."');
  var rawTypo = App.getDoc().blocks[1].variants[0];
  assert.ok(rawTypo.includes('\u201cclarity\u2013always\u2014yes\u2026\u201d'), 'Expected live smart typography: ' + rawTypo);

  // 2. Add paragraph, ghost it, and verify NO Ghost bubble label appears in margin
  user.pressKey('Enter');
  user.typeIntoActiveEditable('But this paragraph is ghosted.');
  user.pressKey('G', { ctrlKey: true, shiftKey: true });
  assert.equal(App.getDoc().blocks[2].ghosted, true);
  assert.ok(doc.querySelectorAll('.wo-block')[2].classList.contains('is-ghosted'));
  assert.equal(doc.querySelectorAll('.wo-gutter-btn.is-ghost-badge').length, 0, 'Ghost margin bubble must be omitted');
  var allGutterTexts = Array.prototype.map.call(doc.querySelectorAll('.wo-gutter-btn'), function (b) { return b.textContent.trim(); });
  assert.equal(allGutterTexts.indexOf('Ghost'), -1, 'Margin gutter must never show Ghost pill label');

  // 3. Inline Ghost preserves bold formatting & Lab Style Guide stays highlighted on click
  App.getDoc().blocks.push(
    Core.createBlock('p', ['In order to utilize **clear** prose that was written quickly, cut filler.']),
    Core.createBlock('ul', ['Point one']),
    Core.createBlock('ul', ['Point two'])
  );
  App.switchDraft(App.getDoc().id);

  user.click('#labToggleBtn');
  assert.ok(doc.querySelector('.js-style-guide-chip[data-guide="orwell"]').classList.contains('is-active'));
  user.click('.js-style-guide-chip[data-guide="zinsser"]');
  user.click('#closeLabBtn');
  var mark = doc.querySelector('.wo-style-mark');
  assert.ok(mark, 'Expected Orwell/Zinsser style highlight');
  user.click(mark);
  assert.ok(doc.querySelector('.wo-style-mark'), 'Highlight must remain after click');

  // 4. Multi-bullet selection -> Sweep to Overflow -> Open Overflow & Restore
  user.dragAcrossBlocks(4, 5);
  user.click('#selOverflowBtn');
  assert.equal(doc.getElementById('overflowBadge').textContent, '1');
  user.click('#overflowToggleBtn');
  assert.ok(user.isVisible('#overflowDrawer'));
  user.click('#overflowList .wo-card button');
  assert.ok(App.getDoc().blocks.length >= 4);

  // 5. Insert Math via Tools > Equation + edit via popover
  user.focusEditable(1, true);
  user.click('#toolsMenuBtn');
  user.click('#insertMathBtn');
  assert.ok(user.isVisible('#mathPopover'));
  user.typeIntoInput('#mathInput', '\\int_0^1 x^2 dx');
  user.click('#mathApplyBtn');
  assert.ok(doc.querySelector('.wo-math math'));

  // 6. Insert inline Image + inspect width + verify Source omits base64
  var imgRes = App.insertImageDataUri(TINY_PNG, 'diagram.png', 'Architecture', App.getDoc().blocks[1].id);
  user.click(doc.querySelector('.wo-inline-image'));
  assert.ok(user.isVisible('#imagePopover'));
  user.click('.js-img-width[data-width="wide"]');
  assert.equal(App.getDoc().meta.images[imgRes.id].cardWidth, 'wide');
  user.click('#imgCloseBtn');

  user.click('#sourceToggleBtn');
  assert.ok(!doc.getElementById('sourceTextarea').value.includes('data:image/png;base64'));
  user.click('#applySourceBtn');

  // 7. Undo/Redo + Clean Exports (.md, .docx, .tex) omit ghosts & overflow
  var beforeExportWords = App.getStats().activeWords;
  assert.ok(beforeExportWords > 0);
  // The draft has a ghosted paragraph, so each export lists it first; the author goes on (writing help 9).
  user.click('#fileMenuBtn');
  user.click('#menuExportCleanMd');
  assert.ok(user.isVisible('#preflightModal'));
  assert.match(doc.getElementById('preflightList').textContent, /a ghosted paragraph, left out/);
  user.click('#preflightGoBtn');
  assert.ok(!App.getLastExport().data.includes('But this paragraph is ghosted.'));
  user.click('#fileMenuBtn');
  user.click('#menuExportDocx');
  user.click('#preflightGoBtn');
  assert.equal(App.getLastExport().kind, 'docx');
  assert.ok(App.getLastExport().data.length > 500);
  assert.equal(App.getLastExport().data[0], 0x50);
  assert.equal(App.getLastExport().data[1], 0x4b);
  user.click('#fileMenuBtn');
  user.click('#menuExportLatex');
  user.click('#preflightGoBtn');
  // The draft shows an image, so the LaTeX comes as a zip of the .tex and images/ (writing help 14d).
  var texZip = Buffer.from(App.getLastExport().data).toString('latin1');
  assert.match(App.getLastExport().filename, /\.zip$/);
  assert.ok(texZip.includes('\\int_0^1 x^2 dx'));
  assert.match(texZip, /\\includegraphics\[[^\]]*\]\{images\/[A-Za-z0-9-]+\.png\}/);

  // 8. Copy for LinkedIn leaves the ghosted paragraph out
  user.click('#fileMenuBtn');
  user.click('#menuCopyLinkedin');
  user.click('#preflightGoBtn');
  await new Promise(function (r) { setTimeout(r, 20); });
  assert.equal(App.getLastExport().kind, 'linkedin-copy');
  assert.ok(!App.getLastExport().data.includes('But this paragraph is ghosted.'));

  await new Promise(function (r) { setTimeout(r, 140); });
  dom.window.close();
});

test('E2E Workflow 4: Minimal Chrome + Lab layout, Right-Click Spellcheck, Adaptive Favicon, and Blind Settle spacing & option retention', async function () {
  var dom = createDom();
  var App = dom.window.WriteOnApp;
  var Core = dom.window.WriteOnCore;
  var user = createSimulatedUser(dom);
  var doc = user.doc;

  // 1. Minimal Chrome tracks open Lab & Overflow drawers so top-right Bar never overlaps sidebars
  user.click('#chromeToggleBtn');
  assert.equal(doc.documentElement.getAttribute('data-chrome'), 'minimal');
  assert.ok(user.isVisible('#minimalHud'));
  assert.equal(doc.documentElement.getAttribute('data-open-drawers'), '0');

  user.pressKey('L', { ctrlKey: true, shiftKey: true });
  assert.ok(user.isVisible('#labDrawer'));
  assert.equal(doc.documentElement.getAttribute('data-open-drawers'), '1');

  user.click('#minOverflowBtn');
  assert.ok(user.isVisible('#overflowDrawer'));
  assert.equal(doc.documentElement.getAttribute('data-open-drawers'), '2');
  assert.ok(doc.getElementById('minOverflowBtn').classList.contains('is-active'));

  user.click('#closeOverflowBtn');
  user.click('#closeLabBtn');
  assert.equal(doc.documentElement.getAttribute('data-open-drawers'), '0');
  user.click('#minExpandChromeBtn');
  assert.equal(doc.documentElement.getAttribute('data-chrome'), 'full');

  // 2. Right-click spellcheck suggestions, Add to Dictionary, Ignore Word, and Spellcheck toggle
  var spellDoc = Core.createDocument({
    title: 'Spellcheck Notes',
    blocks: [
      Core.createBlock('h1', ['Spellcheck Notes']),
      Core.createBlock('p', ['This antidisestablishentarianism draft has teh speling bug and a paragrpah error.'])
    ]
  });
  App.getState().docs = [spellDoc];
  App.switchDraft(spellDoc.id);

  var ed = user.placeCaretInBlock(1, 'antidisestablishentarianism', 5);
  user.rightClick(ed);
  assert.ok(user.isVisible('#contextMenu'));
  assert.ok(user.isVisible('#ctxSpellSection'));
  var sugBtn = doc.querySelector('#ctxSpellSuggestionsList .wo-ctx-spell-suggestion');
  assert.ok(sugBtn && sugBtn.textContent === 'antidisestablishmentarianism');
  user.click(sugBtn);
  assert.ok(App.getDoc().blocks[1].variants[0].includes('antidisestablishmentarianism'));
  assert.ok(!App.getDoc().blocks[1].variants[0].includes('antidisestablishentarianism'));

  // Undo & Redo preserve spellcheck replacement cleanly
  App.performUndo();
  assert.ok(App.getDoc().blocks[1].variants[0].includes('antidisestablishentarianism'));
  App.performRedo();
  assert.ok(App.getDoc().blocks[1].variants[0].includes('antidisestablishmentarianism'));

  // Replace 'teh' -> 'the'
  ed = user.placeCaretInBlock(1, 'teh', 1);
  user.rightClick(ed);
  assert.ok(user.isVisible('#ctxSpellSection'));
  var tehSug = doc.querySelector('#ctxSpellSuggestionsList .wo-ctx-spell-suggestion');
  assert.equal(tehSug.textContent, 'the');
  user.click(tehSug);
  assert.ok(App.getDoc().blocks[1].variants[0].includes('has the speling'));

  // Add 'speling' to custom dictionary
  ed = user.placeCaretInBlock(1, 'speling', 2);
  user.rightClick(ed);
  assert.ok(user.isVisible('#ctxSpellSection'));
  user.click('#ctxSpellAddDictBtn');
  assert.ok(App.getState().settings.customDictionary.includes('speling'));
  ed = user.placeCaretInBlock(1, 'speling', 2);
  user.rightClick(ed);
  assert.ok(!user.isVisible('#ctxSpellSection'), 'Custom dictionary word should no longer trigger spelling menu');
  dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

  // Ignore 'paragrpah' for session
  ed = user.placeCaretInBlock(1, 'paragrpah', 2);
  user.rightClick(ed);
  assert.ok(user.isVisible('#ctxSpellSection'));
  user.click('#ctxSpellIgnoreBtn');
  assert.equal(App.getState().ignoredSpellWords.paragrpah, true);
  ed = user.placeCaretInBlock(1, 'paragrpah', 2);
  user.rightClick(ed);
  assert.ok(!user.isVisible('#ctxSpellSection'), 'Ignored word should hide spelling section');

  // Spellcheck off and on, by the palette's command: the right-click menu no longer holds the switch (ED-16)
  assert.equal(doc.getElementById('ctxSpellcheckToggleBtn'), null);
  dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  App.runCommand(dom.window.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'settings.spellcheck'; })[0]);
  assert.equal(App.getState().settings.spellcheck, false);
  assert.equal(doc.documentElement.getAttribute('data-spellcheck'), 'off');
  assert.equal(doc.querySelectorAll('.wo-block .wo-editable')[1].getAttribute('spellcheck'), 'false');
  assert.equal(doc.getElementById('docTitleInput').getAttribute('spellcheck'), 'false');
  user.click('#settingsBtn');
  assert.equal(doc.getElementById('settingSpellcheck').checked, false);
  user.click('#closeSettingsBtn');

  App.runCommand(dom.window.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'settings.spellcheck'; })[0]);
  assert.equal(App.getState().settings.spellcheck, true);
  assert.equal(doc.getElementById('docTitleInput').getAttribute('spellcheck'), 'true');
  assert.equal(doc.querySelectorAll('.wo-block .wo-editable')[1].getAttribute('spellcheck'), 'true');

  // 3. Adaptive favicon switches between dark and light SVG variants
  App.syncFaviconForColorScheme(true);
  var fav = doc.getElementById('woFavicon');
  assert.equal(fav.getAttribute('data-active-scheme'), 'dark');
  assert.equal(fav.getAttribute('href'), doc.getElementById('woFaviconDark').getAttribute('href'));
  assert.ok(decodeURIComponent(fav.getAttribute('href')).includes('#181715'));

  App.syncFaviconForColorScheme(false);
  assert.equal(fav.getAttribute('data-active-scheme'), 'light');
  assert.equal(fav.getAttribute('href'), doc.getElementById('woFaviconLight').getAttribute('href'));
  assert.ok(decodeURIComponent(fav.getAttribute('href')).includes('#FAF8F5'));

  // 4. Blind Settle preserves spaces around words, adapts a/an, and retains unselected options by default
  var blindDoc = Core.createDocument({
    title: 'Blind Spacing & Retention',
    blocks: [
      Core.createBlock('h1', ['Blind Spacing & Retention']),
      Core.createBlock('p', ['This is a test of {a completely || an utterly} fresh draft.']),
      Core.createBlock('p', ['This is a test of a {completely || utterly || thoroughly} fresh draft.'])
    ]
  });
  App.getState().docs = [blindDoc];
  App.switchDraft(blindDoc.id);

  // Check phrase alt spacing ('of a completely fresh' vs 'of an utterly fresh')
  user.click(doc.querySelectorAll('.wo-block')[1].querySelector('.wo-alt'));
  user.click('#altBlindSettleBtn');
  assert.ok(user.isVisible('#blindSettleModal'));
  var cardTextsA = [doc.getElementById('blindCardLeft').textContent, doc.getElementById('blindCardRight').textContent].sort();
  assert.deepEqual(cardTextsA, [
    'This is a test of a completely fresh draft.',
    'This is a test of an utterly fresh draft.'
  ]);
  user.click('#closeBlindSettleBtn');
  user.click('#altCloseBtn');

  // Check single-word alt with a/an sync + default retention of unselected options
  user.click(doc.querySelectorAll('.wo-block')[2].querySelector('.wo-alt'));
  assert.equal(doc.getElementById('altBlindSettleBtn').disabled, false);
  user.click('#altBlindSettleBtn');
  assert.equal(doc.getElementById('blindStashLosersCheck').checked, false);

  while (user.isVisible('#blindSettleModal')) {
    var lTxt = doc.getElementById('blindCardLeft').textContent;
    var rTxt = doc.getElementById('blindCardRight').textContent;
    [lTxt, rTxt].forEach(function (txt) {
      assert.ok(!/ofa\b|ofan\b|completelyfresh|utterlyfresh|thoroughlyfresh/i.test(txt), 'Blind card must preserve word spacing: ' + txt);
      if (txt.includes('utterly')) {
        assert.equal(txt, 'This is a test of an utterly fresh draft.');
      }
    });
    // Prefer picking 'utterly' when present so we verify the winner is displayed while keeping alternatives
    if (rTxt.includes('utterly')) {
      user.click('#blindChooseRightBtn');
    } else {
      user.click('#blindChooseLeftBtn');
    }
  }

  var retainedAltSpan = doc.querySelectorAll('.wo-block')[2].querySelector('.wo-alt');
  assert.ok(retainedAltSpan, 'Alternative token must remain intact after Blind A/B by default');
  assert.equal(retainedAltSpan.querySelector('.wo-alt-label').textContent, 'utterly');
  var keptOptions = JSON.parse(decodeURIComponent(retainedAltSpan.getAttribute('data-options')));
  assert.deepEqual(keptOptions, ['completely', 'utterly', 'thoroughly']);
  assert.equal(App.getDoc().overflow.length, 0);

  // Explicit opt-in with checkbox checked DOES settle permanently & stash losers into Overflow
  user.click('#altBlindSettleBtn');
  doc.getElementById('blindStashLosersCheck').checked = true;
  while (user.isVisible('#blindSettleModal')) {
    user.click('#blindChooseLeftBtn');
  }
  assert.equal(doc.querySelectorAll('.wo-block')[2].querySelectorAll('.wo-alt').length, 0, 'Checked settle box collapses token');
  assert.equal(App.getDoc().overflow.length, 2, 'Checked settle box stashes unchosen options in Overflow');

  await new Promise(function (r) { setTimeout(r, 140); });
  dom.window.close();
});
