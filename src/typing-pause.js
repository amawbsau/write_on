/*
 * Write_On Typing Pause
 * Whole-draft work waits for a pause in typing (review of 23 December 2026, ED-03 A). A keystroke
 * updates the paragraph being typed in and asks for the rest `soon()`: the word count, the Lab's
 * badge and the checks, which read every paragraph. Each keystroke puts that off again, so it runs
 * once, about 300 ms after typing stops. Anything that needs it sooner (a save to a file, an
 * export, a publish, a view switch, the Lab opening) calls `now()` first; `cancel()` is for the
 * work itself, when it runs for another reason.
 */
(function (root) {
  'use strict';

  var WAIT_MS = 300;

  /** `options` is { wait, run, set, clear }: `set` and `clear` as setTimeout and clearTimeout. */
  function create(options) {
    var timer = null;

    function cancel() {
      if (timer === null) return;
      options.clear(timer);
      timer = null;
    }

    function fire() {
      timer = null;
      options.run();
    }

    function soon() {
      cancel();
      timer = options.set(fire, options.wait);
    }

    /** Do waiting work at once. True when there was some. */
    function now() {
      if (timer === null) return false;
      cancel();
      options.run();
      return true;
    }

    function pending() {
      return timer !== null;
    }

    return { soon: soon, now: now, cancel: cancel, pending: pending };
  }

  var WriteOnTypingPause = { WAIT_MS: WAIT_MS, create: create };

  root.WriteOnTypingPause = WriteOnTypingPause;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnTypingPause;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
