'use strict';

// Coverage in parts (docs/QUALITY.md, "Coverage in parts"): which files each part runs, and whether
// the parts brought together are the whole. CI runs the parts side by side as jobs; one more job
// merges what they recorded and judges the gates and floors.
var fs = require('node:fs');
var path = require('node:path');

var ROOT = path.resolve(__dirname, '..');
// A jsdom journey opens the whole page for nearly every test; a unit test's time hardly shows beside it.
var JOURNEY = /\.e2e\.test\.js$/;
var JOURNEY_WEIGHT = 10;

/** Roughly how long a test file takes, from its size, so that nobody keeps a list of times. */
function weightOf(file) {
  return fs.statSync(path.join(ROOT, file)).size * (JOURNEY.test(file) ? JOURNEY_WEIGHT : 1);
}

/** The files in `count` parts of about equal weight: the heaviest first, each to the lightest part so far. */
function split(files, count, weigh) {
  var parts = Array.from({ length: count }, function () { return { files: [], weight: 0 }; });
  files.map(function (file) { return { file: file, weight: (weigh || weightOf)(file) }; })
    .sort(function (a, b) { return b.weight - a.weight || (a.file < b.file ? -1 : 1); })
    .forEach(function (item) {
      var lightest = parts.reduce(function (a, b) { return b.weight < a.weight ? b : a; });
      lightest.files.push(item.file);
      lightest.weight += item.weight;
    });
  return parts.map(function (part) { return part.files.sort(); });
}

/** `2/3` as { part: 2, of: 3 }; anything else is refused. */
function parsePart(text) {
  var m = /^([1-9]\d*)\/([1-9]\d*)$/.exec(text || '');
  if (!m || Number(m[1]) > Number(m[2])) throw new Error('a part is written 1/3, 2/3 or 3/3, not ' + text);
  return { part: Number(m[1]), of: Number(m[2]) };
}

/**
 * Why what the parts recorded is not one whole run of `files` (empty when it is). `records` holds one
 * { files, reports } per part: the test files it ran, and how many coverage reports they left.
 */
function problems(records, files) {
  var ran = [].concat.apply([], records.map(function (r) { return r.files; }));
  var out = [];
  files.forEach(function (file) {
    var times = ran.filter(function (f) { return f === file; }).length;
    if (times !== 1) out.push(file + ' ran in ' + times + ' parts, not in one');
  });
  ran.forEach(function (file) {
    if (files.indexOf(file) === -1) out.push(file + ' ran, but is not a file coverage takes');
  });
  records.forEach(function (r) {
    // Every test file is a process of its own, and each process leaves at least one report.
    if (r.reports < r.files.length) out.push('a part ran ' + r.files.length + ' files and left ' + r.reports + ' coverage reports');
  });
  return out;
}

module.exports = { split: split, parsePart: parsePart, problems: problems, weightOf: weightOf };
