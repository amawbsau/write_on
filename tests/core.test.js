'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var execFileSync = require('node:child_process').execFileSync;

var Core = require('../src/core.js');
var OfflineTakes = require('../src/offline-takes.js');
var Latex = require('../src/latex.js');
var Docx = require('../src/docx.js');
var Guides = require('../src/style-guides.js');
var Lab = require('../src/lab.js');
var Publish = require('../src/publishing.js');
var AiProviders = require('../src/ai-providers.js');

test('Working .md round-trip preserves inline alts, paragraph alts, ghosts, and overflow', function () {
  var md = [
    '# Working Title',
    '',
    'This is {alpha || >beta || gamma} in a {~~hidden aside ~~}clean line.',
    '',
    ':::alt [2]',
    'First paragraph take with **bold** and *italic*.',
    '---',
    'Second paragraph take chosen actively.',
    ':::',
    '',
    ':::ghost',
    'Entire ghosted paragraph that should stay dimmed.',
    ':::',
    '',
    ':::ghost',
    ':::alt [2]',
    'Ghosted take one',
    '---',
    'Ghosted take two',
    ':::',
    ':::',
    '',
    '- Bullet item one',
    '1. Ordered item one',
    '',
    '<!-- overflow -->',
    '',
    'First overflow stash card.',
    '',
    '<!-- card -->',
    '',
    'Second overflow stash card.'
  ].join('\n');

  var doc = Core.parseWorkingMarkdown(md);
  assert.equal(doc.title, 'Working Title');
  assert.equal(doc.overflow.length, 2);
  assert.equal(doc.overflow[0].text, 'First overflow stash card.');
  assert.equal(doc.overflow[1].text, 'Second overflow stash card.');

  // Paragraph with inline alt + inline ghost
  var tokens = Core.parseInlineTokens(doc.blocks[1].variants[0]);
  var altTok = tokens.find(function (t) { return t.kind === 'alt'; });
  var ghostTok = tokens.find(function (t) { return t.kind === 'ghost'; });
  assert.ok(altTok);
  assert.deepEqual(altTok.options, ['alpha', 'beta', 'gamma']);
  assert.equal(altTok.active, 1);
  assert.ok(ghostTok);
  assert.equal(ghostTok.text, 'hidden aside ');

  // Block alt [2]
  assert.equal(doc.blocks[2].variants.length, 2);
  assert.equal(doc.blocks[2].activeVariant, 1);

  // Full ghosted block & nested ghosted alt block
  assert.equal(doc.blocks[3].ghosted, true);
  assert.equal(doc.blocks[4].ghosted, true);
  assert.equal(doc.blocks[4].variants.length, 2);
  assert.equal(doc.blocks[4].activeVariant, 1);

  // Serialize back and re-parse to verify strict round-trip stability
  var serialized = Core.serializeWorkingMarkdown(doc);
  var doc2 = Core.parseWorkingMarkdown(serialized);
  assert.equal(Core.serializeWorkingMarkdown(doc2), serialized);
});

test('Clean Markdown and document stats exclude ghosts, inactive variants, and overflow', function () {
  var md = [
    '# Write_On Essay',
    '',
    'Active {one || >two} words {~~secret ghosted phrase~~} here.',
    '',
    ':::ghost',
    'Ghost block excluded completely.',
    ':::',
    '',
    '<!-- overflow -->',
    '',
    'Overflow card never counted or exported.'
  ].join('\n');

  var doc = Core.parseWorkingMarkdown(md);
  var clean = Core.serializeCleanMarkdown(doc);
  assert.match(clean, /^# Write_On Essay/);
  assert.match(clean, /Active two words here\./);
  assert.ok(!clean.includes('one'));
  assert.ok(!clean.includes('secret ghosted phrase'));
  assert.ok(!clean.includes('Ghost block'));
  assert.ok(!clean.includes('Overflow card'));

  // Write_On underscore must not become italic inside parseInlineRuns
  var h1Runs = Core.parseInlineRuns('Write_On Essay');
  assert.equal(h1Runs.length, 1);
  assert.equal(h1Runs[0].text, 'Write_On Essay');
  assert.ok(!h1Runs[0].italic);

  var stats = Core.computeDocumentStats(doc);
  // Active words: "Write_On" (1) + "Essay" (1) + "Active" (1) + "two" (1) + "words" (1) + "here" (1) = 6
  assert.equal(stats.activeWords, 6);
  // Ghosted words: "secret ghosted phrase" (3) + "Ghost block excluded completely" (4) = 7
  assert.equal(stats.ghostedWords, 7);
  assert.equal(stats.overflowCount, 1);
  assert.equal(stats.alternativeCount, 1);
});

test('the offline trim engine proposes cuts at each target and applies them as ghosts', function () {
  var md = [
    '# Lab Check',
    '',
    'In order to really test this, it is important to note that the sentence was written very slowly and keeps running far beyond thirty five words without pausing to catch its breath while the the words pile up needlessly across the page.'
  ].join('\n');

  var doc = Core.parseWorkingMarkdown(md);

  [10, 20, 30, 50].forEach(function (pct) {
    var trims = OfflineTakes.proposeOfflineTrims(doc, pct);
    assert.ok(trims.length > 0, 'Expected trim proposals for ' + pct + '%');
  });

  var proposals = OfflineTakes.proposeOfflineTrims(doc, 20);
  var targetBlock = doc.blocks[1];
  var beforeWords = Core.computeDocumentStats(doc).activeWords;
  var applied = OfflineTakes.applyTrimToVariant(targetBlock.variants[0], proposals[0]);
  assert.equal(applied.applied, true);
  assert.ok(applied.text.includes('{~~'));
  targetBlock.variants[0] = applied.text;
  var afterWords = Core.computeDocumentStats(doc).activeWords;
  assert.ok(afterWords < beforeWords);
});

test('Genuine OOXML Microsoft Word (.docx) export passes ZIP CRC & XML validation', function () {
  var md = [
    '# Quarterly Note & Review <2026>',
    '',
    'We chose **clarity** over *bloat* (`inline_code`) with {older || >sharper} phrasing. {~~Ghosted aside~~}',
    '',
    '> Good tools stay out of the way.',
    '',
    '- First bullet & detail',
    '- Second bullet',
    '',
    '1. Step one',
    '2. Step two',
    '',
    '---',
    '',
    'Final "quoted" line\'s closure.',
    '',
    ':::ghost',
    'Ghosted paragraph never exported.',
    ':::',
    '',
    '<!-- overflow -->',
    '',
    'Overflow note never exported.'
  ].join('\n');

  var doc = Core.parseWorkingMarkdown(md);
  var bytes = Docx.exportDocxBytes(doc);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes[0], 0x50); // P
  assert.equal(bytes[1], 0x4b); // K

  var tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'writeon-docx-'));
  var docxPath = path.join(tmpDir, 'test.docx');
  fs.writeFileSync(docxPath, bytes);

  var pyScript = [
    'import zipfile, xml.etree.ElementTree as ET, sys',
    'p = sys.argv[1]',
    'with zipfile.ZipFile(p, "r") as z:',
    '    bad = z.testzip()',
    '    assert bad is None, f"Corrupt zip entry: {bad}"',
    '    names = set(z.namelist())',
    '    for req in ["[Content_Types].xml", "_rels/.rels", "word/_rels/document.xml.rels", "word/styles.xml", "word/numbering.xml", "word/document.xml"]:',
    '        assert req in names, f"Missing {req}"',
    '        ET.fromstring(z.read(req))',
    '    doc_xml = z.read("word/document.xml").decode("utf-8")',
    '    assert "sharper" in doc_xml',
    '    assert "clarity" in doc_xml',
    '    assert "bloat" in doc_xml',
    '    assert "inline_code" in doc_xml',
    '    assert "Quarterly Note &amp; Review &lt;2026&gt;" in doc_xml',
    '    assert "older" not in doc_xml',
    '    assert "Ghosted aside" not in doc_xml',
    '    assert "Ghosted paragraph" not in doc_xml',
    '    assert "Overflow note" not in doc_xml',
    'print("DOCX_OK")'
  ].join('\n');

  var out = execFileSync('python3', ['-c', pyScript, docxPath], { encoding: 'utf8' });
  assert.match(out, /DOCX_OK/);
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('LaTeX (.tex) exporter formats structure, escapes all special characters, and omits ghosts/overflow', function () {
  var md = [
    '# Paper Title',
    '',
    '## Section 100% Ready',
    '',
    'Use **bold**, *italic*, `code_var`, and symbols: $100 & #1 ^ _ ~ {braces} \\slash — em-dash.',
    '',
    '> Quote block text.',
    '',
    '- Bullet item',
    '1. Ordered item',
    '',
    '{~~Ghosted secret text~~}',
    '',
    '<!-- overflow -->',
    '',
    'Overflow secret text'
  ].join('\n');

  var doc = Core.parseWorkingMarkdown(md);
  var tex = Latex.exportLatex(doc);

  assert.match(tex, /\\documentclass\[11pt\]\{article\}/);
  assert.match(tex, /\\title\{Paper Title\}/);
  assert.match(tex, /\\begin\{document\}/);
  assert.match(tex, /\\subsection\*\{Section 100\\% Ready\}/);
  assert.match(tex, /\\textbf\{bold\}/);
  assert.match(tex, /\\emph\{italic\}/);
  assert.match(tex, /\\texttt\{code\\_var\}/);
  assert.match(tex, /\\\$100 \\& \\#1 \\textasciicircum\{\} \\_ \\textasciitilde\{\} \\\{braces\\\} \\textbackslash\{\}slash --- em-dash\./);
  assert.match(tex, /\\begin\{quote\}/);
  assert.match(tex, /\\begin\{itemize\}/);
  assert.match(tex, /\\begin\{enumerate\}/);
  assert.match(tex, /\\end\{document\}/);
  assert.ok(!tex.includes('Ghosted secret text'));
  assert.ok(!tex.includes('Overflow secret text'));
});

test('Core markdown joining, clean ghost resolution, and bold-safe Lab trims preserve inline formatting', function () {
  // 1. Touching identical delimiter levels merge seamlessly; mixed levels do not merge
  assert.equal(
    Core.joinMarkdownSegments(Core.joinMarkdownSegments('**very **', '**bold**'), '** phrase**'),
    '**very bold phrase**'
  );
  assert.equal(
    Core.joinMarkdownSegments(Core.joinMarkdownSegments('*very *', '*quiet*'), '* line*'),
    '*very quiet line*'
  );
  assert.equal(
    Core.joinMarkdownSegments(Core.joinMarkdownSegments('***very ***', '***deep***'), '*** cut***'),
    '***very deep cut***'
  );
  assert.equal(
    Core.joinMarkdownSegments(Core.joinMarkdownSegments('`foo_`', '`bar`'), '`_baz`'),
    '`foo_bar_baz`'
  );
  // Mixed delimiter levels remain separate instead of corrupting delimiters
  assert.equal(Core.joinMarkdownSegments('***very ***', '**bold**'), '***very *****bold**');

  // 2. mergeAdjacentTextTokens merges text tokens restored beside split bold spans
  var merged = Core.mergeAdjacentTextTokens([
    { kind: 'text', value: 'A **very ' }, // non-closing won't trigger
    { kind: 'text', value: 'other' }
  ]);
  assert.equal(merged[0].value, 'A **very other');

  var restoredBold = Core.mergeAdjacentTextTokens([
    { kind: 'text', value: 'A **very **' },
    { kind: 'text', value: '**bold**' },
    { kind: 'text', value: '** phrase** here.' }
  ]);
  assert.equal(restoredBold.length, 1);
  assert.equal(restoredBold[0].value, 'A **very bold phrase** here.');

  // 3. resolveInlineClean merges split formatting across omitted ghosts & normalizes outer whitespace
  assert.equal(Core.resolveInlineClean('Here is **some **{~~**very**~~}** bold** text.'), 'Here is **some bold** text.');
  assert.equal(Core.resolveInlineClean('A **very **{~~**bold**~~} idea.'), 'A **very** idea.');

  // 4. applyTrimToVariant inside bold text wraps ghost in bold and keeps surrounding bold intact
  var trimmed = OfflineTakes.applyTrimToVariant('**In order to really test bold trims**', {
    phrase: 'In order to',
    replacement: 'To'
  });
  assert.equal(trimmed.applied, true);
  assert.equal(trimmed.text, '{~~**In order to**~~} **To really test bold trims**');
  assert.equal(Core.resolveInlineClean(trimmed.text), '**To really test bold trims**');
});

test('Phonetic a/an sync, case adaptation, linked chords, and overflow-notes round-trip', function () {
  assert.equal(Guides.needsIndefiniteAn('apple'), true);
  assert.equal(Guides.needsIndefiniteAn('honest answer'), true);
  assert.equal(Guides.needsIndefiniteAn('MBA candidate'), true);
  assert.equal(Guides.needsIndefiniteAn('8-week sprint'), true);
  assert.equal(Guides.needsIndefiniteAn('user'), false);
  assert.equal(Guides.needsIndefiniteAn('university'), false);
  assert.equal(Guides.needsIndefiniteAn('European draft'), false);
  assert.equal(Guides.needsIndefiniteAn('10-week sprint'), false);

  var parsedArt = Core.parseInlineTokens('Write a {unique || >honest} draft.');
  var artAltIdx = parsedArt.findIndex(function (t) { return t.kind === 'alt'; });
  parsedArt[artAltIdx].active = 1;
  var syncedArt = Guides.syncArticlesInTokens(parsedArt, artAltIdx);
  assert.equal(syncedArt.changed, true);
  assert.equal(syncedArt.tokens[0].value, 'Write an ');

  parsedArt[artAltIdx].active = 0;
  var revertedArt = Guides.syncArticlesInTokens(parsedArt, artAltIdx);
  assert.equal(revertedArt.tokens[0].value, 'Write a ');

  // Case adaptation keeps mid-sentence lowercase and capitalizes at sentence start
  var capToks = Core.parseInlineTokens('{Clear || >vivid} prose helps. I like {clear || >vivid} prose.');
  assert.equal(Guides.adaptOptionCaseForContext(capToks, 0, 'vivid'), 'Vivid');
  assert.equal(Guides.adaptOptionCaseForContext(capToks, 2, 'vivid'), 'vivid');

  // Linked chords {#group:...} round-trip cleanly
  var chordMd = 'Start {#1:clean || >sharp} and end {#1:quiet || >calm}.';
  var chordToks = Core.parseInlineTokens(chordMd);
  var chordAlts = chordToks.filter(function (t) { return t.kind === 'alt'; });
  assert.equal(chordAlts.length, 2);
  assert.equal(chordAlts[0].chordGroup, '1');
  assert.equal(chordAlts[1].chordGroup, '1');
  assert.equal(Core.serializeInlineTokens(chordToks), chordMd);

  // Overflow freeform margin notes survive Working .md round-trip but stay absent from Clean .md
  var doc = Core.createDocument({
    title: 'Notes Test',
    blocks: [Core.createBlock('p', ['Simple prose line.'])],
    overflow: [{ id: 'ov1', text: 'Parked card.', createdAt: 1 }],
    meta: { targetWords: 120, overflowNotes: 'Outline beat one\nOutline beat two', botOptions: {}, sessionStats: { drafted: 1, ghosted: 0, settled: 0 }, historySnapshots: [] }
  });
  var working = Core.serializeWorkingMarkdown(doc);
  assert.ok(working.includes('<!-- overflow-notes -->'));
  var reparsed = Core.parseWorkingMarkdown(working);
  assert.equal(reparsed.meta.overflowNotes, 'Outline beat one\nOutline beat two');
  var clean = Core.serializeCleanMarkdown(reparsed);
  assert.ok(!clean.includes('Outline beat one'));
  assert.ok(!clean.includes('Parked card'));
});

// WH20 (issue #22, the owner's decision of 15 December 2026): "a" or "an" follows the take, with
// the one rule W13 made (src/articles.js), at the take's boundary.
function showTake(text, active) {
  var tokens = Core.parseInlineTokens(text);
  var at = tokens.findIndex(function (t) { return t.kind === 'alt'; });
  tokens[at].active = active;
  return Core.serializeInlineTokens(Guides.syncArticlesInTokens(tokens, at).tokens);
}

test('a or an follows the take shown: an orange, a pear, and back to an orange', function () {
  assert.equal(showTake('I ate an {orange || pear} today.', 1), 'I ate a {orange || >pear} today.');
  assert.equal(showTake('I ate a {orange || >pear} today.', 0), 'I ate an {orange || pear} today.');
  assert.equal(showTake('{An orange || A pear} fell.', 1), '{An orange || >A pear} fell.', 'an article inside the takes is theirs');
});

test('the article keeps its case at a sentence start, and goes by sound: an hour, a unicorn', function () {
  assert.equal(showTake('A {pear || apple} fell.', 1), 'An {pear || >apple} fell.');
  assert.equal(showTake('It fell. An {apple || pear} fell too.', 1), 'It fell. A {apple || >pear} fell too.');
  assert.equal(showTake('Wait a {minute || hour}.', 1), 'Wait an {minute || >hour}.');
  assert.equal(showTake('She rode an {elephant || unicorn}.', 1), 'She rode a {elephant || >unicorn}.');
});

test('Plan A stays; no article, or a word between, changes nothing', function () {
  assert.equal(showTake('We chose Plan A {option || exit}.', 1), 'We chose Plan A {option || >exit}.');
  assert.equal(showTake('We chose Plan {A || B} {apple || pear}.', 0), 'We chose Plan {A || B} {apple || pear}.');
  assert.equal(showTake('{Apples || Pears} fell.', 1), '{Apples || >Pears} fell.');
  assert.equal(showTake('I ate an orange and {apple || pear}.', 1), 'I ate an orange and {apple || >pear}.');
  assert.equal(showTake('I ate an ripe {apple || pear}.', 1), 'I ate an ripe {apple || >pear}.');
  assert.equal(showTake('I ate an {orange || }.', 1), 'I ate an {orange || >}.', 'a blank take leaves the article');
});

test('the Lab’s article check and Guides.needsIndefiniteAn use the same rule as the takes', function () {
  assert.equal(Guides.needsIndefiniteAn('URL'), false);
  assert.equal(Guides.needsIndefiniteAn('X-ray'), true);
  assert.equal(Guides.needsIndefiniteAn('**hour**'), true);
  assert.equal(Guides.needsIndefiniteAn(''), false);
  function articleFixes(text) {
    var doc = Core.createDocument({ title: 't', blocks: [Core.createBlock('p', [text])] });
    return Lab.analyzeLab(doc, ['grammar']).findings.map(function (f) { return f.match + ' → ' + f.replacement; });
  }
  assert.deepEqual(articleFixes('A URL, a heir, An user and A B.'), ['a heir → an heir', 'An user → A user']);
});

test('All 7 Style Guides, Lab Guide 6 lenses, and privacy-safe AI Style Review', async function () {
  var mdDoc = Core.createDocument({
    title: 'Style Test',
    blocks: [
      Core.createBlock('p', [
        'We must utilise the the synergy to literally run a honest API SDK KPI audit and make a decision on future plans.'
      ]),
      Core.createBlock('p', [
        'In spite of the fact that it is important to note that teams in order to make steady progress, they was basically forced to implement the new implementation, coordination, and stabilization process rapidly, because everything was written in haste.'
      ]),
      Core.createBlock('p', ['It must be considered as an iron curtain rising from the ashes.']),
      Object.assign(Core.createBlock('p', ['SECRET_GHOST_TOKEN in order to utilize']), { ghosted: true })
    ],
    overflow: [{ id: 'ovx', text: 'SECRET_OVERFLOW_TOKEN', createdAt: 1 }]
  });

  var allGuides = Guides.STYLE_GUIDES.map(function (g) { return g.id; });
  assert.deepEqual(allGuides, ['orwell', 'economist', 'strunk', 'zinsser', 'tufte', 'plain', 'hemingway']);

  var report = Guides.analyzeStyleGuides(mdDoc, allGuides);
  var foundGuides = {};
  report.findings.forEach(function (f) {
    foundGuides[f.guideId] = true;
  });
  allGuides.forEach(function (gid) {
    assert.ok(foundGuides[gid], 'Expected findings for style guide "' + gid + '"');
  });
  assert.equal(report.scorecard.flags, report.findings.length);
  assert.ok(report.scorecard.wordsToCut > 0);

  // Lab Guide 6 lenses
  var allLenses = Guides.LAB_GUIDE_LENSES.map(function (l) { return l.id; });
  var lensReport = Guides.analyzeLabGuideLenses(mdDoc, allLenses);
  assert.ok(lensReport.countsByLens.grammar >= 2, 'Expected repeated-word and a/an grammar flags');
  assert.ok(lensReport.countsByLens.weak >= 1, 'Expected weak passive/expletive flag');
  assert.ok(lensReport.countsByLens.long >= 1, 'Expected long sentence flag');
  assert.ok(lensReport.countsByLens.convoluted >= 1, 'Expected convoluted sentence flag');
  assert.ok(lensReport.countsByLens.tone >= 1, 'Expected jargon tone flag');
  assert.ok(lensReport.countsByLens.filler >= 1, 'Expected filler/hedge flag');

  // Privacy invariant on AI style review
  var sentPayload = '';
  var aiRes = await Guides.requestAiStyleReview(
    {
      provider: 'openai',
      apiKey: 'sk-test-style-privacy',
      model: 'gpt-4o',
      blocks: mdDoc.blocks,
      guideIds: ['orwell', 'economist']
    },
    async function (_url, opts) {
      sentPayload = opts.body;
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify([
                  {
                    guideId: 'orwell',
                    blockId: mdDoc.blocks[0].id,
                    ruleLabel: 'Rule 2 · Simple Word',
                    phrase: 'utilise',
                    suggestion: 'use',
                    message: 'Short Anglo-Saxon verb.'
                  }
                ])
              }
            }
          ]
        })
      };
    }
  );
  assert.ok(!sentPayload.includes('SECRET_GHOST_TOKEN'), 'Ghost text must never leave local buffer');
  assert.ok(!sentPayload.includes('SECRET_OVERFLOW_TOKEN'), 'Overflow cards must never leave local buffer');
  assert.equal(aiRes.findings[0].suggestion, 'use');
});

test('Craft analyzers: Cadence Map, Ear Script, Echo Radar, Abstraction Thermometer & Budget Trimmer', function () {
  var craftDoc = Core.createDocument({
    title: 'Craft',
    blocks: [
      Core.createBlock('p', [
        'Writers draft clean clear lines on paper every single morning. Editors review every single line for clarity before noon arrives. Readers enjoy crisp bright prose when every sentence moves well.'
      ]),
      Core.createBlock('p', [
        'Write clearly. Write concisely. The {draft || >page} uses paperclip notes and wooden desk tools at 9 AM.'
      ]),
      Core.createBlock('p', [
        'This framework of strategic organizational quality optimization leverages conceptual capabilities for system alignment and stakeholder value realization across initiatives.'
      ]),
      Core.createBlock('p', [
        'In order to actually move forward, it is important to note that we really basically need to ship clean prose that was written carefully.'
      ]),
      Object.assign(Core.createBlock('p', ['Do not speak ghosted prose aloud.']), { ghosted: true })
    ]
  });

  var cad = Guides.analyzeCadence(craftDoc);
  assert.equal(cad.monotonousBlocks >= 1, true, '3 consecutive ~10w sentences should trigger cadence monotony');

  var cues = Guides.buildEarScript(craftDoc);
  assert.ok(cues.some(function (c) { return c.text.includes('draft'); }));
  assert.ok(!cues.some(function (c) { return c.text.includes('ghosted prose'); }), 'Ear script skips ghosts');

  var echoes = Guides.analyzeEchoRadar(craftDoc, 60);
  assert.ok(echoes.some(function (e) { return e.stem === 'single'; }), 'Echo radar catches unintentional nearby repeat');

  var abs = Guides.analyzeAbstraction(craftDoc);
  var concreteRow = abs.find(function (a) { return a.blockId === craftDoc.blocks[1].id; });
  var abstractRow = abs.find(function (a) { return a.blockId === craftDoc.blocks[2].id; });
  assert.ok(concreteRow.concreteWords > abstractRow.concreteWords);
  assert.ok(concreteRow.abstractWords < abstractRow.abstractWords);
  assert.equal(abstractRow.isAbstractHeavy, true);

  var cuts = Guides.proposeBudgetTrims(craftDoc, 30);
  assert.ok(cuts.length > 0, 'Budget trimmer proposes cuts when activeWords exceed target');
  var underCap = Guides.proposeBudgetTrims(craftDoc, 5000);
  assert.deepEqual(underCap, [], 'Budget trimmer returns empty when already under budget');
});

test('Context-aware AI alternatives include surrounding prose, exclude ghosts/overflow, and reject replicas', async function () {
  // 1. Replica detection & filtering against case, quotes, punctuation, markdown, decorators, and stack items
  assert.equal(OfflineTakes.isReplicaAlternative('Clutter', ['Clutter']), true);
  assert.equal(OfflineTakes.isReplicaAlternative('clutter', ['Clutter']), true);
  assert.equal(OfflineTakes.isReplicaAlternative('CLUTTER.', ['Clutter']), true);
  assert.equal(OfflineTakes.isReplicaAlternative('"Clutter"', ['Clutter']), true);
  assert.equal(OfflineTakes.isReplicaAlternative('**Clutter**', ['Clutter']), true);
  assert.equal(OfflineTakes.isReplicaAlternative('Clutter (alt)', ['Clutter']), true);
  assert.equal(OfflineTakes.isReplicaAlternative('Take: Clutter', ['Clutter']), true);
  assert.equal(OfflineTakes.isReplicaAlternative('Option 2: Clutter', ['Clutter']), true);
  assert.equal(OfflineTakes.isReplicaAlternative('Clutter [alt]', ['Clutter']), true);
  assert.equal(OfflineTakes.isReplicaAlternative('Noise', ['Clutter', 'Excess']), false);

  var filtered = OfflineTakes.filterDistinctAlternatives(
    ['Clutter', 'clutter!', '"Clutter"', '**Clutter**', 'Clutter (alt)', 'Take: Clutter', 'Excess', 'Noise', 'noise', 'Distraction'],
    'Clutter',
    ['Excess'],
    3
  );
  assert.deepEqual(filtered, ['Noise', 'Distraction']);

  // 2. Offline suggestions for 'Clutter' and 'reader' return distinct synonyms, and unknown rare words return []
  var clutterOffline = OfflineTakes.suggestOfflineAlternatives('Clutter', 'Places to Think Without Clutter', '');
  assert.equal(clutterOffline.source, 'offline');
  assert.equal(clutterOffline.alternatives.length, 3);
  clutterOffline.alternatives.forEach(function (alt) {
    assert.equal(OfflineTakes.isReplicaAlternative(alt, ['Clutter']), false, 'Offline suggestion must never echo target: ' + alt);
  });

  var readerOffline = OfflineTakes.suggestOfflineAlternatives('reader', 'Know the reader.', '');
  assert.equal(readerOffline.alternatives.length, 3);
  assert.equal(readerOffline.alternatives.some(function (a) { return a.toLowerCase() === 'reader'; }), false);

  var rareOffline = OfflineTakes.suggestOfflineAlternatives('Zzyzx', 'Visit Zzyzx today.', '');
  assert.deepEqual(rareOffline.alternatives, [], 'Unknown rare words should return empty instead of fake (alt)/Take: templates');

  // 2b. The offline thesaurus (issue #21, U11b): Open English WordNet answers "frequently", the
  // hand-written list still comes first, a word's other takes are pooled in, and the word before
  // it picks the part of speech.
  var frequently = OfflineTakes.suggestOfflineAlternatives('Frequently', 'It <<Frequently>> rains.', '');
  assert.deepEqual(frequently.alternatives, ['Often', 'Oftentimes', 'Oft']);
  assert.deepEqual(OfflineTakes.suggestOfflineAlternatives('clear', '', '').alternatives, ['crisp', 'plain', 'unmistakable'], 'the hand-written list wins');
  var tried = ['Frequently', 'Often', 'Oftentimes', 'Oft', 'Ofttimes'];
  assert.deepEqual(OfflineTakes.suggestOfflineAlternatives('Frequently', '', '', tried).alternatives, ['Routinely', 'Regularly', 'Time and again'], 'then pooled from the take "Often"');
  assert.deepEqual(OfflineTakes.suggestOfflineAlternatives('test', 'Pass the <<test>> first.', '').alternatives, ['trial', 'trial run', 'tryout'], 'a noun after "the"');
  assert.deepEqual(OfflineTakes.suggestOfflineAlternatives('test', 'I want to <<test>> it.', '').alternatives, ['prove', 'try', 'try out'], 'a verb after "to"');
  assert.deepEqual(OfflineTakes.suggestOfflineAlternatives('buried,', '', '').alternatives, ['interred,', 'entombed,', 'immersed,']);

  // 3. Privacy-safe rich context builder includes neighboring prose & <<target>>, excluding ghosts & overflow
  var welcomeMd = [
    '# Settling Into the Right Words',
    '',
    '## Places to Think Without {Clutter || >Clutter}',
    '',
    'Write_On separates the page into calm places. {~~PRIVATE_GHOST_SPAN~~} Keep active prose up front.',
    '',
    ':::ghost',
    'PRIVATE_GHOST_BLOCK',
    ':::',
    '',
    '<!-- overflow -->',
    '',
    'PRIVATE_OVERFLOW_CARD'
  ].join('\n');
  var doc = Core.parseWorkingMarkdown(welcomeMd);
  var h2 = doc.blocks[1];
  var tokens = Core.parseInlineTokens(h2.variants[h2.activeVariant]);
  var altIdx = tokens.findIndex(function (t) { return t.kind === 'alt'; });
  var builtContext = OfflineTakes.buildAlternativeContext(doc, {
    blockId: h2.id,
    mode: 'inline',
    targetText: 'Clutter',
    tokens: tokens,
    tokenIndex: altIdx
  });
  assert.ok(builtContext.includes('Places to Think Without <<Clutter>>'), 'Target occurrence should be marked with <<...>>');
  assert.ok(builtContext.includes('Settling Into the Right Words'), 'Should include preceding section context');
  assert.ok(builtContext.includes('Write_On separates the page into calm places.'), 'Should include following paragraph context');
  assert.ok(!builtContext.includes('PRIVATE_GHOST_SPAN'), 'Ghost spans must never enter AI context');
  assert.ok(!builtContext.includes('PRIVATE_GHOST_BLOCK'), 'Ghost blocks must never enter AI context');
  assert.ok(!builtContext.includes('PRIVATE_OVERFLOW_CARD'), 'Overflow cards must never enter AI context');

  // 4. requestAiAlternatives sends context + existing options + distinctness rules and filters LLM replicas
  var capturedBody = '';
  var filteredAiRes = await AiProviders.requestAiAlternatives(
    {
      provider: 'openai',
      apiKey: 'sk-test-replica-guard',
      model: 'gpt-4o-mini',
      targetText: 'Clutter',
      surroundingText: builtContext,
      existingOptions: ['Clutter', 'Excess'],
      level: 'word',
      blockType: 'h2'
    },
    async function (url, opts) {
      capturedBody = opts.body;
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({
          choices: [{
            message: {
              content: JSON.stringify([
                'Clutter',
                'clutter!',
                '"Clutter"',
                'Clutter (alt)',
                'Take: Clutter',
                'Excess',
                'Noise',
                'Static'
              ])
            }
          }]
        })
      };
    }
  );

  assert.ok(capturedBody.includes('Write_On separates the page into calm places.'), 'Outgoing prompt must contain surrounding prose');
  assert.ok(capturedBody.includes('Places to Think Without <<Clutter>>'), 'Outgoing prompt must include target sentence/heading');
  assert.ok(capturedBody.includes('Level: word'), 'Outgoing prompt must specify word level');
  assert.ok(capturedBody.includes('Excess'), 'Outgoing prompt must warn against repeating existing stack options');
  assert.ok(/genuinely different|never repeat/i.test(capturedBody), 'Prompt must instruct AI not to repeat current word');
  assert.ok(!capturedBody.includes('PRIVATE_GHOST_SPAN') && !capturedBody.includes('PRIVATE_OVERFLOW_CARD'));
  assert.deepEqual(filteredAiRes.alternatives, ['Noise', 'Static']);

  // 5. All-replica AI response returns [] (never falls back to fake "(alt)" or offline echoes)
  var allReplicaAiRes = await AiProviders.requestAiAlternatives(
    {
      provider: 'openai',
      apiKey: 'sk-test-replica-guard',
      targetText: 'Zzyzx',
      surroundingText: 'Travel through <<Zzyzx>> by dusk.',
      level: 'word'
    },
    async function () {
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({
          choices: [{ message: { content: '["Zzyzx", "zzyzx", "Zzyzx (alt)"]' } }]
        })
      };
    }
  );
  assert.equal(allReplicaAiRes.source, 'openai');
  assert.deepEqual(allReplicaAiRes.alternatives, []);
});

test('Smart Typography, offline KaTeX math, inline images round-trip, DOCX & TeX exports', function () {
  // 1. Smart typography converts prose while preserving code, math, and URLs
  var rawProse = 'She said "Write -- now---please..." It\'s fine (c) (r) (tm) a -> b +- c. Keep `var x = "a--b";` and $x -- y$ and https://gwilym.blog/a--b.';
  var typographic = Publish.applySmartTypography(rawProse);
  assert.ok(typographic.includes('\u201cWrite \u2013 now\u2014please\u2026\u201d'));
  assert.ok(typographic.includes('It\u2019s'));
  assert.ok(typographic.includes('\u00a9 \u00ae \u2122 a \u2192 b \u00b1 c.'));
  assert.ok(typographic.includes('`var x = "a--b";`'), 'Inline code must be untouched');
  assert.ok(typographic.includes('$x -- y$'), 'Inline math must be untouched');
  assert.ok(typographic.includes('https://gwilym.blog/a--b'), 'URLs must be untouched');

  // 2. Offline KaTeX math renders MathML + currency $100 stays plain text
  var katexInline = Publish.renderLatex('E = mc^2', false);
  assert.ok(katexInline.includes('<span class="katex">') && katexInline.includes('<math'));
  assert.ok(katexInline.includes('<annotation encoding="application/x-tex">E = mc^2</annotation>'));
  var katexDisp = Publish.renderLatex('\\frac{1}{2}', true);
  assert.ok(katexDisp.includes('<math') && katexDisp.includes('display="block"'));

  var runs = Core.parseInlineRuns('Costs $100 or $200, yet $a^2 + b^2 = c^2$ is math.');
  assert.equal(runs.some(function (r) { return r.math && r.text === 'a^2 + b^2 = c^2'; }), true);
  assert.equal(runs.some(function (r) { return r.math && r.text.includes('100'); }), false);

  // 3. Inline images round-trip in Working Markdown & support omitImagePayloads
  var TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  var doc = Core.createDocument({
    title: 'Illustrated Math',
    blocks: [
      Core.createBlock('h1', ['Illustrated Math']),
      Core.createBlock('p', ['![Tiny square](wo-img://img_test)']),
      Core.createBlock('p', ['Equation $a^2 + b^2 = c^2$ with {~~PRIVATE_GHOST~~}.'])
    ],
    overflow: [{ id: 'ov1', text: 'PRIVATE_OVERFLOW', createdAt: 1 }],
    meta: {
      images: {
        img_test: { id: 'img_test', filename: 'dot.png', dataUri: TINY_PNG, cardWidth: 'wide', alt: 'Tiny square' }
      },
      ghostPost: { id: 'gp1', status: 'draft' }
    }
  });

  var fullMd = Core.serializeWorkingMarkdown(doc);
  var omittedMd = Core.serializeWorkingMarkdown(doc, { omitImagePayloads: true });
  assert.ok(fullMd.includes('data:image/png;base64,'), 'Full save embeds image data URI');
  assert.ok(!omittedMd.includes('data:image/png;base64,'), 'Source view omits base64 blob');
  assert.ok(omittedMd.includes('![Tiny square](wo-img://img_test)'));

  var reparsed = Core.parseWorkingMarkdown(fullMd);
  assert.equal(reparsed.meta.images.img_test.cardWidth, 'wide');
  assert.equal(reparsed.meta.images.img_test.dataUri, TINY_PNG);

  var sourceReparsed = Core.parseWorkingMarkdown(omittedMd, { meta: doc.meta });
  assert.equal(sourceReparsed.meta.images.img_test.dataUri, TINY_PNG);
  assert.equal(sourceReparsed.meta.ghostPost.id, 'gp1');

  // 4. LaTeX export preserves equations unescaped & DOCX embeds PNG drawing + math
  var texOut = Latex.exportLatex(doc);
  assert.ok(texOut.includes('\\usepackage{amsmath,amssymb}'));
  assert.ok(texOut.includes('$a^2 + b^2 = c^2$'));
  assert.ok(!texOut.includes('\\$a^2'));
  assert.ok(!texOut.includes('PRIVATE_GHOST') && !texOut.includes('PRIVATE_OVERFLOW'));

  var docxBytes = Docx.exportDocxBytes(doc);
  var docxText = Buffer.from(docxBytes).toString('latin1');
  assert.ok(docxText.includes('word/media/image1.png'), 'DOCX must embed inline image binary');
  assert.ok(docxText.includes('<wp:inline') && docxText.includes('Cambria Math'));
  assert.ok(!docxText.includes('PRIVATE_GHOST') && !docxText.includes('PRIVATE_OVERFLOW'));
});

test('Ghost Admin API publishing, JWT signing, HTML cards & LinkedIn API + OAuth helpers obey privacy', async function () {
  var jwt = await Publish.createGhostAdminJwt(
    '65abcdef0123456789abcdef:00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff',
    1700000000
  );
  var jwtParts = jwt.split('.');
  assert.equal(jwtParts.length, 3);
  var headerJson = JSON.parse(Buffer.from(jwtParts[0], 'base64url').toString('utf8'));
  var payloadJson = JSON.parse(Buffer.from(jwtParts[1], 'base64url').toString('utf8'));
  assert.equal(headerJson.alg, 'HS256');
  assert.equal(headerJson.kid, '65abcdef0123456789abcdef');
  assert.equal(payloadJson.aud, '/admin/');

  var TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  var doc = Core.createDocument({
    title: 'Post One',
    blocks: [
      Core.createBlock('h1', ['Post One']),
      Core.createBlock('p', ['![Chart caption](wo-img://img_1)']),
      Core.createBlock('ul', ['First {item || point} with $E = mc^2$']),
      Core.createBlock('p', ['Public {~~SECRET_GHOST~~} end.'])
    ],
    overflow: [{ id: 'ov_secret', text: 'SECRET_OVERFLOW', createdAt: 1 }],
    meta: {
      images: {
        img_1: { id: 'img_1', filename: 'chart.png', dataUri: TINY_PNG, cardWidth: 'wide', alt: 'Chart caption' }
      }
    }
  });

  var ghostCalls = [];
  var ghostRes = await Publish.publishToBlog(
    {
      doc: doc,
      siteUrl: 'https://gwilym.blog',
      adminApiKey: 'key1:00112233445566778899aabbccddeeff',
      title: 'Post One',
      status: 'draft',
      tagsCsv: 'essays, math'
    },
    async function (url, opts) {
      ghostCalls.push({ url: url, opts: opts });
      if (url.includes('/images/upload/')) {
        return {
          ok: true,
          status: 200,
          text: JSON.stringify({ images: [{ url: 'https://gwilym.blog/content/images/chart.png' }] })
        };
      }
      return {
        ok: true,
        status: 201,
        text: JSON.stringify({
          posts: [{
            id: 'ghost_id_1',
            updated_at: '2026-12-11T00:00:00.000Z',
            status: 'draft',
            slug: 'post-one',
            url: 'https://gwilym.blog/p/123/'
          }]
        })
      };
    }
  );

  assert.equal(ghostCalls.length, 2);
  assert.ok(ghostCalls[0].url.endsWith('/ghost/api/admin/images/upload/'));
  assert.ok(ghostCalls[0].opts.headers.Authorization.startsWith('Ghost '));
  assert.ok(ghostCalls[0].opts.bodyBytes && ghostCalls[0].opts.bodyBytes.length > 50);

  var postPayload = JSON.parse(ghostCalls[1].opts.body).posts[0];
  assert.equal(postPayload.status, 'draft');
  assert.equal(postPayload.tags.length, 2);
  assert.ok(postPayload.html.includes('https://gwilym.blog/content/images/chart.png'));
  assert.ok(postPayload.html.includes('kg-width-wide'));
  assert.ok(postPayload.html.includes('<!--kg-card-begin: html-->'));
  assert.ok(postPayload.html.includes('<math'));
  assert.ok(!postPayload.html.includes('SECRET_GHOST') && !postPayload.html.includes('SECRET_OVERFLOW'));
  assert.equal(ghostRes.id, 'ghost_id_1');

  // LinkedIn formatting, Little Text escaping, clipboard stripping & direct publish
  var liDraft = Publish.formatDraftForLinkedin(doc);
  assert.equal(liDraft.firstImageRef, 'wo-img://img_1');
  assert.ok(liDraft.text.includes('• First item with E = mc^2'));
  assert.ok(!liDraft.text.includes('SECRET_GHOST') && !liDraft.text.includes('SECRET_OVERFLOW'));

  var escaped = Publish.escapeLinkedinCommentary('Hello @[Alice](urn:li:person:alice_1) (test) {v2}!');
  assert.equal(escaped, 'Hello @[Alice](urn:li:person:alice_1) \\(test\\) \\{v2\\}!');
  assert.equal(Publish.stripLinkedinMentionsForClipboard('Hello @[Alice](urn:li:person:alice_1)!'), 'Hello @Alice!');

  var liCalls = [];
  var liRes = await Publish.publishToLinkedin(
    {
      doc: doc,
      accessToken: 'li-tok-123',
      imageRef: 'wo-img://img_1',
      commentary: 'Sharing post with @[Alice](urn:li:person:alice_1) (new)!'
    },
    async function (url, opts) {
      liCalls.push({ url: url, opts: opts });
      if (url.endsWith('/v2/userinfo')) {
        return { ok: true, status: 200, text: JSON.stringify({ sub: 'gwilym_sub', name: 'Gwilym' }) };
      }
      if (url.includes('initializeUpload')) {
        return {
          ok: true,
          status: 200,
          text: JSON.stringify({ value: { uploadUrl: 'https://api.linkedin.com/upload/put1', image: 'urn:li:image:999' } })
        };
      }
      if (url === 'https://api.linkedin.com/upload/put1') {
        return { ok: true, status: 201, text: '' };
      }
      return {
        ok: true,
        status: 201,
        headers: { 'x-restli-id': 'urn:li:share:555' },
        text: ''
      };
    }
  );
  assert.equal(liCalls.length, 4);
  var liBody = JSON.parse(liCalls[3].opts.body);
  assert.equal(liBody.author, 'urn:li:person:gwilym_sub');
  assert.equal(liBody.content.media.id, 'urn:li:image:999');
  assert.equal(liBody.commentary, 'Sharing post with @[Alice](urn:li:person:alice_1) \\(new\\)!');
  assert.equal(liRes.postUrn, 'urn:li:share:555');
});

// What Ghost checks: HS256 over header.payload with the key's secret (hex), kid the key's id.
var GHOST_KEY_ID = '65abcdef0123456789abcdef';
var GHOST_SECRET = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';
var GHOST_JWT_INPUT = Buffer.from('{"alg":"HS256","typ":"JWT","kid":"' + GHOST_KEY_ID + '"}').toString('base64url') + '.' +
  Buffer.from('{"iat":1700000000,"exp":1700000300,"aud":"/admin/"}').toString('base64url');
var GHOST_JWT = GHOST_JWT_INPUT + '.' +
  require('node:crypto').createHmac('sha256', Buffer.from(GHOST_SECRET, 'hex')).update(GHOST_JWT_INPUT).digest('base64url');

test('Ghost\'s admin token is signed HS256 with the key\'s secret', async function () {
  assert.equal(await Publish.createGhostAdminJwt(GHOST_KEY_ID + ':' + GHOST_SECRET, 1700000000), GHOST_JWT);
});

test('Ghost\'s admin token is signed the same on a page with no crypto.subtle (the iPad build served over the LAN)', async function () {
  var vm = require('node:vm');
  var src = path.resolve(__dirname, '..', 'src');
  var ctx = { TextEncoder: TextEncoder, atob: atob, btoa: btoa, Uint8Array: Uint8Array, Uint32Array: Uint32Array, DataView: DataView, Promise: Promise, JSON: JSON, Math: Math, Date: Date, String: String, Error: Error, parseInt: parseInt, Object: Object, Array: Array };
  ctx.globalThis = ctx;
  ctx.WriteOnCore = Core;
  ['bytes.js', 'transport.js', 'links.js', 'shown-images.js', 'md-formats.js', 'tables.js', 'publishing.js'].forEach(function (file) {
    vm.runInNewContext(fs.readFileSync(path.join(src, file), 'utf8'), ctx, { filename: path.join(src, file) });
  });
  assert.equal(ctx.crypto, undefined);
  assert.equal(await ctx.WriteOnPublish.createGhostAdminJwt(GHOST_KEY_ID + ':' + GHOST_SECRET, 1700000000), GHOST_JWT);
});

test('testBlogConnection validates the API key on /posts/, not just /site/', async function () {
  // 1. Rejects when /site/ is 200 but authenticated /posts/?limit=1 fails (Ghost v6 behavior)
  await assert.rejects(
    Publish.testBlogConnection(
      { siteUrl: 'https://gwilym.blog', adminApiKey: 'bad:0011223344556677' },
      async function (url) {
        if (url.includes('/ghost/api/admin/site/')) {
          return { ok: true, status: 200, text: JSON.stringify({ site: { title: 'Gwilym' } }) };
        }
        return { ok: false, status: 400, text: JSON.stringify({ errors: [{ message: 'Invalid token' }] }) };
      }
    ),
    /Ghost Admin API Key rejected \(400\)/
  );
});

test('Unit: inline alt round-trips with formatting & chords, bold/italic transitions, and replica guard', function () {
  // 1. Repeated parse -> serialize cycles keep options, active index, formatting & chords intact
  var raw = 'Write with {#c1:**vivid** || *crisp* || >plain} clarity.';
  for (var round = 0; round < 3; round += 1) {
    var toks = Core.parseInlineTokens(raw);
    assert.equal(toks.length, 3);
    assert.equal(toks[1].kind, 'alt');
    assert.equal(toks[1].active, 2);
    assert.equal(toks[1].chordGroup, 'c1');
    raw = Core.serializeInlineTokens(toks);
  }
  assert.equal(Core.resolveInlineClean(raw), 'Write with plain clarity.');

  // Activate index 0 (**vivid**) and verify bold formatting is preserved
  var toks0 = Core.parseInlineTokens(raw);
  toks0[1].active = 0;
  var cleanBold = Core.resolveInlineClean(Core.serializeInlineTokens(toks0));
  assert.equal(cleanBold, 'Write with **vivid** clarity.');
  assert.equal(Core.parseInlineRuns(cleanBold).some(function (r) { return r.bold && r.text === 'vivid'; }), true);

  // 2. Bold / Italic / Bold+Italic parseInlineRuns + joinMarkdownSegments transitions
  var bothRuns = Core.parseInlineRuns('***both***');
  assert.equal(bothRuns.length, 1);
  assert.equal(bothRuns[0].bold, true);
  assert.equal(bothRuns[0].italic, true);
  assert.equal(bothRuns[0].text, 'both');

  assert.equal(Core.joinMarkdownSegments('**very **', '**phrase**'), '**very phrase**');
  assert.equal(Core.joinMarkdownSegments('*very *', '*phrase*'), '*very phrase*');

  // 3. Replica filter rejects case/punctuation/template echoes while allowing distinct manual-style choices
  var distinct = OfflineTakes.filterDistinctAlternatives(
    ['Completely', 'completely!', 'completely (alt)', 'Take: completely', 'utterly', 'wholly'],
    'completely',
    ['completely', 'test'],
    5
  );
  assert.deepEqual(distinct, ['utterly', 'wholly']);
});

test('Unit: offline spellcheck engine & light/dark adaptive SVG favicons', function () {
  var Spell = require('../src/spellcheck.js');
  var Icons = require('../scripts/generate-icons.js');

  // 1. Common misspellings and explicit screenshot word suggest accurate corrections
  assert.equal(Spell.checkWord('antidisestablishentarianism').misspelled, true);
  assert.equal(Spell.checkWord('antidisestablishentarianism').suggestions[0], 'antidisestablishmentarianism');
  assert.equal(Spell.checkWord('teh').suggestions[0], 'the');
  assert.equal(Spell.checkWord('recieve').suggestions[0], 'receive');
  assert.equal(Spell.checkWord('definately').suggestions[0], 'definitely');
  assert.equal(Spell.checkWord('seperate').suggestions[0], 'separate');
  assert.equal(Spell.checkWord('occuring').suggestions[0], 'occurring');
  assert.equal(Spell.checkWord('paragrpah').suggestions[0], 'paragraph');

  // 2. Case matching preserves capitalized and all-caps words
  assert.equal(Spell.checkWord('Teh').suggestions[0], 'The');
  assert.equal(Spell.checkWord('SPELING').suggestions[0], 'SPELLING');

  // 3. Valid US/UK/literary words & custom/ignored words are not falsely flagged
  ['colour', 'organise', 'centre', 'Forsooth', 'completely', 'antidisestablishmentarianism'].forEach(function (w) {
    assert.equal(Spell.checkWord(w).misspelled, false, 'Should accept valid word: ' + w);
  });
  assert.equal(Spell.checkWord('speling', { customWords: ['speling'] }).misspelled, false);
  assert.equal(Spell.checkWord('paragrpah', { ignoredWords: { paragrpah: true } }).misspelled, false);

  // 4. Adaptive light/dark favicon SVG + PNG variants
  var lightSvg = Icons.getIconSvgString('light');
  var darkSvg = Icons.getIconSvgString('dark');
  var adaptiveSvg = Icons.getIconSvgString();
  assert.ok(lightSvg.includes('#FAF8F5') && !lightSvg.includes('#181715'));
  assert.ok(darkSvg.includes('#181715') && darkSvg.includes('#E58E3C'));
  assert.ok(adaptiveSvg.includes('@media (prefers-color-scheme:dark)') && adaptiveSvg.includes('#181715'));
  var darkPng = Icons.generateIconPngBuffer(64, 'dark');
  assert.equal(darkPng[0], 0x89);
  assert.equal(darkPng[1], 0x50);
});

// The icon of 28 December 2026 (the owner's N2): a fountain nib seen head-on, its slit cut through
// the point, at the end of the line it has written. At 32 px and under it is drawn for the size:
// a bigger hole, no slit, a heavier line.
test('the app icon is the head-on nib at the end of its line, redrawn for small sizes', function () {
  var zlib = require('node:zlib');
  var Icons = require('../scripts/generate-icons.js');
  var svg = Icons.getIconSvgString('light');
  assert.ok(svg.includes(Icons.MARK.nib) && svg.includes(Icons.MARK.line), 'the nib and its line');
  assert.ok(svg.includes(Icons.MARK.slit), 'the slit, through the point');
  assert.ok(!/M 332 112|M 118 392/.test(svg), 'the diagonal nib and its wave are gone');
  var small = Icons.getIconSvgString('light', { small: true });
  assert.ok(small.includes(Icons.MARK.nib) && !small.includes(Icons.MARK.slit), 'small: no slit');
  assert.ok(Icons.MARK.smallHole.r > Icons.MARK.hole.r * 1.5, 'small: a bigger hole');
  assert.ok(decodeURIComponent(Icons.getInlineSvgFaviconDataUri()).includes("r='" + Icons.MARK.smallHole.r + "'"), 'the favicon, drawn in a tab at 16 px, is the small drawing');

  // A pixel of a PNG the generator made (one IDAT, no filter), at a point of the 64-unit mark.
  function pixelAt(size, variant, x, y) {
    var png = Icons.generateIconPngBuffer(size, variant);
    var raw = zlib.inflateSync(png.subarray(41, png.length - 16));
    var at = Icons.markPoint(x, y, size);
    var i = Math.floor(at[1]) * (size * 4 + 1) + 1 + Math.floor(at[0]) * 4;
    return [raw[i], raw[i + 1], raw[i + 2]];
  }
  var ink = [0x1c, 0x1b, 0x18], paper = [0xfa, 0xf8, 0xf5];
  assert.deepEqual(pixelAt(256, 'light', 32, 20), ink, 'the nib\'s shoulder, in ink');
  assert.deepEqual(pixelAt(256, 'light', 41, 25), paper, 'the hole shows the paper');
  assert.deepEqual(pixelAt(256, 'light', 41, 40), paper, 'the slit shows the paper');
  assert.deepEqual(pixelAt(256, 'light', 41, 49.6), paper, 'right through the point');
  assert.deepEqual(pixelAt(256, 'light', 20, 57), [0xc8, 0x6d, 0x1f], 'the line, in the accent');
  assert.deepEqual(pixelAt(256, 'light', 10, 20), paper, 'nothing left of the nib');
  assert.deepEqual(pixelAt(32, 'light', 41, 40), ink, 'at 32 px the slit is closed');
  assert.deepEqual(pixelAt(32, 'light', 41, 25), paper, 'and the hole is open');
  assert.deepEqual(pixelAt(256, 'dark', 41, 25), [0x18, 0x17, 0x15], 'dark: the hole shows the dark paper');
});

// Slice L2: the publishing text names the person's own blog, never the owner's. ED-06 A (review of
// 23 December 2026): only from an address that could be one; anything else stays "your blog".
test('a blog is named by the host of a valid address, or "your blog"', function () {
  assert.equal(Publish.ghostBlogName('https://example.com/'), 'example.com');
  assert.equal(Publish.ghostBlogName('  blog.example.org/ghost  '), 'blog.example.org');
  assert.equal(Publish.ghostBlogName('http://localhost:2368'), 'localhost:2368');
  assert.equal(Publish.ghostBlogName('https://blog.example.com:8443/path?x=1#top'), 'blog.example.com:8443');
  assert.equal(Publish.ghostBlogName(''), 'your blog');
  assert.equal(Publish.ghostBlogName('   '), 'your blog');
  assert.equal(Publish.ghostBlogName(undefined), 'your blog');
});

test('what is typed in Blog URL names the blog only once it is an address (ED-06)', function () {
  ['not a url', 'blog', 'https://', 'https://blog', 'ftp://blog.example.com', 'blog..example.com', 'blog.example.com/a b',
    'https://me@blog.example.com', '.com', 'example.', 'https://blog.example.com:port'].forEach(function (typed) {
    assert.equal(Publish.ghostBlogName(typed), 'your blog', typed);
  });
});

test('Test connection reports the first thing wrong, starting with the address (ED-06)', function () {
  var KEY = 'abc123:00112233445566778899aabbccddeeff';
  var none = Publish.ghostConnectionProblem({ siteUrl: '', adminApiKey: '' });
  assert.equal(none.field, 'siteUrl');
  assert.match(none.message, /^Enter your blog's Ghost URL, like https:\/\/blog\.example\.com\.$/);

  var bad = Publish.ghostConnectionProblem({ siteUrl: 'not a url', adminApiKey: 'also wrong' });
  assert.equal(bad.field, 'siteUrl', 'the address is reported before the key');
  assert.match(bad.message, /doesn't look like a web address/);
  assert.match(bad.message, /https:\/\/blog\.example\.com/);

  var noKey = Publish.ghostConnectionProblem({ siteUrl: 'blog.example.com', adminApiKey: ' ' });
  assert.equal(noKey.field, 'adminApiKey');
  assert.match(noKey.message, /^Enter your Admin API key/);

  var shape = Publish.ghostConnectionProblem({ siteUrl: 'blog.example.com', adminApiKey: 'justonepart' });
  assert.equal(shape.field, 'adminApiKey');
  assert.match(shape.message, /two parts joined by a colon/);
  assert.equal(Publish.ghostConnectionProblem({ siteUrl: 'blog.example.com', adminApiKey: ':secret' }).field, 'adminApiKey');

  var hex = Publish.ghostConnectionProblem({ siteUrl: 'blog.example.com', adminApiKey: 'abc123:not-hex' });
  assert.equal(hex.field, 'adminApiKey');
  assert.match(hex.message, /after the colon/);

  assert.equal(Publish.ghostConnectionProblem({ siteUrl: 'https://blog.example.com', adminApiKey: KEY }), null);
  assert.equal(Publish.ghostConnectionProblem(undefined).field, 'siteUrl');
});

test('with no Ghost URL, testing and publishing ask for one and send nothing', async function () {
  var sent = [];
  async function transport(url) {
    sent.push(url);
    return { ok: true, status: 200, text: '{}' };
  }
  var key = 'key1:00112233445566778899aabbccddeeff';
  await assert.rejects(Publish.testBlogConnection({ siteUrl: '', adminApiKey: key }, transport), /blog's Ghost URL/);
  await assert.rejects(Publish.testBlogConnection({ adminApiKey: key }, transport), /blog's Ghost URL/);
  await assert.rejects(
    Publish.publishToBlog({ doc: Core.createDocument({ title: 'T' }), siteUrl: '  ', adminApiKey: key }, transport),
    /blog's Ghost URL/
  );
  assert.deepEqual(sent, []);
});

test('the CORS help names no one\'s blog', function () {
  var snippet = Publish.getGhostCorsConfigSnippet('null');
  assert.doesNotMatch(snippet, /gwilym/i);
  assert.match(snippet, /your blog/);
});

test('an empty title line (a new draft, WH17) round-trips through the working .md as an empty heading', function () {
  var doc = Core.createDocument({ blocks: [Core.createBlock('h1', ['']), Core.createBlock('p', ['Hello'])] });
  var md = Core.serializeWorkingMarkdown(doc);
  assert.equal(md, '# \n\nHello\n');
  var back = Core.parseWorkingMarkdown(md, {});
  assert.deepEqual(back.blocks.map(function (b) { return b.type + ':' + b.variants[0]; }), ['h1:', 'p:Hello']);
  var joined = Core.parseWorkingMarkdown('Some words\n#\nMore', {});
  assert.deepEqual(joined.blocks.map(function (b) { return b.type + ':' + b.variants[0]; }), ['p:Some words', 'h1:', 'p:More']);
});

test('the Ghost help goes where it applies: the CORS help on file:// only, the proxy URL wherever the page fetches Ghost itself (DR5b)', function () {
  var places = Publish.blogHelpPlaces;
  assert.deepEqual(places({ protocol: 'file:' }), { corsHelp: true, proxyUrl: true });
  assert.deepEqual(places({ protocol: 'http:' }), { corsHelp: false, proxyUrl: true });
  assert.deepEqual(places({ protocol: 'https:' }), { corsHelp: false, proxyUrl: true });
  assert.deepEqual(places({ protocol: 'https:', hosted: true }), { corsHelp: false, proxyUrl: false });
  assert.deepEqual(places({ protocol: 'file:', electron: true }), { corsHelp: false, proxyUrl: false });
  assert.deepEqual(places({ protocol: 'file:', scriptable: true }), { corsHelp: false, proxyUrl: false });
  assert.deepEqual(places(), { corsHelp: false, proxyUrl: true });
});

test('the offline style review ignores ghosted words, as the online path does', async function () {
  var doc = Core.createDocument({ blocks: [Core.createBlock('p', ['She left. {~~The report was written by the team, basically utilize it.~~} Done.'])] });
  var res = await Guides.requestAiStyleReview({ provider: 'none', blocks: doc.blocks, guideIds: ['orwell', 'economist', 'strunk'] });
  var flagged = JSON.stringify(res.findings);
  assert.deepEqual(res.findings, [], flagged);
});

test('countWords: a curly apostrophe joins a word like a straight one', function () {
  assert.equal(Core.countWords('I don\u2019t know'), 3);
  assert.equal(Core.countWords('I don\'t know'), 3);
  assert.equal(Core.countWords('the writer\u2019s desk'), 3);
});

test('resolveInlineClean: the space before an inline image or link stays', function () {
  assert.equal(Core.resolveInlineClean('a [b](c)'), 'a [b](c)');
  assert.equal(Core.resolveInlineClean('A cat ![x](y) sleeps'), 'A cat ![x](y) sleeps');
  assert.equal(Core.computeDocumentStats(Core.parseWorkingMarkdown('A cat ![x](y) sleeps')).activeWords, 4); // alt text reads as a word, as link text does
  assert.equal(Core.computeDocumentStats(Core.parseWorkingMarkdown('A cat [x](y) sleeps')).activeWords, 4);
});

test('resolveInlineClean: only the gap beside something left out is tidied; all else is as written', function () {
  [
    ['Wait {~~now~~}! Really^[n] ?', 'Wait! Really ?'], ['Attends ! ( 1 , 2 )', 'Attends ! ( 1 , 2 )'],
    ['one  two', 'one  two'], ['Run `a  b ( 1 , 2 )` {~~gone~~} now', 'Run `a  b ( 1 , 2 )` now'], ['` a ` b', '` a ` b'],
    ['**old **way with ` a `', '**old** way with ` a `'], ['`  ` **x **y', '`  ` **x** y'],
    ['a {~~b~~} {~~c~~} d', 'a d'], ['a {~~b~~}^[c] d', 'a d'], ['{~~b~~} d', 'd'], ['a {~~b~~}', 'a'], ['a { || b} c', 'a c'], ['', ''],
    ['one\\\n{~~b~~} {~~c~~} two', 'one\\\ntwo'], ['one {~~b~~} {~~c~~}\\\ntwo', 'one\\\ntwo'], ['one\\\n{~~b~~} {~~c~~}\\\ntwo', 'one\\\ntwo'],
    ['one  \ntwo', 'one  \ntwo'], ['ends\\\n', 'ends'], ['see ({~~b~~} c) ({~~d~~})', 'see (c) ()'], ['a {~~b~~} ![p](q)', 'a ![p](q)'],
    ['a {~~b~~}![p](q)', 'a ![p](q)'], ['**bold {~~b~~}** next', '**bold** next'], ['**bold {~~b~~}**, next', '**bold**, next'],
    ['**bold **{~~b~~}, next', '**bold**, next'], ['*a *{~~b~~}* c*', '*a c*'], ['a **{~~b~~} c**', 'a **c**']
  ].forEach(function (c) { assert.equal(Core.resolveInlineClean(c[0]), c[1], JSON.stringify(c[0])); });
});

// Stream #187, core-split: the document model's edges (nulls, odd inputs, underscore runs) are pinned
// with exact values, since moving the LaTeX export out left them as core.js's own.
test('joinMarkdownSegments merges touching runs of underscores and keeps unlike ones apart', function () {
  assert.equal(Core.joinMarkdownSegments('__a __', '__b__'), '__a b__');
  assert.equal(Core.joinMarkdownSegments('_a _', '_b_'), '_a b_');
  assert.equal(Core.joinMarkdownSegments('_a_', '__b__'), '_a___b__');
  assert.equal(Core.joinMarkdownSegments(null, 'x'), 'x');
  assert.equal(Core.joinMarkdownSegments('x', undefined), 'x');
  assert.equal(Core.joinMarkdownSegments(undefined, null), '');
});

test('the inline token functions answer an empty draft for input that is not a token list', function () {
  assert.deepEqual(Core.mergeAdjacentTextTokens(null), []);
  assert.equal(Core.serializeInlineTokens('nope'), '');
  assert.deepEqual(Core.parseInlineTokens(null), []);
  assert.equal(Core.serializeInlineTokens([{ kind: 'mystery' }, { kind: 'text', value: 'a' }]), 'a');
  assert.deepEqual(Core.mergeAdjacentTextTokens([null, { kind: 'text', value: '' }, { kind: 'text', value: 'a' }]), [{ kind: 'text', value: 'a' }]);
});

test('nextId counts up under its prefix, and is "id" without one', function () {
  assert.match(Core.nextId(), /^id_/);
  assert.match(Core.nextId('blk'), /^blk_/);
  assert.notEqual(Core.nextId('blk'), Core.nextId('blk'));
});

test('stripBlockPrefix reads a missing line as an empty paragraph', function () {
  assert.equal(Core.stripBlockPrefix(null).text, '');
  assert.equal(Core.stripBlockPrefix(undefined).text, '');
});

test('an alternative splits only at a || outside nested braces', function () {
  var tokens = Core.parseInlineTokens('{a {x || y} || b}');
  assert.equal(tokens.length, 1);
  assert.deepEqual(tokens[0].options, ['a {x || y}', 'b']);
});

test('stripBlockPrefix reads each block prefix: headings, quote, bullet, number and rule', function () {
  assert.deepEqual(Core.stripBlockPrefix('### Three'), { type: 'h3', text: 'Three' });
  assert.deepEqual(Core.stripBlockPrefix('# One'), { type: 'h1', text: 'One' });
  assert.deepEqual(Core.stripBlockPrefix('#'), { type: 'h1', text: '' });
  assert.deepEqual(Core.stripBlockPrefix('> said'), { type: 'quote', text: 'said' });
  assert.deepEqual(Core.stripBlockPrefix('* item'), { type: 'ul', text: 'item' });
  assert.deepEqual(Core.stripBlockPrefix('4. step'), { type: 'ol', text: 'step' });
  assert.deepEqual(Core.stripBlockPrefix('***'), { type: 'hr', text: '---' });
  assert.deepEqual(Core.stripBlockPrefix('```js\nlet a;\n```'), { type: 'code', text: 'let a;', lang: 'js' });
});

test('formatBlockWithPrefix writes each type, and leaves an unknown type as its text', function () {
  assert.equal(Core.formatBlockWithPrefix('h4', 'x'), '#### x');
  assert.equal(Core.formatBlockWithPrefix('quote', 'a\nb'), '> a\n> b');
  assert.equal(Core.formatBlockWithPrefix('ol', 'x', 3, { indent: 1 }), '    3. x');
  assert.equal(Core.formatBlockWithPrefix('ol', 'x'), '1. x');
  assert.equal(Core.formatBlockWithPrefix('hr', ''), '---');
  assert.equal(Core.formatBlockWithPrefix('constructor', 'x'), 'x');
  assert.equal(Core.formatBlockWithPrefix(undefined, null), '');
});

test('a ghost with no closing mark and an alternative with one option stay plain text', function () {
  assert.deepEqual(Core.parseInlineTokens('a {~~open').map(function (t) { return t.kind; }), ['text']);
  assert.deepEqual(Core.parseInlineTokens('{only || }').map(function (t) { return t.kind; }), ['alt']);
  assert.deepEqual(Core.parseInlineTokens('{~~ || x ~~}').map(function (t) { return t.kind; }), ['ghost']);
  assert.equal(Core.parseInlineTokens('{unclosed || a').length, 1);
});

test('a ghost block holding an alternatives block keeps its closing marks paired', function () {
  var doc = Core.parseWorkingMarkdown(':::ghost\n:::alt\none\n---\ntwo\n:::\n:::\n\nafter');
  assert.equal(doc.blocks.length, 2);
  assert.equal(doc.blocks[0].ghosted, true);
  assert.equal(doc.blocks[0].variants.length, 2);
  assert.equal(doc.blocks[1].ghosted, false);
});

test('an empty ghost block and an unclosed one still make a ghosted block', function () {
  assert.equal(Core.parseWorkingMarkdown(':::ghost\n:::').blocks[0].ghosted, true);
  var open = Core.parseWorkingMarkdown(':::ghost\nstill ghost');
  assert.equal(open.blocks[0].ghosted, true);
  assert.equal(open.blocks[0].variants[0], 'still ghost');
});

test('a draft with only a title comment and a wrong images value reads back sound', function () {
  var doc = Core.parseWorkingMarkdown('<!-- title: Named -->');
  assert.equal(doc.title, 'Named');
  assert.equal(doc.blocks.length, 1);
  assert.deepEqual(Core.createDocument({ meta: { images: 'bad' } }).meta.images, {});
});

test('computeDocumentStats counts a ghosted block\'s words and its alternatives apart from the shown text', function () {
  var doc = Core.parseWorkingMarkdown('shown {~~cut these~~} words\n\n:::ghost\nparked block\n:::');
  var stats = Core.computeDocumentStats(doc);
  assert.equal(stats.activeWords, 2);
  assert.equal(stats.ghostedWords, 4);
  assert.equal(Core.computeDocumentStats(null).activeWords, 0);
});

test('closeGap: a piece taken out leaves one space, no line of its own, and all else as written', function () {
  [
    ['one ', ' two', 'one two'], ['one', ' two', 'one two'], ['one', 'two', 'onetwo'], ['one  ', ' two', 'one  two'],
    ['', ' two  three', 'two  three'], ['one  two ', '', 'one  two'], ['', '', ''], [' ', ' ', ''],
    ['one  \n', ' two', 'one  \ntwo'], ['one ', '  \ntwo', 'one  \ntwo'], ['one ', '\\\ntwo', 'one\\\ntwo'],
    ['one\\\n', '\\\ntwo', 'one\\\ntwo'], ['one\\\n\\\n', ' ', 'one'], ['one  \n', '', 'one'], ['one\\\\\n', '', 'one\\\\'],
    ['', '\\\ntwo', 'two'], ['one ', ', two', 'one, two'], ['one ', ' , two', 'one , two'], ['`a  b` ', ' `c  d`', '`a  b` `c  d`'], ['**a**', '**b**', '**ab**']
  ].forEach(function (c) { assert.equal(Core.closeGap(c[0], c[1]), c[2], JSON.stringify(c)); });
});

test('a byte-order mark at the start of a text, as a paste can bring one, is not read as a word', function () {
  ['- item\n- two', '1. one\n2. two', '```\nx\n```', '| a | b |\n|---|---|\n| 1 | 2 |'].forEach(function (md) {
    var read = function (text) {
      return Core.parseWorkingMarkdown(text).blocks.map(function (b) { return [b.type, b.variants]; });
    };
    assert.deepEqual(read('\ufeff' + md), read(md), JSON.stringify(md));
  });
});
