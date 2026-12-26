'use strict';

// One idea, many channels (issue #147, slice TS4, option M2): sibling drafts for LinkedIn, an
// email, a web page and a case study share a group in their own records (doc.meta.sibling), and
// a check across the group asks where a figure, a claim or the call to action disagrees.
var test = require('node:test');
var assert = require('node:assert/strict');
var Channels = require('../src/channels.js');

function sib(id, channel, texts) {
  return { id: id, channel: channel, paragraphs: texts.map(function (t, i) { return { id: id + '-p' + i, text: t }; }) };
}

function plain(v) {
  return JSON.parse(JSON.stringify(v));
}

test('the four channels, in order, and the original', function () {
  assert.deepEqual(Channels.CHANNELS.map(function (c) { return c.id; }), ['linkedin', 'email', 'web', 'casestudy']);
  assert.equal(Channels.channelOf('email').label, 'Email');
  assert.equal(Channels.channelOf('').label, 'The original');
  assert.equal(Channels.channelOf('fax'), Channels.ORIGINAL);
  assert.deepEqual(Channels.channelOf('web').previews, ['search', 'ghost']);
});

test('the link is read only when whole; a broken channel is the original', function () {
  assert.equal(Channels.linkOf(null), null);
  assert.equal(Channels.linkOf({}), null);
  assert.equal(Channels.linkOf({ sibling: [] }), null);
  assert.equal(Channels.linkOf({ sibling: { group: 'bad group!' } }), null);
  assert.equal(Channels.linkOf({ sibling: { group: 7 } }), null);
  assert.deepEqual(Channels.linkOf({ sibling: { group: 'g-a', channel: 'fax', extra: 1 } }), { group: 'g-a', channel: '' });
  assert.deepEqual(Channels.linkOf({ sibling: { group: 'g-a', channel: 'linkedin' } }), { group: 'g-a', channel: 'linkedin' });
});

test('the link is read only when there is one, and Source keeps it as it is', function () {
  assert.equal(Channels.linkOf({}), null);
  assert.equal(Channels.linkOf(undefined), null);
  var held = { sibling: { group: 'g-a', channel: 'email' } };
  assert.deepEqual(require('../src/drafts.js').keptThroughSource(held, {}).sibling, held.sibling);
});

test('a new sibling joins the draft’s group, or one named after the draft', function () {
  assert.equal(Channels.groupFor({ id: 'doc-a', meta: {} }), 'g-doc-a');
  assert.equal(Channels.groupFor({ id: 'doc a/1', meta: null }), 'g-doca1');
  assert.equal(Channels.groupFor({ id: 'doc-b', meta: { sibling: { group: 'g-doc-a', channel: 'web' } } }), 'g-doc-a');
  assert.equal(Channels.groupFor(null), 'g-draft');
});

test('channels are offered to a marketing piece, a draft with no kind, or one already linked', function () {
  assert.equal(Channels.offered('', {}), true);
  assert.equal(Channels.offered(undefined, {}), true);
  assert.equal(Channels.offered('marketing', {}), true);
  assert.equal(Channels.offered('strategy', {}), false);
  assert.equal(Channels.offered('strategy', { sibling: { group: 'g-a', channel: '' } }), true);
});

test('the group’s members, and the channels nobody is for yet', function () {
  var docs = [
    { id: 'a', meta: { sibling: { group: 'g-a', channel: '' } } },
    { id: 'b', meta: { sibling: { group: 'g-a', channel: 'linkedin' } } },
    { id: 'c', meta: { sibling: { group: 'g-z', channel: 'email' } } },
    { id: 'd', meta: {} },
    null
  ];
  var group = Channels.members(docs, 'g-a');
  assert.deepEqual(group.map(function (d) { return d.id; }), ['a', 'b']);
  assert.deepEqual(Channels.missing(group).map(function (c) { return c.id; }), ['email', 'web', 'casestudy']);
  assert.deepEqual(Channels.members(null, 'g-a'), []);
  assert.equal(Channels.missing([{ id: 'd', meta: {} }]).length, 4, 'an unlinked draft is the original');
});

test('a sibling’s title names its channel, once', function () {
  assert.equal(Channels.siblingTitle('Retrofit that pays', 'linkedin'), 'Retrofit that pays · LinkedIn post');
  assert.equal(Channels.siblingTitle('Retrofit that pays · LinkedIn post', 'email'), 'Retrofit that pays · Email');
  assert.equal(Channels.siblingTitle('', 'web'), 'Untitled · Web page');
  assert.equal(Channels.siblingTitle(null, 'casestudy'), 'Untitled · Case study');
});

test('fewer than two drafts: nothing to compare', function () {
  assert.deepEqual(Channels.compare([sib('a', '', ['75% lower bills.'])]), []);
  assert.deepEqual(Channels.compare(null), []);
});

test('a figure that disagrees: “75% lower bills” here, “80% lower” there', function () {
  var found = Channels.compare([
    sib('a', 'web', ['Our clients see 75% lower bills in the first year.']),
    sib('b', 'linkedin', ['Bills 80% lower. Really.'])
  ]);
  var figures = found.filter(function (f) { return f.kind === 'figure'; });
  assert.equal(figures.length, 1);
  assert.equal(figures[0].question, '“75% lower” in the web page; “80% lower” in the LinkedIn post. Which is right?');
  assert.deepEqual(plain(figures[0].places[1]), { docId: 'b', channel: 'linkedin', blockId: 'b-p0', words: '80% lower' });
});

test('figures that agree, or that measure different things, ask nothing', function () {
  var found = Channels.compare([
    sib('a', '', ['Bills fall 75 per cent lower; air tightness 0.6 ACH.', 'Costs £1,200 a year.']),
    sib('b', 'email', ['A 75% lower bill.', 'It costs £1200 a year.']),
    sib('c', 'casestudy', ['We cut heat loss by 40% in walls.'])
  ]);
  assert.deepEqual(found.filter(function (f) { return f.kind === 'figure'; }), []);
});

test('a figure keyed by the word before it when nothing follows; a sibling with both values agrees with each', function () {
  var found = Channels.compare([
    sib('a', '', ['Heating bills fell by 75%.']),
    sib('b', 'email', ['Heating bills fell by 70%!']),
    sib('c', 'web', ['Bills fell by 70% or 75%.'])
  ]);
  var figures = found.filter(function (f) { return f.kind === 'figure'; });
  assert.equal(figures.length, 1, 'a and b still disagree');
  assert.equal(figures[0].places.length, 3);
  assert.equal(figures[0].places[0].words, '75%');
});

test('money with a scale, and a figure with no words around it, are handled', function () {
  var found = Channels.compare([
    sib('a', '', ['Savings: £1.2m over ten years.', '40%']),
    sib('b', 'web', ['Savings: £1.5m over ten years.', '50%'])
  ]);
  var figures = found.filter(function (f) { return f.kind === 'figure'; });
  assert.equal(figures.length, 1);
  assert.match(figures[0].question, /“£1.2m over” in the original; “£1.5m over” in the web page/);
});

test('a claim one sibling alone makes is asked about', function () {
  var found = Channels.compare([
    sib('a', '', ['A warm, quiet home.', 'Measured, not modelled.']),
    sib('b', 'linkedin', ['A zero carbon home. The best in Wales.']),
    sib('c', 'web', ['The best in Wales, and warm.'])
  ]);
  var claims = found.filter(function (f) { return f.kind === 'claim'; });
  assert.equal(claims.length, 1, '“the best” is in two, so only “zero carbon” is asked');
  assert.equal(claims[0].question, 'Only the LinkedIn post says “zero carbon”. Does it hold for the others too, or for none of them?');
  assert.equal(claims[0].places[0].docId, 'b');
});

test('the call to action: the last sentence of the last paragraphs that starts with a verb that asks', function () {
  var cta = Channels.callToAction([{ id: 'p0', text: 'Book a call.' }, { id: 'p1', text: 'Homes stay warm.' },
    { id: 'p2', text: 'Read the study. Then download the guide!' }]);
  assert.equal(cta.blockId, 'p2');
  assert.equal(cta.words, 'Then download the guide!');
  assert.equal(Channels.callToAction([{ id: 'p0', text: 'We will be in touch.' }]), null);
  assert.equal(Channels.callToAction(undefined), null);
  assert.equal(Channels.callToAction([{ id: 'p0', text: '' }]), null);
});

test('calls to action that differ are asked about; the same ask said two ways is not', function () {
  var same = Channels.compare([
    sib('a', '', ['Warm homes.', 'Book a call with us.']),
    sib('b', 'email', ['Book a free call today.']),
    sib('c', 'web', ['Warm homes, no call to action here.'])
  ]);
  assert.deepEqual(same.filter(function (f) { return f.kind === 'cta'; }), []);
  var differ = Channels.compare([
    sib('a', '', ['Book a survey.']),
    sib('b', 'linkedin', ['Download the guide.'])
  ]);
  var cta = differ.filter(function (f) { return f.kind === 'cta'; });
  assert.equal(cta.length, 1);
  assert.equal(cta[0].question, 'The calls to action differ: “Book a survey.” in the original; “Download the guide.” in the LinkedIn post. Is it the same ask?');
  var verbs = Channels.compare([sib('a', '', ['Book a survey.']), sib('b', 'web', ['Book a call.'])]);
  assert.equal(verbs.filter(function (f) { return f.kind === 'cta'; }).length, 1, 'the same verb, nothing in common');
  var bare = Channels.compare([sib('a', '', ['Call.']), sib('b', 'web', ['Call us now.']), sib('c', 'email', ['Call our team.'])]);
  assert.equal(bare.filter(function (f) { return f.kind === 'cta'; }).length, 1, '“Call” alone against “Call our team”');
  var both = Channels.compare([sib('a', '', ['Call.']), sib('b', 'web', ['Call!'])]);
  assert.deepEqual(both, []);
});
