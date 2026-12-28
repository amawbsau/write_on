'use strict';

// Every export gives code as it was typed and keeps line breaks; only the gap beside something it
// leaves out is tidied (stream #188, export-words).
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Critic = require('../src/critic-markup.js');
var Docx = require('../src/docx.js');
var Latex = require('../src/latex.js');
var Notes = require('../src/notes.js');
var Publish = require('../src/publishing.js');
var PageShell = require('../server/lib/page-shell.js');

var CODE = 'f( a,  b )  ;';
var RUN = 'Run `' + CODE + '`{~~ or not~~},\\\nthen ![p](https://a.test/p.png) stop^[why] {~~now~~}.';

function draft() { return Core.parseWorkingMarkdown(RUN + '\n\n| `' + CODE + '` | b |\n| --- | --- |\n| c | d |\n'); }

var EXPORTS = {
  Markdown: [Core.serializeCleanMarkdown, 'Run `' + CODE + '`,\\\nthen ![p](https://a.test/p.png) stop^[why].', '| `' + CODE + '` |'],
  CriticMarkup: [function (doc) { return Critic.markdown(doc, Core).replace(/\{>>wo:[^<]*<<\}/g, ''); }, 'Run `' + CODE + '`{-- or not--},\\\nthen ', '| `' + CODE + '` |'],
  LinkedIn: [function (doc) { return Publish.formatDraftForLinkedin(doc).text; }, 'Run ' + CODE + ',\nthen stop.', CODE + ' | b'],
  Ghost: [function (doc) { return Publish.buildGhostPostHtml(doc, {}); }, 'Run <code>' + CODE + '</code>,<br />then <img', '<code>' + CODE + '</code></th>'],
  HTML: [function (doc) { return Notes.html(doc, Core, Publish.renderHtmlRuns); }, 'Run <code>' + CODE + '</code>,<br />', ':not(pre)>code{white-space:pre-wrap}'],
  Word: [function (doc) { return Buffer.from(Docx.exportDocxBytes(doc)).toString('utf8'); }, '<w:t xml:space="preserve">' + CODE + '</w:t>', '<w:br/>'],
  LaTeX: [function (doc) { return Latex.exportLatex(doc); }, '\\texttt{f( a,\\ \\ b )\\ \\ ;},\\\\\nthen']
};

Object.keys(EXPORTS).forEach(function (name) {
  test('code and line breaks come out as typed, and only gaps are closed: ' + name, function () {
    var out = EXPORTS[name][0](draft());
    EXPORTS[name].slice(1).forEach(function (part) { assert.ok(out.indexOf(part) !== -1, part + '\nnot in\n' + out); });
  });
});

test('a published page shows code’s spaces', function () {
  assert.match(PageShell.styleFor(), /:not\(pre\)>code\{white-space:pre-wrap\}/);
});
