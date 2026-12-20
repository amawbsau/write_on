'use strict';

// The server stands alone (ADR 0006 §8), so it keeps its own copies of rules the page owns. Each is
// pinned here against the page's module, as tests/pages.test.js pins the page-address rules: change
// one side without the other and this fails, instead of every hosted save answering 400.
var test = require('node:test');
var assert = require('node:assert/strict');
var GoalsSync = require('../src/goals-sync.js');
var WritingLog = require('../src/writing-log.js');
var PageAiKeys = require('../src/ai-keys.js');
var PageAiChoice = require('../src/ai-choice.js');
var serverGoals = require('../server/lib/goals.js');
var serverLogs = require('../server/lib/writing-logs.js');
var serverKeys = require('../server/lib/ai-keys.js');
var serverChoice = require('../server/lib/ai-choice.js');
var serverDrafts = require('../server/lib/drafts.js');

function sorted(list) {
  return list.slice().sort();
}

test('the server refuses no goal field the page keeps, and keeps no other', function () {
  assert.deepEqual(sorted(serverGoals.FIELDS), sorted(GoalsSync.FIELDS));
});

test('the daily goal ceiling is the page\'s, for goals and for the writing log', function () {
  assert.equal(serverGoals.MAX_GOAL, WritingLog.MAX_GOAL);
});

test('the longest sprint the server takes is the page\'s', function () {
  assert.equal(serverLogs.MAX_SPRINT_MINUTES, WritingLog.MAX_SPRINT_MINUTES);
});

test('the AI-key providers are the page\'s', function () {
  assert.deepEqual(sorted(serverKeys.PROVIDERS), sorted(PageAiKeys.PROVIDERS));
});

test('the AI-choice providers are the page\'s', function () {
  assert.deepEqual(sorted(serverChoice.PROVIDERS), sorted(PageAiChoice.PROVIDERS));
});

test('the history retention ceiling is exported for the fake server to share', function () {
  assert.equal(typeof serverDrafts.RETENTION_MAX_DAYS, 'number');
});
