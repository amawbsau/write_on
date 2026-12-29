/*
 * Write_On's reader's report (writing help item 12, issue #22)
 * The author's AI provider reads the active draft as a reader would and says what the piece is
 * saying, with up to five comments, each pinned to a phrase quoted from the draft. It gives
 * feedback only, whatever the provider answers: a comment whose quoted phrase isn't in the draft
 * goes, and wording the AI wrote for the author (quoted words the draft doesn't have, a "Try:"
 * line) is cut in code, not only asked against in the prompt. The fields that could carry
 * replacement wording are dropped by src/feedback-only.js (`report`). Pure: text in, report out;
 * src/app.js sends the prompt (Core.requestAiText) and shows the comments in the Lab.
 */
(function (root) {
  'use strict';

  var MAX_COMMENTS = 5;
  var QUOTED = /["“”]([^"“”]+)["“”]/g;
  var WORDING_LEAD = /^(?:try|rewrite|reword|instead|suggested?|suggestion|replace(?: it)? with|change (?:it )?to|consider|perhaps)\s*[:—–-]/i;

  var SYSTEM = [
    'You are a thoughtful first reader of a draft in drafti.ng. You give feedback only: questions and observations.',
    'First answer, in one or two sentences, what is this piece saying, as a reader takes it.',
    'Then give at most five comments where a reader would stop: unclear, unsupported, surprising or strong.',
    'Each comment quotes a short phrase copied exactly, word for word, from the draft, and says what a reader notices or asks there.',
    'Never write replacement wording, rewrites, new sentences or titles for the author.',
    'Return ONLY a JSON object: {"saying":"...","comments":[{"quote":"exact phrase from the draft","comment":"..."}]}.'
  ].join(' ');

  function text(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  /** For finding a phrase: lower case, quotation marks left out, spaces as one. */
  function norm(value) {
    return String(value || '').toLowerCase().replace(/["“”‘’']/g, '').replace(/\s+/g, ' ').trim();
  }

  /** The system and user prompts: the draft's paragraphs, a blank line between each. */
  function prompts(paragraphs) {
    var draft = (paragraphs || []).map(function (p) { return p.text; }).join('\n\n');
    return { system: SYSTEM, user: 'The draft:\n\n"""\n' + draft + '\n"""' };
  }

  function jsonPart(answer) {
    var s = String(answer || '');
    var start = s.indexOf('{');
    var end = s.lastIndexOf('}');
    return start === -1 || end < start ? '' : s.slice(start, end + 1);
  }

  /** The provider's answer read as { saying, comments }, or null when it isn't one. */
  function parse(answer) {
    var body;
    try {
      body = JSON.parse(jsonPart(answer));
    } catch (_) {
      return null;
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    return { saying: text(body.saying), comments: Array.isArray(body.comments) ? body.comments : [] };
  }

  var UNREAD = {
    cutOff: 'The AI’s reply was cut off before it finished',
    empty: 'The AI’s reply had no text in it',
    form: 'The AI’s reply had no report drafti.ng could read'
  };

  /**
   * A reply ({ text, cutOff } from WriteOnCore.requestAiReply) read as { body, why }: the report's
   * body, or null and why it can't be read: cut off at its token limit, no text, or not a report.
   */
  function read(reply) {
    var answer = String((reply && reply.text) || '');
    var body = parse(answer);
    if (body) return { body: body, why: '' };
    if (reply && reply.cutOff) return { body: null, why: UNREAD.cutOff };
    return { body: null, why: answer.trim() ? UNREAD.form : UNREAD.empty };
  }

  function sentences(value) {
    return value ? value.split(/(?<=[.!?])\s+/) : [];
  }

  /** Is this sentence wording for the author: a "Try:" line, or quoted words the draft doesn't have? */
  function isWording(sentence, draft) {
    if (WORDING_LEAD.test(sentence)) return true;
    var spans = sentence.match(QUOTED) || [];
    return spans.some(function (span) { return draft.indexOf(norm(span)) === -1; });
  }

  /** The text less its wording sentences, and how many went. */
  function withoutWording(value, draft) {
    var all = sentences(value);
    var kept = all.filter(function (s) { return !isWording(s, draft); });
    return { text: kept.join(' '), cut: all.length - kept.length };
  }

  function blockOf(quote, paragraphs) {
    var q = norm(quote);
    if (!q) return null;
    var hit = paragraphs.filter(function (p) { return norm(p.text).indexOf(q) !== -1; })[0];
    return hit ? hit.id : null;
  }

  /** Comments found in the draft, each with its paragraph; `gone` counts those not found. */
  function place(comments, paragraphs) {
    var paras = paragraphs || [];
    var placed = [];
    (comments || []).forEach(function (c) {
      var id = blockOf(c.quote, paras);
      if (id) placed.push(Object.assign({}, c, { blockId: id }));
    });
    return { comments: placed, gone: (comments || []).length - placed.length };
  }

  function cleaned(raw, draft, tally) {
    var said = withoutWording(text(raw && raw.comment), draft);
    tally.wordingCut += said.cut;
    return { quote: text(raw && raw.quote), comment: said.text };
  }

  function firstFive(list) {
    var seen = {};
    return list.filter(function (c) {
      var key = norm(c.quote) + '|' + norm(c.comment);
      if (seen[key]) return false;
      seen[key] = true;
      return true;
    }).slice(0, MAX_COMMENTS).map(function (c, i) {
      return Object.assign({}, c, { key: 'r' + (i + 1) });
    });
  }

  /**
   * The report as shown: what it says and up to five comments, each pinned to a phrase found in
   * the draft, with wording cut. `unfound` counts comments whose phrase isn't in the draft,
   * `wordingCut` the sentences of wording cut.
   */
  function pin(res, paragraphs) {
    var paras = paragraphs || [];
    var draft = norm(paras.map(function (p) { return p.text; }).join('\n'));
    var tally = { wordingCut: 0 };
    var saying = withoutWording(text(res && res.saying), draft);
    tally.wordingCut += saying.cut;
    var said = ((res && res.comments) || []).map(function (c) { return cleaned(c, draft, tally); })
      .filter(function (c) { return c.comment; });
    var found = place(said, paras);
    return {
      saying: saying.text,
      comments: firstFive(found.comments),
      unfound: found.gone,
      wordingCut: tally.wordingCut
    };
  }

  function plural(n, one) {
    return n + ' ' + one + (n === 1 ? '' : 's');
  }

  /** The toast line: what came back and what was left out. */
  function note(report) {
    if (!report) return 'The AI sent no report: try again';
    var parts = ['Reader’s report: ' + plural(report.comments.length, 'comment')];
    if (report.unfound) parts.push(report.unfound + ' left out: their words aren’t in this draft');
    if (report.wordingCut) parts.push(plural(report.wordingCut, 'suggested wording') + ' cut');
    return parts.join('. ');
  }

  var WriteOnReadersReport = {
    MAX_COMMENTS: MAX_COMMENTS,
    prompts: prompts,
    parse: parse,
    read: read,
    pin: pin,
    place: place,
    note: note
  };

  root.WriteOnReadersReport = WriteOnReadersReport;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnReadersReport;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
