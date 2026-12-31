/*
 * Write_On goals sync
 * The habit settings follow the account (issue #23, W12a; docs/adr/0017). Signed in on the hosted app,
 * Settings › Habits (sprints, the nudge and its pause, where you left off,
 * the starter) is kept with the account (GET and PUT /api/settings/goals), and every
 * device signed in to it follows it, as the AI choice does (src/ai-choice.js): at sign-in the
 * account's goals are applied here, or, when the account has none yet, this device's are sent up; a
 * change made here is sent. Only these fields leave the page; the look and feel and every other
 * setting stay on the device. The offline page never uses this.
 *
 * The record also holds the settings of the daily goal, its bar and confetti, the chain calendar,
 * milestones and the weekly recap, which were cut (docs/CUT.md). It is replaced whole on each save,
 * so they stay in FIELDS and are carried as stored.
 * Pure: the page passes in the API client (WriteOnAccount.client).
 */
(function (root) {
  'use strict';

  var Account = root.WriteOnAccount || (typeof require === 'function' ? require('./account.js') : null);

  var FIELDS = ['dailyGoal', 'goalBar', 'goalConfetti', 'chainCalendar', 'chainRestDays', 'chainFreezes', 'chainBy',
    'chainWeekDays', 'sprints', 'nudge', 'nudgeAfter', 'milestones', 'weeklyRecap', 'leftOff', 'leftOffChosen', 'starter'];
  var ROUTE = '/api/settings/goals';

  function isFlag(value) { return typeof value === 'boolean'; }

  function whole(min, max) {
    return function (value) { return Number.isInteger(value) && value >= min && value <= max; };
  }

  function isDays(value) {
    return Array.isArray(value) && value.every(whole(0, 6)) &&
      value.every(function (day, i) { return value.indexOf(day) === i; });
  }

  // The cut fields, each with what the server accepts for it (server/lib/goals.js).
  var CUT = {
    dailyGoal: whole(0, 100000), goalBar: isFlag, goalConfetti: isFlag,
    chainCalendar: isFlag, chainRestDays: isDays, chainFreezes: whole(0, 2),
    chainBy: function (value) { return value === 'day' || value === 'week'; },
    chainWeekDays: whole(1, 7), milestones: isFlag, weeklyRecap: isFlag
  };

  var FOLLOWING = 'Signed in, your Habits settings follow your account on every device you sign in on.';
  var OFFLINE = 'Can’t reach drafti.ng’s server, so your Habits settings weren’t kept with your account. They’re kept on this device.';
  var SIGNED_OUT = 'You’ve been signed out, so your Habits settings weren’t kept with your account. Sign in again.';
  var FAILED = 'Your Habits settings couldn’t be kept with your account just now. They’re kept on this device.';

  var failure = Account.failureWith({ offline: OFFLINE, signedOut: SIGNED_OUT, other: FAILED });

  function copy(value) {
    return Array.isArray(value) ? value.slice() : value;
  }

  /**
   * A cut field the server would refuse (a damaged store) takes a new writer's value from `fresh`,
   * so that it can't stop the other settings being saved. Every other value is left as it is.
   */
  function mend(settings, fresh) {
    Object.keys(CUT).forEach(function (name) {
      if (!CUT[name](settings[name])) settings[name] = copy(fresh[name]);
    });
  }

  /** The record's fields of `settings` (copied), and nothing else. */
  function of(settings) {
    var s = settings || {};
    var out = {};
    FIELDS.forEach(function (name) { if (name in s) out[name] = copy(s[name]); });
    return out;
  }

  function same(a, b) {
    return Boolean(a && b) && JSON.stringify(of(a)) === JSON.stringify(of(b));
  }

  /** What to do at sign-in: apply the account's goals here, or send this device's when the account has none. */
  function atSignIn(accountGoals, here) {
    if (accountGoals) return same(accountGoals, here) ? {} : { apply: accountGoals };
    return here ? { send: here } : {};
  }

  /** The account's answer as { ok: true, goals } (null when it has none), or a failure. */
  function answer(result) {
    var json = result.json;
    if (result.status !== 200 || !json || !('goals' in json)) return failure(result);
    return { ok: true, goals: json.goals };
  }

  function read(api) {
    return api.get(ROUTE).then(answer);
  }

  function save(api, settings) {
    return api.put(ROUTE, { goals: of(settings) }).then(answer);
  }

  /** The line under Habits: signed in, that they follow the account, or why they weren't kept. */
  function note(signedIn, message) {
    if (!signedIn) return '';
    return message || FOLLOWING;
  }

  var WriteOnGoalsSync = {
    FIELDS: FIELDS,
    mend: mend,
    of: of,
    same: same,
    atSignIn: atSignIn,
    read: read,
    save: save,
    note: note
  };

  root.WriteOnGoalsSync = WriteOnGoalsSync;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnGoalsSync;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
