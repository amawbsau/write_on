'use strict';

// Arriving by a link (slices T1 and T4 of stream #309, ADR 0072): `#session=`, `draft=`, `theme=` and
// `back=`, in the fragment, are data from outside. Every member parse() gives back is checked, or it is not there.
var test = require('node:test');
var assert = require('node:assert/strict');
var Arrival = require('../src/arrival.js');
var Sprints = require('../src/sprints.js');

var HERE = { origin: 'https://write.example' };

function parse(fragment) {
  return Arrival.parse(fragment, HERE);
}

test('a session is one of the sprint lengths, written plainly; anything else is not there', function () {
  Sprints.LENGTHS.forEach(function (n) {
    assert.deepEqual(parse('#session=' + n), { session: n });
  });
  ['17', 'abc', '', '090', '90.0', '9e1', '+90', ' 90', '90 ', '-90', '0x5a', '９０', '90,25'].forEach(function (bad) {
    assert.deepEqual(parse('#session=' + encodeURIComponent(bad)), {}, bad);
  });
});

test('a draft is an id of the app\'s own shape', function () {
  assert.deepEqual(parse('#draft=doc_m1abc-XY_9'), { draft: 'doc_m1abc-XY_9' });
  ['', 'a b', '../x', '<script>', 'a'.repeat(65), 'é', 'a%00b'].forEach(function (bad) {
    assert.deepEqual(parse('#draft=' + encodeURIComponent(bad)), {}, bad);
  });
});

test('a theme is one on the list of those a link may ask for, letter for letter', function () {
  assert.deepEqual(Arrival.THEMES, ['tock', 'fizzy'], 'the check-in\'s look and Fizzy\'s (ADR 0073), and no other');
  assert.deepEqual(parse('#theme=fizzy'), { theme: 'fizzy' });
  assert.deepEqual(parse('#theme=fizzy-light'), {}, 'nor one side of it');
  assert.deepEqual(parse('#theme=dark'), {}, 'a real theme, not on the list');
  assert.deepEqual(parse('#theme=tock-dark'), {}, 'nor one side of it: the device chooses the side');
  assert.deepEqual(parse('#theme=tock'), { theme: 'tock' });
  var allowed = { origin: HERE.origin, themes: ['tock'] };
  assert.deepEqual(Arrival.parse('#theme=tock', allowed), { theme: 'tock' });
  ['Tock', 'TOCK', 'tock ', 'toc', 'tock-dark', '__proto__', 'constructor'].forEach(function (bad) {
    assert.deepEqual(Arrival.parse('#theme=' + encodeURIComponent(bad), allowed), {}, bad);
  });
});

test('a way back is an https address elsewhere, kept as the address and the host to show', function () {
  assert.deepEqual(parse('#back=' + encodeURIComponent('https://checkin.example/week?n=3#top')),
    { back: { href: 'https://checkin.example/week?n=3#top', host: 'checkin.example' } });
  assert.deepEqual(parse('#back=https%3A%2F%2FCheckIn.Example%3A8443%2F').back, { href: 'https://checkin.example:8443/', host: 'checkin.example:8443' });
  assert.equal(parse('#back=HTTPS://checkin.example/').back.host, 'checkin.example', 'the scheme in capitals is still https');
  assert.equal(parse('#back=https://xn--e1afmkfd.example/').back.host, 'xn--e1afmkfd.example');
  assert.equal(parse('#back=' + encodeURIComponent('https://пример.example/')).back.host, 'xn--e1afmkfd.example', 'the host is shown as it is sent');
});

test('no way back from an address that is not plainly https', function () {
  [
    'http://checkin.example/',
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,<p>hi',
    'file:///etc/passwd',
    'ftp://checkin.example/',
    '//checkin.example/',
    '/week',
    'checkin.example',
    'https:checkin.example',
    'https:/checkin.example',
    'https:\\\\checkin.example',
    'https://',
    'https:// checkin.example/',
    ' https://checkin.example/',
    'https://checkin.example/\n',
    'https://check\tin.example/',
    'java\nscript:alert(1)',
    'https://user@checkin.example/',
    'https://user:secret@checkin.example/',
    'https://write.example@evil.example/',
    'https%3A%2F%2Fcheckin.example%2F', // encoded twice
    'https://checkin.example/' + 'a'.repeat(Arrival.MAX_BACK)
  ].forEach(function (bad) {
    assert.deepEqual(parse('#back=' + encodeURIComponent(bad)), {}, JSON.stringify(bad));
  });
  assert.deepEqual(parse('#back=javascript%3Aalert(1)'), {}, 'a scheme hidden by encoding');
  assert.deepEqual(parse('#back=%6Aavascript:alert(1)'), {});
});

test('no way back to drafti.ng itself', function () {
  assert.deepEqual(parse('#back=https://write.example/?session=90'), {});
  assert.deepEqual(parse('#back=https://WRITE.example:443/x'), {});
  assert.ok(parse('#back=https://other.write.example/').back, 'another host is elsewhere');
  assert.ok(Arrival.parse('#back=https://checkin.example/', { origin: 'null' }).back, 'the standalone file has no origin to be');
});

test('all four together, beside parameters that are not ours', function () {
  var search = '#utm=x&session=90&theme=tock&back=' + encodeURIComponent('https://checkin.example/') + '&draft=abc123&q=1';
  assert.deepEqual(Arrival.parse(search, { origin: HERE.origin, themes: ['tock'] }), {
    session: 90, draft: 'abc123', theme: 'tock', back: { href: 'https://checkin.example/', host: 'checkin.example' }
  });
});

test('a key given twice is not believed; the others still are', function () {
  assert.deepEqual(parse('#session=90&session=25'), {});
  assert.deepEqual(parse('#session=90&session=90&draft=abc'), { draft: 'abc' });
  assert.deepEqual(parse('#back=https://a.example/&back=javascript:alert(1)'), {});
});

test('keys are ours letter for letter, and a value is read once', function () {
  assert.deepEqual(parse('#Session=90&SESSION=90&session%20=90'), {});
  assert.deepEqual(parse('#%73ession=90'), { session: 90 }, 'an encoded key is the same key');
  assert.deepEqual(parse('#session=9%30'), { session: 90 });
  assert.deepEqual(parse('#session=%'), {}, 'a value that cannot be decoded');
  assert.deepEqual(parse('#session'), {});
  assert.deepEqual(parse('#draft=a+b'), {}, 'a plus is a space');
});

test('nothing to read reads as nothing, whatever it is', function () {
  ['', '#', '#&&&', '#=90', '#=', 'session=90x', '#top', '#invite=abcdefghijklmnop', null, undefined, 42, {}].forEach(function (search) {
    assert.deepEqual(parse(search), {}, String(search));
  });
  assert.deepEqual(Arrival.parse('#session=25'), { session: 25 }, 'with no place given');
  assert.deepEqual(parse('session=25'), { session: 25 }, 'without its mark');
});

test('an address too long to be a link is not read at all', function () {
  var huge = '#session=90&x=' + 'a'.repeat(Arrival.MAX_FRAGMENT);
  assert.deepEqual(parse(huge), {});
  assert.equal(Arrival.strip(huge), '#x=' + 'a'.repeat(Arrival.MAX_FRAGMENT), 'but ours still leave the address');
});

test('the query is not read: a link of the old form asks for nothing', function () {
  // parse() is given the fragment alone; a query handed to it by mistake would be read, so the page hands it location.hash (arrival.e2e).
  assert.equal(Arrival.carries('?session=90'), true, 'it is still known for ours, to be tidied away');
  assert.equal(Arrival.carries('#draft=a&x=1'), true);
  assert.equal(Arrival.carries('#Session=90&invite=abc'), false);
  [undefined, null, '', '#', '#top', '?x=1'].forEach(function (part) { assert.equal(Arrival.carries(part), false, String(part)); });
});

test('strip takes our parameters out of a fragment or a query and leaves the rest as it was written, behind its own mark', function () {
  assert.equal(Arrival.strip('#session=90'), '');
  assert.equal(Arrival.strip('#session=90&theme=tock&back=https%3A%2F%2Fa.example&draft=x'), '');
  assert.equal(Arrival.strip('#a=1&session=90&b=two%20words&session=25&c'), '#a=1&b=two%20words&c');
  assert.equal(Arrival.strip('#%73ession=90&Session=90'), '#Session=90');
  assert.equal(Arrival.strip('#a=%&draft=x'), '#a=%', 'what cannot be decoded is not ours');
  assert.equal(Arrival.strip('#top'), '#top');
  assert.equal(Arrival.strip('?a=1&session=90&c'), '?a=1&c', 'a query keeps its question mark');
  assert.equal(Arrival.strip('?session=90'), '');
  assert.equal(Arrival.strip(''), '');
  assert.equal(Arrival.strip('?q=1'), '?q=1');
  assert.equal(Arrival.strip(null), '');
});

test('the address to show once read: the same page without ours in its fragment or its query; null when none was ours', function () {
  assert.equal(Arrival.address({ pathname: '/', search: '', hash: '#session=90' }), '/');
  assert.equal(Arrival.address({ pathname: '/app/', search: '?x=1', hash: '#session=90&top' }), '/app/?x=1#top');
  assert.equal(Arrival.address({ pathname: '/C:/w/write_on.html', search: '', hash: '#draft=a' }), '/C:/w/write_on.html');
  assert.equal(Arrival.address({ pathname: '/', search: '?session=90&x=1', hash: '' }), '/?x=1', 'a stale link of the old form is tidied');
  assert.equal(Arrival.address({ pathname: '/', search: '?back=a', hash: '#draft=b&q' }), '/#q');
  assert.equal(Arrival.address({ pathname: '/', search: '?x=1', hash: '#h' }), null);
  assert.equal(Arrival.address({ pathname: '/', search: '', hash: '' }), null);
});

test('beside an invitation (ADR 0050): its part of the fragment is not ours, and is left whole for the account to read', function () {
  var Account = require('../src/account.js');
  var token = 'tok_ABCDEFGHIJKLMNOP-1';
  assert.equal(Account.invitationLink('#session=90&theme=tock'), 'none', 'ours is no invitation, whole or damaged');
  assert.equal(Account.invitationLink('#draft=abc'), 'none');
  assert.equal(Arrival.address({ pathname: '/', search: '', hash: '#invite=' + token }), null, 'an invitation alone is not touched');
  assert.deepEqual(parse('#invite=' + token), {});
  // A link that carries both, either way round: ours are read and taken out, and what is left is the invitation, whole.
  ['#invite=' + token + '&session=90&draft=abc', '#session=90&invite=' + token + '&draft=abc'].forEach(function (hash) {
    assert.deepEqual(parse(hash), { session: 90, draft: 'abc' }, hash);
    var left = Arrival.address({ pathname: '/', search: '', hash: hash });
    assert.equal(left, '/#invite=' + token, hash);
    assert.equal(Account.invitationLink(left.slice(1)), 'whole', hash);
  });
  assert.equal(Account.invitationLink('#invite=' + token + '&session=90'), 'damaged', 'which, read before ours had left, it would not be');
});

test('a draft\'s id finds the draft here: by its own id, or by the id the account knows it by', function () {
  var docs = [{ id: 'local1' }, { id: 'local2' }, { id: 'local3' }];
  var books = { u1: { map: { local2: { id: 'srvB' } }, gone: [] }, u2: { map: { local3: { id: 'srvC' }, gone9: { id: 'srvZ' } }, gone: [] }, bad: 7 };
  assert.equal(Arrival.draftIn(docs, 'local1', books), 'local1');
  assert.equal(Arrival.draftIn(docs, 'srvB', books), 'local2');
  assert.equal(Arrival.draftIn(docs, 'srvC', books), 'local3');
  assert.equal(Arrival.draftIn(docs, 'srvZ', books), null, 'known to the book, but its draft is not here');
  assert.equal(Arrival.draftIn(docs, 'nowhere', books), null);
  assert.equal(Arrival.draftIn(docs, undefined, books), null);
  assert.equal(Arrival.draftIn(docs, 'local1', null), 'local1');
  assert.equal(Arrival.draftIn(docs, 'srvB', { u1: { map: null } }), null);
  assert.equal(Arrival.draftIn(docs, 'map', books), null);
});

test('a draft\'s link: this page with #draft=, and what it is worth where it was made', function () {
  var hosted = { protocol: 'https:', origin: 'https://write.example', pathname: '/' };
  assert.deepEqual(Arrival.linkTo(hosted, { id: 'local1', synced: 'srvA' }), { href: 'https://write.example/#draft=srvA', note: Arrival.LINK.account });
  assert.deepEqual(Arrival.linkTo(hosted, { id: 'local1', synced: null }), { href: 'https://write.example/#draft=local1', note: Arrival.LINK.here });
  assert.deepEqual(Arrival.linkTo({ protocol: 'http:', origin: 'http://localhost:8080', pathname: '/w/index.html' }, { id: 'a' }),
    { href: 'http://localhost:8080/w/index.html#draft=a', note: Arrival.LINK.here });
  assert.deepEqual(Arrival.linkTo({ protocol: 'file:', origin: 'null', pathname: '/home/me/write_on.html' }, { id: 'a' }),
    { href: 'file:///home/me/write_on.html#draft=a', note: Arrival.LINK.file });
  assert.equal(Arrival.linkTo({ protocol: 'file:', origin: 'null', pathname: '/x.html' }, { id: 'a', desktop: true }), null, 'the desktop app has no address');
  assert.equal(Arrival.linkTo({ protocol: 'about:', origin: 'null', pathname: 'blank' }, { id: 'a' }), null);
  assert.equal(Arrival.linkTo(hosted, { id: 'not an id' }), null);
});

test('every link it makes is one it reads', function () {
  var link = Arrival.linkTo({ protocol: 'https:', origin: 'https://write.example', pathname: '/' }, { id: 'l', synced: 'srv_A-1' });
  assert.deepEqual(parse(new URL(link.href).hash), { draft: 'srv_A-1' });
  assert.equal(new URL(link.href).search, '', 'and nothing of it is in what a server is asked for');
});

test('the words: the offer, the way back, the visit\'s theme', function () {
  assert.equal(Arrival.offerLine(90), '90 minutes');
  assert.equal(Arrival.OFFER.start, 'Start');
  assert.equal(Arrival.backLabel({ host: 'checkin.example' }), 'Back to checkin.example');
  assert.match(Arrival.themeNote('Tock'), /^This visit is shown in “Tock”/);
  assert.equal(Arrival.SPRINTS_NOTE, 'On for this visit, as the link that opened it asked. Your own choice is this switch; using it ends the visit’s.');
});

test('a link’s draft that is not opened is said plainly, by why', function () {
  var m = Arrival.MISSING;
  assert.equal(Arrival.missing({ deleted: true, hosted: true, user: {}, run: { status: 'ok' } }), m.deleted);
  assert.equal(Arrival.missing({ hosted: false }), m.here);
  assert.equal(Arrival.missing({ hosted: true, user: null }), m.signedOut);
  assert.equal(Arrival.missing({ hosted: true, user: {}, run: { status: 'ok' } }), m.account);
  assert.equal(Arrival.missing({ hosted: true, user: {}, run: { status: 'offline' } }), m.offline);
  assert.equal(Arrival.missing({ hosted: true, user: {}, run: null }), m.offline);
});
