'use strict';

// How the compile tests run fake-tex.js in place of pdfTeX (options for latex-run.js's createCompiler): it is Node and
// a script, inside the same walls as pdfTeX, so its compiles may read those too, and the settings Node starts with.
var path = require('node:path');

var command = [process.execPath, path.join(__dirname, 'fake-tex.js')];

module.exports = { command: command, alsoRead: command.concat('/etc/ssl') };
