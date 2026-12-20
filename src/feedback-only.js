/*
 * Write_On "AI gives feedback only" (writing help, item 13, issue #22)
 * A setting, off by default (the owner's decision), under which the author's AI provider gives
 * feedback and never wording: `??` asks no AI for takes (offline synonyms stay, they are rules),
 * the AI style review keeps its findings and reasons but drops each suggested wording, and AI
 * trims show what to cut and why with no replacement. The reader's report never brings wording, on or
 * off (`report`). The wording is dropped here, in code,
 * whatever the provider answered, not only asked against in a prompt. Pure: answers in, answers
 * out; src/app.js applies it where each answer arrives.
 */
(function (root) {
  'use strict';

  var Words = root.WriteOnWords || (typeof require === 'function' ? require('./words.js') : null);

  function isOn(settings) {
    return Boolean(settings) && settings.aiFeedbackOnly === true;
  }

  function fromAi(res) {
    return Boolean(res) && res.source !== 'offline';
  }

  function words(text) {
    return Words.countWords(text);
  }

  /** The settings `??` asks with: while it is on, no provider, so only the offline rules answer. */
  function wordingSettings(settings) {
    if (!isOn(settings)) return settings;
    return Object.assign({}, settings, { provider: 'none', apiKey: '' });
  }

  /** `??`'s answer: an AI's alternatives are all wording, so all go while it is on. */
  function alternatives(res, settings) {
    if (!res) return { alternatives: [], source: 'offline', dropped: 0 };
    if (!isOn(settings) || !fromAi(res)) return res;
    var list = Array.isArray(res.alternatives) ? res.alternatives : [];
    return Object.assign({}, res, { alternatives: [], dropped: list.length });
  }

  function questionOnly(f) {
    if (!f.suggestion) return f;
    return Object.assign({}, f, { kind: 'question', action: 'ghost', suggestion: '', wordsSaved: words(f.phrase) });
  }

  /** The AI style review: each finding keeps its phrase and reason, and loses its suggestion. */
  function styleReview(res, settings) {
    if (!isOn(settings) || !fromAi(res)) return res;
    var findings = Array.isArray(res.findings) ? res.findings : [];
    var dropped = findings.filter(function (f) { return Boolean(f.suggestion); }).length;
    return Object.assign({}, res, { findings: findings.map(questionOnly), dropped: dropped });
  }

  function cutOnly(p) {
    if (!p.replacement) return p;
    return Object.assign({}, p, { replacement: '', wordsSaved: words(p.phrase) });
  }

  /** AI trims: what to cut and why; a replacement is new wording, so it goes. */
  function trims(res, settings) {
    if (!isOn(settings) || !fromAi(res)) return res;
    var proposals = Array.isArray(res.proposals) ? res.proposals : [];
    var dropped = proposals.filter(function (p) { return Boolean(p.replacement); }).length;
    return Object.assign({}, res, { proposals: proposals.map(cutOnly), dropped: dropped });
  }

  var WORDING_FIELDS = ['suggestion', 'replacement', 'rewrite', 'rewording', 'alternative', 'revision'];

  function hasWording(c) {
    return WORDING_FIELDS.some(function (f) { return Boolean(c[f]); });
  }

  /**
   * The reader's report (item 12) never carries wording, whatever the setting: each comment keeps
   * only its quoted phrase and what it says; `dropped` counts those that came with wording.
   */
  function report(res) {
    var list = (res && Array.isArray(res.comments) ? res.comments : []).filter(function (c) {
      return Boolean(c) && typeof c === 'object';
    });
    return {
      saying: (res && res.saying) || '',
      comments: list.map(function (c) { return { quote: c.quote, comment: c.comment }; }),
      dropped: list.filter(hasWording).length
    };
  }

  /** A line for the toast when wording was left out; '' when none was. */
  function droppedNote(count) {
    if (!count) return '';
    return count + ' suggested wording' + (count === 1 ? '' : 's') + ' left out: AI gives feedback only';
  }

  var WriteOnFeedbackOnly = {
    isOn: isOn,
    wordingSettings: wordingSettings,
    alternatives: alternatives,
    styleReview: styleReview,
    trims: trims,
    report: report,
    droppedNote: droppedNote
  };

  root.WriteOnFeedbackOnly = WriteOnFeedbackOnly;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnFeedbackOnly;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
