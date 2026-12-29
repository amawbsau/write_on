'use strict';

// Who may call main through the preload bridge, and with what (issue #129, ADR 0087). Every call the
// page can make has a row here: one without a row is refused, and so is one from any frame but the
// app's own page, or with anything the row doesn't name. main.js registers each through answerPage.
var navigation = require('./navigation.js');

var METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
// What a request is addressed and framed by is main's to say, not the page's.
var MAIN_HEADERS = /^(host|connection|content-length|transfer-encoding|te|trailer|upgrade|expect|keep-alive|proxy-.*)$/i;
var ACTIONS = [
  'inspect', 'reload', 'print', 'toggleFullScreen', 'leaveFullScreen', 'setFramelessWindow', 'getWindowState',
  'setTitleBarColors', 'minimize', 'maximize', 'close', 'zoomIn', 'zoomOut', 'resetZoom', 'goalProgress',
  'openRecent'
];

function nothing(v) { return v === undefined; }
function anything() { return true; }
function text(v) { return typeof v === 'string'; }
function yesOrNo(v) { return typeof v === 'boolean'; }
function place(v) { return Number.isFinite(v); }
function object(v) { return Boolean(v) && typeof v === 'object' && !Array.isArray(v); }

function maybe(rule) {
  return function (v) { return v === undefined || v === null || rule(v); };
}

function oneOf(values) {
  return function (v) { return values.indexOf(v) !== -1; };
}

function listOf(rule) {
  return function (v) { return Array.isArray(v) && v.every(rule); };
}

/** An object holding only these fields, each as its rule says. */
function fields(rules) {
  return function (v) {
    return object(v) &&
      Object.keys(v).every(function (k) { return Object.prototype.hasOwnProperty.call(rules, k); }) &&
      Object.keys(rules).every(function (k) { return rules[k](v[k]); });
  };
}

function headers(v) {
  return object(v) && Object.keys(v).every(function (name) { return !MAIN_HEADERS.test(name) && text(v[name]); });
}

var REQUEST = fields({
  url: text,
  options: maybe(fields({ method: maybe(oneOf(METHODS)), headers: maybe(headers), body: maybe(text), bodyBase64: maybe(text) }))
});

var CALLS = {
  'writeon:openFile': nothing,
  'writeon:saveFile': fields({ filePath: maybe(text), defaultName: maybe(text), content: maybe(text) }),
  'writeon:exportFile': fields({ format: maybe(text), defaultName: maybe(text), content: maybe(text), bytes: maybe(Array.isArray) }),
  'writeon:activeFile': maybe(text),
  'writeon:showInFolder': nothing,
  'writeon:loadChangedFile': nothing,
  'writeon:aiRequest': REQUEST,
  'writeon:httpRequest': REQUEST,
  'writeon:openExternal': text,
  'writeon:startLinkedinOAuth': fields({ authUrl: text }),
  'writeon:readClipboardText': nothing,
  'writeon:writeClipboardText': maybe(text),
  'writeon:showNativeContextMenu': maybe(fields({ x: maybe(place), y: maybe(place) })),
  'writeon:addSpellWord': text,
  'writeon:setSpellcheck': yesOrNo,
  'writeon:spelling': nothing,
  'writeon:setSpellLanguages': listOf(text),
  'writeon:about': nothing,
  'writeon:setMenu': anything, // app-menu.js keeps of it only what a menu is
  'writeon:windowAction': fields({ action: oneOf(ACTIONS), payload: maybe(object) }) // each action reads its own numbers and colours
};

/** Whether a frame (Electron's WebFrameMain, or null once it has gone) is the app's own page itself, not a frame in it. */
function isAppPage(frame, appUrl) {
  return Boolean(frame) && !frame.parent && navigation.navigationAction(frame.url, appUrl) === 'allow';
}

/** Why a call is refused, or null when it may be answered. */
function refusal(channel, frame, payload, appUrl) {
  if (!Object.prototype.hasOwnProperty.call(CALLS, channel)) return 'drafti.ng has no such call: ' + channel;
  if (!isAppPage(frame, appUrl)) return channel + ' is answered only to the app\'s own page.';
  return CALLS[channel](payload) ? null : channel + ' was called with something it doesn\'t take.';
}

module.exports = { CALLS: Object.keys(CALLS), isAppPage: isAppPage, refusal: refusal };
