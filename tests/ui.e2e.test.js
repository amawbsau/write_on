'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');


function createDom(storageSnapshot, urlOverride) {
  return appDom.open({ url: urlOverride, storage: storageSnapshot }).dom;
}

test('Built standalone write_on.html renders Welcome draft and exercises full UI lifecycle', async function () {
  var dom = createDom();
  var win = dom.window;
  var doc = win.document;
  var App = win.WriteOnApp;

  assert.ok(App, 'WriteOnApp controller should mount');
  assert.ok(doc.querySelectorAll('.wo-alt').length >= 3, 'Welcome draft should render inline alternatives');
  assert.ok(doc.querySelectorAll('.wo-ghost').length >= 1, 'Welcome draft should render inline ghost span');
  assert.equal(doc.getElementById('overflowBadge').textContent, '2', 'Welcome draft should show 2 Overflow cards');

  var initialWords = App.getStats().activeWords;
  assert.ok(initialWords > 60, 'Expected active words > 60, got ' + initialWords);

  // 1. Click an inline alternative, cycle, add custom option, trigger ?? suggestion, and settle
  var firstAlt = doc.querySelector('.wo-alt');
  firstAlt.click();
  var altPop = doc.getElementById('altPopover');
  assert.ok(!altPop.classList.contains('wo-hidden'), 'Inline alt popover should open on click');

  var optionBtns = doc.querySelectorAll('#altOptionsList .wo-alt-radio');
  assert.ok(optionBtns.length >= 2);
  optionBtns[0].click();
  assert.equal(doc.querySelector('.wo-alt .wo-alt-label').textContent, 'older');

  // Add custom option via form
  doc.getElementById('altNewInput').value = 'vintage';
  doc.getElementById('altAddForm').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(doc.querySelector('.wo-alt .wo-alt-label').textContent, 'vintage');

  // Trigger ?? offline suggestions via input
  doc.getElementById('altNewInput').value = '??';
  doc.getElementById('altAddForm').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise(function (r) { setTimeout(r, 10); });
  assert.ok(doc.querySelectorAll('#altOptionsList .wo-alt-option-row').length >= 4);

  // Settle inline alt
  var altsCountBefore = doc.querySelectorAll('.wo-alt').length;
  doc.getElementById('altSettleBtn').click();
  assert.equal(doc.querySelectorAll('.wo-alt').length, altsCountBefore - 1);

  // 2. Paragraph alternative cycling (1/2 -> 2/2)
  var paraGutter = doc.querySelector('.wo-gutter-btn.has-alts');
  assert.ok(paraGutter, 'Expected paragraph alternative gutter badge');
  assert.equal(paraGutter.textContent, '1/2');
  paraGutter.click();
  doc.querySelectorAll('#altOptionsList .wo-alt-radio')[1].click();
  assert.equal(doc.querySelector('.wo-gutter-btn.has-alts').textContent, '2/2');
  doc.getElementById('altCloseBtn').click();

  // 3. Ghosting a block reduces active word count, restoring brings it back
  var wordsBeforeGhost = App.getStats().activeWords;
  var targetBlock = App.getDoc().blocks[1];
  App.toggleGhostBlock(targetBlock.id);
  var wordsWhileGhosted = App.getStats().activeWords;
  assert.ok(wordsWhileGhosted < wordsBeforeGhost);
  App.toggleGhostBlock(targetBlock.id);
  assert.equal(App.getStats().activeWords, wordsBeforeGhost);

  // 4. Restore inline ghost via popover
  var ghostSpan = doc.querySelector('.wo-ghost');
  ghostSpan.click();
  assert.ok(!doc.getElementById('ghostPopover').classList.contains('wo-hidden'));
  doc.getElementById('ghostRestoreBtn').click();
  assert.ok(App.getStats().activeWords > wordsBeforeGhost);

  // 5. Overflow drawer: add card, sweep block, and insert card back
  doc.getElementById('overflowToggleBtn').click();
  assert.ok(!doc.getElementById('overflowDrawer').classList.contains('wo-hidden'));
  doc.getElementById('overflowInput').value = 'Spare card stashed in E2E';
  doc.getElementById('overflowAddForm').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(doc.getElementById('overflowBadge').textContent, '3');

  var blockCountBeforeSweep = App.getDoc().blocks.length;
  App.sweepBlockToOverflow(App.getDoc().blocks[2].id);
  assert.equal(App.getDoc().blocks.length, blockCountBeforeSweep - 1);
  assert.equal(doc.getElementById('overflowBadge').textContent, '4');

  // Insert top overflow card back
  Array.prototype.filter.call(doc.querySelectorAll('#overflowList .wo-card button'), function (b) {
    return b.textContent === 'Use';
  })[0].click();
  assert.equal(doc.getElementById('overflowBadge').textContent, '3');
  assert.equal(App.getDoc().blocks.length, blockCountBeforeSweep);

  // 6. The Lab drawer & 20% trim accept-as-ghost
  doc.getElementById('labToggleBtn').click();
  assert.ok(!doc.getElementById('labDrawer').classList.contains('wo-hidden'));
  assert.ok(Number(doc.getElementById('labBadge').textContent) > 0);
  doc.querySelector('.js-trim-btn[data-pct="20"]').click();
  await new Promise(function (r) { setTimeout(r, 15); });
  var trimButtons = doc.querySelectorAll('#labTrimResults .wo-trim-card .wo-btn-outline');
  assert.ok(trimButtons.length > 0, 'Expected trim proposals in The Lab');
  var wordsPreTrim = App.getStats().activeWords;
  trimButtons[0].click();
  assert.ok(App.getStats().activeWords < wordsPreTrim);

  // 7. Raw Source mode round-trip
  doc.getElementById('sourceToggleBtn').click();
  assert.ok(!doc.getElementById('sourceView').classList.contains('wo-hidden'));
  doc.getElementById('sourceTextarea').value = '# Custom Source Draft\n\nChecking {alpha || >beta} parsing.\n';
  doc.getElementById('applySourceBtn').click();
  assert.ok(doc.getElementById('sourceView').classList.contains('wo-hidden'));
  assert.equal(doc.getElementById('docTitleInput').value, 'Custom Source Draft');
  assert.equal(doc.querySelector('.wo-alt .wo-alt-label').textContent, 'beta');

  // 8. Export menus (Clean .md, Word .docx, LaTeX .tex); the draft has an alternative still open,
  // so each export lists it first and goes on with "Export anyway" (writing help 9).
  doc.getElementById('menuExportCleanMd').click();
  doc.getElementById('preflightGoBtn').click();
  assert.equal(App.getLastExport().kind, 'clean-md');
  assert.match(App.getLastExport().data, /Checking beta parsing\./);

  doc.getElementById('menuExportDocx').click();
  doc.getElementById('preflightGoBtn').click();
  assert.equal(App.getLastExport().kind, 'docx');
  assert.equal(App.getLastExport().data[0], 0x50);
  assert.equal(App.getLastExport().data[1], 0x4b);

  doc.getElementById('menuExportLatex').click();
  doc.getElementById('preflightGoBtn').click();
  assert.equal(App.getLastExport().kind, 'tex');
  assert.match(App.getLastExport().data, /\\documentclass\[11pt\]\{article\}/);
  assert.match(App.getLastExport().data, /Checking beta parsing\./);

  // 9. Theme, Font & Highlight Settings (including gwilym.blog Marginalia) + AI Presets / Load Models + Multi-draft persistence
  doc.getElementById('settingsBtn').click();

  // Switch to gwilym-light -> auto-pairs alegreya + dotted
  doc.querySelector('#settingTheme input[value="gwilym-light"]').click();
  assert.equal(doc.documentElement.getAttribute('data-theme'), 'gwilym-light');
  assert.equal(doc.documentElement.getAttribute('data-font'), 'alegreya');
  assert.equal(doc.documentElement.getAttribute('data-hl'), 'dotted');

  // Switch to gwilym-dark, Source Sans 3, Inter + Mono, Squiggle, and Tufte Superscript Only
  doc.querySelector('#settingTheme input[value="gwilym-dark"]').click();
  assert.equal(doc.documentElement.getAttribute('data-theme'), 'gwilym-dark');
  assert.equal(doc.documentElement.getAttribute('data-font'), 'alegreya');

  doc.getElementById('settingFont').value = 'source-sans';
  doc.getElementById('settingFont').dispatchEvent(new win.Event('change', { bubbles: true }));
  assert.equal(doc.documentElement.getAttribute('data-font'), 'source-sans');

  doc.getElementById('settingFont').value = 'inter-mono';
  doc.getElementById('settingFont').dispatchEvent(new win.Event('change', { bubbles: true }));
  assert.equal(doc.documentElement.getAttribute('data-font'), 'inter-mono');

  doc.querySelector('#settingHighlight input[value="squiggle"]').click();
  assert.equal(doc.documentElement.getAttribute('data-hl'), 'squiggle');

  doc.querySelector('#settingHighlight input[value="superscript"]').click();
  assert.equal(doc.documentElement.getAttribute('data-hl'), 'superscript');

  // Return to gwilym-light + alegreya + dotted to verify reload persistence
  doc.querySelector('#settingTheme input[value="gwilym-light"]').click();
  doc.getElementById('settingFont').value = 'alegreya';
  doc.getElementById('settingFont').dispatchEvent(new win.Event('change', { bubbles: true }));
  doc.querySelector('#settingHighlight input[value="dotted"]').click();

  doc.getElementById('settingProvider').value = 'anthropic';
  doc.getElementById('settingProvider').dispatchEvent(new win.Event('change', { bubbles: true }));
  var presetValues = Array.from(doc.getElementById('settingModelSelect').options).map(function (o) { return o.value; });
  assert.ok(presetValues.includes('claude-sonnet-4-6'));
  assert.ok(presetValues.includes('claude-opus-4-6'));

  doc.getElementById('settingApiKey').value = 'sk-ant-ui-test';
  doc.getElementById('settingApiKey').dispatchEvent(new win.Event('input', { bubbles: true }));
  doc.getElementById('settingModel').value = 'opus';
  doc.getElementById('settingModel').dispatchEvent(new win.Event('input', { bubbles: true }));

  win.fetch = async function () {
    return {
      ok: true,
      status: 200,
      text: async function () {
        return JSON.stringify({
          data: [
            { id: 'claude-sonnet-4-6', display_name: 'Claude Sonnet 4.6' },
            { id: 'claude-opus-4-8', display_name: 'Claude Opus 4.8' }
          ]
        });
      }
    };
  };
  doc.getElementById('loadModelsBtn').click();
  await new Promise(function (r) { setTimeout(r, 20); });
  assert.equal(doc.getElementById('settingModel').value, 'claude-opus-4-8');
  assert.match(doc.getElementById('testAiStatus').textContent, /Loaded 2 models/);

  doc.getElementById('saveSettingsBtn').click();
  assert.equal(doc.documentElement.getAttribute('data-theme'), 'gwilym-light');
  assert.equal(doc.documentElement.getAttribute('data-font'), 'alegreya');
  assert.equal(doc.documentElement.getAttribute('data-hl'), 'dotted');

  doc.getElementById('newDraftBtn').click();
  assert.equal(App.getState().docs.length, 2);

  // Snapshot localStorage and reload fresh JSDOM
  var snapshot = {};
  for (var i = 0; i < win.localStorage.length; i += 1) {
    var k = win.localStorage.key(i);
    snapshot[k] = win.localStorage.getItem(k);
  }
  await new Promise(function (r) { setTimeout(r, 550); });
  dom.window.close();

  var domReloaded = createDom(snapshot);
  assert.equal(domReloaded.window.WriteOnApp.getState().docs.length, 2);
  assert.equal(domReloaded.window.document.documentElement.getAttribute('data-theme'), 'gwilym-light');
  assert.equal(domReloaded.window.document.documentElement.getAttribute('data-font'), 'alegreya');
  assert.equal(domReloaded.window.document.documentElement.getAttribute('data-hl'), 'dotted');
  domReloaded.window.close();

  // Verify legacy highlight ('feathered') auto-migrates to 'dotted' on gwilym-light
  var legacySnapshot = Object.assign({}, snapshot);
  var parsedSettings = JSON.parse(legacySnapshot.writeon_settings_v1);
  parsedSettings.highlight = 'feathered';
  legacySnapshot.writeon_settings_v1 = JSON.stringify(parsedSettings);
  var domMigrated = createDom(legacySnapshot);
  assert.equal(domMigrated.window.document.documentElement.getAttribute('data-hl'), 'dotted');
  domMigrated.window.close();
});

test('Right-click context menu provides Write_On actions, standard text editing, and expandable browser menu', async function () {
  var dom = createDom();
  var win = dom.window;
  var doc = win.document;
  var App = win.WriteOnApp;

  var blocks = doc.querySelectorAll('.wo-block');
  assert.ok(blocks.length >= 3);
  var secondEditable = blocks[1].querySelector('.wo-editable');

  // 1. Right-click opens custom context menu with Browser submenu collapsed initially
  var ctxEv = new win.MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    clientX: 180,
    clientY: 220
  });
  secondEditable.dispatchEvent(ctxEv);
  assert.equal(ctxEv.defaultPrevented, true, 'Custom context menu should intercept normal right-click');

  var ctxMenu = doc.getElementById('contextMenu');
  var subMenu = doc.getElementById('ctxBrowserSubmenu');
  assert.ok(!ctxMenu.classList.contains('wo-hidden'), 'Context menu should be visible');
  assert.ok(subMenu.classList.contains('wo-hidden'), 'Browser submenu should start collapsed');

  // 2. Clicking Browser & System Menu toggle expands submenu without closing menu
  var toggleBtn = doc.getElementById('ctxBrowserToggleBtn');
  toggleBtn.click();
  assert.ok(!ctxMenu.classList.contains('wo-hidden'), 'Context menu stays open when expanding Browser section');
  assert.ok(!subMenu.classList.contains('wo-hidden'), 'Browser submenu expands on click');
  assert.equal(toggleBtn.getAttribute('aria-expanded'), 'true');

  // 3. Arming native pass-through lets next right-click reach the browser directly, then re-arms Write_On menu
  doc.getElementById('ctxNativePassBtn').click();
  assert.ok(ctxMenu.classList.contains('wo-hidden'));

  var passEv = new win.MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    clientX: 180,
    clientY: 220
  });
  secondEditable.dispatchEvent(passEv);
  assert.equal(passEv.defaultPrevented, false, 'Armed native pass-through must not call preventDefault');

  var rearmedEv = new win.MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    clientX: 180,
    clientY: 220
  });
  secondEditable.dispatchEvent(rearmedEv);
  assert.equal(rearmedEv.defaultPrevented, true, 'Subsequent right-click restores Write_On context menu');

  // 4. Shift + Right-Click always passes through to native browser menu
  var shiftEv = new win.MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    shiftKey: true,
    clientX: 180,
    clientY: 220
  });
  secondEditable.dispatchEvent(shiftEv);
  assert.equal(shiftEv.defaultPrevented, false, 'Shift+Right-Click should bypass custom menu');

  // 5. Right-click Ghost + Undo via context menu
  secondEditable.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 160 }));
  doc.getElementById('ctxGhostBtn').click();
  assert.equal(App.getDoc().blocks[1].ghosted, true, 'Block should be ghosted via context menu');

  secondEditable.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 160 }));
  assert.equal(doc.getElementById('ctxUndoBtn').disabled, false);
  doc.getElementById('ctxUndoBtn').click();
  assert.equal(App.getDoc().blocks[1].ghosted, false, 'Undo via context menu restores unghosted block');

  // 6. Select text inside a block, right-click -> + Inline Alternative creates .wo-alt on selected phrase
  var targetEditable = doc.querySelectorAll('.wo-block')[2].querySelector('.wo-editable');
  var firstTextNode = targetEditable.firstChild;
  assert.ok(firstTextNode && firstTextNode.nodeType === 3);
  var sel = win.getSelection();
  var range = doc.createRange();
  range.setStart(firstTextNode, 0);
  range.setEnd(firstTextNode, 7); // "Usually"
  sel.removeAllRanges();
  sel.addRange(range);

  targetEditable.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 200 }));
  assert.equal(doc.getElementById('ctxCutBtn').disabled, false);
  doc.getElementById('ctxAddAltBtn').click();
  assert.ok(!doc.getElementById('altPopover').classList.contains('wo-hidden'));
  assert.equal(doc.querySelectorAll('.wo-block')[2].querySelector('.wo-alt .wo-alt-label').textContent, 'Usually');
  doc.getElementById('altCloseBtn').click();

  // 7. Select word, right-click -> Cut, then right-click -> Paste as Plain Text
  var cutEditable = doc.querySelectorAll('.wo-block')[0].querySelector('.wo-editable');
  var h1Node = cutEditable.firstChild;
  var cutRange = doc.createRange();
  cutRange.setStart(h1Node, 0);
  cutRange.setEnd(h1Node, 8); // "Settling"
  sel.removeAllRanges();
  sel.addRange(cutRange);

  cutEditable.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 120 }));
  doc.getElementById('ctxCutBtn').click();
  assert.ok(!App.getDoc().blocks[0].variants[0].startsWith('Settling'));

  var caretRange = doc.createRange();
  caretRange.setStart(cutEditable.firstChild, 0);
  caretRange.collapse(true);
  sel.removeAllRanges();
  sel.addRange(caretRange);
  cutEditable.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 120 }));
  doc.getElementById('ctxPastePlainBtn').click();
  await new Promise(function (r) { setTimeout(r, 25); });
  assert.ok(App.getDoc().blocks[0].variants[0].startsWith('Settling'));

  await new Promise(function (r) { setTimeout(r, 250); });
  dom.window.close();
});

test('Floating selection toolbar -> Overflow and Ghost buttons sweep selected text cleanly', async function () {
  var dom = createDom();
  var win = dom.window;
  var doc = win.document;
  var App = win.WriteOnApp;

  // Select the entire text of the last paragraph block (Lab test paragraph)
  var blocks = doc.querySelectorAll('.wo-block');
  var lastIdx = blocks.length - 1;
  var targetEditable = blocks[lastIdx].querySelector('.wo-editable');
  var fullText = targetEditable.textContent;
  var sel = win.getSelection();
  var range = doc.createRange();
  range.selectNodeContents(targetEditable);
  sel.removeAllRanges();
  sel.addRange(range);
  doc.dispatchEvent(new win.Event('selectionchange'));

  var toolbar = doc.getElementById('selectionToolbar');
  assert.ok(!toolbar.classList.contains('wo-hidden'), 'Floating selection toolbar should be visible');

  var overflowBefore = Number(doc.getElementById('overflowBadge').textContent);
  var blockCountBefore = App.getDoc().blocks.length;

  // Click floating -> Overflow button (dispatches real MouseEvent!)
  doc.getElementById('selOverflowBtn').click();
  assert.equal(Number(doc.getElementById('overflowBadge').textContent), overflowBefore + 1);
  assert.ok(App.getDoc().overflow[0].text.includes('**The Lab**'), 'Swept Overflow card should keep **bold** formatting');
  assert.equal(win.WriteOnCore.stripMarkdownFormatting(App.getDoc().overflow[0].text), fullText.trim());
  assert.equal(App.getDoc().blocks.length, blockCountBefore - 1, 'Emptied paragraph should be removed cleanly');
  assert.ok(toolbar.classList.contains('wo-hidden'), 'Floating toolbar should hide after sweeping');

  // Undo restores the swept paragraph
  App.performUndo();
  assert.equal(App.getDoc().blocks.length, blockCountBefore);
  assert.equal(Number(doc.getElementById('overflowBadge').textContent), overflowBefore);

  // Select a phrase inside a paragraph and click floating Ghost button
  var ghostEditable = doc.querySelectorAll('.wo-block')[2].querySelector('.wo-editable');
  var tNode = ghostEditable.firstChild;
  var gRange = doc.createRange();
  gRange.setStart(tNode, 0);
  gRange.setEnd(tNode, 7); // "Usually"
  sel.removeAllRanges();
  sel.addRange(gRange);
  doc.dispatchEvent(new win.Event('selectionchange'));

  doc.getElementById('selGhostBtn').click();
  assert.ok(doc.querySelectorAll('.wo-block')[2].querySelector('.wo-ghost'));
  assert.equal(doc.querySelectorAll('.wo-block')[2].querySelector('.wo-ghost').textContent, 'Usually');

  await new Promise(function (r) { setTimeout(r, 250); });
  dom.window.close();
});

test('Ghosting and restoring preserves bold, italic, and inline code formatting (full & partial spans)', async function () {
  var dom = createDom();
  var win = dom.window;
  var doc = win.document;
  var App = win.WriteOnApp;
  var sel = win.getSelection();

  doc.getElementById('sourceToggleBtn').click();
  doc.getElementById('sourceTextarea').value = [
    '# Formatting Test',
    '',
    'Sentence with **bold words**, *italic note*, and `inline_code` inside.',
    '',
    'A **very bold phrase** here.'
  ].join('\n');
  doc.getElementById('applySourceBtn').click();

  // 1. Select span crossing bold, italic, and inline code -> Ghost via floating toolbar -> Restore via popover
  var ed1 = doc.querySelectorAll('.wo-block')[1].querySelector('.wo-editable');
  var r1 = doc.createRange();
  r1.setStart(ed1.firstChild, 'Sentence '.length); // "with ..."
  var codeNode = ed1.querySelector('code');
  r1.setEnd(codeNode.firstChild, 'inline_code'.length);
  sel.removeAllRanges();
  sel.addRange(r1);
  doc.dispatchEvent(new win.Event('selectionchange'));

  doc.getElementById('selGhostBtn').click();
  var gSpan1 = doc.querySelectorAll('.wo-block')[1].querySelector('.wo-ghost');
  assert.ok(gSpan1, 'Ghost span should exist after ghosting formatted selection');
  assert.equal(gSpan1.querySelector('strong').textContent, 'bold words');
  assert.equal(gSpan1.querySelector('em').textContent, 'italic note');
  assert.equal(gSpan1.querySelector('code').textContent, 'inline_code');

  // Popover preview renders formatted runs and restore brings back exact Markdown + DOM tags
  gSpan1.click();
  assert.equal(doc.querySelector('#ghostPreviewText strong').textContent, 'bold words');
  doc.getElementById('ghostRestoreBtn').click();

  assert.equal(
    App.getDoc().blocks[1].variants[0],
    'Sentence with **bold words**, *italic note*, and `inline_code` inside.'
  );
  var restoredEd1 = doc.querySelectorAll('.wo-block')[1].querySelector('.wo-editable');
  assert.equal(restoredEd1.querySelector('strong').textContent, 'bold words');
  assert.equal(restoredEd1.querySelector('em').textContent, 'italic note');
  assert.equal(restoredEd1.querySelector('code').textContent, 'inline_code');

  // 2. Partial selection inside an existing <strong> element -> Ghost & Restore via Right-Click menu
  var ed2 = doc.querySelectorAll('.wo-block')[2].querySelector('.wo-editable');
  var strongTextNode = ed2.querySelector('strong').firstChild;
  var r2 = doc.createRange();
  r2.setStart(strongTextNode, 5); // "bold" in "very bold phrase"
  r2.setEnd(strongTextNode, 9);
  sel.removeAllRanges();
  sel.addRange(r2);

  ed2.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 200 }));
  doc.getElementById('ctxGhostBtn').click();

  var ghostedEd2 = doc.querySelectorAll('.wo-block')[2].querySelector('.wo-editable');
  assert.ok(!ghostedEd2.textContent.includes('**'), 'Ghosted paragraph must not leak literal asterisks');
  assert.equal(ghostedEd2.querySelector('.wo-ghost strong').textContent, 'bold');
  assert.equal(win.WriteOnCore.resolveInlineClean(App.getDoc().blocks[2].variants[0]), 'A **very phrase** here.');

  var gSpan2 = ghostedEd2.querySelector('.wo-ghost');
  gSpan2.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 200 }));
  doc.getElementById('ctxRestoreGhostBtn').click();

  assert.equal(App.getDoc().blocks[2].variants[0], 'A **very bold phrase** here.');
  var restoredEd2 = doc.querySelectorAll('.wo-block')[2].querySelector('.wo-editable');
  assert.equal(restoredEd2.querySelectorAll('strong').length, 1);
  assert.equal(restoredEd2.querySelector('strong').textContent, 'very bold phrase');

  // 3. Toggling Bold off and back on inside <strong> merges cleanly without stray delimiters
  var toggleTextNode = restoredEd2.querySelector('strong').firstChild;
  var r3 = doc.createRange();
  r3.setStart(toggleTextNode, 5); // "bold"
  r3.setEnd(toggleTextNode, 9);
  sel.removeAllRanges();
  sel.addRange(r3);
  doc.dispatchEvent(new win.Event('selectionchange'));
  doc.getElementById('selBoldBtn').click();

  assert.equal(App.getDoc().blocks[2].variants[0], 'A **very** bold **phrase** here.');
  var unboldedEd2 = doc.querySelectorAll('.wo-block')[2].querySelector('.wo-editable');
  var midPlainNode = unboldedEd2.childNodes[2]; // "bold"
  assert.equal(midPlainNode.nodeValue, 'bold');

  var r4 = doc.createRange();
  r4.setStart(midPlainNode, 0);
  r4.setEnd(midPlainNode, 4);
  sel.removeAllRanges();
  sel.addRange(r4);
  doc.dispatchEvent(new win.Event('selectionchange'));
  doc.getElementById('selBoldBtn').click();

  assert.equal(App.getDoc().blocks[2].variants[0], 'A **very bold phrase** here.');
  assert.equal(doc.querySelectorAll('.wo-block')[2].querySelectorAll('strong').length, 1);

  await new Promise(function (r) { setTimeout(r, 250); });
  dom.window.close();
});

test('Squiggle default, Minimal Chrome + Plain Mode, hover a/an + Chords + Clear Bot + Blind Settle', async function () {
  var dom = createDom();
  var win = dom.window;
  var doc = win.document;
  var App = win.WriteOnApp;

  // 1. Default highlight is Jason Squiggle + variation dots + word/dots nowrap guard
  assert.equal(doc.documentElement.getAttribute('data-hl'), 'squiggle');
  assert.ok(doc.querySelectorAll('.wo-alt .wo-alt-dots .wo-alt-dot').length >= 4);
  var allAlts = doc.querySelectorAll('.wo-alt');
  var singleWordAlt = Array.prototype.find.call(allAlts, function (n) {
    return n.querySelector('.wo-alt-label').textContent.trim() === 'earlier';
  });
  var multiWordAlt = Array.prototype.find.call(allAlts, function (n) {
    return n.querySelector('.wo-alt-label').textContent.indexOf(' ') !== -1;
  });
  assert.ok(singleWordAlt && singleWordAlt.classList.contains('wo-alt-nowrap'), 'Single-word alt should keep word and dots on one line');
  assert.equal(win.getComputedStyle(singleWordAlt).whiteSpace, 'nowrap');
  assert.ok(multiWordAlt && !multiWordAlt.classList.contains('wo-alt-nowrap'), 'Multi-word alt stays wrappable between words');
  assert.equal(win.getComputedStyle(multiWordAlt.querySelector('.wo-alt-dots')).whiteSpace, 'nowrap');
  assert.equal(multiWordAlt.querySelector('.wo-alt-dots').textContent[0], '\u2060');

  // Switch theme to jason-midnight
  doc.querySelector('#settingTheme input[value="jason-midnight"]').click();
  assert.equal(doc.documentElement.getAttribute('data-theme'), 'jason-midnight');
  assert.equal(doc.documentElement.getAttribute('data-font'), 'mono');
  assert.equal(doc.documentElement.getAttribute('data-hl'), 'squiggle');

  // 2. Focus mode (minimal chrome); the view modes from the registry
  doc.getElementById('chromeToggleBtn').click();
  assert.equal(doc.documentElement.getAttribute('data-chrome'), 'minimal');
  assert.ok(!doc.getElementById('minimalHud').classList.contains('wo-hidden'));

  var cycleView = win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'view.mode'; })[0];
  var modeBefore = App.getViewMode();
  App.runCommand(cycleView);
  assert.notEqual(App.getViewMode(), modeBefore);
  App.runCommand(cycleView);
  App.runCommand(cycleView);
  assert.equal(App.getViewMode(), modeBefore, 'three presses come back round');

  doc.getElementById('minExpandChromeBtn').click();
  assert.equal(doc.documentElement.getAttribute('data-chrome'), 'full');
  assert.ok(doc.getElementById('minimalHud').classList.contains('wo-hidden'));

  // 3. Phonetic a/an sync + multi-press hover ArrowDown + Linked Chords + Bot Provenance + Clear Bot + Blind Settle
  var testDoc = win.WriteOnCore.createDocument({
    title: 'Phonetics & Chords',
    blocks: [
      win.WriteOnCore.createBlock('h1', ['Phonetics & Chords']),
      win.WriteOnCore.createBlock('p', [
        'Write a {unique || honest || unusual} {#1:note || >take} that {#1:stays || >rings}.'
      ])
    ]
  });
  App.getState().docs = [testDoc];
  App.switchDraft(testDoc.id);

  var alt0 = doc.querySelectorAll('.wo-block')[1].querySelectorAll('.wo-alt')[0];
  var alt1 = doc.querySelectorAll('.wo-block')[1].querySelectorAll('.wo-alt')[1];
  var alt2 = doc.querySelectorAll('.wo-block')[1].querySelectorAll('.wo-alt')[2];
  assert.equal(alt0.querySelector('.wo-alt-label').textContent, 'unique');
  assert.equal(alt1.querySelector('.wo-alt-label').textContent, 'take', 'linked chord starts on its active take');
  assert.equal(alt2.querySelector('.wo-alt-label').textContent, 'rings', 'its partner starts on the matching take');

  // Hover alt0 and press ArrowDown continuously without re-hovering (unique -> honest -> unusual -> unique)
  alt0.dispatchEvent(new win.MouseEvent('mouseover', { bubbles: true }));
  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  assert.equal(doc.querySelectorAll('.wo-block')[1].querySelectorAll('.wo-alt')[0].querySelector('.wo-alt-label').textContent, 'honest');
  assert.ok(doc.querySelectorAll('.wo-block')[1].querySelector('.wo-editable').textContent.startsWith('Write an honest'));

  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  assert.equal(doc.querySelectorAll('.wo-block')[1].querySelectorAll('.wo-alt')[0].querySelector('.wo-alt-label').textContent, 'unusual');
  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  assert.ok(doc.querySelectorAll('.wo-block')[1].querySelector('.wo-editable').textContent.startsWith('Write a unique'));

  // Flip linked chord #1 (take <-> note also switches rings <-> stays)
  doc.querySelectorAll('.wo-block')[1].querySelectorAll('.wo-alt')[1].click();
  doc.querySelectorAll('#altOptionsList .wo-alt-radio')[0].click();
  assert.equal(doc.querySelectorAll('.wo-block')[1].querySelectorAll('.wo-alt')[2].querySelector('.wo-alt-label').textContent, 'stays');
  doc.querySelectorAll('#altOptionsList .wo-alt-radio')[1].click();
  assert.equal(doc.querySelectorAll('.wo-block')[1].querySelectorAll('.wo-alt')[2].querySelector('.wo-alt-label').textContent, 'rings');

  // Bullet vs Bot provenance + Clear Bot + Blind Settle A/B
  doc.querySelectorAll('.wo-block')[1].querySelectorAll('.wo-alt')[0].click();
  await App.triggerSuggestForCurrentAlt('');
  var botMarkers = doc.querySelectorAll('#altOptionsList .wo-alt-prov.is-bot');
  assert.ok(botMarkers.length >= 1, 'Suggested options should display star bot provenance');
  assert.ok(!doc.getElementById('altClearBotBtn').classList.contains('wo-hidden'));

  doc.getElementById('altClearBotBtn').click();
  assert.equal(doc.querySelectorAll('#altOptionsList .wo-alt-prov.is-bot').length, 0);

  doc.getElementById('altBlindSettleBtn').click();
  assert.ok(!doc.getElementById('blindSettleModal').classList.contains('wo-hidden'));
  while (!doc.getElementById('blindSettleModal').classList.contains('wo-hidden')) {
    doc.getElementById('blindChooseLeftBtn').click();
  }
  var postBlindAlts = doc.querySelectorAll('.wo-block')[1].querySelectorAll('.wo-alt');
  assert.equal(postBlindAlts.length, 3, 'Winning blind option should display while retaining alternatives');
  var retainedOpts = JSON.parse(decodeURIComponent(postBlindAlts[0].getAttribute('data-options')));
  assert.equal(retainedOpts.length, 3, 'Unselected alternatives remain intact by default after Blind A/B');
  assert.ok(App.getDoc().meta.sessionStats.flipped >= 1 || App.getDoc().meta.sessionStats.settled >= 1);

  await new Promise(function (r) { setTimeout(r, 220); });
  dom.window.close();
});

test('Style Guides Desk, Floating Lab Guide lenses, Walkthrough, Budget, Craft Lenses, Spine, Ear Pass, Overflow & Time-Lapse', async function () {
  var dom = createDom();
  var win = dom.window;
  var doc = win.document;
  var App = win.WriteOnApp;

  var richDoc = win.WriteOnCore.createDocument({
    title: 'Editorial Suite',
    blocks: [
      win.WriteOnCore.createBlock('h1', ['Editorial Suite']),
      win.WriteOnCore.createBlock('p', [
        'We will really utilise this system. In order to improve the the copy, we wrote a honest note. First beat stays clear. Second beat uses wooden desk tools and paperclip notes at 10 AM.'
      ]),
      win.WriteOnCore.createBlock('p', [
        'A second paragraph repeats steady pace. Another line keeps steady pace. A final line keeps steady pace.'
      ])
    ],
    overflow: [{ id: 'ov_card_1', text: 'Spare concluding paragraph.', createdAt: 1 }]
  });
  App.getState().docs = [richDoc];
  App.switchDraft(richDoc.id);
  App.recordHistorySnapshot('Baseline snapshot');

  // 1. Lab Drawer: activate all 7 style guides & stack suggestion as Alt
  App.toggleLabDrawer(true);
  var styleChips = doc.querySelectorAll('.js-style-guide-chip');
  assert.equal(styleChips.length, 7);
  for (var i = 0; i < styleChips.length; i += 1) {
    if (!styleChips[i].classList.contains('is-active')) styleChips[i].click();
  }
  assert.equal(doc.querySelectorAll('.js-style-guide-chip.is-active').length, 7);
  // A quiet button since U11c, no longer drawn in the accent: found by its words.
  var stackAltBtn = Array.prototype.filter.call(doc.querySelectorAll('#styleFindingsList .wo-btn-quiet'), function (b) {
    return b.textContent === 'Stack as a take';
  })[0];
  assert.ok(stackAltBtn, 'Style findings should offer + Stack as Alt button');
  stackAltBtn.click();
  assert.ok(doc.querySelectorAll('.wo-block')[1].querySelectorAll('.wo-alt').length >= 1);

  // 2. Craft Lenses: Cadence, Abstraction, Echo Radar, Spine View + block move, Today's Ink
  doc.getElementById('craftCadenceToggle').checked = true;
  doc.getElementById('craftCadenceToggle').dispatchEvent(new win.Event('change'));
  doc.getElementById('craftAbstractToggle').checked = true;
  doc.getElementById('craftAbstractToggle').dispatchEvent(new win.Event('change'));
  assert.ok(doc.querySelectorAll('.wo-cadence-rail').length >= 1);
  assert.ok(doc.querySelectorAll('.wo-abstract-pill').length >= 1);

  doc.getElementById('craftSpineToggle').click();
  assert.equal(doc.documentElement.getAttribute('data-spine'), 'on');
  var beforeMoveId = App.getDoc().blocks[1].id;
  doc.querySelectorAll('.wo-block')[1].querySelectorAll('.wo-spine-move')[1].click(); // move down
  assert.equal(App.getDoc().blocks[2].id, beforeMoveId);
  App.toggleSpineView(false);

  doc.getElementById('craftTodaysInkToggle').click();
  assert.equal(doc.documentElement.getAttribute('data-todays-ink'), 'on');
  App.toggleTodaysInk(false);

  // 3. Floating Lab Guide (6 lenses) + Trim Walkthrough + Budget Cut-to-Fit
  App.openLabGuideOverlay(true);
  var fillerCheck = doc.querySelector('.js-lab-lens[value="filler"]');
  fillerCheck.checked = true;
  fillerCheck.dispatchEvent(new win.Event('change'));
  assert.ok(doc.querySelectorAll('.wo-lens-mark').length >= 1, 'Active Lab Guide lens marks issues in-page');

  doc.querySelector('.js-guide-trim[data-pct="30"]').click();
  await new Promise(function (r) { setTimeout(r, 15); });
  if (!doc.getElementById('trimWalkthroughBar').classList.contains('wo-hidden')) {
    doc.getElementById('trimWalkGhostBtn').click();
    doc.getElementById('trimWalkDoneBtn').click();
  }

  doc.getElementById('targetWordsInput').value = '15';
  doc.getElementById('targetWordsInput').dispatchEvent(new win.Event('input'));
  doc.getElementById('trimToBudgetBtn').click();
  if (!doc.getElementById('trimWalkthroughBar').classList.contains('wo-hidden')) {
    doc.getElementById('trimWalkMakeCutsBtn').click();
  }
  assert.ok(doc.getElementById('trimWalkthroughBar').classList.contains('wo-hidden'));

  // 4. Spoken-Ear Pass + Space stumble tick
  doc.getElementById('earPassBtn').click();
  assert.ok(!doc.getElementById('earPassBar').classList.contains('wo-hidden'));
  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
  assert.ok(doc.getElementById('earStumbleCount').textContent.startsWith('1 stumble'));
  assert.ok(doc.querySelectorAll('.wo-ear-stumble-badge').length >= 1);
  doc.getElementById('earStopBtn').click();

  // 5. Overflow Scratchpad persistence & card double-click/insert
  App.toggleOverflowDrawer(true);
  var scratch = doc.getElementById('overflowScratchpad');
  scratch.value = 'Remember tighter ending.';
  scratch.dispatchEvent(new win.Event('input'));
  assert.equal(App.getDoc().meta.overflowNotes, 'Remember tighter ending.');

  // 6. Draft Time-Lapse preview, return live & restore
  App.openTimelapse();
  assert.ok(!doc.getElementById('timelapseBar').classList.contains('wo-hidden'));
  App.previewTimelapseAt(0);
  assert.equal(App.getState().timelapse.shown[1].id, beforeMoveId, 'Previewing baseline snapshot shows pre-move block order');
  assert.equal(doc.querySelectorAll('#editorContainer .wo-block')[1].getAttribute('data-block-id'), beforeMoveId, 'and the page draws it');
  assert.equal(App.getDoc().blocks[2].id, beforeMoveId, 'while the draft itself is untouched');
  App.closeTimelapse();
  assert.equal(App.getDoc().blocks[2].id, beforeMoveId, 'Return Live restores pre-preview state');
  assert.equal(doc.querySelectorAll('#editorContainer .wo-block')[2].getAttribute('data-block-id'), beforeMoveId, 'and the page draws the draft again');
  App.openTimelapse();
  App.previewTimelapseAt(0);
  App.restoreTimelapseState();
  assert.ok(doc.getElementById('timelapseBar').classList.contains('wo-hidden'));
  assert.equal(App.getDoc().blocks[1].id, beforeMoveId, 'Restore commits selected snapshot');

  await new Promise(function (r) { setTimeout(r, 220); });
  dom.window.close();
});

test('iPad touch detection, toolbar placement, Magic Keyboard Option+[, single-tap Edit, and Web Share Sheet export', async function () {
  var sharedPayloads = [];
  var dom = appDom.open({
    beforeParse: function (win) {
      win.URL.createObjectURL = function () { return 'blob:ipad-test'; };
      win.URL.revokeObjectURL = function () {};
      win.HTMLAnchorElement.prototype.click = function () {};
      Object.defineProperty(win.navigator, 'maxTouchPoints', { value: 5, configurable: true });
      win.navigator.canShare = function (data) {
        return Boolean(data && Array.isArray(data.files) && data.files.length > 0);
      };
      win.navigator.share = async function (payload) {
        sharedPayloads.push(payload);
      };
      win.Range.prototype.getBoundingClientRect = function () {
        return { top: 120, bottom: 144, left: 60, right: 160, width: 100, height: 24 };
      };
    }
  }).dom;

  var win = dom.window;
  var doc = win.document;
  var App = win.WriteOnApp;

  // 1. Touch detection & dynamic theme-color meta sync
  assert.equal(App.isTouchDevice(), true);
  assert.equal(doc.documentElement.getAttribute('data-pointer'), 'touch');
  doc.querySelector('#settingTheme input[value="jason-midnight"]').click();
  assert.equal(doc.getElementById('themeColorMeta').getAttribute('content'), '#070a1e');

  // 2. Selection toolbar places ABOVE the selection on touch (slice M1, the owner's phone: clear of the
  // selection handles below it; below only when there is no room), touchstart preserves selection, and More opens the menu
  var firstPara = doc.querySelectorAll('.wo-block[data-type="p"] .wo-editable')[0];
  var sel = win.getSelection();
  var r = doc.createRange();
  r.setStart(firstPara.firstChild, 0);
  r.setEnd(firstPara.firstChild, Math.min(5, firstPara.firstChild.length));
  sel.removeAllRanges();
  sel.addRange(r);
  doc.dispatchEvent(new win.Event('selectionchange'));

  var toolbar = doc.getElementById('selectionToolbar');
  assert.ok(!toolbar.classList.contains('wo-hidden'));
  assert.ok(parseInt(toolbar.style.top, 10) + 34 <= 120, 'Touch selection toolbar should open above the selection (' + toolbar.style.top + ')');
  assert.ok(toolbar.classList.contains('is-touch'), 'the touch toolbar');

  var tsEv = new win.Event('touchstart', { bubbles: true, cancelable: true });
  doc.getElementById('selAltBtn').dispatchEvent(tsEv);
  assert.equal(tsEv.defaultPrevented, true, 'touchstart on selection toolbar button must preventDefault to keep selection');

  doc.getElementById('selMoreBtn').click();
  assert.ok(!doc.getElementById('contextMenu').classList.contains('wo-hidden'), 'More button should open right-click menu on touch');
  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

  // 3. The popover's ↑/↓ (the ‹ 1 / 3 › pager is gone, slice U11a) and Magic Keyboard Option+Bracket (ev.code)
  var altSpan = doc.querySelector('.wo-alt');
  altSpan.click();
  assert.equal(doc.getElementById('altPopoverIndex'), null, 'no pager');
  var initialAltText = doc.querySelector('.wo-alt .wo-alt-label').textContent;
  doc.body.focus();
  doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  var afterNextAltText = doc.querySelector('.wo-alt .wo-alt-label').textContent;
  assert.notEqual(afterNextAltText, initialAltText, 'Down should try the next take');
  doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
  assert.equal(doc.querySelector('.wo-alt .wo-alt-label').textContent, initialAltText, 'Up should go back');
  doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));

  // Magic Keyboard on iPadOS produces special character on Option+], check ev.code fallback
  doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: '\u2018', code: 'BracketRight', altKey: true, bubbles: true, cancelable: true }));
  assert.equal(doc.querySelector('.wo-alt .wo-alt-label').textContent, afterNextAltText, 'Magic Keyboard Option+BracketRight cycles alternative');

  // 4. Overflow single-tap Edit button edits & saves card cleanly
  App.toggleOverflowDrawer(true);
  var editBtn = Array.prototype.find.call(
    doc.querySelectorAll('#overflowList .wo-card .wo-btn'),
    function (b) { return b.textContent === 'Edit'; }
  );
  assert.ok(editBtn, 'Overflow card must expose a single-tap Edit button for iPad');
  editBtn.click();
  var editorTa = doc.querySelector('#overflowList .wo-card-editor');
  assert.ok(editorTa, 'Edit button should open card textarea editor');
  editorTa.value = 'Edited on iPad with Apple Pencil.';
  editorTa.dispatchEvent(new win.Event('blur'));
  assert.equal(App.getDoc().overflow[0].text, 'Edited on iPad with Apple Pencil.');

  // 5. iPad Share Sheet Clean Markdown & Word (.docx) File payloads
  // The draft has takes still open: the check before export lists them first (writing help 9).
  doc.getElementById('menuShareCleanMd').click();
  doc.getElementById('preflightGoBtn').click();
  await new Promise(function (res) { setTimeout(res, 15); });
  doc.getElementById('menuShareDocx').click();
  doc.getElementById('preflightGoBtn').click();
  await new Promise(function (res) { setTimeout(res, 25); });

  assert.equal(sharedPayloads.length, 2, 'Expected both Clean .md and .docx Share Sheet calls');
  assert.ok(sharedPayloads[0].files[0].name.endsWith('.clean.md'));
  assert.ok(sharedPayloads[1].files[0].name.endsWith('.docx'));
  assert.ok(sharedPayloads[1].files[0].size > 200);

  await new Promise(function (res) { setTimeout(res, 180); });
  dom.window.close();
});

test('Blind Settle deduplicates identical candidates and Paragraph Alternatives stays synced with screen text', async function () {
  var dom = createDom();
  var win = dom.window;
  var doc = win.document;
  var App = win.WriteOnApp;

  // 1. Opening Paragraph Alternatives on a single-variant paragraph disables Blind Settle until a distinct option is added,
  //    and adding one replaces the duplicate placeholder rather than keeping 2 copies.
  var soloDoc = win.WriteOnCore.createDocument({
    title: 'Solo Para',
    blocks: [
      win.WriteOnCore.createBlock('h1', ['Solo Para']),
      win.WriteOnCore.createBlock('p', ['First draft of the opening paragraph with ten distinct words.'])
    ]
  });
  App.getState().docs = [soloDoc];
  App.switchDraft(soloDoc.id);

  App.openBlockAltPopover(soloDoc.blocks[1].id);
  assert.equal(doc.getElementById('altBlindSettleBtn').disabled, true, 'Blind A/B disabled when all takes are identical');
  assert.equal(App.startBlindSettle(), false, 'startBlindSettle refuses identical variants');
  assert.ok(doc.getElementById('blindSettleModal').classList.contains('wo-hidden'));

  doc.getElementById('altNewInput').value = 'Second distinct opening paragraph ready to compare fairly.';
  doc.getElementById('altAddForm').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(soloDoc.blocks[1].variants.length, 2, 'Adding first variation replaces untouched placeholder slot');
  assert.equal(doc.getElementById('altBlindSettleBtn').disabled, false);

  assert.equal(App.startBlindSettle(), true);
  assert.notEqual(doc.getElementById('blindCardLeft').textContent, doc.getElementById('blindCardRight').textContent);
  doc.getElementById('closeBlindSettleBtn').click();

  // 2. Explicit duplicate variants in a block are deduplicated in Blind Settle
  soloDoc.blocks[1].variants = ['Repeated variant text.', 'Repeated variant text.', 'Fresh distinct take.'];
  soloDoc.blocks[1].activeVariant = 0;
  App.openBlockAltPopover(soloDoc.blocks[1].id);
  assert.equal(App.startBlindSettle(), true);
  assert.notEqual(doc.getElementById('blindCardLeft').textContent, doc.getElementById('blindCardRight').textContent);
  doc.getElementById('closeBlindSettleBtn').click();

  // 3. Whole-paragraph inline {opt1 || >opt2} nested in blk.variants[0] unpacks cleanly so popover matches on-screen text
  var nestedBlk = win.WriteOnCore.createBlock('p', [
    '{Old paragraph phrasing written first. || >This is another test of an alternative paragraph displayed on screen.}',
    'Third standalone paragraph variation.'
  ]);
  nestedBlk.activeVariant = 0;
  soloDoc.blocks[1] = nestedBlk;
  App.switchDraft(soloDoc.id);

  App.openBlockAltPopover(nestedBlk.id);
  var screenText = doc.querySelectorAll('.wo-block')[1].querySelector('.wo-editable').textContent.trim();
  var activeTextarea = doc.querySelector('#altOptionsList .wo-alt-option-row.is-active .wo-alt-option-textarea');
  assert.ok(activeTextarea, 'Paragraph Alternatives should render multiline textareas');
  assert.equal(win.getComputedStyle(activeTextarea).resize, 'none', 'Textarea resize gripper must be disabled');
  assert.equal(win.getComputedStyle(activeTextarea).overflow, 'hidden', 'Textarea native scrollbar must be hidden');
  assert.equal(activeTextarea.value, screenText, 'Active Paragraph Alternative must match exact text shown on screen');
  assert.equal(nestedBlk.variants.length, 3);
  assert.equal(nestedBlk.activeVariant, 1);

  // 4. Focusing an inactive textarea switches active variant in-place without destroying the focused element
  var allInputs = doc.querySelectorAll('#altOptionsList .wo-alt-option-textarea');
  allInputs[2].focus();
  allInputs[2].dispatchEvent(new win.Event('focus'));
  assert.equal(nestedBlk.activeVariant, 2);
  assert.equal(doc.activeElement, allInputs[2], 'Focusing another option must not destroy its DOM input');
  assert.equal(doc.querySelectorAll('.wo-block')[1].querySelector('.wo-editable').textContent.trim(), 'Third standalone paragraph variation.');

  // Clicking paragraph margin dot while popover is open syncs active highlight in popover
  doc.querySelectorAll('.wo-block')[1].querySelectorAll('.wo-para-rail-dot')[0].click();
  assert.equal(nestedBlk.activeVariant, 0);
  assert.equal(
    doc.querySelector('#altOptionsList .wo-alt-option-row.is-active .wo-alt-option-textarea').value,
    'Old paragraph phrasing written first.'
  );

  // 5. Full-paragraph selection + Add Alt promotes cleanly to Paragraph Alternatives without nesting {... || ...}
  var ed1 = doc.querySelectorAll('.wo-block')[1].querySelector('.wo-editable');
  var sel = win.getSelection();
  var fullRange = doc.createRange();
  fullRange.selectNodeContents(ed1);
  sel.removeAllRanges();
  sel.addRange(fullRange);
  doc.dispatchEvent(new win.Event('selectionchange'));
  doc.getElementById('selAltBtn').click();
  assert.ok(!doc.getElementById('altPopover').classList.contains('wo-hidden'));
  assert.ok(doc.getElementById('altTabParagraph').classList.contains('is-active'));
  assert.equal(doc.querySelectorAll('#altOptionsList .wo-alt-option-textarea').length, 3);

  await new Promise(function (res) { setTimeout(res, 180); });
  dom.window.close();
});

test('Suggest ?? on Clutter uses surrounding non-ghost context and rejects replica options in UI', async function () {
  var dom = createDom();
  var win = dom.window;
  var doc = win.document;
  var App = win.WriteOnApp;
  var Core = win.WriteOnCore;
  var OfflineTakes = win.WriteOnOfflineTakes;

  var welcomeDoc = App.getDoc();
  var headingIdx = welcomeDoc.blocks.findIndex(function (b) {
    return (b.variants[b.activeVariant] || '').indexOf('Places to Think Without Clutter') !== -1;
  });
  assert.ok(headingIdx >= 0, 'Welcome doc should contain "Places to Think Without Clutter" heading');

  var headingBlk = welcomeDoc.blocks[headingIdx];
  headingBlk.variants[headingBlk.activeVariant] = 'Places to Think Without {Clutter || >Clutter}';
  App.switchDraft(welcomeDoc.id);

  var altSpan = doc.querySelectorAll('.wo-block')[headingIdx].querySelector('.wo-alt');
  assert.ok(altSpan);
  altSpan.click();

  // Verify privacy-safe surrounding context builder from UI document includes neighboring prose but no ghosts/overflow
  var hTokens = Core.parseInlineTokens(headingBlk.variants[headingBlk.activeVariant]);
  var hAltIdx = hTokens.findIndex(function (t) { return t.kind === 'alt'; });
  var uiCtx = OfflineTakes.buildAlternativeContext(welcomeDoc, {
    blockId: headingBlk.id,
    mode: 'inline',
    targetText: 'Clutter',
    tokens: hTokens,
    tokenIndex: hAltIdx
  });
  assert.ok(uiCtx.includes('Places to Think Without <<Clutter>>'));
  assert.ok(uiCtx.includes('Write_On separates the page into calm places.'));
  assert.ok(!uiCtx.includes('fade doubtful lines'), 'Ghosted inline span must be stripped from context');

  // Direct UI gate rejects duplicate, case-variant, and (alt)/Take: replicas before adding rows
  var beforeCount = doc.querySelectorAll('#altOptionsList .wo-alt-option-row').length;
  var rejected = App.appendAltOptions(['clutter', 'Clutter!', 'Clutter (alt)', 'Take: Clutter'], true, true);
  assert.equal(Array.isArray(rejected), true);
  assert.equal(rejected.length, 0);
  assert.equal(doc.querySelectorAll('#altOptionsList .wo-alt-option-row').length, beforeCount);

  // Trigger ?? offline suggestion on Clutter -> yields distinct non-replica alternatives without (alt) or Take:
  var added = await App.triggerSuggestForCurrentAlt('');
  assert.ok(added.length >= 2, 'Expected distinct synonyms for Clutter');

  // Verify live AI suggestion path in UI sends surrounding context + existing options and filters replicas
  var state = App.getState();
  state.settings.provider = 'openai';
  state.settings.apiKey = 'sk-ui-replica-test';
  state.settings.model = 'gpt-4o-mini';
  var capturedFetchBody = '';
  win.fetch = async function (url, opts) {
    capturedFetchBody = opts && opts.body ? opts.body : '';
    return {
      ok: true,
      status: 200,
      text: async function () {
        return JSON.stringify({
          choices: [{
            message: {
              content: JSON.stringify(['Clutter', 'noise', 'Clutter (alt)', 'Take: Clutter', 'Friction', 'Static'])
            }
          }]
        });
      }
    };
  };
  var aiAdded = await App.triggerSuggestForCurrentAlt('tighter');
  assert.ok(capturedFetchBody.includes('Write_On separates the page into calm places.'), 'Live UI AI query must send surrounding prose context');
  assert.ok(!capturedFetchBody.includes('fade doubtful lines'), 'Live UI AI query must exclude ghosted text');
  assert.deepEqual(Array.from(aiAdded), ['Friction', 'Static']);

  var rowInputs = doc.querySelectorAll('#altOptionsList .wo-alt-option-input');
  var values = Array.prototype.map.call(rowInputs, function (inp) { return inp.value; });
  var seenKeys = {};
  values.forEach(function (val) {
    assert.ok(!/\(alt\)/i.test(val) && !/^take:/i.test(val), 'Unexpected replica template in UI: ' + val);
    var k = OfflineTakes.normalizeAltComparisonKey(val);
    assert.ok(!seenKeys[k], 'Duplicate normalized option shown in UI: ' + val);
    seenKeys[k] = true;
  });

  await new Promise(function (res) { setTimeout(res, 180); });
  dom.window.close();
});

test('Bug 1 regression: clicking Lab Lens and Style Guide highlights keeps highlights visible', async function () {
  var dom = createDom();
  var win = dom.window;
  var doc = win.document;
  var App = win.WriteOnApp;

  App.toggleLabLens('filler', true);
  App.toggleStyleGuide('orwell', true);
  App.toggleStyleGuide('strunk', true);

  var lensMarks = doc.querySelectorAll('.wo-lens-mark');
  var styleMarks = doc.querySelectorAll('.wo-style-mark');
  assert.ok(lensMarks.length >= 1, 'Expected inline .wo-lens-mark highlight');
  assert.ok(styleMarks.length >= 1, 'Expected inline .wo-style-mark highlight');

  var targetMark = styleMarks[0];
  var targetEditable = targetMark.closest('.wo-editable');
  assert.ok(targetEditable);

  targetEditable.dispatchEvent(new win.FocusEvent('focus', { bubbles: true }));
  targetMark.click();

  assert.ok(
    targetEditable.querySelectorAll('.wo-lens-mark').length >= 1,
    'Lab/Style highlights must remain visible after clicking and focusing the highlighted block'
  );
  assert.ok(
    doc.querySelectorAll('.wo-style-mark').length >= 1,
    'Style highlights must not disappear on click'
  );

  await new Promise(function (res) { setTimeout(res, 150); });
  dom.window.close();
});

test('Bug 2 regression: dragging or Shift-selecting multiple bullet points supports copy, Overflow sweep, type change, and delete', async function () {
  var dom = createDom();
  var win = dom.window;
  var doc = win.document;
  var App = win.WriteOnApp;
  var Core = win.WriteOnCore;

  App.createNewDraft();
  var curDoc = App.getDoc();
  curDoc.blocks = [
    Core.createBlock('h1', ['List Test']),
    Core.createBlock('ul', ['Alpha item']),
    Core.createBlock('ul', ['Beta item']),
    Core.createBlock('ul', ['Gamma item']),
    Core.createBlock('p', ['Closing note'])
  ];
  App.switchDraft(curDoc.id);

  var blocks = doc.querySelectorAll('.wo-block');
  assert.equal(blocks.length, 5);

  var ed1 = blocks[1].querySelector('.wo-editable');
  var ed2 = blocks[2].querySelector('.wo-editable');
  var ed3 = blocks[3].querySelector('.wo-editable');

  ed1.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, button: 0 }));
  ed2.dispatchEvent(new win.MouseEvent('mousemove', { bubbles: true }));
  ed3.dispatchEvent(new win.MouseEvent('mousemove', { bubbles: true }));
  doc.dispatchEvent(new win.MouseEvent('mouseup', { bubbles: true }));

  assert.ok(!blocks[0].classList.contains('is-multi-selected'));
  assert.ok(blocks[1].classList.contains('is-multi-selected'));
  assert.ok(blocks[2].classList.contains('is-multi-selected'));
  assert.ok(blocks[3].classList.contains('is-multi-selected'));
  assert.ok(!blocks[4].classList.contains('is-multi-selected'));

  assert.equal(
    App.getMultiSelectedText(true),
    '- Alpha item\n- Beta item\n- Gamma item'
  );
  assert.ok(!doc.getElementById('selectionToolbar').classList.contains('wo-hidden'));

  // Sweep all 3 bullets to Overflow via floating toolbar, then Undo and delete all 3
  doc.getElementById('selOverflowBtn').click();
  assert.equal(App.getDoc().blocks.length, 2);
  assert.ok(App.getDoc().overflow[0].text.includes('- Beta item'));
  assert.ok(App.getDoc().overflow[0].text.includes('- Gamma item'));

  assert.equal(App.performUndo(), true);
  assert.equal(App.getDoc().blocks.length, 5);

  App.setMultiBlockSelection(App.getDoc().blocks[1].id, App.getDoc().blocks[3].id);
  App.deleteMultiSelectedBlocks();
  assert.equal(App.getDoc().blocks.length, 2);

  await new Promise(function (res) { setTimeout(res, 150); });
  dom.window.close();
});

test('Continuous Todays Ink bracket, inline KaTeX math, inline images, Smart Typography & Publish Studio modal', async function () {
  var dom = createDom();
  var win = dom.window;
  var doc = win.document;
  var App = win.WriteOnApp;
  var Core = win.WriteOnCore;

  App.createNewDraft();
  var curDoc = App.getDoc();
  curDoc.title = 'Publishing Note';
  curDoc.blocks = [
    Core.createBlock('h1', ['Publishing Note']),
    Core.createBlock('p', ['First paragraph "straight" -- dash.']),
    Core.createBlock('p', ['Second formula $E = mc^2$ here.']),
    Core.createBlock('p', ['Third paragraph continues.'])
  ];
  App.switchDraft(curDoc.id);

  // 1. Continuous Today's Ink bar across contiguous blocks 1, 2, 3. A draft created today is all
  // today's ink (slice U3), so this one is made older, with no snapshot before today: the blocks
  // touched in this session stand in.
  delete curDoc.createdAt;
  var st = App.getState();
  st.sessionTouchedBlocks[curDoc.blocks[1].id] = true;
  st.sessionTouchedBlocks[curDoc.blocks[2].id] = true;
  st.sessionTouchedBlocks[curDoc.blocks[3].id] = true;
  App.toggleTodaysInk(true);
  var domBlocks = doc.querySelectorAll('.wo-block');
  assert.ok(domBlocks[1].classList.contains('is-ink-start') && !domBlocks[1].classList.contains('is-ink-end'));
  assert.ok(domBlocks[2].classList.contains('is-ink-mid'));
  assert.ok(domBlocks[3].classList.contains('is-ink-end') && !domBlocks[3].classList.contains('is-ink-start'));

  // 2. Smart Typography command formats quotes & dashes across draft
  App.formatDocumentTypography();
  assert.ok(App.getDoc().blocks[1].variants[0].includes('\u201cstraight\u201d \u2013 dash'));

  // 3. Inline KaTeX math renders MathML and updates via Math Popover
  var mathSpan = doc.querySelector('.wo-math');
  assert.ok(mathSpan && mathSpan.innerHTML.includes('<math'));
  mathSpan.click();
  assert.ok(!doc.getElementById('mathPopover').classList.contains('wo-hidden'));
  doc.getElementById('mathInput').value = '\\alpha + \\beta';
  doc.getElementById('mathDisplayCheck').checked = true;
  doc.getElementById('mathApplyBtn').click();
  assert.ok(App.getDoc().blocks[2].variants[0].includes('$$\\alpha + \\beta$$'));

  // 4. Inline image renders & stays concise in Source Mode without base64 bloat
  var TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  var ins = App.insertImageDataUri(TINY_PNG, 'demo.png', 'Demo figure', curDoc.blocks[3].id);
  assert.ok(ins && ins.ref.startsWith('wo-img://'));
  var imgSpan = doc.querySelector('.wo-inline-image');
  assert.ok(imgSpan && imgSpan.querySelector('img'));

  App.toggleSourceMode();
  assert.ok(!doc.getElementById('sourceTextarea').value.includes('data:image/png;base64'));
  App.toggleSourceMode();
  assert.ok(App.getDoc().meta.images[ins.id].dataUri === TINY_PNG);

  // 5. Publish Studio Modal: Ghost defaults to draft + LinkedIn Mention Chips
  App.openPublishModal('ghost');
  assert.ok(!doc.getElementById('publishModal').classList.contains('wo-hidden'));
  assert.equal(doc.getElementById('ghostStatusSelect').value, 'draft');

  doc.getElementById('pubTabLinkedin').click();
  doc.getElementById('liContactNameInput').value = 'Alice';
  doc.getElementById('liContactUrnInput').value = 'urn:li:person:alice_1';
  doc.getElementById('liAddContactBtn').click();
  assert.ok(doc.getElementById('liCommentaryTextarea').value.includes('@[Alice](urn:li:person:alice_1)'));

  var fakeGhostRes = await App.publishCurrentDraftToGhost(
    { siteUrl: 'https://gwilym.blog', adminApiKey: 'kid:0011223344556677', title: 'Publishing Note', status: 'draft' },
    async function (url) {
      if (url.includes('/images/upload/')) {
        return { ok: true, status: 200, text: JSON.stringify({ images: [{ url: 'https://gwilym.blog/content/images/demo.png' }] }) };
      }
      return { ok: true, status: 201, text: JSON.stringify({ posts: [{ id: 'g1', updated_at: '2026-12-11T00:00:00Z', status: 'draft', url: 'https://gwilym.blog/p/g1/' }] }) };
    }
  );
  assert.equal(fakeGhostRes.status, 'draft');
  assert.equal(App.getDoc().meta.ghostPost.id, 'g1');
  assert.equal(doc.getElementById('ghostCorsDetails').classList.contains('wo-hidden'), true);

  await new Promise(function (res) { setTimeout(res, 150); });
  dom.window.close();

  // Opened from file://, the CORS help (Caddy/Nginx + Start_Write_On_Browser.bat notes) waits behind a link (DR5b)
  var fileDom = createDom(null, 'file:///C:/Users/user/Downloads/write_on.html');
  fileDom.window.WriteOnApp.openPublishModal('ghost');
  var fileDetails = fileDom.window.document.getElementById('ghostCorsDetails');
  var snippetText = fileDom.window.document.getElementById('ghostCorsSnippetCode').textContent;
  assert.equal(fileDetails.classList.contains('wo-hidden'), false);
  assert.equal(fileDetails.open, false);
  assert.ok(snippetText.includes('header Origin null') && snippetText.includes('map $http_origin'));
  await new Promise(function (res) { setTimeout(res, 100); });
  fileDom.window.close();
});
