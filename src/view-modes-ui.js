/*
 * Write_On's view modes (ADR 0037; stream #188, app-split step 6 part 20): the mode on the page, its
 * switches and dots, the Lab that opens on Review, and the two views beside them, Outline & reorder
 * and Today's Ink. The rules are src/view-mode.js.
 * A UI part: app.js builds the app context and calls install(app) once, first. The parts installed
 * later that a view redraws (arrivalUi, pageKeysUi, finishUi, the Lab's) are read from `app` when used.
 */
(function (root) {
  'use strict';

  var ViewMode = root.WriteOnViewMode;

  /** The view modes' switches: the top bar's, and the More sheet's row (slice 15f). */
  var VIEW_MODE_RADIOS = '#viewModeSwitch [data-mode], #mobileViewModeSwitch [data-mode]';

  function install(app) {
    var state = app.state;
    var el = app.el;
    var showToast = app.showToast;

    /** The view mode in use (slice 16): the one the writer chose, else Write in every theme (FW-04). */
    function currentViewMode() {
      if (app.finishUi.reading()) return 'write'; // a finished draft's page is for reading (FW-15, ADR 0065)
      return ViewMode.resolve(app.arrivalUi.view() || state.settings.viewMode, state.settings.skimView, app.firstView());
    }

    /** One mode class on the page's root; both switches, the three dots and the count line follow. */
    function renderViewMode(mode) {
      app.placeSkimButtons(state.settings.skimView, mode);
      var html = document.documentElement;
      ViewMode.ROOT_CLASSES.forEach(function (c) { html.classList.remove(c); });
      html.classList.add(ViewMode.rootClass(mode));
      Array.prototype.forEach.call(document.querySelectorAll(VIEW_MODE_RADIOS), function (btn) {
        btn.setAttribute('aria-checked', btn.getAttribute('data-mode') === mode ? 'true' : 'false');
      });
      app.pageKeysUi.syncRadios();
      if (mode === ViewMode.SKIM) app.renderSkimView();
      app.renderHandInk();
      var title = ViewMode.switchTitle(mode, state.settings.skimView);
      var dots = el('minMarksBtn');
      renderModeDots(dots, state.settings.skimView);
      dots.setAttribute('data-mode', mode);
      dots.setAttribute('aria-label', title);
      dots.title = title + ' (' + app.shortcutLabel('Mod+.') + ')';
      el('minCountText').setAttribute('data-view-title', title);
      app.syncFocusCountTitle();
    }

    /**
     * Focus mode's dots, one per mode offered (U15): Skim's fourth joins at the same spacing while
     * Settings turns Skim view on, and the box and the line under the dots widen with it.
     */
    function renderModeDots(btn, skimOn) {
      var layout = ViewMode.dots(skimOn);
      var svg = btn.querySelector('svg');
      var first = svg.querySelector('.wo-mid-dot');
      var line = svg.querySelector('.wo-mid-on');
      Array.prototype.forEach.call(svg.querySelectorAll('.wo-mid-dot'), function (c) { if (c !== first) svg.removeChild(c); });
      layout.dots.forEach(function (d, i) {
        var dot = i === 0 ? first : svg.insertBefore(first.cloneNode(false), line);
        dot.setAttribute('data-dot', d.mode);
        dot.setAttribute('cx', String(d.cx));
      });
      svg.setAttribute('viewBox', '0 0 ' + layout.width + ' 17');
      line.setAttribute('width', String(layout.width));
      btn.setAttribute('data-dots', String(layout.dots.length));
    }

    /**
     * Switch the view mode for the whole app and store it. Write and Edits close the Lab, its menu
     * included; entering Review recomputes the findings. Hiding never removes anything.
     */
    function setViewMode(mode, quiet) {
      app.settleTyping();
      var next = ViewMode.normalize(mode, state.settings.skimView);
      if (!next) return currentViewMode();
      var prev = currentViewMode();
      if (next === ViewMode.SKIM && prev !== ViewMode.SKIM) state.skimFrom = prev;
      app.arrivalUi.viewChosen(); // a visit's Write gives way to a view that is chosen (ADR 0072)
      state.settings.viewMode = next;
      if (!ViewMode.shows(next, 'lab')) {
        app.openLabGuideOverlay(false);
        if (state.labOpen) app.toggleLabDrawer(false);
      }
      app.saveSettings();
      if (ViewMode.recomputes(prev, next)) {
        state.styleReport = null;
        app.renderPageBlocks();
        app.refreshStatsAndLabIndicators();
      }
      if (prev !== next && !quiet) showToast('View: ' + ViewMode.label(next));
      renderViewMode(next);
      if (prev !== currentViewMode()) openLabOnReview(false);
      return next;
    }

    /**
     * Review has been entered: the Lab opens beside the page (FW-09; OQ-03 B), by ViewMode.opensLab.
     * `launch` is the app opening into a stored Review.
     */
    function openLabOnReview(launch) {
      var where = { focus: state.settings.chrome === 'minimal', launch: launch, phone: app.phoneWidth() };
      if (!state.labOpen && ViewMode.opensLab(currentViewMode(), where)) app.toggleLabDrawer(true);
    }

    /**
     * A view chosen by the writer (the switch, its commands, the foot of the draft): Review is one
     * move (FW-09), so choosing it opens the Lab beside the page, as Write and Edits close it, and
     * choosing it again opens a Lab that was closed. Not in focus mode, which shows the page alone:
     * there the Lab is opened from the dock.
     */
    function chooseViewMode(mode) {
      var next = setViewMode(mode);
      openLabOnReview(false);
      return next;
    }

    /** The Lab's findings show only in Review: opening it elsewhere moves there first. */
    function viewModeForLab() {
      var mode = currentViewMode();
      if (ViewMode.forLab(mode) !== mode) setViewMode(ViewMode.forLab(mode));
    }

    function toggleSpineView(force) {
      state.spineView = typeof force === 'boolean' ? force : !state.spineView;
      app.modal.closePopovers();
      app.applySettingsToDom();
      if (el('craftSpineToggle')) el('craftSpineToggle').checked = state.spineView;
      app.renderPageBlocks();
      showToast(state.spineView ? 'Outline & reorder on — opening sentences & reorder controls' : 'Outline & reorder off');
      return state.spineView;
    }

    function toggleTodaysInk(force) {
      state.todaysInk = typeof force === 'boolean' ? force : !state.todaysInk;
      app.applySettingsToDom();
      if (el('craftTodaysInkToggle')) el('craftTodaysInkToggle').checked = state.todaysInk;
      app.renderPageBlocks();
      showToast(state.todaysInk ? "Today's Ink highlights ON" : "Today's Ink highlights OFF");
      return state.todaysInk;
    }

    return {
      VIEW_MODE_RADIOS: VIEW_MODE_RADIOS,
      chooseViewMode: chooseViewMode,
      currentViewMode: currentViewMode,
      openLabOnReview: openLabOnReview,
      renderViewMode: renderViewMode,
      setViewMode: setViewMode,
      toggleSpineView: toggleSpineView,
      toggleTodaysInk: toggleTodaysInk,
      viewModeForLab: viewModeForLab
    };
  }

  root.WriteOnViewModesUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
