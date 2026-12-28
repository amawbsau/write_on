/*
 * Write_On's look and its window's chrome (ADR 0037; stream #188, app-split step 6 part 20): the
 * theme, font and marker on the page, the system's light and dark, focus mode, the frame, full screen
 * and the desktop window's title bar, and the Appearance choices in Settings.
 * A UI part: app.js builds the app context and calls install(app) once, first. The parts installed
 * later that the look redraws (keepWriting, starterUi, quietUi, arrivalUi) are read from `app` when used.
 */
(function (root) {
  'use strict';

  var Audio = root.WriteOnAudio;
  var FullScreen = root.WriteOnFullScreen;
  var Settings = root.WriteOnSettings;
  var SettingsView = root.WriteOnSettingsView;
  var ViewMode = root.WriteOnViewMode;

  var FULL_SCREEN_TIP_MS = 6000; // the iPad's full-screen tip is a sentence to read (U13)
  var EASING = 'wo-look-easing'; // on <html> while a change of theme crosses over (look-ease.css)
  var VALID_THEMES = SettingsView.THEME_IDS;
  var VALID_FONTS = ['serif', 'sans', 'mono', 'alegreya', 'source-sans', 'inter-mono'];

  function install(app) {
    var pending = null; // the look waiting for the browser to have pictured the old one
    var fade = null; // the view transition running
    var launching = false; // the desktop app's first word on the system, which only puts the launch right
    var state = app.state;
    var el = app.el;
    var showToast = app.showToast;

    function syncOpenDrawersLayout() {
      var openCount = (state.overflowOpen ? 1 : 0) + (state.labOpen ? 1 : 0) + (state.outlineOpen ? 1 : 0);
      document.documentElement.setAttribute('data-open-drawers', String(openCount));
      if (el('minOverflowBtn')) {
        el('minOverflowBtn').classList.toggle('is-active', Boolean(state.overflowOpen));
      }
    }

    function systemDarkQuery() {
      return window.matchMedia('(prefers-color-scheme: dark)');
    }

    function hasMatchMedia() {
      return typeof window.matchMedia === 'function';
    }

    /** Dark as told, else as the system says; null where the page can't ask. */
    function faviconScheme(forceDark) {
      if (typeof forceDark === 'boolean') return forceDark;
      return hasMatchMedia() ? Boolean(systemDarkQuery().matches) : null;
    }

    function syncFaviconForColorScheme(forceDark) {
      var fav = el('woFavicon');
      var lightLink = el('woFaviconLight');
      var darkLink = el('woFaviconDark');
      if (!fav || !lightLink || !darkLink) return;
      var isDark = faviconScheme(forceDark);
      if (isDark === null) return;
      var targetHref = (isDark ? darkLink : lightLink).getAttribute('href');
      if (targetHref && fav.getAttribute('href') !== targetHref) fav.setAttribute('href', targetHref);
      fav.setAttribute('data-active-scheme', isDark ? 'dark' : 'light');
    }

    /** The system's dark: as the desktop app tells it, else as the page's media query says. */
    function systemPrefersDark() {
      if (typeof state.systemDark === 'boolean') return state.systemDark;
      return hasMatchMedia() && systemDarkQuery().matches;
    }

    function onSchemeChange(e) {
      syncFaviconForColorScheme(Boolean(e && e.matches));
      if (SettingsView.followsDevice(app.arrivalUi.theme() || state.settings.theme)) applySettingsToDom();
    }

    /** At boot: the favicon, then both it and a theme that follows the device go with its light or dark. */
    function followDevice() {
      syncFaviconForColorScheme();
      document.addEventListener('visibilitychange', dropFade);
      if (!hasMatchMedia()) return;
      try {
        var darkMq = systemDarkQuery();
        if (typeof darkMq.addEventListener === 'function') darkMq.addEventListener('change', onSchemeChange);
        else if (typeof darkMq.addListener === 'function') darkMq.addListener(onSchemeChange);
      } catch (_) {
        // ignore
      }
    }

    /** Whether the theme the page shows has one of its own behaviours (SettingsView.themeHas). */
    function shownThemeHas(flag) {
      return SettingsView.themeHas(shownTheme(), flag);
    }

    /** The theme the page shows, or is about to: a fading change sets it a frame late. */
    function shownTheme() {
      return pending ? pending.theme : document.documentElement.getAttribute('data-theme');
    }

    /** The stored theme, font and marker, as drawn: an unknown one falls back; a visit's comes first, unsaved. */
    function chosenLook() {
      var chosenTheme = VALID_THEMES.indexOf(state.settings.theme) !== -1 ? state.settings.theme : 'light';
      var theme = SettingsView.resolveTheme(app.arrivalUi.theme() || chosenTheme, systemPrefersDark()); // a visit's theme is never the stored one (ADR 0072)
      var font = VALID_FONTS.indexOf(state.settings.font) !== -1 ? state.settings.font : 'serif';
      var hl = drawnMarker(theme);
      var visitLook = app.arrivalUi.look(theme); // a visit's theme comes in its own face and marker, unsaved (ADR 0072)
      return { chosenTheme: chosenTheme, theme: theme, font: visitLook ? visitLook.font : font, hl: hl, drawnHl: visitLook ? visitLook.highlight : hl };
    }

    /** DR7: a marker no longer offered draws as its nearest; its stored value is left as it is. */
    function drawnMarker(theme) {
      var hl = SettingsView.markerDrawn(state.settings.highlight);
      if (hl) return hl;
      state.settings.highlight = SettingsView.pairsFor(theme).highlight;
      return state.settings.highlight;
    }

    /** Reduced motion, or a page that can't ask. */
    function prefersStill() {
      return !hasMatchMedia() || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    /** Whether this change of theme is faded: a drawn page, in view, with motion welcome and a browser that can. */
    function fades(html, theme) {
      var page = { booted: html.hasAttribute('data-booted'), still: launching || prefersStill() };
      return typeof document.startViewTransition === 'function' && document.visibilityState !== 'hidden' &&
        SettingsView.eases(shownTheme(), theme, page);
    }

    function paintLook(html, look) {
      html.setAttribute('data-theme', look.theme);
      html.setAttribute('data-scheme', SettingsView.scheme(look.theme));
      html.setAttribute('data-font', look.font);
      html.setAttribute('data-hl', look.drawnHl);
    }

    function paintPending(html) {
      if (!pending) return;
      var look = pending;
      pending = null;
      paintLook(html, look);
    }

    /**
     * The whole page crosses over as one picture (the View Transitions API, look-ease.css), so it
     * costs the same however long the draft is. The browser pictures the old look first, so the
     * new one is set a frame later.
     */
    function fadeTo(html, look) {
      pending = look;
      html.classList.add(EASING);
      var mine = document.startViewTransition(function () { paintPending(html); });
      fade = mine;
      mine.ready.catch(function () {}); // skipped: the look is set all the same
      mine.finished.then(function () {
        if (fade !== mine) return;
        fade = null;
        html.classList.remove(EASING);
      });
    }

    /** A hidden tab draws no frames: the fade is dropped and the new look set. */
    function dropFade() {
      if (document.visibilityState !== 'hidden' || !fade) return;
      paintPending(document.documentElement);
      document.documentElement.classList.remove(EASING);
      fade.skipTransition();
      fade = null;
    }

    function setLookOnRoot(html, look) {
      if (fades(html, look.theme)) fadeTo(html, look);
      else if (pending) pending = look; // still to be set, when the old look has been pictured
      else paintLook(html, look);
      checkChoice('settingTheme', look.chosenTheme);
      checkChoice('settingHighlight', look.hl);
    }

    function setSizesOnRoot(html) {
      html.style.setProperty('--wo-editor-size', (Number(state.settings.fontSize) || 19) + 'px');
      // The bar's words follow the page's, a step at a time (ED-13).
      html.style.setProperty('--wo-chrome-step', SettingsView.chromeStep(state.settings.fontSize) + 'px');
      html.style.setProperty('--wo-ghost-opacity', String(Math.max(0.35, Math.min(0.8, (Number(state.settings.ghostOpacity) || Settings.DEFAULT_GHOST_OPACITY) / 100))));
      html.setAttribute('data-high-contrast', state.settings.highContrast ? 'on' : 'off');
    }

    function setSpellcheckOn(node, on) {
      node.setAttribute('spellcheck', on ? 'true' : 'false');
      node.spellcheck = on;
    }

    /** The page's fields, and the desktop app's checker when its answer changes. */
    function applySpelling(on) {
      if (el('pageView')) el('pageView').setAttribute('spellcheck', on ? 'true' : 'false');
      if (el('docTitleInput')) setSpellcheckOn(el('docTitleInput'), on);
      if (el('editorContainer')) {
        Array.prototype.forEach.call(el('editorContainer').querySelectorAll('.wo-editable'), function (node) { setSpellcheckOn(node, on); });
      }
      if (state._lastElectronSpellcheck !== on && desktopHas('setSpellcheck')) {
        state._lastElectronSpellcheck = on;
        window.electronAPI.setSpellcheck(on);
      }
    }

    function desktopHas(name) {
      return Boolean(window.electronAPI && typeof window.electronAPI[name] === 'function');
    }

    function applyChrome(chrome, theme) {
      var minimal = chrome === 'minimal';
      var hasElectronWin = desktopHas('windowAction');
      if (el('minimalHud')) el('minimalHud').classList.toggle('wo-hidden', !minimal);
      app.keepFocusTimeTicking(minimal);
      if (el('framelessSettingRow')) el('framelessSettingRow').classList.toggle('wo-hidden', !hasElectronWin);
      placeWindowControls(hasElectronWin && Boolean(state.settings.frameless), minimal);
      syncTitleBarColors(theme);
    }

    function setActive(id, on) {
      if (el(id)) el(id).classList.toggle('is-active', on);
    }

    /** Which provider the Lab's trim would use. */
    function syncTrimTag() {
      var trimTag = el('labTrimSourceTag');
      if (!trimTag) return;
      var provider = state.settings.provider;
      var usingAi = provider && provider !== 'none' && (app.aiKeyParam() || provider === 'ollama');
      trimTag.textContent = usingAi ? provider.toUpperCase() : 'Offline';
    }

    function applySettingsToDom() {
      var html = document.documentElement;
      var look = chosenLook();
      var chrome = state.settings.chrome === 'minimal' ? 'minimal' : 'full';
      var mode = app.currentViewMode();
      // Spelling is checked in every view the text is typed in (F6); only Skim, which is read, has none.
      var spellEnabled = state.settings.spellcheck !== false && ViewMode.shows(mode, 'spelling');

      setLookOnRoot(html, look);
      html.setAttribute('data-chrome', chrome);
      app.quietUi.apply();
      app.applyFocusHelp();
      html.setAttribute('data-spellcheck', spellEnabled ? 'on' : 'off');
      app.syncPointerMode();
      app.renderViewMode(mode);
      html.setAttribute('data-spine', state.spineView ? 'on' : 'off');
      html.setAttribute('data-todays-ink', state.todaysInk ? 'on' : 'off');
      setSizesOnRoot(html);
      app.keepWriting.renderGoalBar();
      app.keepWriting.renderEntryPoints();
      app.starterUi.renderEntryPoints();
      syncOpenDrawersLayout();
      applySpelling(spellEnabled);
      if (el('themeColorMeta')) el('themeColorMeta').setAttribute('content', SettingsView.browserColour(look.theme));
      applyChrome(chrome, look.theme);
      if (Audio) Audio.setEnabled(Boolean(state.settings.audio));
      setActive('chromeToggleBtn', chrome === 'minimal');
      setActive('spineViewBtn', Boolean(state.spineView));
      setActive('earPassBtn', Boolean(state.earState.active));
      syncTrimTag();
    }

    /** Check the radio in a Settings choice group whose value is the setting's. */
    function checkChoice(groupId, value) {
      var radios = el(groupId).querySelectorAll('input[type="radio"]');
      for (var i = 0; i < radios.length; i += 1) radios[i].checked = radios[i].value === value;
    }

    /**
     * Without the window's frame, its minimise, maximise and close controls sit at the end of the
     * toolbar, or of focus mode's top line, and the toolbar is where the window is dragged from.
     */
    function placeWindowControls(frameless, minimal) {
      var controls = el('minWinControls');
      if (!controls) return;
      document.documentElement.classList.toggle('wo-frameless', frameless);
      controls.classList.toggle('wo-hidden', !frameless);
      var host = minimal ? document.querySelector('.wo-min-top-right') : document.querySelector('.wo-topbar-right');
      if (host && controls.parentNode !== host) host.appendChild(controls);
    }

    /**
     * The desktop window's look on Windows (slice 13): the system font for the chrome, the toolbar as
     * the title bar under Windows' caption buttons, translucent over Mica, and the system accent.
     */
    function applyWindowLook(ws) {
      var look = (ws && ws.look) || {};
      var html = document.documentElement;
      html.classList.toggle('wo-look-windows', Boolean(look.windows));
      html.classList.toggle('wo-titlebar-overlay', Boolean(look.titleBarOverlay));
      html.classList.toggle('wo-mica', Boolean(look.mica));
      if (ws && ws.accent) html.style.setProperty('--wo-system-accent', ws.accent);
      syncTitleBarColors(state.settings.theme);
    }

    /** The desktop app's word on the system's light or dark, which "System" follows. */
    function followSystemScheme(dark) {
      launching = typeof state.systemDark !== 'boolean';
      if (typeof dark === 'boolean') state.systemDark = dark;
      applySettingsToDom();
      launching = false;
    }

    /** Windows' caption buttons are drawn in the theme's ink, over a clear title bar. */
    function syncTitleBarColors(themeId) {
      if (!document.documentElement.classList.contains('wo-titlebar-overlay')) return;
      var theme = SettingsView.THEMES.filter(function (t) { return t.id === themeId; })[0] || SettingsView.THEMES[0];
      if (state._lastTitleBarInk === theme.ink) return;
      state._lastTitleBarInk = theme.ink;
      window.electronAPI.windowAction('setTitleBarColors', { color: '#00000000', symbolColor: theme.ink });
    }

    /** What the iPad full-screen tip goes by (src/full-screen.js): the browser, and which build this is. */
    function fullScreenEnv() {
      var standalone = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
      return { navigator: window.navigator, standaloneDisplay: standalone, scriptable: Boolean(window.scriptableAPI), electron: Boolean(window.electronAPI) };
    }

    /**
     * Full screen, as a browser's F11: the desktop window's own, or the Fullscreen API. On an iPad
     * entering it also says how to get full screen that stays while typing (U13).
     */
    function toggleFullScreen() {
      var tip = FullScreen.tip(fullScreenEnv(), !document.fullscreenElement);
      if (tip) showToast(tip, null, FULL_SCREEN_TIP_MS);
      if (desktopHas('windowAction')) {
        window.electronAPI.windowAction('toggleFullScreen');
      } else if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(function () {});
      }
    }

    function toggleMinimalChrome(force) {
      var nextMinimal = typeof force === 'boolean' ? force : state.settings.chrome !== 'minimal';
      state.settings.chrome = nextMinimal ? 'minimal' : 'full';
      if (!nextMinimal) app.restoreFloatingMenusToTopbar();
      if (el('settingMinimalChrome')) el('settingMinimalChrome').checked = nextMinimal;
      app.saveSettings();
      app.refreshStatsAndLabIndicators();
      // Focus mode opens with no notice over the text (FW-07): "Leave focus ×" is in its corner until the first key.
      if (!nextMinimal) showToast('Toolbar back');
      app.quietUi.wake();
      app.holdWritingLine();
      return state.settings.chrome;
    }

    async function toggleFramelessWindow(force) {
      var nextFrameless = typeof force === 'boolean' ? force : !state.settings.frameless;
      state.settings.frameless = nextFrameless;
      if (el('settingFramelessWindow')) el('settingFramelessWindow').checked = nextFrameless;
      app.saveSettings();
      if (desktopHas('windowAction')) {
        applySettingsToDom();
        // The window is rebuilt with or without its frame, so this window may close before it answers.
        await window.electronAPI.windowAction('setFramelessWindow', { frameless: nextFrameless });
      }
      return state.settings.frameless;
    }

    /** One radio in a Settings choice group, with what it shows (a swatch, an example) and its name. */
    function choiceRadio(group, id, picture, name) {
      var label = document.createElement('label');
      label.className = 'wo-choice';
      var radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = group;
      radio.value = id;
      radio.id = group + '-' + id;
      var caption = document.createElement('span');
      caption.className = 'wo-choice-name';
      caption.textContent = name;
      label.appendChild(radio);
      label.appendChild(picture);
      label.appendChild(caption);
      return label;
    }

    /** A theme's swatch: its paper, with its ink and accent on it. */
    function themeSwatch(theme) {
      var swatch = document.createElement('span');
      swatch.className = 'wo-swatch';
      swatch.setAttribute('aria-hidden', 'true');
      swatch.style.backgroundColor = theme.paper;
      swatch.style.borderColor = theme.ink;
      var ink = document.createElement('i');
      ink.className = 'wo-swatch-ink';
      ink.style.backgroundColor = theme.ink;
      var accent = document.createElement('i');
      accent.className = 'wo-swatch-accent';
      accent.style.backgroundColor = theme.accent;
      swatch.appendChild(ink);
      swatch.appendChild(accent);
      return swatch;
    }

    /** "the older version", with "older" marked as the page marks an alternative in this style. */
    function markerSample(marker) {
      var sample = document.createElement('span');
      sample.className = 'wo-marker-sample';
      sample.setAttribute('data-hl', marker.id);
      sample.setAttribute('aria-hidden', 'true');
      var alt = document.createElement('span');
      alt.className = 'wo-alt wo-alt-nowrap';
      alt.setAttribute('data-seed', '2');
      alt.innerHTML = '<span class="wo-alt-label">older</span><sup class="wo-alt-badge" data-count="1/2"></sup>' +
        '<span class="wo-alt-dots">\u2060<i class="wo-alt-dot is-active"></i><i class="wo-alt-dot"></i></span>';
      sample.appendChild(document.createTextNode('the '));
      sample.appendChild(alt);
      sample.appendChild(document.createTextNode(' version'));
      return sample;
    }

    /** Fill Appearance's theme and marker groups from the catalogue (src/settings-view.js). */
    function buildAppearanceChoices() {
      var desktop = Boolean(window.electronAPI && typeof window.electronAPI.windowAction === 'function');
      (desktop ? [SettingsView.SYSTEM_THEME] : []).concat(SettingsView.THEMES).forEach(function (theme) {
        el('settingTheme').appendChild(choiceRadio('settingTheme', theme.id, themeSwatch(theme), theme.name));
      });
      SettingsView.MARKERS.forEach(function (marker) {
        el('settingHighlight').appendChild(choiceRadio('settingHighlight', marker.id, markerSample(marker), marker.name));
      });
    }

    /*
     * The phone layout (640 px and below): Drafts and More leave the toolbar for the bottom bar,
     * each just before its slot there, and go back to where they were when the window widens.
     * The same elements move, so their ids, listeners and shortcuts stay as they are.
     */
    var phoneBarHomes = {};

    function placeInPhoneBar(id, onPhone) {
      var node = el(id);
      var slot = document.querySelector('[data-phone-slot="' + id + '"]');
      if (!phoneBarHomes[id]) {
        phoneBarHomes[id] = document.createComment(id + ' (toolbar)');
        node.parentNode.insertBefore(phoneBarHomes[id], node);
      }
      var mark = onPhone ? slot : phoneBarHomes[id];
      mark.parentNode.insertBefore(node, mark);
    }

    /** The bars put in their places now, and again whenever the window crosses `query`. */
    function bindPhoneBar(query) {
      function syncPhoneBar() {
        var onPhone = hasMatchMedia() && window.matchMedia(query).matches;
        placeInPhoneBar('draftsMenuBtn', onPhone);
        placeInPhoneBar('mobileMoreBtn', onPhone);
      }
      syncPhoneBar();
      if (!hasMatchMedia()) return;
      var phoneMq = window.matchMedia(query);
      if (typeof phoneMq.addEventListener === 'function') phoneMq.addEventListener('change', syncPhoneBar);
    }

    return {
      applySettingsToDom: applySettingsToDom,
      applyWindowLook: applyWindowLook,
      bindPhoneBar: bindPhoneBar,
      buildAppearanceChoices: buildAppearanceChoices,
      followDevice: followDevice,
      followSystemScheme: followSystemScheme,
      shownTheme: shownTheme,
      shownThemeHas: shownThemeHas,
      syncFaviconForColorScheme: syncFaviconForColorScheme,
      syncOpenDrawersLayout: syncOpenDrawersLayout,
      toggleFramelessWindow: toggleFramelessWindow,
      toggleFullScreen: toggleFullScreen,
      toggleMinimalChrome: toggleMinimalChrome
    };
  }

  root.WriteOnLookUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
