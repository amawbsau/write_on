'use strict';

// Side panels close each other at 960 px or less (stream #189, css-tokens part 2): opening the Lab
// with Overflow open closes Overflow in a narrow window and leaves it open in a wide one. The
// outline joins them. The window's width is what the page's media query answers.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function openAt(width) {
  return appDom.open({
    beforeParse: function (win) {
      win.matchMedia = function (query) {
        var max = /max-width:\s*(\d+)px/.exec(query);
        return {
          matches: Boolean(max) && width <= Number(max[1]),
          media: query,
          addEventListener: function () {},
          addListener: function () {}
        };
      };
    }
  });
}

function click(ctx, id) { ctx.doc.getElementById(id).click(); }

test('at 900 px opening the Lab closes Overflow, and opening Overflow closes the Lab', async function () {
  var ctx = openAt(900);
  click(ctx, 'overflowToggleBtn');
  assert.ok(appDom.shown(ctx, 'overflowDrawer'));
  click(ctx, 'labToggleBtn');
  assert.ok(appDom.shown(ctx, 'labDrawer'));
  assert.ok(!appDom.shown(ctx, 'overflowDrawer'), 'Overflow closed');
  assert.equal(ctx.doc.getElementById('overflowToggleBtn').getAttribute('aria-pressed'), 'false');
  click(ctx, 'overflowToggleBtn');
  assert.ok(appDom.shown(ctx, 'overflowDrawer'));
  assert.ok(!appDom.shown(ctx, 'labDrawer'), 'the Lab closed');
  assert.equal(ctx.doc.getElementById('labToggleBtn').getAttribute('aria-pressed'), 'false');
  await appDom.closeApp(ctx.dom);
});

test('at 900 px opening the outline closes the Lab and Overflow', async function () {
  var ctx = openAt(900);
  click(ctx, 'labToggleBtn');
  assert.ok(appDom.shown(ctx, 'labDrawer'));
  click(ctx, 'outlinePanelBtn');
  assert.ok(appDom.shown(ctx, 'outlineDrawer'));
  assert.ok(!appDom.shown(ctx, 'labDrawer'), 'the Lab closed');
  click(ctx, 'overflowToggleBtn');
  assert.ok(appDom.shown(ctx, 'overflowDrawer'));
  assert.ok(!appDom.shown(ctx, 'outlineDrawer'), 'the outline closed');
  await appDom.closeApp(ctx.dom);
});

test('at 1100 px opening the Lab leaves Overflow open', async function () {
  var ctx = openAt(1100);
  click(ctx, 'overflowToggleBtn');
  click(ctx, 'labToggleBtn');
  assert.ok(appDom.shown(ctx, 'labDrawer'));
  assert.ok(appDom.shown(ctx, 'overflowDrawer'), 'Overflow stays open beside the Lab');
  await appDom.closeApp(ctx.dom);
});
