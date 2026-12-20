/*
 * Write_On's Keep-writing place (slices K2 and K3): the chain calendar, sprints and the
 * keep-going nudge. A UI part (docs/adr/0037-a-ui-part-per-place.md): app.js builds the app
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
      var milestones = Milestones.describeMarks(marks[day.key], app.draftTitle);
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

    function syncChainSettingsFields() {
      el('settingChainCalendar').checked = state.settings.chainCalendar;
      document.querySelectorAll('[data-rest-day]').forEach(function (box) {
        box.checked = state.settings.chainRestDays.indexOf(Number(box.getAttribute('data-rest-day'))) !== -1;
      });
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

    function restDaysChecked() {
      return Array.prototype.filter.call(document.querySelectorAll('[data-rest-day]'), function (box) {
        return box.checked;
      }).map(function (box) { return Number(box.getAttribute('data-rest-day')); });
    }

    function bindChainCalendar() {
      el('settingChainCalendar').addEventListener('change', function (e) {
        state.settings.chainCalendar = Boolean(e.target.checked);
        app.saveSettings();
      });
      document.querySelectorAll('[data-rest-day]').forEach(function (box) {
        box.addEventListener('change', function () { changeChainSetting('chainRestDays', restDaysChecked()); });
      });
      el('settingChainFreezes').addEventListener('change', function (e) { changeChainSetting('chainFreezes', e.target.value); });
      el('settingChainBy').addEventListener('change', function (e) { changeChainSetting('chainBy', e.target.value); });
      el('settingChainWeekDays').addEventListener('change', function (e) { changeChainSetting('chainWeekDays', e.target.value); });
      el('chainCalendarBtn').addEventListener('click', function () { openChainCalendar(el('statsPillBtn')); });
      el('menuChainCalendar').addEventListener('click', function () { openChainCalendar(el('toolsMenuBtn')); });
      el('chainPrevBtn').addEventListener('click', function () { moveChainMonth(-1); });
      el('chainNextBtn').addEventListener('click', function () { moveChainMonth(1); });
      el('closeChainBtn').addEventListener('click', function () { app.modal.close('chainModal'); });
    }

    // Sprints (slice K3): a 15, 25 or 45-minute timer with a slim bar, ending in a one-line result logged to the day.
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
      renderSprintBar();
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

    return {
      /** The calendar's and the sprint's ways in (the count popover and the Tools menu), shown only when each is on. */
      renderEntryPoints: function () {
        showWaysIn(['chainCalendarBtn', 'menuChainCalendar'], state.settings.chainCalendar);
        showWaysIn(['sprintBtn', 'menuSprint'], state.settings.sprints);
      },
      /** Settings › Goals & habits: the chain's, the sprints' and the nudge's fields, as the settings hold them. */
      syncSettingsFields: function () {
        syncChainSettingsFields();
        el('settingSprints').checked = state.settings.sprints;
        el('settingNudge').checked = state.settings.nudge;
        el('settingNudgeAfter').value = String(state.settings.nudgeAfter);
      },
      bind: function () {
        bindChainCalendar();
        bindSprints();
        bindNudge();
      },
      liftNudge: liftNudge
    };
  }

  root.WriteOnKeepWritingUi = { install: install };
})(globalThis);
