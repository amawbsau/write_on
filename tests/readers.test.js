'use strict';

// Who else reads this (issue #147, slice TS2, option N7; after Mendelow's grid and Webster and
// Wind's buying centre): beside the brief's reader, the people who sign, pay, use and can block,
// each with a line on what they care about, kept in the draft's own record (doc.meta.readers).
var test = require('node:test');
var assert = require('node:assert/strict');
var Readers = require('../src/readers.js');

var LIST = [
  { role: 'signs', who: 'Development director', cares: 'programme risk' },
  { role: 'pays', who: 'Finance', cares: 'whole-life cost' },
  { role: 'uses', who: 'Tenants', cares: 'comfort, bills' },
  { role: 'blocks', who: 'Planning officer', cares: 'street elevation' }
];

test('the four roles, in order', function () {
  assert.deepEqual(Readers.ROLES.map(function (r) { return r.id; }), ['signs', 'pays', 'uses', 'blocks']);
  assert.deepEqual(Readers.ROLES.map(function (r) { return r.label; }), ['Signs', 'Pays', 'Uses', 'Can block']);
});

test('the form’s rows: one per role, in order, whatever was stored', function () {
  var rows = Readers.rows([{ role: 'blocks', who: '  Planning officer ', cares: 7 }, { role: 'nobody', who: 'x' }, 'junk']);
  assert.deepEqual(rows.map(function (r) { return r.role; }), ['signs', 'pays', 'uses', 'blocks']);
  assert.deepEqual(rows[3], { role: 'blocks', who: 'Planning officer', cares: '7' });
  assert.deepEqual(rows[0], { role: 'signs', who: '', cares: '' });
  assert.equal(Readers.rows(null).length, 4);
  assert.equal(Readers.rows([{ role: 'uses', who: 'u'.repeat(200) }])[2].who.length, Readers.MAX_WHO);
});

test('a row is changed by its role and field', function () {
  var list = Readers.change([], 'pays', 'who', ' Finance ');
  assert.deepEqual(Readers.named(list), [{ role: 'pays', who: 'Finance', cares: '' }]);
  assert.deepEqual(Readers.change(list, 'pays', 'colour', 'red'), Readers.rows(list), 'an unknown field is ignored');
});

test('what the draft stores: the rows that name someone or something, only when there are some', function () {
  assert.deepEqual(Readers.metaFields({}), {});
  assert.deepEqual(Readers.metaFields(null), {});
  assert.deepEqual(Readers.metaFields({ readers: [{ role: 'signs', who: ' ', cares: '' }] }), {});
  assert.deepEqual(Readers.metaFields({ readers: [LIST[3], LIST[0]] }), { readers: [LIST[0], LIST[3]] });
});

test('the persona reader as one of them: their label in place of the brief’s reader', function () {
  assert.equal(Readers.personaLabel(LIST[3]), 'Planning officer (can block; cares about street elevation)');
  assert.equal(Readers.personaLabel({ role: 'pays', who: 'Finance', cares: '' }), 'Finance (pays)');
  assert.equal(Readers.personaLabel({ role: 'pays', who: '', cares: 'cost' }), 'Pays (cares about cost)');
  var brief = { audienceLabel: 'Housing association', awarenessLabel: 'Ready', oneThing: 'Retrofit now' };
  var as = Readers.asBrief(brief, LIST[3]);
  assert.equal(as.audienceLabel, 'Planning officer (can block; cares about street elevation)');
  assert.equal(as.awarenessLabel, '');
  assert.equal(as.oneThing, 'Retrofit now');
  assert.equal(brief.audienceLabel, 'Housing association', 'the brief itself is left as it was');
});

test('a row’s concern is changed and cut to length; anything but words is left out', function () {
  var list = Readers.change([], 'uses', 'cares', 'c'.repeat(300));
  assert.equal(Readers.named(list)[0].cares.length, Readers.MAX_CARES);
  assert.deepEqual(Readers.rows([{ role: 'signs', who: { a: 1 }, cares: true }])[0], { role: 'signs', who: '', cares: '' });
});
