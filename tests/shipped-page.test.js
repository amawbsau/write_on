'use strict';

// The committed write_on.html as it is shipped: nothing loaded from elsewhere, its fonts inside it,
// one script, and the spelling underlines. Its policy is tests/page-policy.test.js's; that it is a
// fresh build is tests/architecture.test.js's.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');

var ROOT = path.resolve(__dirname, '..');

test('Standalone write_on.html has zero external dependencies, embedded Alegreya Sans fonts, and valid script balance', function () {
  var htmlPath = path.join(ROOT, 'write_on.html');
  assert.ok(fs.existsSync(htmlPath), 'write_on.html must exist');
  var html = fs.readFileSync(htmlPath, 'utf8');

  assert.ok(!/<script[^>]+src=/i.test(html), 'No external script src allowed');
  assert.ok(!/<link[^>]+href=["']https?:/i.test(html), 'No external stylesheet links allowed');
  assert.match(html, /rel="icon"[^>]+href="data:image\/svg\+xml[,;]/);
  assert.match(html, /id="woFaviconLight"[^>]+media="\(prefers-color-scheme: light\)"/);
  assert.match(html, /id="woFaviconDark"[^>]+media="\(prefers-color-scheme: dark\)"/);
  assert.match(html, /id="woFavicon"[^>]+prefers-color-scheme/);
  assert.match(html, /::spelling-error\s*\{/);
  assert.match(html, /::grammar-error\s*\{/);
  assert.match(html, /rel="apple-touch-icon"[^>]+href="data:image\/png;base64,/);
  assert.match(html, /katex\.renderToString/);
  assert.match(html, /font-family:\s*'Alegreya Sans'/);
  assert.match(html, /font-family:\s*'Alegreya Sans SC'/);
  // Stream #309, T2 (ADR 0073): Inter, one variable face, embedded and named in About with its licence.
  assert.match(html, /font-family:\s*'Inter';\s*font-style:\s*normal;\s*font-weight:\s*400 800;[^}]*src:\s*url\(data:font\/woff2;base64,/);
  assert.match(html, /<li>Inter: Copyright 2020 The Inter Project Authors \(https:\/\/github\.com\/rsms\/inter\)\.<\/li>/);
  assert.doesNotMatch(html, /url\((?!["']?data:)[^)]*\.(woff2?|ttf|otf)/, 'no font is fetched');
  assert.match(html, /data:font\/woff2;base64,/);
  // The cut, removal 19: each look has one typeface, so the faces only the choice named are not embedded.
  assert.deepEqual(Array.from(new Set(html.match(/@font-face\s*\{\s*font-family:\s*'[^']+'/g).map(function (m) { return /'(.+)'/.exec(m)[1]; }))).sort(), ['Alegreya Sans', 'Alegreya Sans SC', 'Caveat', 'Inter']);

  var openScripts = (html.match(/<script\b/gi) || []).length;
  var closeScripts = (html.match(/<\/script>/gi) || []).length;
  assert.equal(openScripts, 1);
  assert.equal(closeScripts, 1);

  // Verify squiggle SVG underlines span seamlessly in both themes of the check-in look, the one that draws them
  var squiggleDecls = html.match(/--wo-tock-squiggle:\s*url\([^;]+\);/g) || [];
  assert.equal(squiggleDecls.length, 2, 'Expected 2 --wo-tock-squiggle theme declarations');
  squiggleDecls.forEach(function (decl) {
    assert.ok(decl.includes("preserveAspectRatio='none'"), 'Squiggle SVG must disable aspect letterboxing');
    assert.ok(decl.includes("vector-effect='non-scaling-stroke'"), 'Squiggle SVG must keep uniform stroke thickness');
    assert.ok(decl.includes('M-5.5 3.5') && decl.includes('T 27.5 3.5'), 'Squiggle wave must extend cleanly across tile seams');
  });
  // DR7 (issue #21, the owner's yes of 14 December): the pen stroke and pencil markers are gone.
  assert.doesNotMatch(html, /--wo-(sketch|pencil)-svg/);
  assert.doesNotMatch(html, /data-hl="(sketch|pencil|slip|underline|superscript)"/);
  assert.match(html, /\.wo-alt\s*\{[^}]*box-decoration-break:\s*clone;/);
});
