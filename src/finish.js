/*
 * Write_On: the end of a piece (focused writing review FW-15 A; docs/adr/0065). A finished draft
 * says when it was finished and the last way it went out. Two fields of the draft's meta, beside
 * draft-lists.js's `finished`, stored with the drafts and synced with the account as meta:
 *   meta.finishedAt: when it was marked as finished, in ms since 1970 (absent for a draft on
 *                    Drafts, and for one finished before there was a date: its page says no date)
 *   meta.wayOut:     the kind of the last save, copy or publish ('docx', 'clean-md-copy',
 *                    'linkedin'…: WAYS below, and 'share-' before a file's kind for the share sheet)
 * Neither is in the working .md. Pure: src/finish-ui.js draws the page's line and the message.
 */
(function (root) {
  'use strict';

  var Days = root.WriteOnDays || require('./days.js');
  var DraftLists = root.WriteOnDraftLists || require('./draft-lists.js');

  var SHARE = 'share-';
  var KIND_MAX = 40;

  // Every way out: [what the message leads with before a name, where the finished page says it went].
  var WAYS = {
    docx: ['Saved', 'saved as Word'],
    'clean-md': ['Saved', 'saved as Markdown'],
    html: ['Saved', 'saved as HTML'],
    tex: ['Saved', 'saved as LaTeX'],
    'tex-tufte-book': ['Saved', 'saved as LaTeX'],
    'tex-tufte-handout': ['Saved', 'saved as LaTeX'],
    'critic-md': ['Saved', 'saved as CriticMarkup'],
    pdf: ['Saved', 'saved as PDF'],
    'copy-text': ['Copied', 'copied as text'],
    'clean-md-copy': ['Copied', 'copied as Markdown'],
    'linkedin-copy': ['Copied', 'copied for LinkedIn'],
    linkedin: ['Posted to', 'posted to LinkedIn'],
    ghost: ['Published to', 'published to your blog'],
    page: ['Published as', 'published as a Write_On page']
  };

  function metaOf(doc) {
    return (doc && doc.meta) || {};
  }

  function ownMeta(doc) {
    if (!doc.meta) doc.meta = {};
    return doc.meta;
  }

  /** A kind's [lead, where], a shared file's said as shared; null for what is no way out. */
  function way(kind) {
    var k = String(kind || '');
    var shared = k.indexOf(SHARE) === 0;
    var name = shared ? k.slice(SHARE.length) : k;
    if (!Object.prototype.hasOwnProperty.call(WAYS, name)) return null;
    var found = WAYS[name];
    return shared ? ['Shared', found[1].replace(/^saved/, 'shared')] : found;
  }

  /** "saved as Word", "posted to LinkedIn"…; '' for a kind that is no way out. */
  function where(kind) {
    var found = way(kind);
    return found ? found[1] : '';
  }

  function mark(doc, now) {
    DraftLists.markFinished(doc);
    ownMeta(doc).finishedAt = now;
  }

  function moveBack(doc) {
    DraftLists.moveBack(doc);
    delete ownMeta(doc).finishedAt;
  }

  /** Keep the way the draft just went out. True when that changed what is stored. */
  function wentOut(doc, kind) {
    if (!way(kind) || metaOf(doc).wayOut === kind) return false;
    ownMeta(doc).wayOut = kind;
    return true;
  }

  function finishedAt(meta) {
    return typeof meta.finishedAt === 'number' && meta.finishedAt > 0 ? meta.finishedAt : 0;
  }

  /** "24 December 2026", in the writer's own time. */
  function dateWords(at) {
    var date = new Date(at);
    return date.getDate() + ' ' + Days.MONTHS[date.getMonth()] + ' ' + date.getFullYear();
  }

  function wordsSaid(count) {
    var n = Number(count) || 0;
    return n.toLocaleString('en-GB') + (n === 1 ? ' word' : ' words');
  }

  /** What follows "Finished" on the draft's page: when, how long, where it went; "· 342 words" where no date is known. */
  function line(doc, words) {
    var meta = metaOf(doc);
    var at = finishedAt(meta);
    return [at ? dateWords(at) : '', wordsSaid(words), where(meta.wayOut)].join(' · ').replace(/^ | · $/g, '');
  }

  function capitalised(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  /** The message after a way out ({ kind, name }): "Saved walk.docx · 342 words"; '' for what is none. */
  function said(out, words) {
    var found = way(out.kind);
    if (!found) return '';
    var lead = out.downloaded ? 'Downloaded' : found[0];
    return (out.name ? lead + ' ' + out.name : capitalised(found[1])) + ' · ' + wordsSaid(words);
  }

  /** "Mark as finished" is offered for a draft on Drafts: not one finished or deleted. */
  function offered(doc) {
    return Boolean(doc) && DraftLists.listOf(doc) === 'drafts';
  }

  /** The two fields, as the draft keeps them (kept through Source, ADR 0035). */
  function metaFields(meta) {
    var m = meta || {};
    var out = {};
    if (finishedAt(m)) out.finishedAt = m.finishedAt;
    if (typeof m.wayOut === 'string' && m.wayOut && m.wayOut.length <= KIND_MAX) out.wayOut = m.wayOut;
    return out;
  }

  var WriteOnFinish = {
    mark: mark,
    moveBack: moveBack,
    wentOut: wentOut,
    where: where,
    line: line,
    said: said,
    offered: offered,
    metaFields: metaFields
  };

  root.WriteOnFinish = WriteOnFinish;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnFinish;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
