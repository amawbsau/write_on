'use strict';

// A draft's switch for the clear writing checks (issue #42, slice CM1): on only when the draft says so,
// and the only thing the switch touches, so what the cut brief left in the draft stays (docs/CUT.md).
var test = require('node:test');
var assert = require('node:assert/strict');
var ClearWriting = require('../src/clear-writing.js');

test('the checks are off unless the draft has them on', function () {
  [undefined, null, 'yes', {}, { clearWriting: 'true' }, { clearWriting: 1 }, { brief: { oneThing: 'Warm rooms' } }].forEach(function (meta) {
    assert.equal(ClearWriting.isOn(meta), false, JSON.stringify(meta));
  });
  assert.equal(ClearWriting.isOn({ clearWriting: true }), true);
});

test('turned on it stores true, turned off nothing, and everything else in the draft’s record stays', function () {
  var meta = { brief: 'not a brief', readers: [{ role: 'audits' }], backedClaims: ['The Best'] };
  ClearWriting.set(meta, true);
  assert.deepEqual(meta, { brief: 'not a brief', readers: [{ role: 'audits' }], backedClaims: ['The Best'], clearWriting: true });
  ClearWriting.set(meta, false);
  assert.deepEqual(meta, { brief: 'not a brief', readers: [{ role: 'audits' }], backedClaims: ['The Best'] });
});
