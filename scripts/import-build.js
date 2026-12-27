'use strict';

// Import a hand-edited write_on.html back into src/ (docs/adr/0004-src-is-the-source.md).
// write_on.html is built from src/; edits made to a built copy are lost at the next build unless
// they are brought back. This splits such a copy into template.html, the stylesheets and the scripts,
// using the current src/ files' boundaries, and writes the parts that changed.
//
//   node scripts/import-build.js path/to/write_on_rev_05.html           # show what would change
//   node scripts/import-build.js path/to/write_on_rev_05.html --write   # write it into src/
//
// fonts.css and KaTeX (from node_modules) must be unchanged in the copy: the import stops if not.
// A copy built from older sources stops too, with the git steps that merge it safely.
// After --write, `npm run build:html` must reproduce the copy (the script checks, ignoring meta
// tags that Office or Edge add on save, and the hash a shipped copy names its script by).
var fs = require('fs');
var path = require('path');
var build = require('./build-single-html.js');
var pagePolicy = require('./page-policy.js');

var ROOT = path.resolve(__dirname, '..');
var SRC = path.join(ROOT, 'src');
var JOIN = '\n;\n';
// Office / Edge labelling adds this on save; it is not part of the app.
var SAVE_LABEL = /<meta name="MSRAI_Label_[^"]*" content="[^"]*">/g;

// A copy built before a module existed (or before its first lines changed) can't be laid over
// today's src/ without undoing what changed since: let git merge it instead.
var OLDER_COPY = [
  'The copy has no %s as it is today: it was built from older sources.',
  'Import it onto the commit it was built from, then merge, so git keeps both sides:',
  '  git switch -c import-copy <commit the copy was built from>',
  '  node scripts/import-build.js <copy> --write && npm run build:html && git commit -am "Import copy"',
  '  git switch - && git merge import-copy'
].join('\n');

function read(name) {
  return fs.readFileSync(path.join(SRC, name), 'utf8');
}

function pwaBlock() {
  return build.defaultPwaHead();
}

function katexJs() {
  return fs.readFileSync(build.katexScriptPath(), 'utf8').replace(/<\/script/gi, '<\\/script');
}

function indexOrThrow(haystack, needle, from, what) {
  var at = haystack.indexOf(needle, from || 0);
  if (at === -1) throw new Error('Cannot find ' + what + ' in the copy: has it changed outside src/?');
  return at;
}

/**
 * Cut text that the build joined from src/ files (names, in order, with join between them) back
 * into those files, each found by its first bytes as src/ has them today.
 */
function splitJoined(text, names, join, parts) {
  var pos = 0;
  names.forEach(function (name, i) {
    var end = text.length;
    if (i < names.length - 1) {
      end = text.indexOf(join + read(names[i + 1]).slice(0, 200), pos);
      if (end === -1) throw new Error(OLDER_COPY.replace('%s', 'src/' + names[i + 1]));
    }
    parts[name] = text.slice(pos, end);
    pos = end + join.length;
  });
}

/**
 * The copy without what saving or shipping it put in, and with the policy's place as the template has it: a copy
 * that shipped names its script's hash there (page-policy.js), and whoever edited it may have changed or removed that.
 */
function withoutPolicy(html) {
  var page = html.replace(SAVE_LABEL, '');
  if (pagePolicy.META.test(page)) return page.replace(pagePolicy.META, pagePolicy.MARKER);
  return page.replace(/<\/head>\s*(?:<!-- What this page may load[^>]*-->\s*)?<body>/, '</head>\n' + pagePolicy.MARKER + '\n<body>');
}

/** The page a fresh build gives once the copy is imported. */
function asBuilt(html) {
  return withoutPolicy(html).replace(pagePolicy.MARKER, pagePolicy.meta());
}

/** Split a built page into its source parts, keyed by path under src/. */
function split(html) {
  var page = withoutPolicy(html);
  var template = read('template.html');
  var afterCss = template.split('/*__INLINE_CSS__*/')[1];
  var tplMiddle = afterCss.split('/*__INLINE_JS__*/')[0];
  var tplTail = afterCss.split('/*__INLINE_JS__*/')[1];
  var fonts = read('fonts.css') + '\n';
  // What the build puts before src/'s scripts: KaTeX, then the pages' shell copied from server/lib (ADR 0054).
  var katex = katexJs() + JOIN + build.pageShellJs();

  var cssStart = indexOrThrow(page, fonts, 0, 'fonts.css');
  var cssEnd = indexOrThrow(page, tplMiddle.slice(0, 60), cssStart, 'the end of the styles');
  var jsStart = indexOrThrow(page, katex + JOIN, cssEnd, 'KaTeX and the pages\' shell');
  var jsEnd = page.lastIndexOf(tplTail.slice(0, 40));
  if (jsEnd < jsStart) throw new Error('Cannot find the end of the scripts in the copy.');

  var head = page.slice(0, cssStart);
  if (head.indexOf(pwaBlock()) === -1) throw new Error('Cannot find the icon links in the copy\'s head.');
  var parts = {
    'template.html': head.split(pwaBlock()).join('<!--__PWA_HEAD__-->') + '/*__INLINE_CSS__*/' +
      page.slice(cssEnd, jsStart) + '/*__INLINE_JS__*/' + page.slice(jsEnd)
  };
  var styles = build.CSS_FILES.map(function (name) { return 'styles/' + name; });
  splitJoined(page.slice(cssStart + fonts.length, cssEnd), styles, build.CSS_JOIN, parts);
  splitJoined(page.slice(jsStart + katex.length + JOIN.length, jsEnd), build.SOURCE_SCRIPTS, JOIN, parts);
  return parts;
}

/** The parts that differ from src/ today. */
function changedParts(parts) {
  return Object.keys(parts).filter(function (name) { return parts[name] !== read(name); });
}

function main(argv) {
  var file = argv.filter(function (a) { return a !== '--write'; })[0];
  if (!file) {
    console.error('usage: node scripts/import-build.js <write_on.html copy> [--write]');
    return 2;
  }
  var html = fs.readFileSync(path.resolve(file), 'utf8');
  var parts = split(html);
  var changed = changedParts(parts);
  if (!changed.length) {
    console.log('The copy matches src/: nothing to import.');
    return 0;
  }
  console.log('Changed: ' + changed.map(function (n) { return 'src/' + n; }).join(', '));
  if (argv.indexOf('--write') === -1) {
    console.log('Run again with --write to write them into src/.');
    return 0;
  }
  changed.forEach(function (name) { fs.writeFileSync(path.join(SRC, name), parts[name]); });
  var rebuilt = build.buildHtmlString();
  if (rebuilt !== asBuilt(html)) {
    console.error('Written, but a fresh build does not reproduce the copy: check git diff src/.');
    return 1;
  }
  console.log('Written; a fresh build reproduces the copy. Now: npm run build:html, then the checks.');
  return 0;
}

if (require.main === module) {
  try {
    process.exit(main(process.argv.slice(2)));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

module.exports = { split: split, asBuilt: asBuilt, changedParts: changedParts, SAVE_LABEL: SAVE_LABEL };
