/*
 * Write_On's AI-key options (issue #42, CM11)
 * With an AI key set, the draft's clear writing and marketing checks on, and only when the author
 * asks each time: more headline takes, a sceptic's objections, and a persona reader's report from
 * the brief's audience. The draft and its brief are sent; the proof shelf and customer words only
 * while the author has turned on a separate setting, off by default (`aiSendShelves`, the owner's
 * "sending is always opt-in"). It follows "AI gives feedback only" (writing help item 13): while
 * that is on, no headline takes are proposed, and the sceptic and the persona never bring wording
 * whatever the setting (their answers are read as a reader's report is, src/readers-report.js).
 * Pure: prompts out, answers in; src/app.js sends them (Core.requestAiText) and shows the results.
 */
(function (root) {
  'use strict';

  var MAX_TAKES = 5;
  var MAX_TAKE_CHARS = 200;
  var MAX_SHELF_ITEMS = 20;

  var NO_WORDING = 'You give feedback only: questions and observations. Never write replacement wording, rewrites, new sentences or titles for the author.';
  var SHAPE = 'Return ONLY a JSON object: {"saying":"...","comments":[{"quote":"exact phrase from the draft","comment":"..."}]}.';
  var QUOTES = 'Give at most five comments, each quoting a short phrase copied exactly, word for word, from the draft.';

  function text(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  /** Whether the author has turned on sending the proof shelf and customer words (off by default). */
  function sendsShelves(settings) {
    return Boolean(settings) && settings.aiSendShelves === true;
  }

  /** The shelves as the prompts take them, or null while the setting is off. */
  function shelvesFor(settings) {
    if (!sendsShelves(settings)) return null;
    var list = function (v) { return Array.isArray(v) ? v.slice(0, MAX_SHELF_ITEMS) : []; };
    return { proof: list(settings.proofShelf), words: list(settings.customerWords) };
  }

  var BRIEF_LINES = [
    ['For', 'audienceLabel'], ['They', 'awarenessLabel'], ['Their problem, in their words', 'problem'],
    ['The one thing to say', 'oneThing'], ['Proof', 'proof'], ['Call to action', 'callToAction'], ['Tone', 'tone']
  ];

  /** The brief's filled fields, one per line, for a prompt; '' when it says nothing. */
  function briefText(brief) {
    var b = brief || {};
    return BRIEF_LINES.filter(function (row) { return text(b[row[1]]); })
      .map(function (row) { return row[0] + ': ' + text(b[row[1]]); }).join('\n');
  }

  /** Who the persona reader is: the brief's audience, or '' when it names none. */
  function persona(brief) {
    return text(brief && brief.audienceLabel);
  }

  function draftText(paragraphs) {
    return (paragraphs || []).map(function (p) { return p.text; }).join('\n\n');
  }

  function userPrompt(ctx, extra) {
    var parts = [];
    var brief = briefText(ctx.brief);
    if (brief) parts.push('The brief:\n' + brief);
    if (extra) parts.push(extra);
    parts.push('The draft:\n\n"""\n' + draftText(ctx.paragraphs) + '\n"""');
    return parts.join('\n\n');
  }

  function proofLine(e) {
    var src = text(e && e.source);
    return '- ' + text(e && e.text) + (src ? ' (' + src + ')' : '');
  }

  /** The headline prompt: the heading's takes so far, the brief and the draft. */
  function headlinePrompts(ctx) {
    var takes = (ctx.takes || []).map(function (t) { return '- ' + t; }).join('\n');
    return {
      system: [
        'You are a headline writer helping the author of a draft in drafti.ng.',
        'Offer up to five new takes on the heading: each one line, under 60 characters if it can be, promising the reader a benefit, specific rather than vague, and different from the takes the author already has.',
        'Make no claim the draft does not support.',
        'Return ONLY a JSON object: {"takes":["..."]}.'
      ].join(' '),
      user: userPrompt(ctx, 'The heading’s takes so far:\n' + takes)
    };
  }

  /**
   * What the sceptic pushes back on: the copy, or, for a draft whose kind is a plan (`ctx.plan`,
   * its kind's name, issue #147 TS1), the plan itself.
   */
  function objections(plan) {
    if (!plan) return 'Then raise your objections where a doubtful reader would push back: a claim without proof, a risk not admitted, a cost not answered.';
    return 'This draft is a ' + plan + ': read it as a plan, not as copy. Aim your objections at the plan itself, not the wording: ' +
      'whether it says what the real challenge is, what it chooses and gives up, whether its actions follow from its approach, ' +
      'which assumptions it rests on, and how it would most likely fail.';
  }

  /** The sceptic's prompt; the proof shelf goes with it only when `ctx.shelves` is given. */
  function scepticPrompts(ctx) {
    var proof = ctx.shelves && ctx.shelves.proof && ctx.shelves.proof.length ? ctx.shelves.proof : null;
    var who = persona(ctx.brief);
    return {
      system: [
        'You are a sceptical reader of a draft in drafti.ng' + (who ? ', reading as: ' + who : '') + '.',
        NO_WORDING,
        'First say, in one or two sentences, what would stop you believing or acting on this piece.',
        objections(ctx.plan),
        proof ? 'The author’s proof shelf is given; where an item on it answers an objection, say which.' : '',
        QUOTES,
        SHAPE
      ].filter(Boolean).join(' '),
      user: userPrompt(ctx, proof ? 'The author’s proof shelf:\n' + proof.map(proofLine).join('\n') : '')
    };
  }

  /** The persona reader's prompt; customer words go with it only when `ctx.shelves` is given. */
  function personaPrompts(ctx) {
    var words = ctx.shelves && ctx.shelves.words && ctx.shelves.words.length ? ctx.shelves.words : null;
    var b = ctx.brief || {};
    var aware = text(b.awarenessLabel);
    return {
      system: [
        'You are reading a draft in drafti.ng as this reader: ' + persona(b) + (aware ? ' (' + aware + ')' : '') + '.',
        NO_WORDING,
        'First say, in one or two sentences and in that reader’s voice, what you take from the piece and whether it is for you.',
        'Then comment where that reader would stop: lost, unconvinced, interested or ready to act.',
        words ? 'Phrases in this reader’s own words are given; say where the draft speaks or misses their language.' : '',
        QUOTES,
        SHAPE
      ].filter(Boolean).join(' '),
      user: userPrompt(ctx, words ? 'The reader’s own words:\n' + words.map(function (w) { return '- ' + w; }).join('\n') : '')
    };
  }

  function jsonPart(answer) {
    var s = String(answer || '');
    var start = s.indexOf('{');
    var end = s.lastIndexOf('}');
    return start === -1 || end < start ? '' : s.slice(start, end + 1);
  }

  function rawTakes(answer) {
    try {
      var body = JSON.parse(jsonPart(answer));
      return body && Array.isArray(body.takes) ? body.takes : null;
    } catch (_) {
      return null;
    }
  }

  /** A take as shown: one line, without list marks, wrapping quotes or emphasis. */
  function cleanTake(value) {
    return text(value).replace(/\s+/g, ' ').replace(/^(?:[-*•]|\d+[.)])\s*/, '')
      .replace(/^["“'‘*_#\s]+|["”'’*_\s]+$/g, '').trim();
  }

  function key(value) {
    return String(value).toLowerCase();
  }

  /**
   * The provider's new takes: up to five, one line each, none the heading already has. While the
   * author has "AI gives feedback only" on, none are kept: a take is wording. `dropped` counts them.
   */
  function headlines(answer, existing, feedbackOnly) {
    var raw = rawTakes(answer);
    if (!raw) return null;
    var seen = {};
    (existing || []).forEach(function (t) { seen[key(cleanTake(t))] = true; });
    var takes = raw.map(cleanTake).filter(function (t) {
      var fresh = t && t.length <= MAX_TAKE_CHARS && !seen[key(t)];
      if (fresh) seen[key(t)] = true;
      return fresh;
    }).slice(0, MAX_TAKES);
    if (feedbackOnly) return { takes: [], dropped: takes.length };
    return { takes: takes, dropped: 0 };
  }

  function plural(n, one) {
    return n + ' ' + one + (n === 1 ? '' : 's');
  }

  /** The toast line after asking for takes. */
  function headlinesNote(res) {
    if (!res) return 'The AI sent no takes: try again';
    if (res.dropped) return plural(res.dropped, 'take') + ' left out: AI gives feedback only';
    if (!res.takes.length) return 'No new takes: the AI’s were ones the heading has';
    return plural(res.takes.length, 'new take') + ' from your AI: add the ones you like';
  }

  var LABELS = { sceptic: 'Sceptic’s objections', persona: 'Persona reader' };

  /** The toast line after a sceptic's or persona's report (a pinned report, src/readers-report.js). */
  function reportNote(kind, report) {
    if (!report) return 'The AI sent no report: try again';
    var parts = [LABELS[kind] + ': ' + plural(report.comments.length, 'comment')];
    if (report.unfound) parts.push(report.unfound + ' left out: their words aren’t in this draft');
    if (report.wordingCut) parts.push(plural(report.wordingCut, 'suggested wording') + ' cut');
    return parts.join('. ');
  }

  var WriteOnAiOptions = {
    MAX_TAKES: MAX_TAKES,
    sendsShelves: sendsShelves,
    shelvesFor: shelvesFor,
    briefText: briefText,
    persona: persona,
    headlinePrompts: headlinePrompts,
    scepticPrompts: scepticPrompts,
    personaPrompts: personaPrompts,
    headlines: headlines,
    headlinesNote: headlinesNote,
    reportNote: reportNote
  };

  root.WriteOnAiOptions = WriteOnAiOptions;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnAiOptions;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
