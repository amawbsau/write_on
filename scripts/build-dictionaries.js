'use strict';

// The spelling dictionaries the desktop app ships (EL-18, docs/adr/0051). Chromium names a
// dictionary by language and version ("en-GB-10-2.bdic") and each Electron release publishes the
// set its Chromium reads, as hunspell_dictionaries.zip. This takes the languages listed in
// dictionaries/manifest.json out of the installed Electron's archive, checked against the
// release's own SHASUMS256.txt, and writes the manifest again with each file's name and SHA-256.
// The licences come from where the dictionaries do: Chromium's hunspell_dictionaries repository at
// the commit this Electron's Chromium pins, whose README_<language>.txt says each one's source,
// copyright and terms, and whose COPYING the archive carries. They are written to
// dictionaries/LICENSES.txt, which ships with the files. A language is only added to the manifest
// once its README has been read and its licence allows shipping it (CLAUDE.md, "Boundaries").
// Run it (`npm run build:dictionaries`) after an Electron upgrade; tests/spelling.test.js fails
// while the manifest names another Electron. It needs github.com, raw.githubusercontent.com and
// chromium.googlesource.com; the app and its tests need none of them.

var fs = require('fs');
var os = require('os');
var path = require('path');
var crypto = require('crypto');
var execFileSync = require('child_process').execFileSync;

var ROOT = path.resolve(__dirname, '..');
var OUT = path.join(ROOT, 'dictionaries');
var ARCHIVE = 'hunspell_dictionaries.zip';
var SOURCE_REPOSITORY = 'https://chromium.googlesource.com/chromium/deps/hunspell_dictionaries';
var RULE = '\n\n' + new Array(81).join('=') + '\n';

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function releaseUrl(version, name) {
  return 'https://github.com/electron/electron/releases/download/v' + version + '/' + name;
}

async function download(url) {
  var res = await fetch(url);
  if (!res.ok) throw new Error(url + ' answered ' + res.status);
  return Buffer.from(await res.arrayBuffer());
}

/** The archive's SHA-256 as the release's SHASUMS256.txt gives it. */
function publishedSum(sums) {
  var line = sums.split('\n').filter(function (l) { return l.trim().endsWith('*' + ARCHIVE); })[0];
  if (!line) throw new Error('SHASUMS256.txt does not list ' + ARCHIVE);
  return line.split(/\s+/)[0];
}

/** The archive's file for a language: "<code>-<n>-<n>.bdic", the newest where it holds two. */
function fileFor(code, names) {
  var pattern = new RegExp('^' + code + '-(\\d+)-(\\d+)\\.bdic$');
  var found = names.filter(function (n) { return pattern.test(n); }).sort(function (a, b) {
    var x = pattern.exec(a);
    var y = pattern.exec(b);
    return (Number(y[1]) - Number(x[1])) || (Number(y[2]) - Number(x[2]));
  });
  if (!found.length) throw new Error('the archive holds no dictionary for ' + code);
  return found[0];
}

/** The commit of the dictionaries' repository that a Chromium version's DEPS pins. */
function pinnedCommit(deps) {
  var found = /hunspell_dictionaries\.git'\s*\+\s*'@'\s*\+\s*'([0-9a-f]{40})'/.exec(deps);
  if (!found) throw new Error('Chromium\'s DEPS does not pin hunspell_dictionaries');
  return found[1];
}

/** The Chromium inside the installed Electron. */
function chromiumVersion() {
  return execFileSync(require('electron'), ['-e', 'process.stdout.write(process.versions.chrome)'], {
    env: Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1' })
  }).toString('utf8').trim();
}

function readmeUrl(commit, code) {
  return SOURCE_REPOSITORY + '/+/' + commit + '/README_' + code.replace(/-/g, '_') + '.txt';
}

/** dictionaries/LICENSES.txt: what is shipped and from where, each dictionary's README, then COPYING. */
function licencesText(manifest, readmes, copying) {
  var head = [
    'Write_On: the spelling dictionaries (dictionaries/*.bdic)',
    '',
    'The desktop app ships these Hunspell dictionaries so that its spellchecker fetches nothing',
    '(docs/adr/0051). They are Chromium\'s, unchanged, taken from the archive Electron ' + manifest.electron + ' publishes:',
    manifest.archive,
    '(SHA-256 ' + manifest.archiveSha256 + ').',
    'Chromium builds each .bdic from the word list (.dic, .dic_delta) and affix file (.aff) of the same',
    'name in its repository, where that source is kept:',
    SOURCE_REPOSITORY + '/+/' + manifest.sourceCommit,
    '',
    'This file is written by scripts/build-dictionaries.js. Below: each dictionary\'s own README from',
    'that repository (its source, copyright and terms), then the repository\'s COPYING, the licences',
    'Chromium gives for the words it has added to them.',
    ''
  ].concat(manifest.languages.map(function (l) {
    return l.file + ': ' + l.name + '. ' + l.licence + ' SHA-256 ' + l.sha256 + '.';
  }));
  var parts = manifest.languages.map(function (l) {
    return RULE + l.file + ': README_' + l.code.replace(/-/g, '_') + '.txt\n' + RULE.trim() + '\n\n' + readmes[l.code].trim();
  });
  return head.join('\n') + parts.join('') + RULE + 'COPYING (Chromium\'s hunspell_dictionaries)\n' + RULE.trim() + '\n\n' + copying.trim() + '\n';
}

async function buildDictionaries() {
  var version = require('electron/package.json').version;
  var manifest = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8'));
  var zip = await download(releaseUrl(version, ARCHIVE));
  var sum = publishedSum((await download(releaseUrl(version, 'SHASUMS256.txt'))).toString('utf8'));
  if (sha256(zip) !== sum) throw new Error(ARCHIVE + ' is not the file SHASUMS256.txt names');

  var work = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-dictionaries-'));
  fs.writeFileSync(path.join(work, ARCHIVE), zip);
  fs.mkdirSync(path.join(work, 'out'));
  execFileSync('python3', ['-I', '-m', 'zipfile', '-e', path.join(work, ARCHIVE), path.join(work, 'out')]);
  var names = fs.readdirSync(path.join(work, 'out'));

  fs.readdirSync(OUT).filter(function (n) { return n.endsWith('.bdic'); }).forEach(function (n) { fs.unlinkSync(path.join(OUT, n)); });
  manifest.electron = version;
  manifest.archive = releaseUrl(version, ARCHIVE);
  manifest.archiveSha256 = sum;
  manifest.sourceCommit = pinnedCommit((await download('https://raw.githubusercontent.com/chromium/chromium/' + chromiumVersion() + '/DEPS')).toString('utf8'));
  var readmes = {};
  for (var i = 0; i < manifest.languages.length; i += 1) {
    var language = manifest.languages[i];
    language.file = fileFor(language.code, names);
    var bytes = fs.readFileSync(path.join(work, 'out', language.file));
    language.sha256 = sha256(bytes);
    language.source = readmeUrl(manifest.sourceCommit, language.code);
    // Gitiles gives a file's text in base64.
    readmes[language.code] = Buffer.from((await download(language.source + '?format=TEXT')).toString('utf8'), 'base64').toString('utf8');
    fs.writeFileSync(path.join(OUT, language.file), bytes);
  }
  fs.writeFileSync(path.join(OUT, 'LICENSES.txt'), licencesText(manifest, readmes, fs.readFileSync(path.join(work, 'out', 'COPYING'), 'utf8')));
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  fs.rmSync(work, { recursive: true, force: true });
  return manifest;
}

if (require.main === module) {
  buildDictionaries().then(function (manifest) {
    console.log('dictionaries/: ' + manifest.languages.map(function (l) { return l.file; }).join(', ') + ' (Electron ' + manifest.electron + ')');
  }).catch(function (err) {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { buildDictionaries: buildDictionaries, fileFor: fileFor, publishedSum: publishedSum, pinnedCommit: pinnedCommit, licencesText: licencesText };
