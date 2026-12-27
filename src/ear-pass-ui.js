/*
 * Write_On's Read aloud (ADR 0037; stream #188, app-split step 6 part 21): the pass through the
 * draft a sentence at a time, its bar, the voice pickers, the sentence marked on the page and the
 * stumbles marked while listening. The rules are src/read-aloud.js; speech is the browser's own,
 * and only its on-device voices are offered.
 * A UI part: app.js builds the app context and calls install(app) once. What it redraws through
 * the parts installed later (the takes a badge opens) is read from `app` when used.
 */
(function (root) {
  'use strict';

  var Audio = root.WriteOnAudio;
  var Guides = root.WriteOnGuides;
  var ReadAloud = root.WriteOnReadAloud;

  var VOICE_PICKERS = ['settingReadAloudVoice', 'earVoiceSelect'];

  function install(app) {
    var state = app.state;
    var el = app.el;

    function reading() {
      return state.earState.active && state.earState.playing;
    }

    function clearEarTimerAndSpeech() {
      if (state.earState.timerId) {
        clearTimeout(state.earState.timerId);
        state.earState.timerId = null;
      }
      try {
        if (window.speechSynthesis && typeof window.speechSynthesis.cancel === 'function') {
          window.speechSynthesis.cancel();
        }
      } catch (_) {
        // ignore
      }
    }

    function updateEarPassUi() {
      el('earPassBar').classList.toggle('wo-hidden', !state.earState.active);
      if (!state.earState.active) return;
      el('earPassStatus').textContent = ReadAloud.status(state.earState.playing, state.earState.currentIndex, state.earState.cues.length);
      el('earPlayPauseBtn').textContent = state.earState.playing ? 'Pause' : 'Resume';
      el('earStumbleCount').textContent = ReadAloud.stumbleCount(state.earState.stumbles.length);
    }

    /**
     * The cues made again from the draft as it is now, the pass at the sentence it was at, or `step`
     * 1 past it: words may have been edited or a paragraph deleted since.
     */
    function goOnFrom(step) {
      var pass = state.earState;
      var cues = Guides.buildEarScript(app.activeDoc());
      pass.currentIndex = ReadAloud.goOn(pass.cues, pass.currentIndex, cues, step);
      pass.cues = cues;
      scheduleEarCueStep();
    }

    /** On to the next cue, unless the pass has been paused or stopped since. */
    function nextCue() {
      if (reading()) goOnFrom(1);
    }

    function canSpeak() {
      return Boolean(window.speechSynthesis) && typeof window.SpeechSynthesisUtterance === 'function';
    }

    /** The cue said by the browser, and whether it took it. */
    function speakCue(cue) {
      try {
        if (!canSpeak()) return false;
        var utter = new window.SpeechSynthesisUtterance(cue.text);
        utter.rate = state.earState.speed;
        var voice = ReadAloud.pickVoice(speechVoices(), state.settings.readAloudVoice);
        if (voice) utter.voice = voice;
        utter.onend = nextCue;
        window.speechSynthesis.speak(utter);
        return true;
      } catch (_) {
        return false;
      }
    }

    function scheduleEarCueStep() {
      clearEarTimerAndSpeech();
      if (!reading()) return;
      if (state.earState.currentIndex >= state.earState.cues.length) {
        stopEarPass(true);
        return;
      }
      var cue = state.earState.cues[state.earState.currentIndex];
      updateEarPassUi();
      app.renderPageBlocks();
      app.focusAndPulseBlock(cue.blockId);

      var estMs = Math.max(900, Math.round(((cue.wordCount || 6) * 340) / state.earState.speed));
      // The timer moves on where the browser never says the speech ended, or can't speak at all.
      var wait = speakCue(cue) ? estMs + 2200 : estMs;
      state.earState.timerId = setTimeout(function () {
        if (state.earState.active) nextCue();
      }, wait);
    }

    /** Read aloud from the paragraph the caret is in (writing help item 7). */
    function readFromHere() {
      return startEarPass(undefined, state.activeBlockId);
    }

    /** The first cue to read, or -1 where there is nothing from `fromBlockId` on. */
    function firstCue(doc, cues, fromBlockId) {
      if (!fromBlockId) return 0;
      return ReadAloud.startAt(cues, doc.blocks.map(function (b) { return b.id; }), fromBlockId);
    }

    function chosenSpeed(speed) {
      return Number(speed) || Number(el('earSpeedSelect').value) || 1.0;
    }

    /** The page shown, where Source or Time-Lapse is in its place: the pass marks what it reads there. */
    function showPage() {
      if (state.sourceMode) app.toggleSourceMode();
      if (state.timelapse) app.closeTimelapse();
    }

    function startEarPass(speed, fromBlockId) {
      showPage();
      var doc = app.activeDoc();
      if (!doc) return false;
      var cues = Guides.buildEarScript(doc);
      var startIndex = firstCue(doc, cues, fromBlockId);
      if (!cues.length || startIndex === -1) {
        app.showToast(cues.length ? 'Nothing to read aloud from here' : 'Nothing active to read aloud');
        return false;
      }
      clearEarTimerAndSpeech();
      state.earState = {
        active: true,
        playing: true,
        speed: chosenSpeed(speed),
        cues: cues,
        currentIndex: startIndex,
        docId: doc.id,
        stumbles: [],
        timerId: null
      };
      app.applySettingsToDom();
      fillVoiceSelects();
      updateEarPassUi();
      scheduleEarCueStep();
      return true;
    }

    function toggleEarPlayPause() {
      if (!state.earState.active) return false;
      state.earState.playing = !state.earState.playing;
      if (state.earState.playing) {
        goOnFrom(0);
      } else {
        clearEarTimerAndSpeech();
        updateEarPassUi();
      }
      return state.earState.playing;
    }

    /** The pass's stumbles hold a sentence once, however often it is marked. */
    function noteStumble(cue) {
      var exists = state.earState.stumbles.some(function (s) {
        return s.blockId === cue.blockId && s.sentenceIndex === cue.sentenceIndex;
      });
      if (exists) return;
      state.earState.stumbles.push({ blockId: cue.blockId, sentenceIndex: cue.sentenceIndex, text: cue.text });
    }

    function dropEarStumble() {
      if (!state.earState.active) return false;
      var cue = state.earState.cues[state.earState.currentIndex] || state.earState.cues[0];
      if (!cue) return false;
      noteStumble(cue);
      var id = state.earState.docId;
      state.keptStumbles[id] = ReadAloud.withStumble(state.keptStumbles[id], cue);
      if (Audio) Audio.playTick(2);
      updateEarPassUi();
      app.renderSingleBlock(cue.blockId);
      app.refreshStatsAndLabIndicators();
      app.showToast('Dropped stumble tick — click Ear! badge later to open takes');
      return true;
    }

    function completeWords() {
      var marked = state.earState.stumbles.length;
      return marked ? 'Ear Pass complete (' + marked + ' stumble ticks marked)' : 'Ear Pass complete';
    }

    /** The timer, the speech and the bar end. */
    function halt() {
      clearEarTimerAndSpeech();
      state.earState.active = false;
      state.earState.playing = false;
      el('earPassBar').classList.add('wo-hidden');
      app.applySettingsToDom();
    }

    /** As the page is drawn: the pass ends, saying nothing, once the page no longer shows the draft it reads. */
    function keepToPage() {
      if (!state.earState.active) return;
      if (state.sourceMode || state.timelapse || app.activeDoc().id !== state.earState.docId) halt();
    }

    function stopEarPass(finishedNaturally) {
      halt();
      app.renderPageBlocks();
      if (finishedNaturally) app.showToast(completeWords());
      return true;
    }

    /** Read aloud's own buttons (the top bar's, the More sheet's): start, or stop what is being read. */
    function startOrStop() {
      if (state.earState.active) stopEarPass();
      else startEarPass();
    }

    /** Stop, saying nothing, a pass that is on: Esc, Source, the Board, the page going. Whether one was. */
    function stopIfReading() {
      if (!state.earState.active) return false;
      stopEarPass();
      return true;
    }

    /** Space marks a stumble while the pass is on, except in a field. Whether it was the pass's key. */
    function takeSpace(ev) {
      if (!state.earState.active || ev.key !== ' ') return false;
      var active = document.activeElement;
      if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return false;
      ev.preventDefault();
      dropEarStumble();
      return true;
    }

    /** The sentence being read, marked in its paragraph. */
    function markCue(editable, blockId) {
      var cue = state.earState.active && state.earState.cues[state.earState.currentIndex];
      if (cue && cue.blockId === blockId) app.wrapPhraseMatchesInEditable(editable, cue.text, 'wo-ear-active');
    }

    /** The Ear! badge beside a paragraph stumbled on in this pass: it opens the paragraph's takes. */
    function renderStumbleBadge(gutter, blockId) {
      var old = gutter.querySelector('.wo-ear-stumble-badge');
      if (old) old.parentNode.removeChild(old);
      // Another draft may hold a paragraph of the same id, as a copy does.
      if (app.activeDoc().id !== state.earState.docId) return;
      if (!state.earState.stumbles.some(function (s) { return s.blockId === blockId; })) return;
      var badge = document.createElement('button');
      badge.type = 'button';
      badge.className = 'wo-ear-stumble-badge';
      badge.textContent = 'Ear!';
      badge.title = 'Ear stumble — click to open takes of the phrasing';
      badge.addEventListener('click', function (ev) {
        ev.stopPropagation();
        app.openBlockAltPopover(blockId, badge);
      });
      gutter.insertBefore(badge, gutter.firstChild);
    }

    /** The browser's voices, or none where it can't speak. */
    function speechVoices() {
      var synth = window.speechSynthesis;
      return synth && typeof synth.getVoices === 'function' ? synth.getVoices() : [];
    }

    /**
     * The voice pickers, in Settings and the Ear Pass bar: automatic, then the device's own voices
     * only (owner decision, writing help item 7), the kept choice selected.
     */
    function fillVoiceSelects() {
      var voices = ReadAloud.onDeviceVoices(speechVoices());
      VOICE_PICKERS.forEach(function (id) {
        var select = el(id);
        select.innerHTML = '';
        select.appendChild(new Option('Automatic (the device’s own default)', ''));
        voices.forEach(function (v) { select.appendChild(new Option(v.label, v.id)); });
        select.value = state.settings.readAloudVoice;
      });
    }

    /** A voice chosen in either picker: kept as a setting, shown in both, and the sentence read again in it. */
    function chooseReadAloudVoice(id) {
      state.settings.readAloudVoice = ReadAloud.storedVoice(id);
      app.saveSettings();
      fillVoiceSelects();
      if (reading()) scheduleEarCueStep();
    }

    function paragraphsAsRead(doc) {
      var paragraphs = {};
      Guides.buildEarScript(doc).forEach(function (cue) {
        paragraphs[cue.blockId] = (paragraphs[cue.blockId] ? paragraphs[cue.blockId] + ' ' : '') + cue.text;
      });
      return Object.keys(paragraphs).map(function (id) {
        return { id: id, text: paragraphs[id] };
      });
    }

    /** The sentences stumbled on in this draft while listening, while each is still as it was heard. */
    function stumblesFound(doc) {
      return ReadAloud.stillThere(state.keptStumbles[doc.id], paragraphsAsRead(doc));
    }

    /** A speed chosen in the bar: the sentence is read again at it. */
    function chooseSpeed(value) {
      state.earState.speed = Number(value) || 1.0;
      if (reading()) scheduleEarCueStep();
    }

    function bindVoicePickers() {
      VOICE_PICKERS.forEach(function (id) {
        el(id).addEventListener('change', function (e) { chooseReadAloudVoice(e.target.value); });
      });
      if (window.speechSynthesis && typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', fillVoiceSelects);
      }
      fillVoiceSelects();
    }

    function bind() {
      el('earPlayPauseBtn').addEventListener('click', toggleEarPlayPause);
      el('earSpeedSelect').addEventListener('change', function (e) { chooseSpeed(e.target.value); });
      el('earStumbleBtn').addEventListener('click', dropEarStumble);
      el('readFromHereBtn').addEventListener('click', readFromHere);
      bindVoicePickers();
      el('earStopBtn').addEventListener('click', function () { stopEarPass(false); });
      // A browser goes on speaking after its page has gone, or been loaded again.
      window.addEventListener('pagehide', stopIfReading);
    }

    return {
      bind: bind,
      dropEarStumble: dropEarStumble,
      fillVoiceSelects: fillVoiceSelects,
      keepToPage: keepToPage,
      markCue: markCue,
      readFromHere: readFromHere,
      renderStumbleBadge: renderStumbleBadge,
      startEarPass: startEarPass,
      startOrStop: startOrStop,
      stopEarPass: stopEarPass,
      stumblesFound: stumblesFound,
      stopIfReading: stopIfReading,
      takeSpace: takeSpace,
      toggleEarPlayPause: toggleEarPlayPause
    };
  }

  root.WriteOnEarPassUi = { install: install };
})(globalThis);
