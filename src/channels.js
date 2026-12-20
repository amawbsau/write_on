/*
 * Write_On channels: one idea, many channels (issue #147, slice TS4, option M2)
 * From one draft the author makes linked versions for LinkedIn, an email, a web page and a case
 * study: sibling drafts that share a group, each with its channel. The link is kept in each
 * draft's own record (doc.meta.sibling = { group, channel }, the owner's decision of
 * 15 December 2026); channel '' is the original. A check across the group asks where a figure,
 * a claim or the call to action disagrees between siblings ("75% lower bills" here, "80% lower"
 * there). It only asks, offline; it never rewrites. Pure: src/app.js makes the drafts, reads
 * their paragraphs and draws the questions and each sibling's channel preview (CM8).
 */
(function (root) {
  'use strict';

  var Claims = root.WriteOnClaims || (typeof require === 'function' ? require('./claims.js') : null);

  /** The channels a sibling can be for, in the order they are offered, and the CM8 previews each shows. */
  var CHANNELS = [
    { id: 'linkedin', label: 'LinkedIn post', the: 'the LinkedIn post', previews: ['linkedin'] },
    { id: 'email', label: 'Email', the: 'the email', previews: ['email'] },
    { id: 'web', label: 'Web page', the: 'the web page', previews: ['search', 'ghost'] },
    { id: 'casestudy', label: 'Case study', the: 'the case study', previews: ['search', 'ghost'] }
  ];
  var ORIGINAL = { id: '', label: 'The original', the: 'the original', previews: [] };
  /** The kinds of piece that offer channels (TS1): a marketing piece, and a draft with no kind. */
  var KINDS = ['', 'marketing'];
  var GROUP = /^[A-Za-z0-9_-]{1,80}$/;
  var STOP = ['a', 'an', 'the', 'of', 'in', 'on', 'to', 'for', 'and', 'or', 'by', 'per', 'than', 'at', 'with',
    'our', 'your', 'their', 'its', 'is', 'are', 'was', 'be', 'up', 'me', 'us', 'now', 'today', 'free'];
  var CTA_VERBS = ['book', 'call', 'email', 'contact', 'get', 'download', 'sign', 'register', 'join', 'visit',
    'read', 'ask', 'request', 'reply', 'try', 'start', 'talk', 'arrange', 'find', 'see', 'subscribe', 'follow',
    'message', 'ring', 'phone', 'write', 'apply', 'buy', 'order', 'claim', 'learn', 'discover', 'watch', 'come'];
  /** Words that may come before the verb that asks: "Please book…", "Then download…". */
  var LEAD = ['then', 'so', 'now', 'just', 'please', 'do'];

  function isRecord(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function channelOf(id) {
    return CHANNELS.filter(function (c) { return c.id === id; })[0] || ORIGINAL;
  }

  function isChannel(id) {
    return id === '' || CHANNELS.some(function (c) { return c.id === id; });
  }

  /** The draft's link to its siblings, { group, channel }, or null when it has none (or a broken one). */
  function linkOf(meta) {
    var s = isRecord(meta) && isRecord(meta.sibling) ? meta.sibling : null;
    if (!s || typeof s.group !== 'string' || !GROUP.test(s.group)) return null;
    return { group: s.group, channel: isChannel(s.channel) ? s.channel : '' };
  }

  /** What the draft stores: the link only when it has one. */
  function metaFields(meta) {
    var link = linkOf(meta);
    return link ? { sibling: link } : {};
  }

  /** The group a draft's new sibling joins: its own, or one named after it. */
  function groupFor(doc) {
    var link = linkOf(doc && doc.meta);
    return link ? link.group : 'g-' + String(doc && doc.id || 'draft').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 70);
  }

  /** Whether a draft of this kind is offered channels: a marketing piece, no kind, or one already linked. */
  function offered(kind, meta) {
    return KINDS.indexOf(kind || '') !== -1 || Boolean(linkOf(meta));
  }

  /** The drafts in the group, in the order given. */
  function members(docs, group) {
    return (Array.isArray(docs) ? docs : []).filter(function (d) {
      var link = linkOf(d && d.meta);
      return Boolean(link) && link.group === group;
    });
  }

  /** The channels nobody in the group is for yet; a draft with no link is the original. */
  function missing(docs) {
    var taken = docs.map(function (d) {
      var link = linkOf(d.meta);
      return link ? link.channel : '';
    });
    return CHANNELS.filter(function (c) { return taken.indexOf(c.id) === -1; });
  }

  /** "Retrofit that pays · LinkedIn post": a sibling's title, without a channel the source's title already ends with. */
  function siblingTitle(title, channel) {
    var base = String(title || '').trim();
    CHANNELS.forEach(function (c) {
      var tail = ' · ' + c.label;
      if (base.slice(-tail.length) === tail) base = base.slice(0, -tail.length);
    });
    return (base || 'Untitled') + ' · ' + channelOf(channel).label;
  }

  /* --------------------------------------------------------------------------
   * The check across the group
   * ------------------------------------------------------------------------*/

  function words(text) {
    return String(text || '').toLowerCase().match(/[a-zÀ-ɏ]+/g) || [];
  }

  function content(list) {
    return list.filter(function (w) { return STOP.indexOf(w) === -1; });
  }

  /** What a figure measures: its unit and the first word after it, else the last before it ("75% lower"). */
  function figureKey(text, f) {
    var after = content(words(text.slice(f.index + f.words.length).split(/[.!?;:]/)[0]))[0];
    var before = content(words(text.slice(0, f.index).split(/[.!?;:]/).pop())).pop();
    var unit = /%|per\s?cent/i.test(f.words) ? '%' : f.words.replace(/^£|[\d.,\s]+/g, '').toLowerCase() || '£';
    var word = after || before;
    if (!word) return null;
    return { key: unit + ':' + word.slice(0, 5), shown: after ? f.words + ' ' + after : f.words, value: value(f.words) };
  }

  /** A figure's amount, for comparing: "£1,200" and "£1200" are the same; "75%" and "75 per cent" are too. */
  function value(figure) {
    var m = String(figure).replace(/,/g, '').match(/\d+(?:\.\d+)?/);
    var scale = (String(figure).match(/\b(?:k|m|bn|million|billion)\b/i) || [''])[0].toLowerCase();
    return String(Number(m[0])) + scale;
  }

  function place(sib, p, shown) {
    return { docId: sib.id, channel: sib.channel, blockId: p.id, words: shown };
  }

  /** Each sibling's figures by what they measure: { key: { docId: { values, place } } }. */
  function figuresBy(siblings) {
    var by = {};
    siblings.forEach(function (sib) {
      (sib.paragraphs || []).forEach(function (p) {
        var text = String(p.text || '');
        Claims.figures(text).forEach(function (f) {
          var k = figureKey(text, f);
          if (!k) return;
          var forKey = by[k.key] = by[k.key] || {};
          var mine = forKey[sib.id] = forKey[sib.id] || { values: [], place: place(sib, p, k.shown) };
          if (mine.values.indexOf(k.value) === -1) mine.values.push(k.value);
        });
      });
    });
    return by;
  }

  function shareAny(a, b) {
    return a.some(function (v) { return b.indexOf(v) !== -1; });
  }

  /** Two siblings disagree on a figure when they give it and share no value for it. */
  function clashes(entries) {
    return entries.some(function (a, i) {
      return entries.slice(i + 1).some(function (b) { return !shareAny(a.values, b.values); });
    });
  }

  function named(pl) {
    return '“' + pl.words + '” in ' + channelOf(pl.channel).the;
  }

  function figureFindings(siblings) {
    var by = figuresBy(siblings);
    return Object.keys(by).map(function (key) {
      var entries = Object.keys(by[key]).map(function (id) { return by[key][id]; });
      if (entries.length < 2 || !clashes(entries)) return null;
      var places = entries.map(function (e) { return e.place; });
      return { kind: 'figure', places: places, question: places.map(named).join('; ') + '. Which is right?' };
    }).filter(Boolean);
  }

  /** The claims (CM2: superlatives, green and certification claims) one sibling alone makes. */
  function claimFindings(siblings) {
    var by = {};
    siblings.forEach(function (sib) {
      Claims.find(sib.paragraphs || []).filter(function (c) { return c.kind !== 'figure'; }).forEach(function (c) {
        var w = c.words.toLowerCase();
        var forClaim = by[w] = by[w] || {};
        if (!forClaim[sib.id]) forClaim[sib.id] = { docId: sib.id, channel: sib.channel, blockId: c.blockId, words: c.words };
      });
    });
    return Object.keys(by).map(function (w) {
      var places = Object.keys(by[w]).map(function (id) { return by[w][id]; });
      if (places.length !== 1) return null;
      var the = channelOf(places[0].channel).the;
      return { kind: 'claim', places: places,
        question: 'Only ' + the + ' says “' + places[0].words + '”. Does it hold for the others too, or for none of them?' };
    }).filter(Boolean);
  }

  function sentences(text) {
    return String(text || '').match(/[^.!?]+[.!?]*/g) || [];
  }

  /** The draft's call to action: the last sentence of its last paragraphs that starts with a verb that asks. */
  function callToAction(paragraphs) {
    var found = null;
    (paragraphs || []).slice(-2).forEach(function (p) {
      sentences(p.text).forEach(function (s) {
        var list = words(s);
        while (LEAD.indexOf(list[0]) !== -1) list.shift();
        if (CTA_VERBS.indexOf(list[0]) !== -1) found = { blockId: p.id, words: s.trim(), key: content(list) };
      });
    });
    return found;
  }

  /** The same ask: the same verb, and a word in common when either says more than the verb. */
  function sameAsk(a, b) {
    if (a[0] !== b[0]) return false;
    if (a.length === 1 || b.length === 1) return a.length === b.length;
    return shareAny(a.slice(1), b.slice(1));
  }

  function ctaFindings(siblings) {
    var places = [];
    var keys = [];
    siblings.forEach(function (sib) {
      var cta = callToAction(sib.paragraphs);
      if (!cta) return;
      places.push({ docId: sib.id, channel: sib.channel, blockId: cta.blockId, words: cta.words });
      keys.push(cta.key);
    });
    var differ = keys.some(function (k) { return !sameAsk(k, keys[0]); });
    if (!differ) return [];
    return [{ kind: 'cta', places: places, question: 'The calls to action differ: ' + places.map(named).join('; ') + '. Is it the same ask?' }];
  }

  /**
   * Where the group's drafts disagree. siblings: [{ id, channel, paragraphs: [{ id, text }] }],
   * plain text, headings left out. Each finding: { kind ('figure', 'claim' or 'cta'), question,
   * places: [{ docId, channel, blockId, words }] }. Nothing for a group of fewer than two.
   */
  function compare(siblings) {
    var list = Array.isArray(siblings) ? siblings : [];
    if (list.length < 2) return [];
    return figureFindings(list).concat(claimFindings(list), ctaFindings(list));
  }

  var WriteOnChannels = {
    CHANNELS: CHANNELS,
    ORIGINAL: ORIGINAL,
    channelOf: channelOf,
    linkOf: linkOf,
    metaFields: metaFields,
    groupFor: groupFor,
    offered: offered,
    members: members,
    missing: missing,
    siblingTitle: siblingTitle,
    callToAction: callToAction,
    compare: compare
  };

  root.WriteOnChannels = WriteOnChannels;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnChannels;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
