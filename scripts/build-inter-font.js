'use strict';

// Inter for the cream theme (stream #309, ADR 0073): subsets the upstream variable font and writes it
// into src/fonts.css as one embedded @font-face, between the two marker comments below.
//
//   node scripts/build-inter-font.js <path to Inter's variable TrueType>
//
// The source is InterVariable.ttf from Inter 4.001 (https://github.com/rsms/inter, SIL OFL 1.1; 876,576
// bytes, sha256 below). It is not committed: only the subset is, inside src/fonts.css. Needs Python's
// fontTools and brotli on the path (`pip install fonttools brotli`); nothing is fetched.
//
// What is kept: the weights from 400 to 800 as one variable face (the theme uses 400, 500, 600, 700 and
// 800), the optical-size axis (14 to 32: the headings take the display cut, as Tock's do), and the
// letters the other embedded faces cover: Latin, Latin-1 and the Welsh letters. Inter is upright only;
// an italic is the browser's slant of it.

var childProcess = require('child_process');
var crypto = require('crypto');
var fs = require('fs');
var os = require('os');
var path = require('path');

var FONTS_CSS = path.resolve(__dirname, '..', 'src', 'fonts.css');
var SOURCE_SHA256 = '29160a80ff49ddcab2c97711247e08b1fab27a484a329ce8b813d820dc559031';
var RANGE =
  'U+0000-00FF, U+0131, U+0152-0153, U+0174-0177, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, ' +
  'U+1E80-1E85, U+1E9E, U+1EF2-1EF3, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
var FEATURES = 'kern,liga,calt,ccmp,locl,mark,mkmk,tnum,case';
var START = '/* Inter (the cream theme\'s face) — Copyright 2020 The Inter Project Authors';
var END = '/* End of Inter. */';

function run(command, args) {
  // A fixed date, so the same source gives the same bytes.
  var env = Object.assign({}, process.env, { SOURCE_DATE_EPOCH: '0' });
  childProcess.execFileSync(command, args, { stdio: ['ignore', 'inherit', 'inherit'], env: env });
}

/** The subset, as woff2 bytes. */
function subset(source) {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wo-inter-'));
  var weights = path.join(dir, 'weights.ttf');
  var out = path.join(dir, 'inter.woff2');
  try {
    run('fonttools', ['varLib.instancer', '-q', source, 'wght=400:800', '-o', weights]);
    run('pyftsubset', [weights, '--unicodes=' + RANGE.replace(/\s/g, ''), '--layout-features=' + FEATURES,
      '--flavor=woff2', '--output-file=' + out]);
    return fs.readFileSync(out);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function block(woff2) {
  return [
    START,
    ' * (https://github.com/rsms/inter). Licensed under the SIL Open Font License, Version 1.1 (OFL-1.1).',
    ' * One variable face, weights 400 to 800 and optical sizes 14 to 32, Latin and Welsh letters only,',
    ' * subset from Inter 4.001 by scripts/build-inter-font.js and bundled inline for offline standalone use.',
    ' */',
    '@font-face {',
    '  font-family: \'Inter\';',
    '  font-style: normal;',
    '  font-weight: 400 800;',
    '  font-display: swap;',
    '  src: url(data:font/woff2;base64,' + woff2.toString('base64') + ') format(\'woff2\');',
    '  unicode-range: ' + RANGE + ';',
    '}',
    END
  ].join('\n');
}

/** fonts.css with the Inter block replaced, or added at the end. */
function withBlock(css, text) {
  var from = css.indexOf(START);
  if (from === -1) return css.replace(/\n*$/, '\n\n') + text + '\n';
  var to = css.indexOf(END, from) + END.length;
  return css.slice(0, from) + text + css.slice(to);
}

function main() {
  var source = process.argv[2];
  if (!source) throw new Error('Usage: node scripts/build-inter-font.js <Inter variable .ttf>');
  var sha = crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex');
  if (sha !== SOURCE_SHA256) throw new Error('Not the Inter this was built from: sha256 ' + sha);
  var woff2 = subset(source);
  fs.writeFileSync(FONTS_CSS, withBlock(fs.readFileSync(FONTS_CSS, 'utf8'), block(woff2)), 'utf8');
  console.log('Inter: ' + woff2.length + ' bytes of woff2, ' + Math.ceil(woff2.length / 3) * 4 + ' as base64, in src/fonts.css');
}

if (require.main === module) main();

module.exports = { withBlock: withBlock, block: block, START: START, END: END, RANGE: RANGE };
