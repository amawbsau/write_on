'use strict';

// What can be told of a PDF Chromium made, without a PDF reader: how many pages it has, and how
// many pieces of text each page draws (the text-showing operators in its content stream). Two
// printings of one page that differ by a line of text differ by that count, which is how the
// print journeys see the page number, drawn in the margin where no element is.

var zlib = require('node:zlib');

/** How many pages a PDF has. */
function pageCount(pdf) {
  return (pdf.toString('latin1').match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
}

/** The PDF's streams, inflated; one that is not deflated text is left out. */
function streams(pdf) {
  var text = pdf.toString('latin1');
  var out = [];
  var re = /stream\r?\n/g;
  var m;
  while ((m = re.exec(text))) {
    try {
      out.push(zlib.inflateSync(pdf.subarray(m.index + m[0].length, text.indexOf('endstream', m.index))).toString('latin1'));
    } catch (_) { /* an image or a font */ }
  }
  return out;
}

/** For each page, in order, the pieces of text it draws, as the PDF writes them (the font's glyphs, not letters). */
function drawnPerPage(pdf) {
  return streams(pdf)
    .filter(function (stream) { return /\bBT\b/.test(stream) && !/begincmap/.test(stream); })
    .map(function (stream) { return stream.match(/(?:<[^>]*>|\([^)]*\)|\[[^\]]*\])\s*(?:Tj|TJ)\b/g) || []; });
}

/** For each page, in order, how many pieces of text it draws. */
function textsPerPage(pdf) {
  return drawnPerPage(pdf).map(function (texts) { return texts.length; });
}

module.exports = { pageCount: pageCount, drawnPerPage: drawnPerPage, textsPerPage: textsPerPage };
