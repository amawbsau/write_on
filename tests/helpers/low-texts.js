'use strict';

// The contrast measure the Chromium journeys share (design review 2, DR8): run in the page with
// page.evaluate(LOW_TEXTS, { root: selector, onlyIn: selector or null }).

/**
 * In the page: every visible text under `root` (an element with a text node of its own) below its
 * threshold, as "selector 'text' ratio". `onlyIn`, when given, limits it to that element's texts.
 */
var LOW_TEXTS = function (a) {
  var root = document.querySelector(a.root);
  if (!root) return ['missing ' + a.root];
  function rgba(c) {
    var srgb = /^color\(srgb/.test(c);
    var v = (c.replace(/^color\(srgb/, '').match(/[\d.]+/g) || []).map(Number);
    var k = srgb ? 255 : 1;
    if (!v.length) return [0, 0, 0, 0];
    return [v[0] * k, v[1] * k, v[2] * k, v.length > 3 ? v[3] : 1];
  }
  function over(top, under) { return top.slice(0, 3).map(function (v, i) { return v * top[3] + under[i] * (1 - top[3]); }).concat([1]); }
  function lum(c) {
    return c.slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
      .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
  }
  function background(node) {
    var layers = [];
    for (var n = node; n; n = n.parentElement) {
      var c = rgba(getComputedStyle(n).backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] >= 1) break;
    }
    return layers.reverse().reduce(function (under, layer) { return over(layer, under); }, rgba(getComputedStyle(document.body).backgroundColor));
  }
  function opacity(node) {
    var o = 1;
    for (var n = node; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
    return o;
  }
  function shown(node) {
    var cs = getComputedStyle(node);
    return node.getClientRects().length > 0 && cs.visibility !== 'hidden' && !node.closest('.wo-hidden, [hidden], [aria-hidden="true"]');
  }
  function ownText(node) {
    return Array.prototype.filter.call(node.childNodes, function (c) { return c.nodeType === 3 && c.textContent.trim(); })
      .map(function (c) { return c.textContent.trim(); }).join(' ');
  }
  var low = [];
  var scope = a.onlyIn ? document.querySelector(a.onlyIn) : root;
  [scope].concat(Array.prototype.slice.call(scope.querySelectorAll('*'))).forEach(function (node) {
    var text = ownText(node);
    if (!text || !shown(node) || node.closest(':disabled')) return;
    var o = opacity(node);
    if (o < 0.05) return;
    var cs = getComputedStyle(node);
    var bg = background(node);
    var ink = rgba(cs.color);
    ink[3] *= o;
    var x = lum(over(ink, bg));
    var y = lum(bg);
    var ratio = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    var size = parseFloat(cs.fontSize);
    var large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5) - 0.005) {
      low.push((node.id ? '#' + node.id : node.tagName.toLowerCase() + '.' + String(node.className).split(' ')[0]) + ' "' + text.slice(0, 24) + '" ' + ratio.toFixed(2));
    }
  });
  return low;
};

module.exports = { LOW_TEXTS: LOW_TEXTS };
