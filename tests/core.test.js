'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var execFileSync = require('node:child_process').execFileSync;

var Core = require('../src/core.js');
var Latex = require('../src/latex.js');
var Docx = require('../src/docx.js');
var Guides = require('../src/style-guides.js');
var Lab = require('../src/lab.js');
var Publish = require('../src/publishing.js');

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
    var trims = Core.proposeOfflineTrims(doc, pct);
    assert.ok(trims.length > 0, 'Expected trim proposals for ' + pct + '%');
  });

  var proposals = Core.proposeOfflineTrims(doc, 20);
  var targetBlock = doc.blocks[1];
  var beforeWords = Core.computeDocumentStats(doc).activeWords;
  var applied = Core.applyTrimToVariant(targetBlock.variants[0], proposals[0]);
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

test('Offline ?? suggestions and BYOK AI adapters never transmit overflow or ghosted content', async function () {
  var offline = Core.suggestOfflineAlternatives('clear', 'Keep the prose clear.', '');
  assert.equal(offline.source, 'offline');
  assert.equal(offline.alternatives.length, 3);

  var capturedPayloads = [];
  async function mockOkTransport(url, opts) {
    capturedPayloads.push({ url: url, body: opts.body });
    if (url.indexOf('anthropic') !== -1) {
      return { ok: true, status: 200, text: JSON.stringify({ content: [{ text: '["crisp", "direct", "plain"]' }] }) };
    }
    if (url.indexOf('openai') !== -1) {
      return { ok: true, status: 200, text: JSON.stringify({ choices: [{ message: { content: '["crisp", "direct", "plain"]' } }] }) };
    }
    if (url.indexOf('generativelanguage') !== -1) {
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({ candidates: [{ content: { parts: [{ text: '["crisp", "direct", "plain"]' }] } }] })
      };
    }
    return { ok: true, status: 200, text: JSON.stringify({ message: { content: '["crisp", "direct", "plain"]' } }) };
  }

  for (const prov of ['anthropic', 'openai', 'gemini', 'ollama']) {
    var altRes = await Core.requestAiAlternatives(
      {
        provider: prov,
        apiKey: 'test-key',
        targetText: 'clear',
        surroundingText: 'Make it clear.',
        level: 'word'
      },
      mockOkTransport
    );
    assert.equal(altRes.source, prov);
    assert.deepEqual(altRes.alternatives, ['crisp', 'direct', 'plain']);
  }

  // Test Lab AI Trim privacy invariant
  var doc = Core.parseWorkingMarkdown([
    'Visible active sentence to review.',
    '',
    ':::ghost',
    'PRIVATE_GHOST_SECRET',
    ':::',
    '',
    '<!-- overflow -->',
    '',
    'PRIVATE_OVERFLOW_SECRET'
  ].join('\n'));

  capturedPayloads = [];
  await Core.requestAiTrims(
    {
      provider: 'openai',
      apiKey: 'test-key',
      blocks: doc.blocks,
      targetPercent: 20
    },
    async function (url, opts) {
      capturedPayloads.push(opts.body);
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({
          choices: [{ message: { content: '[{"blockId":"' + doc.blocks[0].id + '","phrase":"to review","replacement":"","reason":"tighten"}]' } }]
        })
      };
    }
  );

  assert.equal(capturedPayloads.length, 1);
  assert.ok(capturedPayloads[0].includes('Visible active sentence'));
  assert.ok(!capturedPayloads[0].includes('PRIVATE_GHOST_SECRET'));
  assert.ok(!capturedPayloads[0].includes('PRIVATE_OVERFLOW_SECRET'));
});

test('Model alias resolution, live /v1/models parsing, and 404 auto-recovery', async function () {
  assert.equal(Core.normalizeModelAlias('anthropic', 'opus'), 'claude-opus-4-6');
  assert.equal(Core.normalizeModelAlias('anthropic', 'sonnet'), 'claude-sonnet-4-6');
  assert.equal(Core.normalizeModelAlias('anthropic', 'haiku'), 'claude-haiku-4-5');
  assert.equal(Core.normalizeModelAlias('anthropic', ''), 'claude-sonnet-4-6');
  assert.equal(Core.normalizeModelAlias('anthropic', 'claude-opus-4-20250514'), 'claude-opus-4-20250514');
  assert.equal(Core.normalizeModelAlias('openai', 'mini'), 'gpt-4o-mini');
  assert.equal(Core.normalizeModelAlias('gemini', 'pro'), 'gemini-2.5-pro');
  assert.equal(Core.normalizeModelAlias('ollama', ''), 'llama3.2');

  // Verify fetchProviderModels across all 4 providers
  var anthList = await Core.fetchProviderModels(
    { provider: 'anthropic', apiKey: 'sk-ant-test' },
    async function (url) {
      assert.equal(url, 'https://api.anthropic.com/v1/models');
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({
          data: [
            { id: 'claude-sonnet-4-6', display_name: 'Claude Sonnet 4.6' },
            { id: 'claude-opus-4-8', display_name: 'Claude Opus 4.8' }
          ]
        })
      };
    }
  );
  assert.equal(anthList.length, 2);
  assert.equal(anthList[1].id, 'claude-opus-4-8');

  var oaList = await Core.fetchProviderModels(
    { provider: 'openai', apiKey: 'sk-oa-test' },
    async function () {
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({
          data: [{ id: 'gpt-4o-mini' }, { id: 'whisper-1' }, { id: 'gpt-4.1' }]
        })
      };
    }
  );
  assert.deepEqual(
    oaList.map(function (m) { return m.id; }),
    ['gpt-4.1', 'gpt-4o-mini']
  );

  var gemList = await Core.fetchProviderModels(
    { provider: 'gemini', apiKey: 'gm-test' },
    async function () {
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({
          models: [
            { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'] }
          ]
        })
      };
    }
  );
  assert.equal(gemList.length, 1);
  assert.equal(gemList[0].id, 'gemini-2.5-flash');

  var olList = await Core.fetchProviderModels(
    { provider: 'ollama', baseUrl: 'http://localhost:11434' },
    async function (url) {
      assert.equal(url, 'http://localhost:11434/api/tags');
      return { ok: true, status: 200, text: JSON.stringify({ models: [{ name: 'llama3.2:latest' }] }) };
    }
  );
  assert.equal(olList[0].id, 'llama3.2:latest');

  // Verify 404 Auto-Recovery: 'opus' -> claude-opus-4-6 (404) -> GET /v1/models -> claude-opus-4-8 -> 200
  var trace = [];
  async function recoveryTransport(url, opts) {
    trace.push({ url: url, method: (opts && opts.method) || 'GET', body: opts && opts.body });
    if (url === 'https://api.anthropic.com/v1/models') {
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({
          data: [
            { id: 'claude-sonnet-4-6', display_name: 'Claude Sonnet 4.6' },
            { id: 'claude-opus-4-8', display_name: 'Claude Opus 4.8' }
          ]
        })
      };
    }
    var body = JSON.parse(opts.body);
    if (body.model === 'claude-opus-4-6') {
      return {
        ok: false,
        status: 404,
        text: '{"type":"error","error":{"type":"not_found_error","message":"model: claude-opus-4-6"}}'
      };
    }
    if (body.model === 'claude-opus-4-8') {
      return {
        ok: true,
        status: 200,
        text: JSON.stringify({ content: [{ text: '["lucid", "sharp", "plain"]' }] })
      };
    }
    return { ok: false, status: 400, text: 'Unexpected model ' + body.model };
  }

  var recovered = await Core.requestAiAlternatives(
    {
      provider: 'anthropic',
      apiKey: 'sk-ant-recover-123456',
      model: 'opus',
      targetText: 'clear',
      surroundingText: 'Make it clear.',
      level: 'word'
    },
    recoveryTransport
  );

  assert.equal(recovered.source, 'anthropic');
  assert.equal(recovered.model, 'claude-opus-4-8');
  assert.deepEqual(recovered.alternatives, ['lucid', 'sharp', 'plain']);
  assert.equal(trace.length, 3);
  assert.equal(trace[1].url, 'https://api.anthropic.com/v1/models');

  // Subsequent call uses cached recovered model directly in 1 request
  trace = [];
  var cachedCall = await Core.requestAiAlternatives(
    {
      provider: 'anthropic',
      apiKey: 'sk-ant-recover-123456',
      model: 'opus',
      targetText: 'clear',
      surroundingText: 'Make it clear.',
      level: 'word'
    },
    recoveryTransport
  );
  assert.equal(cachedCall.model, 'claude-opus-4-8');
  assert.equal(trace.length, 1);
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
  var trimmed = Core.applyTrimToVariant('**In order to really test bold trims**', {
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
  assert.equal(Core.isReplicaAlternative('Clutter', ['Clutter']), true);
  assert.equal(Core.isReplicaAlternative('clutter', ['Clutter']), true);
  assert.equal(Core.isReplicaAlternative('CLUTTER.', ['Clutter']), true);
  assert.equal(Core.isReplicaAlternative('"Clutter"', ['Clutter']), true);
  assert.equal(Core.isReplicaAlternative('**Clutter**', ['Clutter']), true);
  assert.equal(Core.isReplicaAlternative('Clutter (alt)', ['Clutter']), true);
  assert.equal(Core.isReplicaAlternative('Take: Clutter', ['Clutter']), true);
  assert.equal(Core.isReplicaAlternative('Option 2: Clutter', ['Clutter']), true);
  assert.equal(Core.isReplicaAlternative('Clutter [alt]', ['Clutter']), true);
  assert.equal(Core.isReplicaAlternative('Noise', ['Clutter', 'Excess']), false);

  var filtered = Core.filterDistinctAlternatives(
    ['Clutter', 'clutter!', '"Clutter"', '**Clutter**', 'Clutter (alt)', 'Take: Clutter', 'Excess', 'Noise', 'noise', 'Distraction'],
    'Clutter',
    ['Excess'],
    3
  );
  assert.deepEqual(filtered, ['Noise', 'Distraction']);

  // 2. Offline suggestions for 'Clutter' and 'reader' return distinct synonyms, and unknown rare words return []
  var clutterOffline = Core.suggestOfflineAlternatives('Clutter', 'Places to Think Without Clutter', '');
  assert.equal(clutterOffline.source, 'offline');
  assert.equal(clutterOffline.alternatives.length, 3);
  clutterOffline.alternatives.forEach(function (alt) {
    assert.equal(Core.isReplicaAlternative(alt, ['Clutter']), false, 'Offline suggestion must never echo target: ' + alt);
  });

  var readerOffline = Core.suggestOfflineAlternatives('reader', 'Know the reader.', '');
  assert.equal(readerOffline.alternatives.length, 3);
  assert.equal(readerOffline.alternatives.some(function (a) { return a.toLowerCase() === 'reader'; }), false);

  var rareOffline = Core.suggestOfflineAlternatives('Zzyzx', 'Visit Zzyzx today.', '');
  assert.deepEqual(rareOffline.alternatives, [], 'Unknown rare words should return empty instead of fake (alt)/Take: templates');

  // 2b. The offline thesaurus (issue #21, U11b): Open English WordNet answers "frequently", the
  // hand-written list still comes first, a word's other takes are pooled in, and the word before
  // it picks the part of speech.
  var frequently = Core.suggestOfflineAlternatives('Frequently', 'It <<Frequently>> rains.', '');
  assert.deepEqual(frequently.alternatives, ['Often', 'Oftentimes', 'Oft']);
  assert.deepEqual(Core.suggestOfflineAlternatives('clear', '', '').alternatives, ['crisp', 'plain', 'unmistakable'], 'the hand-written list wins');
  var tried = ['Frequently', 'Often', 'Oftentimes', 'Oft', 'Ofttimes'];
  assert.deepEqual(Core.suggestOfflineAlternatives('Frequently', '', '', tried).alternatives, ['Routinely', 'Regularly', 'Time and again'], 'then pooled from the take "Often"');
  assert.deepEqual(Core.suggestOfflineAlternatives('test', 'Pass the <<test>> first.', '').alternatives, ['trial', 'trial run', 'tryout'], 'a noun after "the"');
  assert.deepEqual(Core.suggestOfflineAlternatives('test', 'I want to <<test>> it.', '').alternatives, ['prove', 'try', 'try out'], 'a verb after "to"');
  assert.deepEqual(Core.suggestOfflineAlternatives('buried,', '', '').alternatives, ['interred,', 'entombed,', 'immersed,']);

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
  var builtContext = Core.buildAlternativeContext(doc, {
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
  var filteredAiRes = await Core.requestAiAlternatives(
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
  var allReplicaAiRes = await Core.requestAiAlternatives(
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
  var ghostRes = await Publish.publishToGhost(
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
  ['bytes.js', 'links.js', 'md-formats.js', 'publishing.js'].forEach(function (file) {
    vm.runInNewContext(fs.readFileSync(path.join(src, file), 'utf8'), ctx, { filename: path.join(src, file) });
  });
  assert.equal(ctx.crypto, undefined);
  assert.equal(await ctx.WriteOnPublish.createGhostAdminJwt(GHOST_KEY_ID + ':' + GHOST_SECRET, 1700000000), GHOST_JWT);
});

test('testGhostConnection validates API key on /posts/ and executeHttpRequest relays through /__writeon_proxy', async function () {
  var fs = require('fs');
  var path = require('path');
  var vm = require('vm');

  // 1. Rejects when /site/ is 200 but authenticated /posts/?limit=1 fails (Ghost v6 behavior)
  await assert.rejects(
    Publish.testGhostConnection(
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

  // 2. Auto-fallback to /__writeon_proxy?url=... when direct fetch fails with CORS TypeError on http:
  var pubSrc = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'publishing.js'), 'utf8');
  function createBrowserVm(mockFetchFn, proto) {
    var ctx = {
      globalThis: {},
      location: { protocol: proto || 'http:', origin: proto === 'file:' ? 'null' : 'http://192.168.1.50:8080' },
      fetch: mockFetchFn,
      encodeURIComponent: encodeURIComponent,
      Uint8Array: Uint8Array,
      Array: Array,
      JSON: JSON,
      Math: Math,
      String: String,
      Number: Number,
      Boolean: Boolean,
      Error: Error,
      Object: Object
    };
    ctx.globalThis = ctx;
    // The page loads bytes.js, core.js, links.js and md-formats.js before publishing.js (scripts/build-single-html.js).
    ctx.WriteOnCore = Core;
    ctx.WriteOnBytes = require('../src/bytes.js');
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'links.js'), 'utf8'), ctx);
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'md-formats.js'), 'utf8'), ctx);
    vm.runInNewContext(pubSrc, ctx);
    return ctx.WriteOnPublish;
  }

  var PubWithRelay = createBrowserVm(async function (targetUrl) {
    if (String(targetUrl).startsWith('/__writeon_proxy?url=')) {
      return {
        ok: true,
        status: 200,
        headers: new Map([['x-writeon-proxy', '1']]),
        text: async function () { return '{"relayed":true}'; }
      };
    }
    throw new TypeError('Failed to fetch');
  }, 'http:');

  var relayRes = await PubWithRelay.executeHttpRequest('https://gwilym.blog/ghost/api/admin/site/', { method: 'GET' });
  assert.equal(relayRes.ok, true);
  assert.equal(relayRes.text, '{"relayed":true}');

  // 3. Ignores 404 without X-WriteOn-Proxy header (e.g. plain static python http.server) and surfaces CORS error
  var PubNoRelayHeader = createBrowserVm(async function (targetUrl) {
    if (String(targetUrl).startsWith('/__writeon_proxy?url=')) {
      return {
        ok: false,
        status: 404,
        headers: new Map([['content-type', 'text/html']]),
        text: async function () { return 'Not found'; }
      };
    }
    throw new TypeError('Failed to fetch');
  }, 'http:');

  await assert.rejects(
    PubNoRelayHeader.executeHttpRequest('https://gwilym.blog/ghost/api/admin/site/', { method: 'GET' }),
    /Start_Write_On_Browser\.bat|CORS/
  );

  // 4. Surfaces explicit file:// Origin: null guidance when opened from disk
  var PubFileProto = createBrowserVm(async function () {
    throw new TypeError('Failed to fetch');
  }, 'file:');

  await assert.rejects(
    PubFileProto.executeHttpRequest('https://gwilym.blog/ghost/api/admin/site/', { method: 'GET' }),
    /Opened as file:\/\/ \(Origin: null\)/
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
  var distinct = Core.filterDistinctAlternatives(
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

test('model aliases: every provider keeps an exact model id, and knows its short names', function () {
  assert.equal(Core.normalizeModelAlias('openai', '4o'), 'gpt-4o');
  assert.equal(Core.normalizeModelAlias('openai', 'GPT4o'), 'gpt-4o');
  assert.equal(Core.normalizeModelAlias('openai', 'gpt-4.1'), 'gpt-4.1');
  assert.equal(Core.normalizeModelAlias('gemini', 'gemini-2.0-flash'), 'gemini-2.0-flash');
  assert.equal(Core.normalizeModelAlias('ollama', 'mistral'), 'mistral');
  assert.equal(Core.normalizeModelAlias('none', ' raw '), 'raw');
});

// Slice L2: the publishing text names the person's own blog, never the owner's.
test('a blog is named by its host, or "your blog" while no URL is entered', function () {
  assert.equal(Publish.ghostBlogName('https://example.com/'), 'example.com');
  assert.equal(Publish.ghostBlogName('  blog.example.org/ghost  '), 'blog.example.org');
  assert.equal(Publish.ghostBlogName('http://localhost:2368'), 'localhost:2368');
  assert.equal(Publish.ghostBlogName(''), 'your blog');
  assert.equal(Publish.ghostBlogName('   '), 'your blog');
  assert.equal(Publish.ghostBlogName(undefined), 'your blog');
});

test('with no Ghost URL, testing and publishing ask for one and send nothing', async function () {
  var sent = [];
  async function transport(url) {
    sent.push(url);
    return { ok: true, status: 200, text: '{}' };
  }
  var key = 'key1:00112233445566778899aabbccddeeff';
  await assert.rejects(Publish.testGhostConnection({ siteUrl: '', adminApiKey: key }, transport), /blog's Ghost URL/);
  await assert.rejects(Publish.testGhostConnection({ adminApiKey: key }, transport), /blog's Ghost URL/);
  await assert.rejects(
    Publish.publishToGhost({ doc: Core.createDocument({ title: 'T' }), siteUrl: '  ', adminApiKey: key }, transport),
    /blog's Ghost URL/
  );
  assert.deepEqual(sent, []);
});

test('the CORS help names no one\'s blog', function () {
  var snippet = Publish.getGhostCorsConfigSnippet('null');
  assert.doesNotMatch(snippet, /gwilym/i);
  assert.match(snippet, /your blog/);
});

test('requestAiText asks the provider with the given prompts and gives back its text; with no key it sends nothing', async function () {
  var sent = [];
  async function transport(url, opts) {
    sent.push({ url: url, body: JSON.parse(opts.body) });
    return { ok: true, status: 200, text: JSON.stringify({ choices: [{ message: { content: '[{"title":"T"}]' } }] }) };
  }
  var text = await Core.requestAiText({ provider: 'openai', apiKey: 'test-key', model: '' }, 'SYSTEM', 'USER', transport);
  assert.equal(text, '[{"title":"T"}]');
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].body.messages.map(function (m) { return m.content; }), ['SYSTEM', 'USER']);

  sent = [];
  assert.equal(await Core.requestAiText({ provider: 'openai', apiKey: '' }, 'S', 'U', transport), '');
  assert.equal(await Core.requestAiText({ provider: 'none', apiKey: 'k' }, 'S', 'U', transport), '');
  assert.equal(await Core.requestAiText(null, 'S', 'U', transport), '');
  assert.equal(await Core.requestAiText({ provider: 'mystery', apiKey: 'k' }, 'S', 'U', transport), '', 'an unknown provider has no call');
  assert.deepEqual(sent, []);
});

test('an Anthropic call asks for 512 tokens unless the caller asks for more (the reader’s report)', function () {
  var cfg = { provider: 'anthropic', apiKey: 'k', model: 'claude-x' };
  assert.equal(JSON.parse(Core.buildProviderHttpCall(cfg, 's', 'u').options.body).max_tokens, 512);
  var more = Object.assign({ maxTokens: 1500 }, cfg);
  assert.equal(JSON.parse(Core.buildProviderHttpCall(more, 's', 'u').options.body).max_tokens, 1500);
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

// WH12b: a recorded Anthropic Messages reply from a current Claude model. With no `thinking` in the
// request, the model thinks when the task asks for it: a `thinking` block (its text omitted) comes
// before the text block, and the thinking counts against max_tokens. No key is real.
var CLAUDE_THINKING_FIRST = {
  id: 'msg_recorded',
  type: 'message',
  role: 'assistant',
  model: 'claude-opus-5-5',
  content: [
    { type: 'thinking', thinking: '', signature: 'recorded-signature' },
    { type: 'text', text: '{"saying":"Timber outlasts brick.","comments":[]}' }
  ],
  stop_reason: 'end_turn',
  stop_details: null,
  usage: { input_tokens: 120, output_tokens: 640 }
};

function recorded(reply) {
  var sent = [];
  async function transport(url, opts) {
    sent.push({ url: url, body: JSON.parse(opts.body) });
    return { ok: true, status: 200, text: JSON.stringify(reply) };
  }
  return { sent: sent, transport: transport };
}

var CLAUDE = { provider: 'anthropic', apiKey: 'test-key-not-real', model: 'claude-opus-5-5', maxTokens: 8000 };

test('a Claude reply whose first block is thinking is read from its first text block (WH12b)', async function () {
  var r = recorded(CLAUDE_THINKING_FIRST);
  assert.equal(await Core.requestAiText(CLAUDE, 'S', 'U', r.transport), '{"saying":"Timber outlasts brick.","comments":[]}');
  var reply = await Core.requestAiReply(CLAUDE, 'S', 'U', r.transport);
  assert.deepEqual(reply, { text: '{"saying":"Timber outlasts brick.","comments":[]}', cutOff: false });
  var spec = Core.buildProviderHttpCall(CLAUDE, 's', 'u');
  assert.equal(spec.extractText({ content: [{ type: 'redacted_thinking', data: 'x' }, { type: 'text', text: 'B' }, { type: 'text', text: 'C' }] }), 'B');
  assert.equal(spec.extractText({ content: [{ text: 'untyped, as older recordings are' }] }), 'untyped, as older recordings are');
  assert.equal(spec.extractText({ content: [{ type: 'thinking', thinking: 'only thought' }] }), '');
  assert.equal(spec.extractText({ content: 'not a list' }), '');
  assert.equal(spec.extractText(null), '');
});

test('?? alternatives read a thinking-first Claude reply too (WH12b)', async function () {
  var reply = Object.assign({}, CLAUDE_THINKING_FIRST, {
    content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '["lucid","crisp","plain"]' }]
  });
  var r = recorded(reply);
  var res = await Core.requestAiAlternatives({
    provider: 'anthropic', apiKey: 'test-key-not-real', model: 'claude-opus-5-5',
    targetText: 'clear', surroundingText: 'A clear day.', existingOptions: ['clear']
  }, r.transport);
  assert.deepEqual(res.alternatives, ['lucid', 'crisp', 'plain']);
});

test('a reply cut off at its token limit says so, for every provider (WH12b)', async function () {
  var cut = Object.assign({}, CLAUDE_THINKING_FIRST, {
    content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"saying":"Timber out' }],
    stop_reason: 'max_tokens'
  });
  assert.deepEqual(await Core.requestAiReply(CLAUDE, 'S', 'U', recorded(cut).transport), { text: '{"saying":"Timber out', cutOff: true });
  var others = [
    [{ provider: 'openai', apiKey: 'k' }, { choices: [{ message: { content: '{"a' }, finish_reason: 'length' }] }],
    [{ provider: 'gemini', apiKey: 'k', model: 'gemini-x' }, { candidates: [{ content: { parts: [{ text: '{"a' }] }, finishReason: 'MAX_TOKENS' }] }],
    [{ provider: 'ollama', model: 'llama' }, { message: { content: '{"a' }, done_reason: 'length' }]
  ];
  for (var i = 0; i < others.length; i += 1) {
    var got = await Core.requestAiReply(others[i][0], 'S', 'U', recorded(others[i][1]).transport);
    assert.deepEqual(got, { text: '{"a', cutOff: true }, others[i][0].provider);
  }
  var whole = await Core.requestAiReply({ provider: 'openai', apiKey: 'k' }, 'S', 'U',
    recorded({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] }).transport);
  assert.deepEqual(whole, { text: 'ok', cutOff: false });
  assert.deepEqual(await Core.requestAiReply({ provider: 'none' }, 'S', 'U', recorded({}).transport), { text: '', cutOff: false });
});

test('a Gemini reply skips thought parts and reads its first text part (WH12b)', function () {
  var spec = Core.buildProviderHttpCall({ provider: 'gemini', apiKey: 'k', model: 'gemini-x' }, 's', 'u');
  var json = { candidates: [{ content: { parts: [{ thought: true, text: 'thinking aloud' }, { text: 'the answer' }] } }] };
  assert.equal(spec.extractText(json), 'the answer');
  assert.equal(spec.extractText({ candidates: [] }), '');
});

test('through the hosted app’s relay, a thinking-first Claude reply is read the same way (WH12b)', async function () {
  var AiKeys = require('../src/ai-keys.js');
  var posted = [];
  var api = {
    post: async function (path, body) {
      posted.push({ path: path, body: body });
      return { status: 200, json: { ok: true, status: 200, text: JSON.stringify(CLAUDE_THINKING_FIRST) } };
    }
  };
  var params = Object.assign({}, CLAUDE, { apiKey: AiKeys.STORED });
  var reply = await Core.requestAiReply(params, 'S', 'U', AiKeys.transport(api));
  assert.deepEqual(reply, { text: '{"saying":"Timber outlasts brick.","comments":[]}', cutOff: false });
  assert.equal(posted[0].path, '/api/ai/relay');
  assert.equal(posted[0].body.provider, 'anthropic');
  assert.equal(posted[0].body.body.max_tokens, 8000);
  assert.equal(JSON.stringify(posted).indexOf(AiKeys.STORED), -1, 'the stand-in key is never sent');
});

test('the Ghost help goes where it applies: the CORS help on file:// only, the proxy URL wherever the page fetches Ghost itself (DR5b)', function () {
  var places = Publish.ghostHelpPlaces;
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

test('resolveInlineClean: a space before closing punctuation is still dropped', function () {
  assert.equal(Core.resolveInlineClean('Wait ! Really ?'), 'Wait! Really?');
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
