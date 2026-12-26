'use strict';

// Starts the desktop app for a journey, within a time limit: an app that never gets ready ends the
// journey in words, and is closed, rather than holding the run until its job is cancelled.
var electronDriver = require('playwright')._electron;

var READY_MS = 60000;

/** What `promise` gives, or a rejection naming `what` once `ms` have passed. */
async function within(ms, what, promise) {
  var timer;
  var late = new Promise(function (_resolve, reject) {
    timer = setTimeout(function () { reject(new Error(what + ' took longer than ' + ms / 1000 + ' s')); }, ms);
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Launches Electron with `options` (Playwright's own limit is 30 s) and gives what `ready(app)` does, once it has. */
async function startApp(options, ready, readyMs) {
  var app = await electronDriver.launch(options);
  try {
    return await within(readyMs || READY_MS, 'getting the desktop app ready', ready(app));
  } catch (err) {
    app.process().kill('SIGKILL');
    throw err;
  }
}

module.exports = { startApp: startApp, within: within };
