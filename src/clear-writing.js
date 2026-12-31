/*
 * Write_On clear writing
 * A draft's switch for the clear writing checks (issue #42, slice CM1): the vague words, the opening
 * and the point first, the ending, something concrete, and GOV.UK's buzzwords. It lives in the draft's
 * own record (doc.meta.clearWriting), only while it is on, and it is all this module touches: a brief,
 * its other readers and the claims ticked as backed, stored before the brief was cut (docs/CUT.md),
 * stay in the record as they are. Pure: src/lab-places-ui.js draws the switch.
 */
(function (root) {
  'use strict';

  /** Whether the draft has the checks on. Off unless it says so. */
  function isOn(meta) {
    return Boolean(meta) && typeof meta === 'object' && meta.clearWriting === true;
  }

  /** Turn the checks on or off in the draft's own record; off leaves no key. */
  function set(meta, on) {
    if (on) meta.clearWriting = true;
    else delete meta.clearWriting;
  }

  var WriteOnClearWriting = {
    isOn: isOn,
    set: set
  };

  root.WriteOnClearWriting = WriteOnClearWriting;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnClearWriting;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
