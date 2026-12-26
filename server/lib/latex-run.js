'use strict';

// PDF from LaTeX: one compile, inside its walls (docs/adr/0006, amendment "PDF from LaTeX").
// Each compile gets a fresh folder of its own, deleted afterwards whatever happens; pdfTeX runs
// there through prlimit (a cap on each file it writes, on its memory, no core dumps) and
// latex-walls.pl (it can open its own folder and TeX's files alone, docs/adr/0088), with the
// environment and arguments of latex.js, never as root, and is killed with its whole process
// group at the time limit. Without those walls nothing runs. The source and the log are read here and nowhere else: neither is
// kept or logged. The network wall is the container's (deploy/compose.yaml: `network_mode:
// none`), and so is the cap on the folder's total size (its tmpfs).
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var spawn = require('node:child_process').spawn;
var latex = require('./latex.js');

// Read here, by the worker: whoever the compile runs as needn't be able to.
var WALLS = fs.readFileSync(path.join(__dirname, 'latex-walls.pl'), 'utf8');
// How latex-walls.pl says that nothing ran.
var NOT_STARTED = 125;

var DEFAULTS = {
  command: ['pdflatex'],
  walls: WALLS,
  // Paths the compile may read besides TeX's (the tests' stand-in for pdfTeX is one).
  alsoRead: [],
  prlimit: 'prlimit',
  timeoutMs: 30000,
  maxBytes: 32 * 1024 * 1024,
  memoryBytes: 1024 * 1024 * 1024,
  passes: 3
};
var NO_PAGES = [{ line: null, message: 'LaTeX made no pages: is the draft empty?' }];

function kill(child) {
  try { process.kill(-child.pid, 'SIGKILL'); } catch (err) { /* already gone */ }
}

async function readText(file) {
  try { return await fs.promises.readFile(file, 'latin1'); } catch (err) { return ''; }
}

/** True when any file in the folder reached the size cap (prlimit stopped the write). */
async function atLimit(dir, maxBytes) {
  var names = await fs.promises.readdir(dir);
  var sizes = await Promise.all(names.map(function (name) { return fs.promises.stat(path.join(dir, name)); }));
  return sizes.some(function (s) { return s.size >= maxBytes; });
}

function createCompiler(options) {
  var o = Object.assign({}, DEFAULTS, { tmp: os.tmpdir() }, options);
  var user = latex.compileUser(process.getuid, process.getgid);

  /** One pdfTeX pass in `dir`, until it exits or the deadline: { code, timedOut }. */
  function runOnce(dir, deadline) {
    return new Promise(function (resolve, reject) {
      var inside = latex.walled(o.walls, latex.TEX_READS.concat(o.alsoRead), o.command.concat(latex.texArgs()));
      var args = ['--fsize=' + o.maxBytes, '--as=' + o.memoryBytes, '--core=0', '--'].concat(inside);
      var child = spawn(o.prlimit, args, Object.assign({ cwd: dir, env: latex.texEnv(dir), stdio: 'ignore', detached: true }, user));
      var timedOut = false;
      var timer = setTimeout(function () { timedOut = true; kill(child); }, Math.max(0, deadline - Date.now()));
      child.on('error', function (err) { clearTimeout(timer); reject(err); });
      child.on('close', function (code) { clearTimeout(timer); resolve({ code: code, timedOut: timedOut }); });
    });
  }

  async function pdfIn(dir) {
    try { return { pdf: await fs.promises.readFile(path.join(dir, 'main.pdf')) }; } catch (err) { return { error: 'latex_failed', lines: NO_PAGES }; }
  }

  /** What a pass came to, or null when LaTeX wants another and may have one. */
  async function outcomeOf(dir, exit, pass) {
    if (exit.timedOut) return { error: 'compile_timeout' };
    if (exit.code === NOT_STARTED) throw new Error('The compile did not start: LaTeX or its walls are missing (deploy/RUNBOOK.md, "If something breaks")');
    if (await atLimit(dir, o.maxBytes)) return { error: 'pdf_too_large' };
    var log = await readText(path.join(dir, 'main.log'));
    if (exit.code !== 0) return { error: 'latex_failed', lines: latex.errorLines(log) };
    if (latex.needsRerun(log) && pass < o.passes) return null;
    return pdfIn(dir);
  }

  async function passes(dir) {
    var deadline = Date.now() + o.timeoutMs;
    for (var pass = 1; ; pass += 1) {
      var outcome = await outcomeOf(dir, await runOnce(dir, deadline), pass);
      if (outcome) return outcome;
    }
  }

  /** A file or folder of the compile's, owned by whoever the compile runs as. */
  async function own(file) {
    await fs.promises.chown(file, user.uid, user.gid);
  }

  /** Writes the draft as main.tex and its images (names checked by latex.jobFromFiles) into images/. */
  async function writeJob(dir, tex, images) {
    await own(dir);
    await fs.promises.writeFile(path.join(dir, 'main.tex'), tex, { mode: 0o600 });
    await own(path.join(dir, 'main.tex'));
    await fs.promises.mkdir(path.join(dir, 'images'), { mode: 0o700 });
    await own(path.join(dir, 'images'));
    for (var image of images || []) {
      var file = path.join(dir, 'images', image.name);
      await fs.promises.writeFile(file, image.data, { mode: 0o600, flag: 'wx' });
      await own(file);
    }
  }

  /** Compiles a LaTeX source and its images: { pdf } or { error, lines? }; rejects when pdfTeX or its walls can't start. */
  async function compile(tex, images) {
    var dir = await fs.promises.mkdtemp(path.join(o.tmp, 'write-on-pdf-'));
    try {
      await writeJob(dir, tex, images);
      return await passes(dir);
    } finally {
      await fs.promises.rm(dir, { recursive: true, force: true });
    }
  }

  return { compile: compile, tmp: o.tmp };
}

module.exports = { createCompiler: createCompiler, DEFAULTS: DEFAULTS };
