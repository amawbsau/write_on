/*
 * Write_On read aloud (writing help, item 7, issue #22)
 * Read aloud that leaves a list: the voices offered are the device's own (owner decision,
 * 12 December 2026: on-device voices only, the chosen one kept as a setting), Read from here
 * starts at the caret's paragraph, and the stumbles the author marks while listening are kept as
 * Lab findings for the draft as it is now. Pure: the browser's speechSynthesis stays in
 * src/app.js, which hands its voices and the Ear Pass's cues (WriteOnStyleGuides.buildEarScript)
 * in here.
 */
(function (root) {
  'use strict';

  function voiceId(v) {
    return v.voiceURI || v.name;
  }

  function label(name, lang) {
    return lang ? name + ' (' + lang + ')' : name;
  }

  /** The voices on this device, never a network one, once each, by language then name. */
  function localVoices(voices) {
    var seen = {};
    return (voices || []).filter(function (v) {
      var id = voiceId(v);
      var keep = v.localService === true && !seen[id];
      seen[id] = true;
      return keep;
    }).sort(function (a, b) {
      return String(a.lang).localeCompare(String(b.lang)) || String(a.name).localeCompare(String(b.name));
    });
  }

  /** The on-device voices to offer: each with its id (what the setting keeps), name, language and label. */
  function onDeviceVoices(voices) {
    return localVoices(voices).map(function (v) {
      var lang = v.lang || '';
      return { id: voiceId(v), name: v.name, lang: lang, isDefault: v.default === true, label: label(v.name, lang) };
    });
  }

  /**
   * The voice to speak with, from the browser's list: the chosen one, else the device's default,
   * else the first offered. Never a network voice; null when the device has none of its own.
   */
  function pickVoice(voices, chosenId) {
    var local = localVoices(voices);
    var chosen = local.filter(function (v) { return voiceId(v) === chosenId; })[0];
    var fallback = local.filter(function (v) { return v.default === true; })[0] || local[0] || null;
    return chosen || fallback;
  }

  /** The voice setting as kept: a voice's id, or '' for automatic. */
  function storedVoice(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  /**
   * Where Read from here starts: the first cue of the caret's paragraph, or of the next paragraph
   * with something to read. From the start when the caret's paragraph isn't in the draft; -1 when
   * nothing is left to read.
   */
  function startAt(cues, blockOrder, fromBlockId) {
    var from = blockOrder.indexOf(fromBlockId);
    if (from === -1) return cues.length ? 0 : -1;
    for (var i = 0; i < cues.length; i += 1) {
      if (blockOrder.indexOf(cues[i].blockId) >= from) return i;
    }
    return -1;
  }

  /**
   * Where the pass goes on in `cues`, the draft as it is now, from the `index`th of `was`, as it was
   * read: at that sentence, or `step` 1 at the one after it. A paragraph gone is passed over, to the
   * next one left; cues.length when nothing is left to read.
   */
  function goOn(was, index, cues, step) {
    var cue = was[index];
    function firstOf(blockId, from) {
      return cues.findIndex(function (c) { return c.blockId === blockId && c.sentenceIndex >= from; });
    }
    var at = firstOf(cue.blockId, cue.sentenceIndex + step);
    for (var i = index + 1; at === -1 && i < was.length; i += 1) {
      if (was[i].blockId !== cue.blockId) at = firstOf(was[i].blockId, 0);
    }
    return at === -1 ? cues.length : at;
  }

  function sameStumble(a, b) {
    return a.blockId === b.blockId && a.text === b.text;
  }

  /** The list with the cue's sentence kept as a stumble, once; the list given is left as it was. */
  function withStumble(list, cue) {
    var kept = list || [];
    if (!cue) return kept;
    var stumble = { blockId: cue.blockId, sentenceIndex: cue.sentenceIndex, text: cue.text };
    if (kept.some(function (s) { return sameStumble(s, stumble); })) return kept;
    return kept.concat([stumble]);
  }

  /** The stumbles whose paragraph is still in the draft and still holds the sentence. */
  function stillThere(list, paragraphs) {
    var texts = {};
    paragraphs.forEach(function (p) { texts[p.id] = p.text; });
    return (list || []).filter(function (s) {
      return typeof texts[s.blockId] === 'string' && texts[s.blockId].indexOf(s.text) !== -1;
    });
  }

  /** The Ear Pass bar's line: reading or paused, at which sentence of how many. */
  function status(playing, index, total) {
    var at = Math.min(total, index + 1);
    return (playing ? 'Reading aloud (' : 'Paused (') + at + ' / ' + total + ')';
  }

  function stumbleCount(n) {
    return n + (n === 1 ? ' stumble' : ' stumbles');
  }

  var WriteOnReadAloud = {
    onDeviceVoices: onDeviceVoices,
    pickVoice: pickVoice,
    storedVoice: storedVoice,
    startAt: startAt,
    goOn: goOn,
    withStumble: withStumble,
    stillThere: stillThere,
    status: status,
    stumbleCount: stumbleCount
  };

  root.WriteOnReadAloud = WriteOnReadAloud;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnReadAloud;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
