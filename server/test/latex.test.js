'use strict';

// The pure side of PDF from LaTeX (docs/adr/0006, amendment "PDF from LaTeX"): what a request may
// carry, how pdfTeX is run, the error lines the author gets back (never the source), and the
// queue that keeps one compile at a time.
var test = require('node:test');
var assert = require('node:assert/strict');
var latex = require('../lib/latex.js');

test('a job is { tex } as text or { zip } as base64; anything else is bad_tex or bad_zip', function () {
  assert.deepEqual(latex.checkJob({ tex: '\\documentclass{article}' }), { type: 'tex', data: Buffer.from('\\documentclass{article}') });
  assert.deepEqual(latex.checkJob({ zip: Buffer.from('PK zip').toString('base64') }), { type: 'zip', data: Buffer.from('PK zip') });
  [{}, { tex: '' }, { tex: '   ' }, { tex: 3 }, { tex: ['x'] }].forEach(function (body) {
    assert.throws(function () { latex.checkJob(body); }, function (err) { return err.status === 400 && err.code === 'bad_tex'; });
  });
  [{ zip: '' }, { zip: 'not base64!' }, { zip: 5 }, { tex: 'x', zip: 'UEs=' }].forEach(function (body) {
    assert.throws(function () { latex.checkJob(body); }, function (err) { return err.status === 400 && err.code === 'bad_zip'; });
  });
});

test('a job holds only `tex` or `zip`: a body with anything else is bad_tex', function () {
  [{ tex: 'x', name: 'draft.tex' }, { zip: 'UEs=', images: [] }].forEach(function (body) {
    assert.throws(function () { latex.checkJob(body); }, function (err) { return err.status === 400 && err.code === 'bad_tex'; });
  });
});

function file(name, data) {
  return { name: name, data: Buffer.from(data || 'x') };
}

test('a zip\'s files become the job: its one .tex and its images', function () {
  var job = latex.jobFromFiles([file('My draft.tex', '\\documentclass{article}'), file('images/a.png'), file('images/b-1.JPG'), file('images/c.jpeg')]);
  assert.equal(job.tex, '\\documentclass{article}');
  assert.deepEqual(job.images.map(function (i) { return i.name; }), ['a.png', 'b-1.JPG', 'c.jpeg']);
});

test('security: a zip with no .tex, two, or anything but images under images/ is refused', function () {
  [
    [[file('images/a.png')], /no \.tex/],
    [[file('a.tex'), file('b.tex')], /more than one \.tex/],
    [[file('a.tex'), file('notes.txt')], /notes\.txt/],
    [[file('a.tex'), file('a.png')], /a\.png/],
    [[file('a.tex'), file('images/x.pdf')], /x\.pdf/],
    [[file('a.tex'), file('images/sub/a.png')], /sub/],
    [[file('a.tex'), file('images/.hidden.png')], /hidden/],
    [[file('sub/a.tex')], /no \.tex file at its top level/]
  ].forEach(function (c) {
    assert.throws(function () { latex.jobFromFiles(c[0]); }, function (err) {
      assert.equal(err.code, 'bad_zip');
      assert.match(err.reason, c[1]);
      return true;
    });
  });
});

test('security: pdfTeX runs with shell escape off, non-interactive, halting on the first error', function () {
  var args = latex.texArgs();
  assert.ok(args.indexOf('-no-shell-escape') !== -1);
  assert.ok(args.indexOf('-interaction=nonstopmode') !== -1);
  assert.ok(args.indexOf('-halt-on-error') !== -1);
  assert.equal(args[args.length - 1], 'main.tex');
  assert.ok(!args.some(function (a) { return /shell-escape$/.test(a) && a !== '-no-shell-escape'; }));
});

test('security: the environment is built from nothing: paranoid reads and writes, no shell, no font making, home in the folder', function () {
  var env = latex.texEnv('/tmp/job');
  assert.equal(env.openin_any, 'p');
  assert.equal(env.openout_any, 'p');
  assert.equal(env.shell_escape, 'f');
  assert.equal(env.HOME, '/tmp/job');
  ['MKTEXPK', 'MKTEXTFM', 'MKTEXMF', 'MKTEXTEX', 'MKTEXFMT'].forEach(function (name) { assert.equal(env[name], '0', name); });
  assert.deepEqual(Object.keys(env).filter(function (k) { return /KEY|SECRET|TOKEN/.test(k); }), []);
  assert.equal(env.PATH, '/usr/local/bin:/usr/bin:/bin');
});

test('error lines: the message and its line in the draft, never the source text around it', function () {
  var log = [
    'This is pdfTeX, Version 3.14',
    './main.tex:12: Undefined control sequence.',
    'l.12 my secret draft \\foo',
    '                        bar',
    './main.tex:12:  ==> Fatal error occurred, no output PDF file produced!',
    '! Emergency stop.',
    '/usr/share/texlive/texmf-dist/tex/latex/tufte-latex/tufte-common.def:99: Package x Error: bad.',
    '!pdfTeX error: pdflatex (file ectt1000): Font ectt1000 at 600 not found',
    '! LaTeX Error: File `missing.sty\' not found.'
  ].join('\n');
  assert.deepEqual(latex.errorLines(log), [
    { line: 12, message: 'Undefined control sequence.' },
    { line: null, message: 'Package x Error: bad.' },
    { line: null, message: 'pdfTeX error: pdflatex (file ectt1000): Font ectt1000 at 600 not found' },
    { line: null, message: 'LaTeX Error: File `missing.sty\' not found.' }
  ]);
  assert.ok(!JSON.stringify(latex.errorLines(log)).includes('secret'));
});

test('error lines: at most ten, each at most 200 characters, repeats once; a log with none says so', function () {
  var many = [];
  for (var i = 1; i <= 15; i += 1) many.push('./main.tex:' + i + ': Undefined control sequence.');
  many.push('./main.tex:1: Undefined control sequence.');
  many.push('./main.tex:2: ' + 'x'.repeat(500));
  var lines = latex.errorLines(many.join('\n'));
  assert.equal(lines.length, 10);
  assert.equal(latex.errorLines('./main.tex:2: ' + 'x'.repeat(500))[0].message.length, 200);
  assert.deepEqual(latex.errorLines('no errors here'), [{ line: null, message: 'LaTeX stopped without saying why.' }]);
});

test('a rerun is needed when LaTeX says labels or references changed', function () {
  assert.equal(latex.needsRerun('LaTeX Warning: Label(s) may have changed. Rerun to get cross-references right.'), true);
  assert.equal(latex.needsRerun('Package rerunfilecheck Warning: File `main.out\' has changed. Rerun to get outlines right'), true);
  assert.equal(latex.needsRerun('Output written on main.pdf (1 page).'), false);
});

test('the compile runs as nobody when the worker is root, and as itself otherwise', function () {
  assert.deepEqual(latex.compileUser(function () { return 0; }, function () { return 0; }), { uid: 65534, gid: 65534 });
  assert.deepEqual(latex.compileUser(function () { return 1000; }, function () { return 1001; }), { uid: 1000, gid: 1001 });
});

function deferred() {
  var d = {};
  d.promise = new Promise(function (resolve, reject) { d.resolve = resolve; d.reject = reject; });
  return d;
}

test('the queue runs one job at a time, in order', async function () {
  var q = latex.createQueue({ waiting: 3 });
  var order = [];
  var first = deferred();
  var a = q.run(function () { order.push('a start'); return first.promise.then(function () { order.push('a end'); return 'A'; }); });
  var b = q.run(function () { order.push('b start'); return Promise.resolve('B'); });
  await new Promise(setImmediate);
  assert.deepEqual(order, ['a start']);
  assert.equal(q.size(), 2);
  first.resolve();
  assert.equal(await a, 'A');
  assert.equal(await b, 'B');
  assert.deepEqual(order, ['a start', 'a end', 'b start']);
  assert.equal(q.size(), 0);
});

test('a full queue refuses at once with busy; a failed job does not stop the next', async function () {
  var q = latex.createQueue({ waiting: 1 });
  var hold = deferred();
  var a = q.run(function () { return hold.promise; });
  var b = q.run(function () { return Promise.resolve('B'); });
  await assert.rejects(q.run(function () { return Promise.resolve('C'); }), function (err) { return err.code === 'busy'; });
  hold.reject(new Error('boom'));
  await assert.rejects(a, /boom/);
  assert.equal(await b, 'B');
});
