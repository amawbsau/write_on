'use strict';

// The tour of the controls as drawn (slices T1 and T3 of issue #21's tutorial): where its card and
// ring are and how readable its words are. Shared by the tour's journeys in Chromium
// (tests/tour.journey.test.js, the iPad's and the hosted app's) and in Electron.

/** The open step as drawn: where the card and ring are, and how readable its words and buttons are. */
function lookAtStep(page) {
  // Colours are measured once they have settled: a theme change fades the buttons (0.12 s), and a
  // look mid-fade reads ink and fill as the same colour.
  return page.evaluate(function () {
    var settling = document.getAnimations().filter(function (a) { return !a.effect || a.effect.getComputedTiming().endTime !== Infinity; });
    return Promise.all(settling.map(function (a) { return a.finished.catch(function () {}); }));
  }).then(function () { return lookNow(page); });
}

function lookNow(page) {
  return page.evaluate(function () {
    function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
    function lum(c) {
      return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
        .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
    }
    function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
    function background(node) {
      for (var n = node; n; n = n.parentElement) {
        var bg = getComputedStyle(n).backgroundColor;
        if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
      }
      return 'rgb(255, 255, 255)';
    }
    function box(node) {
      var r = node.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, height: r.height };
    }
    var card = document.getElementById('tourCard');
    var ring = document.getElementById('tourRing');
    var buttons = Array.prototype.filter.call(card.querySelectorAll('button'), function (b) { return !b.classList.contains('wo-hidden'); });
    var texts = [document.getElementById('tourTitle'), document.getElementById('tourText'), document.getElementById('tourCount')].concat(buttons);
    return {
      title: document.getElementById('tourTitle').textContent,
      words: card.textContent,
      count: document.getElementById('tourCount').textContent,
      control: card.getAttribute('data-control'),
      card: box(card),
      ring: ring.classList.contains('wo-hidden') ? null : box(ring),
      viewport: { width: window.innerWidth, height: window.innerHeight },
      focused: document.activeElement && document.activeElement.id,
      buttonHeights: buttons.map(function (b) { return b.getBoundingClientRect().height; }),
      contrasts: texts.map(function (n) { return { id: n.id, ratio: contrast(getComputedStyle(n).color, background(n)) }; }),
      last: document.getElementById('tourNextBtn').textContent === 'Done'
    };
  });
}

function overlaps(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

/**
 * A first launch offers the tour in the line at the foot of the window and never starts it (FW-01,
 * ADR 0067): wait for the line, see that nothing opened by itself, take the tour from it (a tap by
 * touch), and wait for its first card. Answers how readable the line's words were, lowest first.
 */
async function takeTour(page, touch) {
  await page.waitForSelector('#startOffer:not(.wo-hidden)');
  if (await page.isVisible('#tourCard')) throw new Error('the tour opened by itself');
  var ratios = await page.evaluate(function () {
    function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
    function lum(c) {
      return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
        .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
    }
    var line = document.getElementById('startOffer');
    var paper = getComputedStyle(line).backgroundColor;
    return ['startOfferLead', 'startOfferTourBtn', 'startOfferSampleBtn', 'startOfferCloseBtn'].map(function (id) {
      var x = lum(getComputedStyle(document.getElementById(id)).color), y = lum(paper);
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    }).sort(function (a, b) { return a - b; });
  });
  if (touch) await page.tap('#startOfferTourBtn');
  else await page.click('#startOfferTourBtn');
  await page.waitForSelector('#tourCard:not(.wo-hidden)');
  return ratios;
}

module.exports = { lookAtStep: lookAtStep, overlaps: overlaps, takeTour: takeTour };
