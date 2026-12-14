/*
 * Write_On Full Screen
 * The iPad full-screen tip (issue #21, slice U13). iPad Safari leaves element full screen when a
 * tap brings up the keyboard, so on an iPad the Full screen button keeps working and also says how
 * to get full screen that stays: the home-screen app. Every browser on an iPad is Safari's engine,
 * so the tip goes by the device. iPadOS reports a Mac (`MacIntel`) with touch points; older iPads
 * name themselves in the user agent. The home-screen app, Scriptable and the desktop app get no tip.
 */
(function (root) {
  'use strict';

  var TIP = 'On iPad, Add to Home Screen for full screen that stays while you type';

  function isIpad(nav) {
    if (/\biPad\b/.test(String(nav.userAgent || ''))) return true;
    return nav.platform === 'MacIntel' && nav.maxTouchPoints > 1;
  }

  function apart(env) {
    return Boolean(env.scriptable || env.electron || env.standaloneDisplay);
  }

  /**
   * The tip to show as the Full screen button is pressed, or null. `env` is
   * { navigator, standaloneDisplay, scriptable, electron }; `entering` is true unless the press
   * leaves full screen.
   */
  function tip(env, entering) {
    var nav = env.navigator || {};
    if (!entering || apart(env) || nav.standalone === true) return null;
    return isIpad(nav) ? TIP : null;
  }

  var WriteOnFullScreen = { TIP: TIP, tip: tip };

  root.WriteOnFullScreen = WriteOnFullScreen;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnFullScreen;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
