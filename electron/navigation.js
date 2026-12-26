'use strict';

// Where the Electron window may go. The window shows only the app's own page; web links go to
// the default browser; everything else is refused, so no other page ever receives the preload
// bridge (Electron's security checklist: limit navigation and the creation of new windows).

var EXTERNAL_PROTOCOLS = ['http:', 'https:', 'mailto:'];

function parse(url) {
  try {
    return new URL(String(url));
  } catch (_) {
    return null;
  }
}

/** True for a link that may be handed to the default browser or mail app. */
function isExternalUrl(url) {
  var parsed = parse(url);
  return Boolean(parsed) && EXTERNAL_PROTOCOLS.indexOf(parsed.protocol) !== -1;
}

/** A path as it reads, however its characters were written: Node and Chromium encode a few differently (^, [, '). */
function pathOf(url) {
  try {
    return decodeURI(url.pathname);
  } catch (_) {
    return url.pathname;
  }
}

function samePage(a, b) {
  return a.protocol === b.protocol && a.host === b.host && pathOf(a) === pathOf(b);
}

/** 'allow' (the app's own page), 'external' (open in the default app) or 'deny'. */
function navigationAction(url, appUrl) {
  var target = parse(url);
  var app = parse(appUrl);
  if (!target || !app) return 'deny';
  if (samePage(target, app)) return 'allow';
  return isExternalUrl(url) ? 'external' : 'deny';
}

// What the page itself uses, by Electron's names: the clipboard (copying from the page, and pasting
// in the drawing canvas) and asking that the drafts are not cleared under storage pressure. The
// rest (camera, microphone, geolocation, notifications, devices, screen capture…) is refused.
var PERMISSIONS = ['clipboard-read', 'clipboard-sanitized-write', 'persistent-storage'];

/** Whether a permission is given: only one the app uses, and never to a frame inside the page. */
function permissionAllowed(permission, isMainFrame) {
  return isMainFrame !== false && PERMISSIONS.indexOf(permission) !== -1;
}

/** Whether a download may go on: only a file the page made itself (export-ui.js), never one from an address. */
function downloadAllowed(url) {
  return /^blob:file:\/\/\//.test(String(url));
}

module.exports = {
  permissionAllowed: permissionAllowed,
  downloadAllowed: downloadAllowed,
  isExternalUrl: isExternalUrl,
  navigationAction: navigationAction
};
