'use strict';

// When the drafts were last backed up, and when to say so (review of 23 December 2026, EN-01 A;
// ADR 0049): the record kept with the settings, the line beside the button and the nudge.
var test = require('node:test');
var assert = require('node:assert/strict');
var Backups = require('../src/backups.js');

var NOW = new Date(2026, 11, 23, 10, 0).getTime();
function daysAgo(n, hour) { return new Date(2026, 11, 23 - n, hour === undefined ? 9 : hour, 0).getTime(); }
var SEVEN = ['2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];

test('a record that is missing or malformed reads as never backed up', function () {
  var none = { at: 0, changedDays: [], nudgedOn: '', persistAsked: false };
  assert.deepEqual(Backups.stored(undefined), none);
  assert.deepEqual(Backups.stored('yesterday'), none);
  assert.deepEqual(Backups.stored([1]), none);
  assert.deepEqual(Backups.stored({ at: 'x', changedDays: 'no', nudgedOn: 5, persistAsked: 'yes' }), none);
  assert.deepEqual(Backups.stored({ at: -5 }), none);
});

test('a stored record keeps its moment, its days (each once, real days only) and its flags', function () {
  assert.deepEqual(
    Backups.stored({ at: 1000, changedDays: ['2026-12-01', '2026-12-01', 'soon', 7, '2026-12-02'], nudgedOn: '2026-12-02', persistAsked: true }),
    { at: 1000, changedDays: ['2026-12-01', '2026-12-02'], nudgedOn: '2026-12-02', persistAsked: true }
  );
  assert.equal(Backups.stored({ nudgedOn: 'today' }).nudgedOn, '');
});

test('the line says never, today, yesterday, then how many days ago', function () {
  assert.equal(Backups.line({}, NOW), 'Never backed up');
  assert.equal(Backups.line({ at: daysAgo(0) }, NOW), 'Last backed up today');
  assert.equal(Backups.line({ at: daysAgo(1, 23) }, NOW), 'Last backed up yesterday');
  assert.equal(Backups.line({ at: daysAgo(2) }, NOW), 'Last backed up 2 days ago');
  assert.equal(Backups.line({ at: daysAgo(12) }, NOW), 'Last backed up 12 days ago');
});

test('a backup stamped later than now (a clock put back) is today, not a negative age', function () {
  assert.equal(Backups.line({ at: NOW + 3 * 24 * 3600 * 1000 }, NOW), 'Last backed up today');
});

test('the title names the moment of the backup and what a backup is for', function () {
  assert.match(Backups.title({ at: daysAgo(12) }, NOW), /^Backed up 11 Dec at 09:00\. A backup is a copy outside this app/);
  assert.match(Backups.title({}, NOW), /^A backup is a copy outside this app/);
});

test('a day on which drafts change is counted once', function () {
  var r = Backups.changed({}, '2026-12-22');
  assert.deepEqual(r.changedDays, ['2026-12-22']);
  assert.deepEqual(Backups.changed(r, '2026-12-22').changedDays, ['2026-12-22']);
  assert.deepEqual(Backups.changed(r, '2026-12-23').changedDays, ['2026-12-22', '2026-12-23']);
});

test('only the last seven changed days are kept', function () {
  assert.equal(Backups.NUDGE_DAYS, 7);
  var r = Backups.changed({ changedDays: SEVEN }, '2026-12-21');
  assert.equal(r.changedDays.length, 7);
  assert.equal(r.changedDays[6], '2026-12-21');
  assert.equal(r.changedDays[0], '2026-12-11');
});

test('a backup clears the changed days and the nudge, and keeps that the browser was asked', function () {
  assert.deepEqual(
    Backups.backedUp({ at: 5, changedDays: SEVEN, nudgedOn: '2026-12-22', persistAsked: true }, NOW),
    { at: NOW, changedDays: [], nudgedOn: '', persistAsked: true }
  );
});

test('no nudge before drafts have changed on seven days', function () {
  assert.equal(Backups.nudge({ at: daysAgo(40), changedDays: SEVEN.slice(0, 6) }, '2026-12-23'), null);
  assert.equal(Backups.due({ changedDays: SEVEN.slice(0, 6) }), false);
  assert.equal(Backups.nudge({}, '2026-12-23'), null);
});

test('after seven changed days the nudge says so, in words for a first backup too', function () {
  assert.equal(Backups.due({ changedDays: SEVEN }), true);
  assert.equal(Backups.nudge({ at: daysAgo(12), changedDays: SEVEN }, '2026-12-23'), 'Your drafts have changed on 7 days since the last backup');
  assert.equal(Backups.nudge({ changedDays: SEVEN }, '2026-12-23'), 'Your drafts have changed on 7 days and have never been backed up');
});

test('the nudge is shown once a day', function () {
  var r = Backups.nudged({ changedDays: SEVEN }, '2026-12-23');
  assert.equal(r.nudgedOn, '2026-12-23');
  assert.equal(Backups.nudge(r, '2026-12-23'), null);
  assert.notEqual(Backups.nudge(r, '2026-12-24'), null);
});

test('asking the browser to keep storage is remembered', function () {
  assert.equal(Backups.asked({}).persistAsked, true);
  assert.equal(Backups.asked({ at: 9 }).at, 9);
});
