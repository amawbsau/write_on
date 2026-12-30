'use strict';

var fs = require('fs');
var path = require('path');
var icons = require('./generate-icons.js');
var pagePolicy = require('./page-policy.js');

var rootDir = path.resolve(__dirname, '..');
var srcDir = path.join(rootDir, 'src');
var outPath = path.join(rootDir, 'write_on.html');

// The app's scripts, in load order (KaTeX from node_modules comes first), one to a line, so that slices adding one don't clash.
var SOURCE_SCRIPTS = [
  'boot.js',
  'bytes.js',
  'transport.js',
  'links.js',
  'md-formats.js',
  'tables.js',
  'citations.js',
  'bibtex.js',
  'references.js',
  'emphasis.js',
  'inline-runs.js',
  'part-format.js',
  'words.js',
  'md-import.js',
  'spellcheck.js',
  'phrase-pattern.js',
  'quotes.js',
  'notes.js',
  'md-sections.js',
  'review-marks.js',
  'critic-marks.js',
  'critic-tags.js',
  'critic-plain.js',
  'critic-own.js',
  'critic-place.js',
  'critic-read.js',
  'critic-tagged.js',
  'critic-markup.js',
  'critic-file.js',
  'thesaurus-data.js',
  'thesaurus.js',
  'azure-openai.js',
  'articles.js',
  'phrase-lists.js',
  'shown-images.js',
  'core.js',
  'format-marks.js',
  'lab.js',
  'welcome.js',
  'docx.js',
  'latex.js',
  'offline-takes.js',
  'ai-providers.js',
  'style-guides.js',
  'publishing.js',
  'storage-policy.js',
  'windows.js',
  'device-db.js',
  'days.js',
  'toolbar.js',
  'file-status.js',
  'browser-files.js',
  'drafts.js',
  'draft-lists.js',
  'finish.js',
  'drops.js',
  'word-places.js',
  'overflow-bin.js',
  'overflow-cards.js',
  'clips.js',
  'source-cards.js',
  'folders.js',
  'tags.js',
  'commands.js',
  'menu-bar.js',
  'find.js',
  'alternatives.js',
  'settings-view.js',
  'settings.js',
  'consistency.js',
  'slips.js',
  'watch-list.js',
  'brief.js',
  'claims.js',
  'marketing-checks.js',
  'jargon.js',
  'channel-preview.js',
  'marketing-laws.js',
  'law-week.js',
  'prompt-cards.js',
  'piece-kinds.js',
  'strategy.js',
  'shelves.js',
  'problem-log.js',
  'positioning.js',
  'positioning-laws.js',
  'ladder.js',
  'skim.js',
  'review-ink.js',
  'show-words.js',
  'rhythm.js',
  'readability.js',
  'repeats.js',
  'read-aloud.js',
  'preflight.js',
  'lab-view.js',
  'focus-view.js',
  'line-nav.js',
  'focus-loop.js',
  'page-keys.js',
  'view-mode.js',
  'writing-log.js',
  'writing-chain.js',
  'sprints.js',
  'milestones.js',
  'left-off.js',
  'starting.js',
  'todays-ink.js',
  'starter.js',
  'account.js',
  'sync.js',
  'synced-lists.js',
  'shelf-sync.js',
  'history.js',
  'source-text.js',
  'snapshots.js',
  'outline.js',
  'feedback-only.js',
  'readers-report.js',
  'experiments.js',
  'estimates.js',
  'readers.js',
  'channels.js',
  'ai-options.js',
  'ai-keys.js',
  'account-holds.js',
  'readwise.js',
  'ai-choice.js',
  'goals-sync.js',
  'log-sync.js',
  'whose.js',
  'pages.js',
  'storage-words.js',
  'drawings.js',
  'board.js',
  'latex-bundle.js',
  'tour.js',
  'tutorial.js',
  'full-screen.js',
  'typing-pause.js',
  'backups.js',
  'typewriter.js',
  'quiet-page.js',
  'arrival.js',
  'damaged.js',
  'audio.js',
  'open-fields-ui.js',
  'file-ui.js',
  'review-ui.js',
  'desktop-ui.js',
  'window-controls-ui.js',
  'keep-writing-ui.js',
  'starter-ui.js',
  'drafts-ui.js',
  'restore-ui.js',
  'library-menu-ui.js',
  'account-ui.js',
  'hosted-ui.js',
  'lab-ui.js',
  'lab-places-ui.js',
  'lab-tools-ui.js',
  'lab-findings-ui.js',
  'lab-drawer-ui.js',
  'lab-fold-ui.js',
  'lab-plan-ui.js',
  'channels-ui.js',
  'shorter-take-ui.js',
  'takes-ui.js',
  'takes-list-ui.js',
  'takes-popover-ui.js',
  'takes-caret-ui.js',
  'drawing-ui.js',
  'board-ui.js',
  'table-ui.js',
  'citation-ui.js',
  'page-keys-ui.js',
  'pages-ui.js',
  'account-holds-ui.js',
  'finish-ui.js',
  'source-cards-ui.js',
  'readwise-ui.js',
  'readwise-picker-ui.js',
  'starting-ui.js',
  'quiet-page-ui.js',
  'arrival-ui.js',
  'publish-ui.js',
  'links-ui.js',
  'drop-ui.js',
  'clip-ui.js',
  'overflow-ui.js',
  'media-ui.js',
  'timelapse-ui.js',
  'whose-ui.js',
  'damaged-ui.js',
  'windows-ui.js',
  'recovery-ui.js',
  'format-ui.js',
  'context-menu-ui.js',
  'export-ui.js',
  'look-ui.js',
  'view-modes-ui.js',
  'ear-pass-ui.js',
  'settings-ui.js',
  'draft-actions-ui.js',
  'notes-ui.js',
  'page-blocks-ui.js',
  'selection-ui.js',
  'caret-ui.js',
  'focus-help-ui.js',
  'paragraph-breaks-ui.js',
  'editing-ui.js',
  'paragraph-menu-ui.js',
  'undo-ui.js',
  'inline-read-ui.js',
  'inline-render-ui.js',
  'app.js'
];

// The stylesheet, one file per place under src/styles/ (ADR 0033), in cascade order: a later
// file outranks an earlier one, so the order is part of the look. Joined with one newline each.
var CSS_FILES = [
  'tokens.css', 'base.css', 'topbar.css', 'buttons.css', 'menus.css', 'workspace.css',
  'editor.css', 'alternatives.css', 'footer-hints.css', 'source-view.css', 'drawers.css', 'lab.css',
  'selection-toolbar.css', 'popovers.css', 'context-menus.css', 'dialogs.css', 'toasts.css', 'file-alert.css',
  'minimal-chrome.css', 'stats.css', 'overflow.css', 'style-guide.css',
  'bars.css', 'figures.css', 'drawing.css', 'board.css', 'tables.css', 'citations.css',
  'accessibility.css', 'focus.css', 'keep-writing.css', 'themes/midnight.css', 'themes/tock.css', 'themes/fizzy.css',
  'lab-checks.css', 'side-notes.css', 'account.css', 'versions.css', 'read-aloud.css',
  'channel-previews.css', 'outline.css', 'readers-report.css', 'skim.css', 'review-ink.css',
  'ideas.css', 'laws.css', 'shelves.css', 'positioning.css', 'lab-beside-page.css',
  'takes-and-top-bar.css', 'phone.css', 'window-bar.css', 'library-phone.css', 'print.css', 'boot.css', 'tour.css', 'plan-checks.css', 'about.css', 'finish.css', 'starting.css', 'quiet-page.css', 'source-cards.css', 'readwise.css', 'arrival.css', 'look-ease.css'
];
var CSS_JOIN = '\n';

/** The stylesheet as the page carries it (after fonts.css). */
function stylesCss() {
  return CSS_FILES.map(function (name) {
    return fs.readFileSync(path.join(srcDir, 'styles', name), 'utf8');
  }).join(CSS_JOIN);
}

// The published pages' shell, their stylesheet and typefaces' rules (docs/adr/0054 as amended, stream #259 Q5): the
// server's own file, read here as text and copied whole, so the app's preview before publishing is made in the
// browser from the very code the server makes pages with. Read, never required: the page runs nothing of the
// server's but this copy, and a stale copy is a stale build (tests/architecture.test.js).
var PAGE_SHELL_PATH = path.join(rootDir, 'server', 'lib', 'page-shell.js');

/** The shell as the page carries it: WriteOnPageShell. Its first line is the file's first, so coverage maps to the file. */
function pageShellJs() {
  return '(function (root) { var module = { exports: {} }; (function () { ' + fs.readFileSync(PAGE_SHELL_PATH, 'utf8') +
    '})();\n  root.WriteOnPageShell = module.exports;\n})(typeof globalThis !== \'undefined\' ? globalThis : this);';
}

function katexScriptPath() {
  return path.join(rootDir, 'node_modules', 'katex', 'dist', 'katex.min.js');
}

/** The icon links the standalone page carries in its head (the PWA builds pass their own). */
function defaultPwaHead() {
  return [
    '<link id="woFaviconLight" rel="icon" type="image/svg+xml" media="(prefers-color-scheme: light)" href="' + icons.getInlineSvgFaviconDataUri('light') + '" />',
    '  <link id="woFaviconDark" rel="icon" type="image/svg+xml" media="(prefers-color-scheme: dark)" href="' + icons.getInlineSvgFaviconDataUri('dark') + '" />',
    '  <link id="woFavicon" rel="icon" type="image/svg+xml" href="' + icons.getInlineSvgFaviconDataUri() + '" />',
    '  <link rel="apple-touch-icon" sizes="180x180" href="' + icons.getInlineTouchIconDataUri() + '" />'
  ].join('\n');
}

/**
 * The standalone page. With options.omitScripts the inline script is left empty, so tests can
 * run each source file under its own name and coverage maps back to src/ (tests/helpers/app-dom.js).
 * options.ownIcons: the page has its icons beside it, and its policy lets them load (page-policy.js).
 */
function buildHtmlString(pwaHeadHtml, options) {
  var omitScripts = Boolean(options && options.omitScripts);
  icons.ensureElectronIcons(path.join(rootDir, 'electron'));

  var template = fs.readFileSync(path.join(srcDir, 'template.html'), 'utf8');
  var fontsPath = path.join(srcDir, 'fonts.css');
  var fontsCss = fs.existsSync(fontsPath) ? fs.readFileSync(fontsPath, 'utf8') + '\n' : '';
  var css = fontsCss + stylesCss();

  var katexPath = katexScriptPath();
  var katexJs = fs.existsSync(katexPath)
    ? fs.readFileSync(katexPath, 'utf8').replace(/<\/script/gi, '<\\/script')
    : '';
  var combinedJs = omitScripts
    ? ''
    : [katexJs, pageShellJs()].concat(SOURCE_SCRIPTS.map(function (name) {
        return fs.readFileSync(path.join(srcDir, name), 'utf8');
      }))
        .filter(Boolean)
        .join('\n;\n');

  if (/<\/script>/i.test(combinedJs)) {
    throw new Error('Bundled JS contains a literal closing script tag, which breaks inline HTML.');
  }

  if (template.indexOf('/*__INLINE_CSS__*/') === -1 || template.indexOf('/*__INLINE_JS__*/') === -1) {
    throw new Error('Template is missing inline CSS or JS placeholder markers.');
  }

  var pwaBlock = typeof pwaHeadHtml === 'string' ? pwaHeadHtml : defaultPwaHead();

  // Use split/join instead of String.prototype.replace so $& / $1 / $$ patterns in JS/LaTeX stay intact
  var html = template
    .split('<!--__PWA_HEAD__-->').join(pwaBlock)
    .split('/*__INLINE_CSS__*/').join(css)
    .split(pagePolicy.MARKER).join(pagePolicy.meta(Boolean(options && options.ownIcons)))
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
  buildHtmlString: buildHtmlString,
  defaultPwaHead: defaultPwaHead,
  SOURCE_SCRIPTS: SOURCE_SCRIPTS,
  CSS_FILES: CSS_FILES,
  CSS_JOIN: CSS_JOIN,
  stylesCss: stylesCss,
  katexScriptPath: katexScriptPath,
  PAGE_SHELL_PATH: PAGE_SHELL_PATH,
  pageShellJs: pageShellJs
};
