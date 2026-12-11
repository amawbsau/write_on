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

function samePage(a, b) {
  return a.protocol === b.protocol && a.host === b.host && a.pathname === b.pathname;
}

/** 'allow' (the app's own page), 'external' (open in the default app) or 'deny'. */
function navigationAction(url, appUrl) {
  var target = parse(url);
  var app = parse(appUrl);
  if (!target || !app) return 'deny';
  if (samePage(target, app)) return 'allow';
  return isExternalUrl(url) ? 'external' : 'deny';
}

module.exports = {
  isExternalUrl: isExternalUrl,
  navigationAction: navigationAction
};
