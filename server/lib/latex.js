'use strict';

// PDF from LaTeX, the pure side (docs/adr/0006, amendment "PDF from LaTeX"): what a request may
// carry, the walls pdfTeX runs inside (its arguments and an environment built from nothing),
// the error lines the author gets back, and the queue that keeps one compile at a time.
// latex-run.js runs pdfTeX with these; pdf-worker.js serves it.
var http = require('./http.js');

var HttpError = http.HttpError;

var MAX_LINES = 10;
var MAX_MESSAGE = 200;
// The fixed lines pdfTeX adds after an error: they say nothing the first line didn't.
var NOISE = /==> Fatal error occurred|^Emergency stop\.$/;
var FILE_LINE = /^(.+?):(\d+): (.+)$/;
var BANG = /^! ?(.+)$/;
var RERUN = /Rerun to get|Label\(s\) may have changed|Rerun LaTeX/;
var NOBODY = 65534;

var BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
var TEX_NAME = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,99}\.tex$/;
var IMAGE_NAME = /^images\/([A-Za-z0-9][A-Za-z0-9._-]{0,99}\.(png|jpe?g))$/i;

// A job's fields (src/latex-bundle.js pdfBody sends one of them); a body with any other is bad_tex
// (stream #186, owner decision Q2).
var BODIES = { job: { optional: ['tex', 'zip'] } };

function badZip(reason) {
  return Object.assign(new HttpError(400, 'bad_zip'), { reason: reason });
}

/**
 * The request's job: `{ tex }`, the LaTeX as a string, or `{ zip }`, the page's export as a
 * zip in base64 (the .tex and its images). The zip is read by the worker, inside its walls.
 */
function checkJob(body) {
  http.fields(body, BODIES.job, 'bad_tex');
  if (body.zip === undefined) {
    if (typeof body.tex !== 'string' || body.tex.trim() === '') throw new HttpError(400, 'bad_tex');
    return { type: 'tex', data: Buffer.from(body.tex, 'utf8') };
  }
  if (body.tex !== undefined || typeof body.zip !== 'string' || !BASE64.test(body.zip)) throw badZip('send the zip as base64, alone');
  return { type: 'zip', data: Buffer.from(body.zip, 'base64') };
}

/** A zip's files (zip.js) as a job: its one .tex at the top, and images only in images/. */
function jobFromFiles(files) {
  var texs = files.filter(function (f) { return TEX_NAME.test(f.name); });
  if (texs.length === 0) throw badZip('the zip holds no .tex file at its top level');
  if (texs.length > 1) throw badZip('the zip holds more than one .tex file');
  var images = files.filter(function (f) { return f !== texs[0]; }).map(function (f) {
    var image = IMAGE_NAME.exec(f.name);
    if (!image) throw badZip('the zip holds ' + f.name + ': only the .tex and PNG or JPEG images in images/ are allowed');
    return { name: image[1], data: f.data };
  });
  return { tex: texs[0].data.toString('utf8'), images: images };
}

/** pdfTeX's arguments: no shell escape, never waiting for input, stopping at the first error. */
function texArgs() {
  return ['-no-shell-escape', '-interaction=nonstopmode', '-halt-on-error', '-file-line-error', 'main.tex'];
}

/**
 * The compile's whole environment, built from nothing so no setting or secret of the worker's
 * reaches it. kpathsea reads these over texmf.cnf: `p` (paranoid) refuses to read or write
 * dot files, absolute paths and `..`, so pdfTeX opens only its own folder and the TeX tree;
 * `shell_escape=f` turns \write18 off a second time; MKTEX*=0 stops it starting the font
 * makers, its only other way to run a program.
 */
function texEnv(dir) {
  return {
    PATH: '/usr/local/bin:/usr/bin:/bin',
    HOME: dir,
    TEXMFVAR: dir,
    LANG: 'C.UTF-8',
    openin_any: 'p',
    openout_any: 'p',
    shell_escape: 'f',
    MKTEXPK: '0',
    MKTEXTFM: '0',
    MKTEXMF: '0',
    MKTEXTEX: '0',
    MKTEXFMT: '0'
  };
}

/**
 * What a compile may open besides its own folder, to read and run (docs/adr/0088): the machine's programs and
 * libraries, and TeX Live's own files as Debian lays them out. Not the app, its settings, /proc, /etc/passwd or /tmp.
 */
var TEX_READS = ['/usr/bin', '/usr/lib', '/usr/lib64', '/lib', '/lib64', '/etc/ld.so.cache', '/etc/texmf', '/var/lib/texmf',
  '/usr/share/texlive', '/usr/share/texmf', '/usr/share/fonts', '/usr/local/share/texmf'];

/** The command that raises the walls round a compile in the folder it starts in and then becomes `command` (latex-walls.pl is `program`). */
function walled(program, reads, command) {
  return ['setpriv', '--no-new-privs', '--', 'perl', '-e', program, '--'].concat(reads, '--', command);
}

/** One error line: its line number when it is in the draft itself, and the message alone. */
function errorOf(text) {
  var at = FILE_LINE.exec(text);
  if (at) return { line: at[1] === './main.tex' ? Number(at[2]) : null, message: at[3] };
  var bang = BANG.exec(text);
  return bang ? { line: null, message: bang[1] } : null;
}

/**
 * The errors in pdfTeX's log, for the author: each message and its line in the draft, at most
 * ten. The lines pdfTeX prints after an error quote the source, so they never come back.
 */
function errorLines(log) {
  var seen = new Set();
  var out = [];
  String(log).split(/\r?\n/).forEach(function (text) {
    var err = errorOf(text);
    if (!err || NOISE.test(err.message) || out.length >= MAX_LINES) return;
    err.message = err.message.slice(0, MAX_MESSAGE);
    var key = err.line + ' ' + err.message;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(err);
  });
  return out.length ? out : [{ line: null, message: 'LaTeX stopped without saying why.' }];
}

/** True when LaTeX asks for another pass (labels, references, outlines). */
function needsRerun(log) {
  return RERUN.test(log);
}

/** Who the compile runs as: the worker's own user, never root; a root worker hands it to `nobody`. */
function compileUser(getuid, getgid) {
  return getuid() === 0 ? { uid: NOBODY, gid: NOBODY } : { uid: getuid(), gid: getgid() };
}

/** One job at a time, at most `waiting` more in line; past that, an error with code `busy`. */
function createQueue(options) {
  var waiting = options.waiting;
  var tail = Promise.resolve();
  var count = 0;

  function run(job) {
    if (count > waiting) return Promise.reject(Object.assign(new Error('busy'), { code: 'busy' }));
    count += 1;
    var result = tail.then(job);
    tail = result.then(release, release);
    return result;
  }
  function release() { count -= 1; }

  return { run: run, size: function () { return count; } };
}

module.exports = {
  BODIES: BODIES,
  checkJob: checkJob,
  jobFromFiles: jobFromFiles,
  texArgs: texArgs,
  texEnv: texEnv,
  TEX_READS: TEX_READS,
  walled: walled,
  errorLines: errorLines,
  needsRerun: needsRerun,
  compileUser: compileUser,
  createQueue: createQueue
};
