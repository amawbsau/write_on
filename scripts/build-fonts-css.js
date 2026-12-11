'use strict';

var fs = require('fs');
var path = require('path');

var BASE_URL = 'https://gwilym.blog/assets/fonts/';
var OUT_PATH = path.resolve(__dirname, '..', 'src', 'fonts.css');

var RANGE_MAIN =
  'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
var RANGE_EXTRA = 'U+0174-0177, U+1E80-1E85, U+1E9E, U+1EF2-1EF3';

var FACES = [
  { family: 'Alegreya Sans', style: 'normal', weight: 400, file: 'alegreya-sans-400-normal.woff2', range: RANGE_MAIN },
  { family: 'Alegreya Sans', style: 'normal', weight: 400, file: 'alegreya-sans-400-normal-extra.woff2', range: RANGE_EXTRA },
  { family: 'Alegreya Sans', style: 'italic', weight: 400, file: 'alegreya-sans-400-italic.woff2', range: RANGE_MAIN },
  { family: 'Alegreya Sans', style: 'italic', weight: 400, file: 'alegreya-sans-400-italic-extra.woff2', range: RANGE_EXTRA },
  { family: 'Alegreya Sans', style: 'normal', weight: 500, file: 'alegreya-sans-500-normal.woff2', range: RANGE_MAIN },
  { family: 'Alegreya Sans', style: 'normal', weight: 500, file: 'alegreya-sans-500-normal-extra.woff2', range: RANGE_EXTRA },
  { family: 'Alegreya Sans', style: 'italic', weight: 500, file: 'alegreya-sans-500-italic.woff2', range: RANGE_MAIN },
  { family: 'Alegreya Sans', style: 'italic', weight: 500, file: 'alegreya-sans-500-italic-extra.woff2', range: RANGE_EXTRA },
  { family: 'Alegreya Sans', style: 'normal', weight: 700, file: 'alegreya-sans-700-normal.woff2', range: RANGE_MAIN },
  { family: 'Alegreya Sans', style: 'normal', weight: 700, file: 'alegreya-sans-700-normal-extra.woff2', range: RANGE_EXTRA },
  { family: 'Alegreya Sans', style: 'italic', weight: 700, file: 'alegreya-sans-700-italic.woff2', range: RANGE_MAIN },
  { family: 'Alegreya Sans', style: 'italic', weight: 700, file: 'alegreya-sans-700-italic-extra.woff2', range: RANGE_EXTRA },
  { family: 'Alegreya Sans SC', style: 'normal', weight: 400, file: 'alegreya-sans-sc-400-normal.woff2', range: RANGE_MAIN },
  { family: 'Alegreya Sans SC', style: 'normal', weight: 400, file: 'alegreya-sans-sc-400-normal-extra.woff2', range: RANGE_EXTRA },
  { family: 'Alegreya Sans SC', style: 'normal', weight: 500, file: 'alegreya-sans-sc-500-normal.woff2', range: RANGE_MAIN },
  { family: 'Alegreya Sans SC', style: 'normal', weight: 500, file: 'alegreya-sans-sc-500-normal-extra.woff2', range: RANGE_EXTRA }
];

async function run() {
  var blocks = [
    '/* Alegreya Sans & Alegreya Sans SC — Copyright 2013 The Alegreya Sans Project Authors',
    ' * Licensed under the SIL Open Font License, Version 1.1 (OFL-1.1).',
    ' * Subsets and Welsh -extra glyphs bundled inline for offline standalone use.',
    ' */'
  ];

  for (var i = 0; i < FACES.length; i += 1) {
    var f = FACES[i];
    var url = BASE_URL + f.file;
    var res = await fetch(url);
    if (!res.ok) {
      throw new Error('Failed to fetch font ' + url + ': HTTP ' + res.status);
    }
    var buf = Buffer.from(await res.arrayBuffer());
    var b64 = buf.toString('base64');
    blocks.push(
      [
        '@font-face {',
        "  font-family: '" + f.family + "';",
        '  font-style: ' + f.style + ';',
        '  font-weight: ' + f.weight + ';',
        '  font-display: swap;',
        "  src: url(data:font/woff2;base64," + b64 + ") format('woff2');",
        '  unicode-range: ' + f.range + ';',
        '}'
      ].join('\n')
    );
  }

  var out = blocks.join('\n\n') + '\n';
  fs.writeFileSync(OUT_PATH, out, 'utf8');
  console.log('Generated ' + OUT_PATH + ' (' + Buffer.byteLength(out, 'utf8') + ' bytes, ' + FACES.length + ' font faces)');
}

run().catch(function (err) {
  console.error(err);
  process.exit(1);
});
