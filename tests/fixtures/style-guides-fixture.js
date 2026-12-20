'use strict';

// A draft that sets off every rule and every structural check of every style guide
// (src/style-guides.js), and the reports analyzeStyleGuides makes of it: each guide alone, all
// seven, and the default three. tests/style-guides-golden.json holds these reports as main made
// them before the guides became a table (stream #187, guide-table), so the table is proved to find
// exactly what the branches did. A finding's id is made fresh each run, so it is left out.
var LONG_PLAIN = 'The committee met on a wet Tuesday in March and talked for hours about the plan, the budget, ' +
  'the staff and the long list of small things that still had to be done before spring.';

var PARAGRAPHS = [
  // Orwell: dying metaphors, false limbs, pretentious diction, not-un, and passives (two flagged).
  'At the end of the day we toe the line, ring the changes and find the Achilles heel and the Achilles\' heel.',
  'We pass the acid test, leave no stone unturned and, for all intents and purposes, win.',
  'They exhibit a tendency to render inoperative the plan; we play a leading role in it, play a leading part in that and have the effect of chaos.',
  'We utilise and utilize, commence, terminate, ameliorate, endeavour and endeavor with sufficient care.',
  'It is not uncommon and not unlikely. The plan was written by staff, was seen by all and is known.',
  // The Economist: buzzwords, jargon, clichés, intensifiers, and a cluster of abstract nouns.
  'Going forward, key stakeholders and other stakeholders leverage impactful low-hanging fruit to move the needle.',
  'Synergy grew significantly, dramatically, tremendously and vastly. We will go going forward and stop.',
  'The implementation of documentation requires coordination and stabilization.',
  // Strunk & White: needless words and positive form.
  'Due to the fact that it rained, the question as to whether we left stayed; in spite of the fact that we tried, there is no doubt but that we lost.',
  'The reason why is that in the event that we fail, for the purpose of safety, he did not remember and did not pay any attention to it.',
  'He was not honest and it was not important.',
  // Zinsser: redundant doublets, dead nominalisations, throat-clearing.
  'Our future plans, past history, end result and personal opinion completely eliminate doubt.',
  'We make a decision, come to a conclusion, give consideration to it and reach an agreement.',
  'It goes without saying that I would like to emphasize that, so let me begin by saying hello.',
  // Tufte: weasel evidence and quantities, and a crowd of acronyms.
  'Many experts say, studies show, most people agree and research suggests that the vast majority grow exponentially countless times.',
  'The API and SDK and KPI audit ran.',
  // Plain English: bureaucratic and formal words, and a long sentence.
  'Pursuant to the rules, prior to and subsequent to the meeting, in accordance with policy and with a view to growth, we assist, purchase and inform.',
  LONG_PLAIN,
  // Hemingway: weak verb and adverb, stacked qualifiers, and a clause chain.
  'She walked quickly, walked slowly, ran quickly, said loudly, said softly and looked closely at a very small, very big and very tired dog.',
  'The old man, who had fished alone for many long days, rowed out again, past the reef, into the deep blue water where the big fish swim.',
  // Shared: quoted words are left alone, a repeat in one block is one finding, a capital stays.
  'Orwell wrote “utilize” as an example; Utilize it, utilize it again.',
  // A ghosted block is not read.
  { ghosted: 'We utilize synergy.' }
];

var GUIDE_IDS = ['orwell', 'economist', 'strunk', 'zinsser', 'tufte', 'plain', 'hemingway'];

function draft(Core) {
  return Core.createDocument({
    title: 'Every guide',
    blocks: PARAGRAPHS.map(function (p, i) {
      var block = Core.createBlock('p', [typeof p === 'string' ? p : p.ghosted]);
      block.id = 'b' + i;
      if (typeof p !== 'string') block.ghosted = true;
      return block;
    })
  });
}

function withoutIds(report) {
  return Object.assign({}, report, {
    findings: report.findings.map(function (f) {
      var copy = Object.assign({}, f);
      delete copy.id;
      return copy;
    })
  });
}

/** Every report the golden file holds, by the guides asked for. */
function reports(Guides, Core) {
  var doc = draft(Core);
  var out = {};
  GUIDE_IDS.forEach(function (id) {
    out[id] = withoutIds(Guides.analyzeStyleGuides(doc, [id]));
  });
  out.all = withoutIds(Guides.analyzeStyleGuides(doc, GUIDE_IDS));
  out.default = withoutIds(Guides.analyzeStyleGuides(doc));
  out.unknown = withoutIds(Guides.analyzeStyleGuides(doc, ['nobody', 'plain']));
  return out;
}

module.exports = { PARAGRAPHS: PARAGRAPHS, GUIDE_IDS: GUIDE_IDS, draft: draft, reports: reports };
