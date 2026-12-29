'use strict';

// The page while its script is still on the way (stream #21, slice loading): the template says
// "Loading" and shows nothing else until the script's first lines say it has started; a script that
// stops before the page is drawn says so instead of leaving a half-made page.
var test = require('node:test');
var assert = require('node:assert/strict');
var Boot = require('../src/boot.js');

function page(attrs) {
  var held = Object.assign({}, attrs);
  var listeners = {};
  return {
    held: held,
    doc: {
      documentElement: {
        setAttribute: function (name, value) { held[name] = value; },
        hasAttribute: function (name) { return name in held; }
      }
    },
    win: { addEventListener: function (type, fn) { listeners[type] = fn; } },
    fire: function (type) { listeners[type]({ type: type }); }
  };
}

test('starting says so on the page, which takes the loading words away', function () {
  var p = page();
  Boot.start(p.doc, p.win);
  assert.equal(p.held[Boot.ATTRIBUTE], Boot.STARTED);
  assert.equal(Boot.ATTRIBUTE, 'data-boot');
});

test('an error before the page is drawn says the app did not start', function () {
  var p = page();
  Boot.start(p.doc, p.win);
  p.fire('error');
  assert.equal(p.held['data-boot'], Boot.FAILED);
});

test('an error once the page is drawn leaves it as it is', function () {
  var p = page();
  Boot.start(p.doc, p.win);
  p.held['data-booted'] = 'true';
  p.fire('error');
  assert.equal(p.held['data-boot'], Boot.STARTED);
});
