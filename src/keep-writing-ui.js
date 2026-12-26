/*
 * Write_On's Keep-writing place (slices K1 to K7): the goal bar and confetti, the chain calendar,
 * sprints, the keep-going nudge, milestones and the weekly recap, and where you left off. A UI part (docs/adr/0037-a-ui-part-per-place.md): app.js builds the app
 * context and calls install(app) once; what this part draws and binds lives here, and every rule
 * it follows lives in its gated logic modules (writing-log.js, writing-chain.js, sprints.js,
 * milestones.js).
 */
(function (root) {
  'use strict';

  var WritingLog = root.WriteOnWritingLog;
  var WritingChain = root.WriteOnWritingChain;
  var Sprints = root.WriteOnSprints;
  var Milestones = root.WriteOnMilestones;
  var LeftOff = root.WriteOnLeftOff;
  var Starting = root.WriteOnStarting;
  var DraftLists = root.WriteOnDraftLists;

  /**
   * The part, wired to the app context. Returns what app.js still calls: the entry points drawn
   * with the settings, the settings fields filled, the controls bound, the nudge lifted.
   */
  function install(app) {
    var state = app.state;
    var el = app.el;

    /** Show each of a feature's ways in only when the feature is on. */
    function showWaysIn(ids, on) {
      ids.forEach(function (id) {
        if (el(id)) el(id).classList.toggle('wo-hidden', !on);
      });
    }

    // The goal bar and confetti: today's words against the goal, and the shower when it is met.
    /** The 2 px bar across the top of the page: today's words against the goal, shown only with a goal and the bar on. */
    function renderGoalBar() {
      var bar = el('goalBar');
      if (!bar) return;
      var goal = state.settings.dailyGoal;
      var shown = goal > 0 && state.settings.goalBar;
      bar.classList.toggle('wo-hidden', !shown);
      if (!shown) return;
      var words = WritingLog.wordsOn(app.log.shown(), new Date());
      var shownWords = Math.min(words, goal);
      bar.setAttribute('aria-valuemax', String(goal));
      bar.setAttribute('aria-valuenow', String(shownWords));
      bar.setAttribute('aria-valuetext', words + ' of ' + goal + ' words today');
      bar.title = 'Today: ' + words + ' of ' + goal + ' words';
      el('goalBarFill').style.width = (WritingLog.progress(words, goal) * 100) + '%';
    }

    function prefersReducedMotion() {
      return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    /** A short shower of confetti over the page, in the theme's colours; none when the system asks for less motion. */
    function showConfetti() {
      if (prefersReducedMotion()) return;
      var old = el('goalConfetti');
      if (old) old.remove();
      var shower = document.createElement('div');
      shower.id = 'goalConfetti';
      shower.className = 'wo-confetti';
      shower.setAttribute('aria-hidden', 'true');
      WritingLog.confettiPieces(48, Math.random).forEach(function (p) {
        var piece = document.createElement('span');
        piece.className = 'wo-confetti-piece wo-confetti-tone-' + p.tone;
        piece.style.left = p.left + '%';
        piece.style.animationDelay = p.delay + 'ms';
        piece.style.animationDuration = p.duration + 'ms';
        piece.style.setProperty('--wo-drift', p.drift + 'px');
        piece.style.setProperty('--wo-spin', p.spin + 'turn');
        shower.appendChild(piece);
      });
      document.body.appendChild(shower);
      setTimeout(function () { shower.remove(); }, WritingLog.CONFETTI_MS + 200);
    }

    // The chain calendar (slice K2): the month shown, from this month when it opens.
    var chainMonth = { year: 0, month: 0 };

    function openChainCalendar(trigger) {
      var now = new Date();
      chainMonth = { year: now.getFullYear(), month: now.getMonth() };
      app.modal.closePopovers();
      // Days logged before each day kept its goal take today's, once (the owner's choice, issue #26).
      app.log.load();
      var stamped = WritingLog.stampGoals(state.writingLog, state.settings.dailyGoal);
      if (stamped !== state.writingLog) {
        state.writingLog = stamped;
        app.log.save();
      }
      renderChainCalendar();
      app.modal.open('chainModal', trigger);
    }

    function moveChainMonth(delta) {
      chainMonth = WritingChain.shiftMonth(chainMonth.year, chainMonth.month, delta);
      renderChainCalendar();
    }

    function chainHeadRow() {
      var row = document.createElement('tr');
      WritingChain.WEEKDAYS.forEach(function (d) {
        var th = document.createElement('th');
        th.scope = 'col';
        th.textContent = d.short;
        th.title = d.name;
        row.appendChild(th);
      });
      return row;
    }

    /** Whether a day rested: as the history says, or, for a day it doesn't hold, by the rest days set. */
    function restedOn(day, h, info) {
      var dayOfWeek = new Date(day.key + 'T12:00:00').getDay();
      return info.rest || (!h.days[day.key] && state.settings.chainRestDays.indexOf(dayOfWeek) !== -1);
    }

    /** One day of the grid: its number, its mark, whether it rested, was frozen or is today, and its milestones. */
    function chainDayCell(day, h, todayKey, marks, log) {
      var td = document.createElement('td');
      var info = h.days[day.key] || { mark: '', rest: false, frozen: false };
      var rest = restedOn(day, h, info);
      var today = day.key === todayKey;
      var span = document.createElement('span');
      span.className = 'wo-chain-day';
      span.setAttribute('data-day', day.key);
      span.textContent = String(day.day);
      span.classList.toggle('wo-chain-outside', !day.inMonth);
      if (info.mark) span.classList.add('wo-chain-' + info.mark);
      span.classList.toggle('wo-chain-rest', rest);
      span.classList.toggle('wo-chain-frozen', info.frozen);
      span.classList.toggle('wo-chain-today', today);
      if (today) span.setAttribute('aria-current', 'date');
      var label = WritingChain.describe(day.key, log.days[day.key], { rest: rest, frozen: info.frozen });
      var milestones = Milestones.describeMarks(marks[day.key], draftTitle);
      span.classList.toggle('wo-chain-milestone', Boolean(milestones));
      span.setAttribute('aria-label', milestones ? label + ' ' + milestones : label);
      span.title = span.getAttribute('aria-label');
      td.appendChild(span);
      return td;
    }

    function renderChainCalendar() {
      var now = new Date();
      var log = app.log.shown();
      var h = WritingChain.history(log, WritingChain.options(state.settings), now);
      el('chainSummary').textContent = WritingChain.summary(h);
      el('chainMonthTitle').textContent = WritingChain.monthTitle(chainMonth.year, chainMonth.month);
      var grid = el('chainGrid');
      grid.tHead.replaceChildren(chainHeadRow());
      var body = grid.tBodies[0];
      body.replaceChildren();
      var todayKey = WritingLog.dayKey(now);
      var marks = state.settings.milestones ? Milestones.marks(log, h) : {};
      el('chainMilestoneLegend').classList.toggle('wo-hidden', !state.settings.milestones);
      WritingChain.monthGrid(chainMonth.year, chainMonth.month).forEach(function (week) {
        var row = document.createElement('tr');
        week.forEach(function (day) { row.appendChild(chainDayCell(day, h, todayKey, marks, log)); });
        body.appendChild(row);
      });
    }

    function syncRestDays() {
      document.querySelectorAll('[data-rest-day]').forEach(function (box) {
        box.checked = state.settings.chainRestDays.indexOf(restDayOf(box)) !== -1;
      });
    }

    function syncChainSettingsFields() {
      el('settingChainCalendar').checked = state.settings.chainCalendar;
      syncRestDays();
      el('settingChainFreezes').value = String(state.settings.chainFreezes);
      el('settingChainBy').value = state.settings.chainBy;
      el('settingChainWeekDays').value = String(state.settings.chainWeekDays);
    }

    /** A change to one of the chain's settings: normalised, saved, and the fields shown as kept. */
    function changeChainSetting(name, value) {
      state.settings[name] = value;
      app.setChainOptions(WritingChain.options(state.settings));
      syncChainSettingsFields();
      app.saveSettings();
    }

    function restDayOf(box) {
      return Number(box.getAttribute('data-rest-day'));
    }

    /** The rest days with the box's own day put in or taken out. */
    function restDaysWith(box) {
      var others = state.settings.chainRestDays.filter(function (day) { return day !== restDayOf(box); });
      return box.checked ? others.concat(restDayOf(box)) : others;
    }

    function bindChainCalendar() {
      el('settingChainCalendar').addEventListener('change', function (e) {
        state.settings.chainCalendar = Boolean(e.target.checked);
        app.saveSettings();
      });
      document.querySelectorAll('[data-rest-day]').forEach(function (box) {
        box.addEventListener('change', function () { changeChainSetting('chainRestDays', restDaysWith(box)); });
      });
      app.fields.whenListsCome(syncRestDays);
      el('settingChainFreezes').addEventListener('change', function (e) { changeChainSetting('chainFreezes', e.target.value); });
      el('settingChainBy').addEventListener('change', function (e) { changeChainSetting('chainBy', e.target.value); });
      el('settingChainWeekDays').addEventListener('change', function (e) { changeChainSetting('chainWeekDays', e.target.value); });
      el('chainCalendarBtn').addEventListener('click', function () { openChainCalendar(el('statsPillBtn')); });
      el('menuChainCalendar').addEventListener('click', function () { openChainCalendar(el('toolsMenuBtn')); });
      el('chainPrevBtn').addEventListener('click', function () { moveChainMonth(-1); });
      el('chainNextBtn').addEventListener('click', function () { moveChainMonth(1); });
      el('closeChainBtn').addEventListener('click', function () { app.modal.close('chainModal'); });
    }

    // Sprints (slice K3): a 15, 25, 45 or 90-minute timer with a slim bar, ending in a one-line result logged to the day.
    var sprintTimer = null;

    /** Count what has been typed but not yet saved, so it lands on the right side of a sprint's start or end. */
    function flushWordsWritten() {
      var doc = app.activeDoc();
      if (doc) app.noteDraftEdit(doc);
    }

    function startSprint(minutes) {
      flushWordsWritten();
      state.sprint = Sprints.start(minutes, Date.now());
      clearInterval(sprintTimer);
      sprintTimer = setInterval(tickSprint, 1000);
      app.modal.close('sprintModal');
      app.sprintStarted();
      renderSprintBar();
      renderEntryPoints();
    }

    function tickSprint() {
      if (!state.sprint) return;
      if (Sprints.over(state.sprint, Date.now())) endSprint();
      else renderSprint();
    }

    /** The sprint over or stopped: its result logged to the day (from a minute on) and shown in one line. */
    function endSprint() {
      flushWordsWritten();
      var sprint = state.sprint;
      var entry = Sprints.finish(sprint, Date.now());
      state.sprint = null;
      clearInterval(sprintTimer);
      if (entry) {
        app.log.load(); // another window may have written since
        state.writingLog = WritingLog.addSprint(state.writingLog, entry);
        app.log.save();
      }
      state.sprintResult = Sprints.result(entry, sprint.minutes);
      app.showToast(state.sprintResult);
      renderSprint();
      renderEntryPoints();
      app.afterSprint();
    }

    function renderSprint() {
      renderSprintBar();
      renderSprintDialog();
    }

    /** The slim bar along the bottom of the page: the share of the sprint gone, shown only while one runs. */
    function renderSprintBar() {
      var bar = el('sprintBar');
      bar.classList.toggle('wo-hidden', !state.sprint);
      if (!state.sprint) return;
      var now = Date.now();
      var gone = Sprints.share(state.sprint, now) * 100;
      bar.setAttribute('aria-valuenow', String(Math.round(gone)));
      bar.setAttribute('aria-valuetext', Sprints.describeLeft(state.sprint, now));
      bar.title = 'Sprint: ' + Sprints.clock(Sprints.left(state.sprint, now)) + ' left';
      el('sprintBarFill').style.width = gone.toFixed(2) + '%';
    }

    /** The dialog's one line: the time left and words so far while a sprint runs, else the last result or how it works. */
    function sprintStatus() {
      var sprint = state.sprint;
      if (sprint) return Sprints.clock(Sprints.left(sprint, Date.now())) + ' left · ' + sprint.words + (sprint.words === 1 ? ' word' : ' words');
      return state.sprintResult ? 'Last: ' + state.sprintResult : 'Write for a set time; the words you add are counted.';
    }

    function renderSprintDialog() {
      var running = Boolean(state.sprint);
      el('sprintChoices').classList.toggle('wo-hidden', running);
      el('sprintStopBtn').classList.toggle('wo-hidden', !running);
      el('sprintStatus').textContent = sprintStatus();
    }

    function openSprintDialog(trigger) {
      app.modal.closePopovers();
      flushWordsWritten();
      renderSprintDialog();
      app.modal.open('sprintModal', trigger);
    }

    function bindSprints() {
      el('settingSprints').addEventListener('change', function (e) {
        state.settings.sprints = Boolean(e.target.checked);
        app.sprintsChosen(); // the switch used ends a visit's own (ADR 0072)
        app.saveSettings();
      });
      el('sprintBtn').addEventListener('click', function () { openSprintDialog(el('statsPillBtn')); });
      el('menuSprint').addEventListener('click', function () { openSprintDialog(el('toolsMenuBtn')); });
      document.querySelectorAll('[data-sprint-minutes]').forEach(function (button) {
        button.addEventListener('click', function () { startSprint(Number(button.getAttribute('data-sprint-minutes'))); });
      });
      el('sprintStopBtn').addEventListener('click', function () {
        if (state.sprint) endSprint();
        app.modal.close('sprintModal');
      });
      el('closeSprintBtn').addEventListener('click', function () { app.modal.close('sprintModal'); });
    }

    // The keep-going nudge (slice K3): after a pause in writing the page's edges slowly dim; typing brings them back.
    var nudgeTimer = null;

    function liftNudge() {
      clearTimeout(nudgeTimer);
      el('nudgeEdges').classList.remove('wo-nudge-dim');
    }

    /** Whether an input event came from writing: in the page or the source view. */
    function isWriting(target) {
      return Boolean(target) && (el('pageView').contains(target) || target.id === 'sourceTextarea');
    }

    /** Writing in the page or the source view: the page comes back, and the pause is waited for again. */
    function noteWriting(e) {
      if (!isWriting(e.target)) return;
      liftNudge();
      if (!state.settings.nudge) return;
      nudgeTimer = setTimeout(function () {
        el('nudgeEdges').classList.add('wo-nudge-dim');
      }, state.settings.nudgeAfter * 1000);
    }

    function bindNudge() {
      document.addEventListener('input', noteWriting, true);
      el('settingNudge').addEventListener('change', function (e) {
        state.settings.nudge = Boolean(e.target.checked);
        if (!state.settings.nudge) liftNudge();
        app.saveSettings();
      });
      el('settingNudgeAfter').addEventListener('change', function (e) {
        state.settings.nudgeAfter = Sprints.normalizePause(e.target.value);
        e.target.value = String(state.settings.nudgeAfter);
        app.saveSettings();
      });
    }

    // Milestones and the weekly recap (slice K4), and where you left off (slices K5, K7).
    // Milestones and the weekly recap (slice K4).

    /** A draft's title, for a milestone or the recap; '' for a draft no longer here. */
    function draftTitle(docId) {
      for (var i = 0; i < state.docs.length; i += 1) {
        if (state.docs[i].id === docId) return DraftLists.title(state.docs[i].title);
      }
      return '';
    }

    /** On the first open of a week, one recap card of last week, with the recap on and a week to show. */
    function maybeShowRecap() {
      if (!state.settings.weeklyRecap) return;
      var now = new Date();
      app.log.load(); // another window may have shown it since
      if (!Milestones.recapDue(app.log.shown(), now)) return;
      var recap = Milestones.recap(app.log.shown(), now);
      if (!recap) return;
      state.writingLog = WritingLog.recapShown(state.writingLog, now);
      app.log.save();
      el('recapWeek').textContent = Milestones.weekTitle(recap);
      el('recapLines').replaceChildren.apply(el('recapLines'), Milestones.recapLines(recap, draftTitle).map(function (line) {
        var li = document.createElement('li');
        li.textContent = line;
        return li;
      }));
      el('recapCard').classList.remove('wo-hidden');
    }

    function dismissRecap() {
      var card = el('recapCard');
      var hadFocus = card.contains(document.activeElement);
      card.classList.add('wo-hidden');
      if (hadFocus && el('pageView')) el('pageView').focus();
    }

    function bindMilestones() {
      el('settingMilestones').addEventListener('change', function (e) {
        state.settings.milestones = Boolean(e.target.checked);
        app.saveSettings();
      });
      el('settingWeeklyRecap').addEventListener('change', function (e) {
        state.settings.weeklyRecap = Boolean(e.target.checked);
        app.saveSettings();
      });
      el('recapDismissBtn').addEventListener('click', dismissRecap);
      el('recapCard').addEventListener('keydown', function (e) {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        dismissRecap();
      });
    }

    // Where you left off (slice K5): the caret goes back to the last edit, with the last line written.

    function loadPlaces() {
      return LeftOff.parse(app.damagedUi.read(app.placeKey));
    }

    /** Writes the book when it changed (`next` is not `book`). */
    function keepPlaces(book, next) {
      if (next === book) return;
      app.damagedUi.write(app.placeKey, LeftOff.serialize(next)); // a convenience: without storage, drafts open as before
    }

    /** An edit in the page: the draft's place is kept, and the last line put away. */
    function keepEditPlace(e) {
      var editable = e.target && e.target.closest ? e.target.closest('#editorContainer .wo-editable') : null;
      if (!editable) return;
      fadeLeftOffNoteOnEdit();
      if (!state.settings.leftOff) return;
      var blockEl = editable.closest('.wo-block');
      var book = loadPlaces(); // another window may have written since
      keepPlaces(book, LeftOff.remember(book, state.activeDocId, blockEl.getAttribute('data-block-id'), app.caretOffsetIn(editable)));
    }

    function forgetPlace(docId) {
      var book = loadPlaces();
      keepPlaces(book, LeftOff.forget(book, docId));
    }

    // The note showing (slice K7): the place it takes the writer back to, the draft's text when it
    // showed (an edit that changes it puts the note away) and its 8-second timer. Null when hidden.
    var leftOffShowing = null;

    /** The note goes: at once (Esc, another draft), or `fading` out (an edit, its timer). */
    function hideLeftOffNote(fading) {
      if (leftOffShowing) clearTimeout(leftOffShowing.timer);
      leftOffShowing = null;
      var note = el('leftOffNote');
      note.classList.toggle('wo-left-off-fading', fading === true);
      note.classList.add('wo-hidden');
    }

    function fadeLeftOffNote() {
      if (leftOffShowing) hideLeftOffNote(true);
    }

    /** An input in the page: the note fades once the draft's text has changed since it showed. */
    function fadeLeftOffNoteOnEdit() {
      if (leftOffShowing && LeftOff.clearsNote(leftOffShowing.text, pageText())) fadeLeftOffNote();
    }

    function showLeftOffNote(place) {
      if (!place.line) return;
      var quoted = '“' + place.line + '”';
      el('leftOffLine').textContent = quoted;
      el('leftOffBtn').setAttribute('aria-label', 'Back to where you left off: ' + quoted);
      var note = el('leftOffNote');
      note.classList.remove('wo-hidden', 'wo-left-off-fading');
      leftOffShowing = { place: place, text: pageText(), timer: setTimeout(fadeLeftOffNote, LeftOff.fadeDelay(state.settings.leftOff)) };
    }

    /** The caret at the place in the open draft, scrolled into view; false when its block has gone. */
    function caretToPlace(place) {
      var editable = el('editorContainer').querySelector('.wo-block[data-block-id="' + place.blockId + '"] .wo-editable');
      if (!editable) return false;
      app.placeCaretAt(editable, place.offset);
      if (typeof editable.scrollIntoView === 'function') editable.scrollIntoView({ block: 'center' });
      return true;
    }

    /** A tap on the note: back to where the writer left off (the caret may have moved since), and the note goes. */
    function backToLeftOff() {
      if (!leftOffShowing) return;
      caretToPlace(leftOffShowing.place);
      hideLeftOffNote();
    }

    function pageBlocks() {
      return Array.prototype.map.call(el('editorContainer').querySelectorAll('.wo-block'), function (b) {
        var editable = b.querySelector('.wo-editable');
        return { id: b.getAttribute('data-block-id'), text: editable ? editable.textContent : '' };
      });
    }

    function pageText() {
      return pageBlocks().map(function (b) {
        return b.text;
      }).join('\n');
    }

    /** With the switch on, the open draft's caret goes to its last edit, and its last line shows. True when the caret went there. */
    function openWhereLeftOff() {
      hideLeftOffNote();
      if (!state.settings.leftOff) return false;
      var place = LeftOff.placeIn(loadPlaces(), state.activeDocId, pageBlocks());
      if (!place || !caretToPlace(place)) return false;
      showLeftOffNote(place);
      return true;
    }

    function bindLeftOff() {
      document.addEventListener('input', keepEditPlace);
      // Pressing the note leaves the focus, and a touch keyboard, in the text; the click does the rest.
      el('leftOffBtn').addEventListener('mousedown', function (e) {
        e.preventDefault();
      });
      el('leftOffBtn').addEventListener('click', backToLeftOff);
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') hideLeftOffNote();
      });
      el('settingLeftOff').addEventListener('change', function (e) {
        Object.assign(state.settings, Starting.chooseLeftOff(Boolean(e.target.checked))); // used: a choice from now on (FW-02)
        forgetLeftOffWhenOff();
        app.saveSettings();
      });
    }

    /** With where you left off turned off (here or from the account), its note goes and the place kept is forgotten. */
    function forgetLeftOffWhenOff() {
      if (state.settings.leftOff) return;
      hideLeftOffNote();
      app.damagedUi.remove(app.placeKey);
    }

    /** Settings › Goals & habits: the daily goal, the bar and the confetti. */
    function bindGoalSettings() {
      el('settingDailyGoal').addEventListener('change', function (e) {
        state.settings.dailyGoal = WritingLog.normalizeGoal(e.target.value);
        e.target.value = state.settings.dailyGoal ? String(state.settings.dailyGoal) : '';
        app.saveSettings();
      });
      el('settingGoalBar').addEventListener('change', function (e) {
        state.settings.goalBar = Boolean(e.target.checked);
        app.saveSettings();
      });
      el('settingGoalConfetti').addEventListener('change', function (e) {
        state.settings.goalConfetti = Boolean(e.target.checked);
        app.saveSettings();
      });
    }

    /**
     * The calendar's and the sprint's ways in (the count popover and the Tools menu), shown only when each is on;
     * the sprint's also for a visit that came by a link to write for a session (ADR 0072), whatever the stored
     * switch says, and while one runs. The switch itself is never touched by a visit.
     */
    function renderEntryPoints() {
      showWaysIn(['chainCalendarBtn', 'menuChainCalendar'], state.settings.chainCalendar);
      var visiting = app.sprintsForVisit() && !state.settings.sprints;
      showWaysIn(['sprintBtn', 'menuSprint'], state.settings.sprints || visiting || Boolean(state.sprint));
      el('visitSprintsNote').classList.toggle('wo-hidden', !visiting); // the switch shows the writer's own: Settings says why the timer is there
    }

    return {
      renderEntryPoints: renderEntryPoints,
      startSprint: startSprint,
      /** Settings › Goals & habits: the chain's, the sprints' and the nudge's fields, as the settings hold them. */
      syncSettingsFields: function () {
        syncChainSettingsFields();
        el('settingSprints').checked = state.settings.sprints;
        el('settingNudge').checked = state.settings.nudge;
        el('settingNudgeAfter').value = String(state.settings.nudgeAfter);
        el('settingDailyGoal').value = state.settings.dailyGoal ? String(state.settings.dailyGoal) : '';
        el('settingGoalBar').checked = state.settings.goalBar;
        el('settingGoalConfetti').checked = state.settings.goalConfetti;
        el('settingMilestones').checked = state.settings.milestones;
        el('settingWeeklyRecap').checked = state.settings.weeklyRecap;
        el('settingLeftOff').checked = state.settings.leftOff;
      },
      bind: function () {
        bindGoalSettings();
        bindChainCalendar();
        bindSprints();
        bindNudge();
        bindMilestones();
        bindLeftOff();
      },
      liftNudge: liftNudge,
      renderGoalBar: renderGoalBar,
      showConfetti: showConfetti,
      maybeShowRecap: maybeShowRecap,
      openWhereLeftOff: openWhereLeftOff,
      hideLeftOffNote: hideLeftOffNote,
      forgetPlace: forgetPlace,
      forgetLeftOffWhenOff: forgetLeftOffWhenOff
    };
  }

  root.WriteOnKeepWritingUi = { install: install };
})(globalThis);
