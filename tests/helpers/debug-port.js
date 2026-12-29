'use strict';

// A started drafti.ng read through Chromium's own debugging port. Playwright drives Electron through
// --inspect, which the packaged app's fuses turn off (docs/adr/0087).
var spawn = require('node:child_process').spawn;

/** Start `executable`; resolves with { child, address, ended } once it listens, or rejects with what it said if it ends first, or (killing it) isn't listening after `limit` ms. */
function start(executable, args, env, limit) {
  var child = spawn(executable, (args || []).concat(['--remote-debugging-port=0']), { env: Object.assign({}, process.env, env) });
  var said = '';
  var ended = new Promise(function (resolve) { child.on('exit', resolve); });
  return new Promise(function (resolve, reject) {
    var late = limit && setTimeout(function () {
      child.kill();
      reject(new Error('the app was not listening after ' + limit + ' ms: ' + said));
    }, limit);
    child.on('exit', function () { clearTimeout(late); });
    child.on('error', reject);
    child.on('exit', function (code) { reject(Object.assign(new Error('the app ended (' + code + '): ' + said), { code: code, said: said })); });
    child.stdout.resume();
    child.stderr.on('data', function (d) {
      said += d;
      var found = /DevTools listening on ws:\/\/([^/]+)\//.exec(said);
      if (!found) return;
      clearTimeout(late);
      resolve({ child: child, address: found[1], ended: ended });
    });
  });
}

/** One command to the app's page; resolves with its result. */
async function toPage(address, method, params) {
  var pages = (await (await fetch('http://' + address + '/json/list')).json()).filter(function (p) { return p.type === 'page'; });
  if (!pages.length) throw new Error('no page yet');
  var socket = new WebSocket(pages[0].webSocketDebuggerUrl);
  await new Promise(function (resolve, reject) { socket.onopen = resolve; socket.onerror = reject; });
  try {
    var reply = await new Promise(function (resolve, reject) {
      socket.onmessage = function (m) { resolve(JSON.parse(m.data)); };
      socket.onclose = function () { reject(new Error('the page closed')); };
      socket.send(JSON.stringify({ id: 1, method: method, params: params }));
    });
    if (reply.error) throw new Error(reply.error.message);
    return reply.result;
  } finally {
    socket.close();
  }
}

/** Evaluates an expression in the app's page. */
async function inPage(address, expression) {
  var out = await toPage(address, 'Runtime.evaluate', { expression: expression, awaitPromise: true, returnByValue: true });
  if (out.exceptionDetails) throw new Error(JSON.stringify(out.exceptionDetails));
  return out.result.value;
}

/** Evaluates until the page answers with something true, or fails after 60 seconds with the last thing it said. */
async function until(address, expression) {
  var last;
  for (var end = Date.now() + 60000; Date.now() < end;) {
    try {
      last = await inPage(address, expression);
      if (last) return last;
    } catch (err) {
      last = err.message;
    }
    await new Promise(function (resolve) { setTimeout(resolve, 200); });
  }
  throw new Error('never true in the page: ' + expression + ' (last: ' + last + ')');
}

module.exports = { start: start, toPage: toPage, inPage: inPage, until: until };
