'use strict';

// The server stands alone (docs/adr/0006, "Independence"): it can be split into its own
// repository with `git subtree split`, and the page and the desktop app never depend on it.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var isBuiltin = require('node:module').isBuiltin;

var SERVER = path.resolve(__dirname, '..');
var ROOT = path.resolve(SERVER, '..');

function jsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).reduce(function (acc, entry) {
    var full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? acc : acc.concat(jsFiles(full));
    return entry.name.endsWith('.js') ? acc.concat(full) : acc;
  }, []);
}

function requires(file) {
  var source = fs.readFileSync(file, 'utf8');
  var out = [];
  var re = /require\(\s*['"]([^'"]+)['"]\s*\)/g;
  var m;
  while ((m = re.exec(source))) out.push(m[1]);
  return out;
}

test('server code requires only Node built-ins, its own files and its declared dependencies', function () {
  var declared = Object.keys(require('../package.json').dependencies || {});
  var problems = [];
  jsFiles(SERVER).filter(function (f) { return f.indexOf(path.join(SERVER, 'test')) !== 0; }).forEach(function (file) {
    requires(file).forEach(function (spec) {
      if (spec.startsWith('.')) {
        var target = path.resolve(path.dirname(file), spec);
        if (target.indexOf(SERVER + path.sep) !== 0) problems.push(path.relative(ROOT, file) + ' reaches outside server/: ' + spec);
        return;
      }
      // isBuiltin, not builtinModules: node:sqlite exists only with its prefix.
      if (isBuiltin(spec)) return;
      var pkg = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
      if (declared.indexOf(pkg) === -1) problems.push(path.relative(ROOT, file) + ' requires undeclared ' + spec);
    });
  });
  assert.deepEqual(problems, []);
});

test('the page, the desktop app and the build scripts never require the server', function () {
  var problems = [];
  ['src', 'electron', 'scripts'].forEach(function (dir) {
    jsFiles(path.join(ROOT, dir)).forEach(function (file) {
      requires(file).forEach(function (spec) {
        if (/(^|\/)server(\/|$)/.test(spec)) problems.push(path.relative(ROOT, file) + ': ' + spec);
      });
    });
  });
  assert.deepEqual(problems, []);
});

test('the server ships no dependency without a lockfile entry', function () {
  var lock = require('../package-lock.json');
  var declared = Object.keys(require('../package.json').dependencies || {});
  declared.forEach(function (name) {
    assert.ok(lock.packages['node_modules/' + name], name + ' is in server/package-lock.json');
  });
  assert.equal(lock.name, 'write-on-server');
});

test('no fixture holds a key, certificate or token: tests make theirs when they run', function () {
  var problems = [];
  [path.join(SERVER, 'test'), path.join(ROOT, 'tests')].forEach(function (dir) {
    fs.readdirSync(dir, { recursive: true }).forEach(function (name) {
      var file = path.join(dir, name);
      if (name.indexOf('node_modules') !== -1 || !fs.statSync(file).isFile() || fs.statSync(file).size > 2000000) return;
      var text = fs.readFileSync(file, 'latin1');
      if (/-----BEGIN [A-Z ]*(PRIVATE KEY|CERTIFICATE)-----/.test(text)) problems.push(path.relative(ROOT, file) + ' holds a PEM key or certificate');
      if (/__Host-write_on=[A-Za-z0-9_-]{43}/.test(text)) problems.push(path.relative(ROOT, file) + ' holds a session id');
      if (/#invite=[A-Za-z0-9_-]{43}/.test(text)) problems.push(path.relative(ROOT, file) + ' holds an invitation token');
    });
  });
  assert.deepEqual(problems, []);
});
