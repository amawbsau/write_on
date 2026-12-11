'use strict';

var fs = require('fs');
var path = require('path');
var icons = require('./generate-icons.js');

var rootDir = path.resolve(__dirname, '..');
var srcDir = path.join(rootDir, 'src');
var outPath = path.join(rootDir, 'write_on.html');

function buildHtmlString(pwaHeadHtml) {
  icons.ensureElectronIcons(path.join(rootDir, 'electron'));

  var template = fs.readFileSync(path.join(srcDir, 'template.html'), 'utf8');
  var fontsPath = path.join(srcDir, 'fonts.css');
  var fontsCss = fs.existsSync(fontsPath) ? fs.readFileSync(fontsPath, 'utf8') + '\n' : '';
  var css = fontsCss + fs.readFileSync(path.join(srcDir, 'styles.css'), 'utf8');

  var katexPath = path.join(rootDir, 'node_modules', 'katex', 'dist', 'katex.min.js');
  var katexJs = fs.existsSync(katexPath)
    ? fs.readFileSync(katexPath, 'utf8').replace(/<\/script/gi, '<\\/script')
    : '';
  var spellcheckJs = fs.readFileSync(path.join(srcDir, 'spellcheck.js'), 'utf8');
  var styleGuidesJs = fs.readFileSync(path.join(srcDir, 'style-guides.js'), 'utf8');
  var publishingJs = fs.readFileSync(path.join(srcDir, 'publishing.js'), 'utf8');
  var coreJs = fs.readFileSync(path.join(srcDir, 'core.js'), 'utf8');
  var storagePolicyJs = fs.readFileSync(path.join(srcDir, 'storage-policy.js'), 'utf8');
  var audioJs = fs.readFileSync(path.join(srcDir, 'audio.js'), 'utf8');
  var appJs = fs.readFileSync(path.join(srcDir, 'app.js'), 'utf8');

  var combinedJs = [katexJs, spellcheckJs, styleGuidesJs, publishingJs, coreJs, storagePolicyJs, audioJs, appJs]
    .filter(Boolean)
    .join('\n;\n');

  if (/<\/script>/i.test(combinedJs)) {
    throw new Error('Bundled JS contains a literal closing script tag, which breaks inline HTML.');
  }

  if (template.indexOf('/*__INLINE_CSS__*/') === -1 || template.indexOf('/*__INLINE_JS__*/') === -1) {
    throw new Error('Template is missing inline CSS or JS placeholder markers.');
  }

  var pwaBlock = typeof pwaHeadHtml === 'string'
    ? pwaHeadHtml
    : [
        '<link id="woFaviconLight" rel="icon" type="image/svg+xml" media="(prefers-color-scheme: light)" href="' + icons.getInlineSvgFaviconDataUri('light') + '" />',
        '  <link id="woFaviconDark" rel="icon" type="image/svg+xml" media="(prefers-color-scheme: dark)" href="' + icons.getInlineSvgFaviconDataUri('dark') + '" />',
        '  <link id="woFavicon" rel="icon" type="image/svg+xml" href="' + icons.getInlineSvgFaviconDataUri() + '" />',
        '  <link rel="apple-touch-icon" sizes="180x180" href="' + icons.getInlineTouchIconDataUri() + '" />'
      ].join('\n');

  // Use split/join instead of String.prototype.replace so $& / $1 / $$ patterns in JS/LaTeX stay intact
  var html = template
    .split('<!--__PWA_HEAD__-->').join(pwaBlock)
    .split('/*__INLINE_CSS__*/').join(css)
    .split('/*__INLINE_JS__*/').join(combinedJs);

  if (/<script[^>]+src\s*=|<link[^>]+href\s*=\s*["']https?:/i.test(html)) {
    throw new Error('Built write_on.html must not contain external script or stylesheet references.');
  }

  return html;
}

if (require.main === module) {
  var standaloneHtml = buildHtmlString();
  fs.writeFileSync(outPath, standaloneHtml, 'utf8');
  console.log('Built standalone HTML: ' + outPath + ' (' + Buffer.byteLength(standaloneHtml, 'utf8') + ' bytes)');
}

module.exports = {
  buildHtmlString: buildHtmlString
};
