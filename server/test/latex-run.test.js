'use strict';

// Running pdfTeX inside its walls (docs/adr/0006, amendment "PDF from LaTeX"; latex-run.js).
// The first tests use a stand-in for pdfTeX (helpers/fake-tex.js), so every path runs where
// TeX Live isn't installed. The tests named "security:" after them run the real pdfTeX against
// the attacks the walls are for; they skip, saying so, only where TeX Live isn't installed.
// CI's deploy smoke (deploy/smoke.sh) compiles a real Tufte handout and tries the same attacks
// through the built image.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var spawnSync = require('node:child_process').spawnSync;
var createCompiler = require('../lib/latex-run.js').createCompiler;

var FAKE = require('./helpers/tex-stand-in.js');
var FIXTURES = path.join(__dirname, 'fixtures', 'latex');
var NO_TEX = spawnSync('pdflatex', ['--version']).status === 0 ? false
  : 'pdflatex is not installed here (apt-get install texlive-latex-extra texlive-fonts-recommended lmodern cm-super-minimal); CI\'s deploy smoke runs these walls in the built image';

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-latex-test-'));
}

function fake(opts) {
  return createCompiler(Object.assign({ tmp: tmp() }, FAKE, opts));
}

function leftovers(compiler) {
  return fs.readdirSync(compiler.tmp);
}

test('a draft that compiles comes back as a PDF, and its folder is gone', async function () {
  var c = fake();
  var out = await c.compile('%FAKE ok\n');
  assert.ok(out.pdf.subarray(0, 5).equals(Buffer.from('%PDF-')));
  assert.deepEqual(leftovers(c), []);
});

test('LaTeX asking for another pass gets one', async function () {
  var out = await fake().compile('%FAKE rerun\n');
  assert.match(out.pdf.toString(), /pass 2/);
});

test('a draft with an error comes back as error lines, without the source, and its folder is gone', async function () {
  var c = fake();
  var out = await c.compile('%FAKE fail\n');
  assert.deepEqual(out, { error: 'latex_failed', lines: [{ line: 3, message: 'Undefined control sequence.' }] });
  assert.ok(!JSON.stringify(out).includes('private'));
  assert.deepEqual(leftovers(c), []);
});

test('a draft\'s images are written into images/ beside it, for its owner only', async function () {
  var c = fake();
  var out = await c.compile('%FAKE images\n', [{ name: 'a.png', data: Buffer.from('PNG') }, { name: 'b.jpg', data: Buffer.from('JPG') }]);
  assert.deepEqual(JSON.parse(/\[.*\]/.exec(out.pdf.toString())[0]), [['a.png', 'PNG', 0o600], ['b.jpg', 'JPG', 0o600]]);
  assert.deepEqual(leftovers(c), []);
});

test('pdfTeX failing before it writes a log still gives the author a line', async function () {
  var out = await fake().compile('%FAKE nolog\n');
  assert.deepEqual(out, { error: 'latex_failed', lines: [{ line: null, message: 'LaTeX stopped without saying why.' }] });
});

test('a draft with no pages is an error the author can act on', async function () {
  var out = await fake().compile('%FAKE empty\n');
  assert.deepEqual(out, { error: 'latex_failed', lines: [{ line: null, message: 'LaTeX made no pages: is the draft empty?' }] });
});

test('a runaway compile is stopped at the time limit, and its folder is gone', async function () {
  var c = fake({ timeoutMs: 500 });
  var started = Date.now();
  var out = await c.compile('%FAKE loop\n');
  assert.deepEqual(out, { error: 'compile_timeout' });
  assert.ok(Date.now() - started < 5000);
  assert.deepEqual(leftovers(c), []);
});

test('output past the size limit is stopped and refused', async function () {
  var c = fake({ maxBytes: 256 * 1024 });
  assert.deepEqual(await c.compile('%FAKE huge\n'), { error: 'pdf_too_large' });
  assert.deepEqual(leftovers(c), []);
});

test('security: the compile gets only its own environment, runs in its folder and never as root', async function () {
  process.env.WRITE_ON_TEST_SECRET = 'DUMMY-NOT-A-SECRET';
  try {
    var out = await fake().compile('%FAKE env\n');
    var seen = JSON.parse(/\{.*\}/.exec(out.pdf.toString())[0]);
    assert.equal(seen.env.WRITE_ON_TEST_SECRET, undefined);
    assert.equal(seen.env.openin_any, 'p');
    assert.equal(seen.env.openout_any, 'p');
    assert.equal(seen.env.shell_escape, 'f');
    assert.match(seen.env.HOME, /write-on-pdf-/);
    assert.notEqual(seen.uid, 0);
  } finally {
    delete process.env.WRITE_ON_TEST_SECRET;
  }
});

/** What a compile that tries each of `paths` came to: [read, listed, written], 'done' or the error's code. */
async function opening(compiler, paths) {
  var out = await compiler.compile('%FAKE open\n', [{ name: 'paths.png', data: Buffer.from(paths.join('\n')) }]);
  return JSON.parse(/\[\[.*\]\]/.exec(out.pdf.toString())[0]);
}

test('security: a compile opens its own folder and TeX\'s files, and nothing else on the machine (ADR 0088)', async function () {
  var outside = tmp();
  fs.chmodSync(outside, 0o777);
  fs.writeFileSync(path.join(outside, 'other.txt'), 'someone else\'s', { mode: 0o666 });
  var paths = [path.join(outside, 'other.txt'), outside, '/etc/passwd', '/proc/self/environ', '/proc/' + process.pid + '/environ',
    path.join(__dirname, '..', 'main.js'), '/', '/tmp'];
  var opened = await opening(fake(), paths);
  opened.forEach(function (found, i) {
    found.forEach(function (came) { assert.notEqual(came, 'done', paths[i]); });
  });
  assert.equal(opened[0][0], 'EACCES', 'refused by the wall: anyone else may read and write the file');
  assert.equal(fs.readFileSync(path.join(outside, 'other.txt'), 'utf8'), 'someone else\'s');
  var own = await opening(fake(), ['main.tex', '.', 'new.txt', 'images']);
  assert.deepEqual([own[0][0], own[1][1], own[2][2], own[3][1]], ['done', 'done', 'done', 'done'], 'its own folder is its own');
});

test('security: TeX\'s files are read, never written, and nothing in the compile\'s folder is run', async function () {
  assert.deepEqual((await opening(fake(), ['/usr/bin']))[0].slice(1, 3), ['done', 'EISDIR']);
  var c = fake({ command: ['./main.tex'] });
  await assert.rejects(c.compile('#!/bin/sh\n'), /The compile did not start/);
});

test('security: without its walls a compile does not run, and its folder is gone', async function () {
  var c = fake({ walls: 'exit 125;' });
  await assert.rejects(c.compile('%FAKE ok\n'), /The compile did not start/);
  assert.deepEqual(leftovers(c), []);
});

test('security: pdfTeX is started with shell escape off', async function () {
  var out = await fake().compile('%FAKE args\n');
  var args = JSON.parse(/\[.*\]/.exec(out.pdf.toString())[0]);
  assert.ok(args.indexOf('-no-shell-escape') !== -1);
});

test('no prlimit or no pdfTeX: the compile fails, so the worker can say PDF is unavailable', async function () {
  var c = fake({ prlimit: '/nonexistent/prlimit' });
  await assert.rejects(c.compile('%FAKE ok\n'), function (err) { return err.code === 'ENOENT'; });
  assert.deepEqual(leftovers(c), []);
});

// The real pdfTeX.

function real(opts) {
  return createCompiler(Object.assign({ tmp: tmp() }, opts));
}

function fixture(name) {
  return fs.readFileSync(path.join(FIXTURES, name), 'utf8');
}

['tufte-handout.tex', 'tufte-book.tex', 'article.tex', 'raised-lowered.tex'].forEach(function (name) {
  test('the page\'s ' + name.replace('.tex', '') + ' export compiles to a PDF', { skip: NO_TEX }, async function () {
    var out = await real().compile(fixture(name));
    assert.ok(out.pdf, JSON.stringify(out));
    assert.ok(out.pdf.subarray(0, 5).equals(Buffer.from('%PDF-')));
  });
});

test('a draft with a PNG and a JPEG compiles with its pictures', { skip: NO_TEX }, async function () {
  var images = ['small.png', 'small.jpg'].map(function (name) { return { name: name, data: fs.readFileSync(path.join(FIXTURES, name)) }; });
  var tex = '\\documentclass{article}\\usepackage{graphicx}\\begin{document}\\includegraphics[width=2cm]{images/small.png} \\includegraphics[width=2cm]{images/small.jpg}\\end{document}\n';
  var out = await real().compile(tex, images);
  assert.ok(out.pdf, JSON.stringify(out));
  var pdf = out.pdf.toString('latin1');
  assert.equal((pdf.match(/\/Subtype\s*\/Image/g) || []).length, 2, 'both pictures are in the PDF');
});

test('a real error comes back as its line and message, never the draft\'s text', { skip: NO_TEX }, async function () {
  var out = await real().compile('\\documentclass{article}\n\\begin{document}\nmy private words \\nosuchcommand\n\\end{document}\n');
  assert.equal(out.error, 'latex_failed');
  assert.deepEqual(out.lines[0], { line: 3, message: 'Undefined control sequence.' });
  assert.ok(!JSON.stringify(out).includes('private'));
});

test('security: \\write18 runs nothing', { skip: NO_TEX }, async function () {
  var marker = path.join(tmp(), 'pwned');
  var out = await real().compile('\\documentclass{article}\\begin{document}\\immediate\\write18{touch ' + marker + '}hi\\end{document}\n');
  assert.ok(out.pdf, 'the draft still compiles; the shell command is ignored');
  assert.equal(fs.existsSync(marker), false);
});

test('security: \\input{/etc/passwd} is refused and nothing of the file comes back', { skip: NO_TEX }, async function () {
  var out = await real().compile('\\documentclass{article}\\begin{document}\\input{/etc/passwd}\\end{document}\n');
  assert.equal(out.error, 'latex_failed');
  assert.match(out.lines[0].message, /not found/);
  assert.ok(!/root:/.test(JSON.stringify(out)));
});

test('security: pdfTeX\'s own file primitives can\'t read outside the folder', { skip: NO_TEX }, async function () {
  var out = await real().compile('\\documentclass{article}\\pdfcompresslevel=0\\begin{document}X\\pdffilesize{/etc/passwd}X[\\pdffiledump length 30 {/etc/passwd}]\\end{document}\n');
  assert.ok(out.pdf);
  assert.ok(!/root:/.test(out.pdf.toString('latin1')));
  assert.match(out.pdf.toString('latin1'), /XX/, 'the file size reads as empty');
});

['/tmp/write-on-escape.txt', '../write-on-escape.txt'].forEach(function (target) {
  test('security: \\openout to ' + target + ' is refused', { skip: NO_TEX }, async function () {
    var c = real();
    var out = await c.compile('\\documentclass{article}\\begin{document}\\immediate\\openout1=' + target + '\\immediate\\write1{x}\\immediate\\closeout1 hi\\end{document}\n');
    assert.equal(out.error, 'latex_failed');
    assert.match(out.lines[0].message, /can't write on file/);
    assert.equal(fs.existsSync('/tmp/write-on-escape.txt'), false);
    assert.equal(fs.existsSync(path.join(c.tmp, 'write-on-escape.txt')), false);
  });
});

test('security: a runaway loop is cut off at the time limit', { skip: NO_TEX }, async function () {
  var started = Date.now();
  var out = await real({ timeoutMs: 2000 }).compile('\\documentclass{article}\\begin{document}\\def\\x{\\x}\\x\\end{document}\n');
  assert.deepEqual(out, { error: 'compile_timeout' });
  assert.ok(Date.now() - started < 10000);
});

test('security: runaway recursion stops at TeX\'s own memory limit', { skip: NO_TEX }, async function () {
  var out = await real().compile('\\documentclass{article}\\begin{document}\\def\\a{x\\a x}\\a\\end{document}\n');
  assert.equal(out.error, 'latex_failed');
  assert.match(out.lines[0].message, /capacity exceeded/);
});

test('security: a huge output is cut off at the size limit', { skip: NO_TEX }, async function () {
  var out = await real({ maxBytes: 200 * 1024 }).compile('\\documentclass{article}\\begin{document}\\count1=0 \\loop\\advance\\count1 by 1 page \\the\\count1\\newpage\\ifnum\\count1<100000\\repeat\\end{document}\n');
  assert.deepEqual(out, { error: 'pdf_too_large' });
});
