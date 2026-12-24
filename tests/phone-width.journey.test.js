'use strict';

// Stream #189, slice 3 (css-tokens): a phone is 640 px wide or less, in the stylesheets as in
// app.js (PHONE_BAR_QUERY). Five blocks said 600 px, so between 601 and 640 px the phone bar
// showed without their phone rules: the focus chips' and Settings' touch sizes, Settings' tabs
// in a row, the find bar's narrow field, the quote's narrow indent and the narrow cadence rail.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

async function openAt(width) {
  var context = await app.browser.newContext({ viewport: { width: width, height: 800 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  return { context: context, page: page, errors: errors };
}

/** Each phone rule that was at 600 px: whether it applies, and whether the phone bar shows. */
async function phoneRules(page) {
  return page.evaluate(function () {
    function made(html) {
      var holder = document.createElement('div');
      holder.innerHTML = html;
      document.body.appendChild(holder);
      return holder.firstElementChild;
    }
    function style(node) { return getComputedStyle(node); }
    var quote = made('<div class="wo-block" data-type="quote"><div class="wo-editable">Q</div></div>').firstElementChild;
    var rail = made('<div class="wo-cadence-rail"><div class="wo-cadence-bar"></div></div>');
    var quoteStyle = style(quote);
    var bar = document.querySelector('.wo-mobile-bar');
    return {
      phoneBar: bar.getClientRects().length > 0 && style(bar).display !== 'none',
      focusChip: style(document.querySelector('.wo-min-chip')).minHeight === '44px',
      settingsChoice: style(document.querySelector('.wo-choice')).minHeight === '44px',
      settingsTab: style(document.querySelector('.wo-settings-tab')).minHeight === '48px', // a row of the phone's list of sections (ED-12)
      settingsInColumn: style(document.querySelector('.wo-settings-layout')).flexDirection === 'column',
      findField: style(document.querySelector('.wo-find-input')).flexBasis === '90px',
      quoteIndent: parseFloat(quoteStyle.paddingLeft) === parseFloat(quoteStyle.fontSize) * 0.75,
      cadenceRail: style(rail).width === '44px',
      cadenceBar: style(rail.firstElementChild).maxWidth === '24px'
    };
  });
}

var PHONE = {
  phoneBar: true, focusChip: true, settingsChoice: true, settingsTab: true, settingsInColumn: true,
  findField: true, quoteIndent: true, cadenceRail: true, cadenceBar: true
};

test('at 620 px the phone bar shows and every phone rule applies with it', async function () {
  var opened = await openAt(620);
  try {
    assert.deepEqual(await phoneRules(opened.page), PHONE);
    assert.deepEqual(opened.errors, []);
  } finally {
    await opened.context.close();
  }
});

test('at 660 px neither the phone bar nor any phone rule applies', async function () {
  var opened = await openAt(660);
  try {
    var none = {};
    Object.keys(PHONE).forEach(function (key) { none[key] = false; });
    assert.deepEqual(await phoneRules(opened.page), none);
    assert.deepEqual(opened.errors, []);
  } finally {
    await opened.context.close();
  }
});
