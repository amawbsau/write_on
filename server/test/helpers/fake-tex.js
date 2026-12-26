'use strict';

// A stand-in for pdfTeX, so the compile's every path runs where TeX Live isn't installed (CI's
// checks). It reads main.tex from the folder it runs in and does what a line `%FAKE <what>`
// says: ok, rerun (asks for a second pass once), fail, nolog (fails before writing a log), empty (no pages), loop (never ends),
// huge (writes past the size limit), images (prints the images it was given), env (prints its environment and who it runs as into the
// PDF), args (prints its arguments), open (tries each path in the file `paths`: what reading, listing and
// writing it came to).
var fs = require('node:fs');

var tex = fs.readFileSync('main.tex', 'utf8');
var what = (/%FAKE (\w+)/.exec(tex) || [])[1];

function pdf(text) {
  fs.writeFileSync('main.log', 'Output written on main.pdf (1 page).\n');
  fs.writeFileSync('main.pdf', '%PDF-1.5\n' + (text || 'fake') + '\n%%EOF\n');
}

var actions = {
  ok: function () { pdf(); },
  rerun: function () {
    var pass = fs.existsSync('main.aux') ? Number(fs.readFileSync('main.aux', 'utf8')) + 1 : 1;
    fs.writeFileSync('main.aux', String(pass));
    if (pass === 1) fs.writeFileSync('main.log', 'LaTeX Warning: Label(s) may have changed. Rerun to get cross-references right.\n');
    else pdf('pass ' + pass);
  },
  fail: function () {
    fs.writeFileSync('main.log', './main.tex:3: Undefined control sequence.\nl.3 my private draft \\oops\n');
    process.exitCode = 1;
  },
  nolog: function () { process.exitCode = 1; },
  empty: function () { fs.writeFileSync('main.log', 'No pages of output.\n'); },
  loop: function () { for (;;) { /* runaway */ } },
  huge: function () {
    var chunk = Buffer.alloc(64 * 1024, 120);
    for (;;) fs.appendFileSync('main.pdf', chunk);
  },
  env: function () { pdf(JSON.stringify({ env: process.env, uid: process.getuid() })); },
  images: function () {
    pdf(JSON.stringify(fs.readdirSync('images').map(function (n) { return [n, fs.readFileSync('images/' + n, 'utf8'), fs.statSync('images/' + n).mode & 0o777]; })));
  },
  open: function () {
    var attempt = function (what) { try { what(); return 'done'; } catch (err) { return err.code; } };
    pdf(JSON.stringify(fs.readFileSync('images/paths.png', 'utf8').split('\n').map(function (file) {
      return [attempt(function () { fs.readFileSync(file); }), attempt(function () { fs.readdirSync(file); }), attempt(function () { fs.appendFileSync(file, 'x'); })];
    })));
  },
  args: function () { pdf(JSON.stringify(process.argv.slice(2))); }
};

actions[what]();
