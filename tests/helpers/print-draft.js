'use strict';

// A draft that has everything a piece can hold, for printing (F5 of stream #259): a title, headings
// of each level, long paragraphs, lists, a quotation, code, side and margin notes, a figure (a
// drawing, ADR 0048), a table (ADR 0053), citations with their BibTeX (ADR 0055), takes in a
// sentence and of a paragraph, ghosted words and a ghosted paragraph, a link, a rule and maths.
// seed(page) opens it in a page of the app; GHOSTED and NOT_SHOWING are words that must never
// reach paper, SHOWING the takes that must.

var LONG = 'Most mornings I walk to work the long way, along the canal, and it costs me eleven minutes I could spend at my desk. ' +
  'The towpath is narrow there and the water is the colour of tea, and for the length of it nobody can ask me for anything. ' +
  'I used to think of those minutes as a tax; I have come to think of them as the only part of the day that is wholly mine, ' +
  'and the part in which most of what I later write down is actually decided.';

var PAD = 'The short way runs beside the ring road. It is quick and loud and it asks nothing of you, which is exactly what is wrong with it. ' +
  'A road built for speed gives the walker no reason to look up, and a mind given no reason to look up goes on with whatever it was already doing. ' +
  'The canal interrupts. A heron stands on the lock gate; a boat is moored where no boat was yesterday; the light is different on the water each week of the year.';

function paragraphs(count, lead) {
  var out = [];
  for (var i = 0; i < count; i += 1) out.push(lead + ' (' + (i + 1) + ') ' + PAD);
  return out.join('\n\n');
}

var SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 220" width="480" height="220">' +
  '<!-- svg-source:excalidraw --><metadata><!-- payload-type:application/vnd.excalidraw+json --></metadata>' +
  '<rect x="20" y="40" width="180" height="120" fill="none" stroke="#1e1e1e" stroke-width="3"/>' +
  '<rect x="280" y="40" width="180" height="120" fill="none" stroke="#1e1e1e" stroke-width="3"/>' +
  '<path d="M200 100 L280 100" stroke="#1e1e1e" stroke-width="3"/>' +
  '<text x="60" y="108" font-size="22" fill="#1e1e1e">the canal</text>' +
  '<text x="320" y="108" font-size="22" fill="#1e1e1e">the desk</text></svg>';

var BIB = '@article{smith2020, author = {Smith, Jane and Jones, Bob}, title = {Walking and the wandering mind}, journal = {Journal of Things}, year = 2020}\n\n' +
  '@book{doe2019, author = {Doe, John}, title = {A Book of Paths}, publisher = {Press}, year = 2019}';

var BODY = [
  '# The case for the slow walk',
  LONG,
  'The claim is not new [@smith2020, p. 12]: people who walk {think more freely || >have more ideas || are cleverer} than people who sit, ' +
    'and the effect {~~, which is really quite large,~~} outlasts the walk.^[The effect was measured indoors on a treadmill as well as outside, so it is the walking and not the scenery.] ' +
    'A longer account is in @doe2019, and a short one at [the walking page](https://example.org/walking/the-long-way-round).',
  '## What the short way hides',
  paragraphs(3, 'First.'),
  ':::alt [2]\nThe first take of this paragraph says the road is merely dull, and it does not print.\n---\nThe second take of this paragraph is the one showing: the road is not dull, it is deafening, and that is worse.\n:::',
  ':::ghost\nThis whole paragraph was set aside as a ghost and must stay off the paper.\n:::',
  '### Three things the canal gives',
  '- A reason to look up, which the ring road never offers\n- A pace nobody else sets\n    - not the traffic lights\n    - not the person behind you\n- Eleven minutes with no screen',
  '1. Leave eleven minutes early\n2. Turn left at the lock\n3. Do not take the telephone out',
  '> It is solved by walking. Whatever the question was, by the far end of the towpath it has either an answer or a better shape, and either will do to begin the day with.',
  '#### What it costs',
  '| Route | Minutes | Noise | Herons |\n| --- | ---: | --- | ---: |\n| Ring road | 19 | Loud | 0 |\n| Canal | 30 | Quiet | 1 |\n| Park, then canal | 34 | Quiet | 2 |',
  'The table gives the fortnight I timed both.[A margin note: the times are from a fortnight in March.]{.marginnote} The difference is steady at eleven minutes, wet or dry.',
  '![Figure 1. The two ends of the walk](wo-img://imgprint1)',
  paragraphs(3, 'Second.'),
  '##### A rule of thumb',
  '```js\nfunction worthIt(minutes, ideas) {\n  // one idea pays for the whole week of long ways round, however long the line of this comment grows\n  return ideas > 0 || minutes < 15;\n}\n```',
  'The sum is simple: $11 \\times 5 = 55$ minutes a week.',
  '---',
  '###### In short',
  paragraphs(4, 'Third.'),
  '## Where this leaves the desk',
  paragraphs(3, 'Last.')
].join('\n\n');

var MARKDOWN = BODY + '\n\n<!-- overflow -->\n\nA card in Overflow that is not part of the piece.' +
  '\n\n<!-- overflow-notes -->\n\n<!-- references -->\n\n```bibtex\n' + BIB + '\n```\n';

/** Opens the draft in a page of the app that has loaded, with its figure as a drawing. */
function seed(page) {
  return page.evaluate(function (given) {
    var draft = window.WriteOnCore.parseWorkingMarkdown(given.markdown, { title: 'The case for the slow walk' });
    draft.meta.images = draft.meta.images || {};
    draft.meta.images.imgprint1 = {
      id: 'imgprint1', filename: 'drawing-1.svg', mimeType: 'image/svg+xml', cardWidth: 'regular',
      alt: 'Figure 1. The two ends of the walk', dataUri: window.WriteOnDrawings.dataUri(given.svg)
    };
    window.WriteOnApp.getState().docs.unshift(draft);
    window.WriteOnApp.switchDraft(draft.id);
  }, { markdown: MARKDOWN, svg: SVG });
}

module.exports = {
  MARKDOWN: MARKDOWN,
  seed: seed,
  GHOSTED: ['which is really quite large', 'set aside as a ghost'],
  NOT_SHOWING: ['think more freely', 'are cleverer', 'the road is merely dull'],
  SHOWING: ['have more ideas', 'it is deafening'],
  OVERFLOW: 'A card in Overflow'
};
