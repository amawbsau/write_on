'use strict';

// A file and its handles as the File System Access API gives them, on a small disk in memory
// (ADR 0078): fileOf(name, text), with `outside(words)` for a change by another program and `fail`
// ({ getFile, permission, createWritable, write }) for the name of the error each throws; `held`, a
// promise, keeps a write from finishing.

function named(name) { return Object.assign(new Error(name), { name: name }); }

/** A file on the small disk, and handles to it: `file.fail` { getFile, permission, createWritable, write } name an error. */
function fileOf(name, text) {
  var file = { name: name, text: text, at: 1, reads: 0, writes: 0, aborted: 0, asked: [], fail: {} };
  function check(what) { if (file.fail[what]) throw named(file.fail[what]); }
  file.outside = function (words) { file.text = words; file.at += 1; };
  file.handle = function () {
    return {
      file: file,
      name: name,
      isSameEntry: function (other) { return Promise.resolve(other.file === file); },
      requestPermission: function (how) { file.asked.push(how.mode); return Promise.resolve(file.fail.permission || 'granted'); },
      getFile: async function () {
        check('getFile');
        var held = file.text;
        return { lastModified: file.at, size: held.length, text: function () { file.reads += 1; return Promise.resolve(held); } };
      },
      createWritable: async function () {
        check('createWritable');
        var next = '';
        return {
          write: async function (words) { check('write'); next += words; },
          close: async function () { await file.held; file.writes += 1; file.outside(next); if (file.closed) file.closed(); },
          abort: function () { file.aborted += 1; return Promise.reject(named('AbortError')); }
        };
      }
    };
  };
  return file;
}

module.exports = { fileOf: fileOf, named: named };
