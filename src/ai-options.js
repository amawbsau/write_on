/*
 * Write_On's AI headline takes (issue #42, CM11)
 * With an AI key set, the draft's clear writing checks on, and only when the author asks each time:
 * more takes on a heading. Only the heading's takes and the draft are sent: none of the synced lists,
 * nor a brief stored before it was cut (docs/CUT.md). It follows "AI gives feedback only" (writing help
 * item 13): while that is on, no takes are proposed. Pure: prompts out, answers in;
 * src/lab-drawer-ui.js sends them (Core.requestAiText) and shows the results.
 */
(function (root) {
  'use strict';

  var MAX_TAKES = 5;
  var MAX_TAKE_CHARS = 200;

  function text(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function draftText(paragraphs) {
    return (paragraphs || []).map(function (p) { return p.text; }).join('\n\n');
  }

  /** The headline prompt: the heading's takes so far and the draft. */
  function headlinePrompts(ctx) {
    var takes = (ctx.takes || []).map(function (t) { return '- ' + t; }).join('\n');
    return {
      system: [
        'You are a headline writer helping the author of a draft in drafti.ng.',
        'Offer up to five new takes on the heading: each one line, under 60 characters if it can be, promising the reader a benefit, specific rather than vague, and different from the takes the author already has.',
        'Make no claim the draft does not support.',
        'Return ONLY a JSON object: {"takes":["..."]}.'
      ].join(' '),
      user: 'The heading’s takes so far:\n' + takes + '\n\nThe draft:\n\n"""\n' + draftText(ctx.paragraphs) + '\n"""'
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

  var WriteOnAiOptions = {
    MAX_TAKES: MAX_TAKES,
    headlinePrompts: headlinePrompts,
    headlines: headlines,
    headlinesNote: headlinesNote
  };

  root.WriteOnAiOptions = WriteOnAiOptions;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnAiOptions;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
