'use strict';

// Stream #259 slice K4, in jsdom. fq-33 (from P5 #283 and F2 #287): a take's count ("2/2") is
// drawn beside the take and is no part of the page's text, so a heading with a take is not named
// "The quay2/2 by the sea" to a screen reader. The accessible names are tests/december-k4.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var QUAY = '# The {quay || >harbour} by the sea\n\nThe {old || >new || grey} boat came in at dusk.\n\nNets were drying on the wall.\n';

function open(markdown) {
  var ctx = appDom.open({ width: 1400 });
  var draft = ctx.Core.parseWorkingMarkdown(markdown || QUAY, { title: 'The quay' });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  ctx.id = draft.id;
  return ctx;
}
function draft(ctx) { return ctx.App.getState().docs.filter(function (d) { return d.id === ctx.id; })[0]; }
function raw(ctx, i) { var b = draft(ctx).blocks[i]; return b.variants[b.activeVariant]; }
function editable(ctx, i) { return ctx.doc.querySelectorAll('#editorContainer .wo-editable')[i]; }
/** The text a screen reader takes a text box's value from, less the joiner that holds the dots to the word. */
function text(node) { return node.textContent.replace(/\u2060/g, ''); }

test('a take\'s count is drawn from an attribute: it is not in the text of the heading or the paragraph (fq-33)', function () {
  var ctx = open();
  assert.equal(text(editable(ctx, 0)), 'The harbour by the sea');
  assert.equal(text(editable(ctx, 1)), 'The new boat came in at dusk.');
  var badges = ctx.doc.querySelectorAll('#editorContainer .wo-alt-badge');
  assert.deepEqual(Array.from(badges, function (b) { return [b.textContent, b.getAttribute('data-count'), b.getAttribute('aria-hidden')]; }),
    [['', '2/2', 'true'], ['', '2/3', 'true']]);
  // The stylesheet draws it, with empty words for a screen reader where the browser takes them.
  var css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'styles', 'alternatives.css'), 'utf8');
  assert.match(css, /\.wo-alt-badge::after\s*\{[^}]*content:\s*attr\(data-count\);[^}]*content:\s*attr\(data-count\)\s*\/\s*"";/);
  // Settings' sample of each marker shows a count the same way.
  ctx.App.openSettings && ctx.App.openSettings();
  Array.prototype.forEach.call(ctx.doc.querySelectorAll('.wo-marker-sample .wo-alt-badge'), function (b) {
    assert.deepEqual([b.textContent, b.getAttribute('data-count')], ['', '1/2']);
  });
  return appDom.closeApp(ctx.dom);
});

test('typing in a heading with a take keeps the take and stores no count; the next take\'s count follows (fq-33)', function () {
  var ctx = open();
  var box = editable(ctx, 0);
  box.focus();
  box.appendChild(ctx.doc.createTextNode(' wall'));
  box.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: ' wall' }));
  assert.equal(raw(ctx, 0), 'The {quay || >harbour} by the sea wall');
  ctx.doc.querySelectorAll('#editorContainer .wo-alt')[1].click();
  ctx.App.cycleInlineAlt ? ctx.App.cycleInlineAlt(1) : null;
  var second = ctx.doc.querySelectorAll('#editorContainer .wo-block')[1].querySelector('.wo-alt-badge');
  assert.match(second.getAttribute('data-count'), /^[123]\/3$/);
  assert.equal(second.textContent, '');
  assert.doesNotMatch(ctx.Core.serializeWorkingMarkdown(draft(ctx)), /\d\/\d/);
  return appDom.closeApp(ctx.dom);
});
