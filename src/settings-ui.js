/*
 * Write_On's Settings (ADR 0037; stream #188, app-split step 6 part 22): its sections, the Shortcuts
 * list, what its fields show and what changing them does.
 * A UI part: app.js builds the app context and calls install(app) once. The parts installed later
 * that Settings asks (accountUi, keepWriting, starterUi, quietUi) are read from `app` when used.
 */
(function (root) {
  'use strict';

  var AiProviders = root.WriteOnAiProviders;
  var Azure = root.WriteOnAzureOpenAI;
  var Commands = root.WriteOnCommands;
  var ReviewInk = root.WriteOnReviewInk;
  var Settings = root.WriteOnSettings;
  var SettingsView = root.WriteOnSettingsView;
  var Snapshots = root.WriteOnSnapshots;

  var CHECK_FAILED = 'Check key/URL';

  function install(app) {
    var state = app.state;
    var el = app.el;

    /** A control the page may not have: set it only if it is there. */
    function put(id, property, value) {
      var node = el(id);
      if (node) node[property] = value;
    }

    function listen(id, type, fn) {
      var node = el(id);
      if (node) node.addEventListener(type, fn);
    }

    /* The sections ------------------------------------------------------------------------------- */

    /** Show one section of Settings and mark its place in the section list. */
    function showSettingsSection(tab) {
      var tabs = el('settingsSections').querySelectorAll('[role="tab"]');
      for (var i = 0; i < tabs.length; i += 1) {
        var on = tabs[i] === tab;
        tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
        tabs[i].tabIndex = on ? 0 : -1;
        el(tabs[i].getAttribute('aria-controls')).classList.toggle('wo-hidden', !on);
      }
      if (tab.id === 'settingsTab-account') app.accountUi.refreshAccountTab();
      if (tab.id === 'settingsTab-drafts') app.damagedUi.render();
      showSettingsFace('choose');
    }

    /**
     * Settings on a phone (ED-12): the list of sections when it opens, the section once one is chosen
     * (or asked for by what opened it), the list again after Back. The stylesheet shows one or the
     * other from data-face below 641 px; wider, the list sits beside the section whatever it says.
     */
    function showSettingsFace(event) {
      var chosen = el('settingsSections').querySelector('[aria-selected="true"]');
      el('settingsModal').setAttribute('data-face', SettingsView.face(event, app.phoneWidth()));
      el('settingsSectionName').textContent = chosen ? chosen.textContent : '';
      showSelectedSettingsTab();
    }

    /** Is Settings showing only its list of sections (a phone, before one is chosen)? */
    function settingsListAlone() {
      return app.phoneWidth() && el('settingsModal').getAttribute('data-face') === 'list';
    }

    /** Back from a section to the list of sections, the focus on the row it came from. */
    function backToSettingsList() {
      showSettingsFace('back');
      el('settingsSections').querySelector('[aria-selected="true"]').focus();
    }

    /** Esc in a section of Settings on a phone goes back to the list first (OQ-20 B). Whether it did. */
    function escapeSettingsSection() {
      var inSection = app.openModalId() === 'settingsModal' && app.phoneWidth() && el('settingsModal').getAttribute('data-face') === 'section';
      if (inSection) backToSettingsList();
      return Boolean(inSection);
    }

    /** On a phone the tabs are one row that scrolls sideways (DR12): the selected one is kept in view. */
    function showSelectedSettingsTab() {
      var list = el('settingsSections');
      var tab = list.querySelector('[aria-selected="true"]');
      if (!tab || list.scrollWidth <= list.clientWidth) return;
      list.scrollLeft = SettingsView.scrollToShow(list.scrollLeft, list.clientWidth, tab.getBoundingClientRect().left - list.getBoundingClientRect().left + list.scrollLeft, tab.offsetWidth);
    }

    /** Show the section of Settings that holds `control`, wherever the tabs have put it (DR6). */
    function showSettingsFor(control) {
      var panel = control.closest('[role="tabpanel"]');
      showSettingsSection(el(panel.getAttribute('aria-labelledby')));
    }

    /** Settings, open at Checks with the glossary field focused. */
    function openGlossarySetting() {
      syncSettingsModalFields();
      app.modal.open('settingsModal', document.activeElement);
      showSettingsFor(el('settingJargonGlossary'));
      el('settingJargonGlossary').focus();
    }

    function bindSections() {
      var list = el('settingsSections');
      list.addEventListener('click', function (ev) {
        var tab = ev.target.closest('[role="tab"]');
        if (!tab) return;
        showSettingsSection(tab);
        if (app.phoneWidth()) el('settingsBackBtn').focus(); // the list has gone: the way back takes the focus
      });
      el('settingsBackBtn').addEventListener('click', backToSettingsList);
      list.addEventListener('keydown', function (ev) {
        var tabs = Array.prototype.slice.call(list.querySelectorAll('[role="tab"]:not(.wo-hidden)'));
        var next = SettingsView.tabAfter(tabs.indexOf(ev.target), tabs.length, ev.key);
        if (next === -1) return;
        ev.preventDefault();
        if (!settingsListAlone()) showSettingsSection(tabs[next]); // in a phone's list the arrows only move along it
        tabs[next].focus();
      });
      el('settingsPublishBtn').addEventListener('click', function () {
        app.modal.close('settingsModal');
        el('publishModalBtn').click();
      });
      el('settingsBackupBtn').addEventListener('click', app.backupAllDrafts);
    }

    /** The Shortcuts list in Settings: every registered shortcut, each key once. */
    function renderShortcutsList() {
      var list = el('shortcutsList');
      if (!list) return;
      list.textContent = '';
      Commands.shortcuts(Commands.COMMANDS, Boolean(window.electronAPI)).forEach(function (item) {
        var row = document.createElement('li');
        row.className = 'wo-shortcut-row';
        var label = document.createElement('span');
        label.textContent = item.label;
        row.appendChild(label);
        var keys = document.createElement('span');
        keys.className = 'wo-shortcut-keys';
        item.keys.forEach(function (k) {
          var kbd = document.createElement('kbd');
          kbd.textContent = app.shortcutLabel(k);
          keys.appendChild(kbd);
        });
        row.appendChild(keys);
        list.appendChild(row);
      });
    }

    /* What the fields show ------------------------------------------------------------------------ */

    function modelsOf(provider) {
      return (state.fetchedModels && state.fetchedModels[provider]) ||
        (AiProviders.PROVIDER_MODEL_PRESETS && AiProviders.PROVIDER_MODEL_PRESETS[provider]) ||
        [];
    }

    function addOption(select, value, text) {
      var option = document.createElement('option');
      option.value = value;
      option.textContent = text;
      select.appendChild(option);
    }

    /** Which of `list` the stored model is, by its id or its alias; the first when none is stored. */
    function chosenModel(provider, list) {
      var raw = (state.settings.model || '').trim();
      var normalized = AiProviders.normalizeModelAlias ? AiProviders.normalizeModelAlias(provider, raw) : raw;
      var ids = list.map(function (m) { return m.id; });
      if (ids.indexOf(raw) !== -1) return raw;
      if (ids.indexOf(normalized) !== -1) return normalized;
      return !raw && ids.length > 0 ? ids[0] : '__custom__';
    }

    function populateModelSelect(provider) {
      var select = el('settingModelSelect');
      if (!select) return;
      select.innerHTML = '';
      var list = modelsOf(provider);
      list.forEach(function (m) { addOption(select, m.id, m.label || m.id); });
      addOption(select, '__custom__', 'Custom / Manual ID…');
      select.value = chosenModel(provider, list);
    }

    /**
     * Settings, AI with Azure OpenAI chosen (W15): its endpoint and API version, the model row named
     * Deployment, and a line saying what is still missing before a call can be made.
     */
    function renderAzureRows() {
      var azure = state.settings.provider === 'azure';
      el('aiAzureRows').classList.toggle('wo-hidden', !azure);
      el('aiModelLabel').textContent = azure ? 'Deployment' : 'Model';
      el('settingModel').placeholder = azure ? 'Your deployment’s name' : 'Or type a model’s exact id';
      el('settingAzureApiVersion').placeholder = Azure.DEFAULT_API_VERSION;
      var missing = azure ? Azure.problem(app.aiAzure(), state.settings.model) : '';
      el('aiAzureStatus').textContent = missing;
      el('aiAzureStatus').classList.toggle('wo-hidden', !missing);
    }

    function syncLookFields() {
      var s = state.settings;
      var opacity = String(s.ghostOpacity || Settings.DEFAULT_GHOST_OPACITY);
      el('settingFont').value = s.font;
      el('settingFontSize').value = String(s.fontSize || 19);
      el('settingFontSizeVal').textContent = String(s.fontSize || 19);
      el('settingAudio').checked = Boolean(s.audio);
      put('settingHighContrast', 'checked', Boolean(s.highContrast));
      put('settingGhostOpacity', 'value', opacity);
      put('settingGhostOpacityVal', 'textContent', opacity);
      put('settingSmartTypography', 'checked', s.smartTypography !== false);
      put('settingSpellcheck', 'checked', s.spellcheck !== false);
    }

    function syncWritingFields() {
      var s = state.settings;
      el('settingTypewriter').checked = s.typewriter;
      el('settingFocusDim').value = s.focusDim;
      app.quietUi.syncSettingsFields();
      el('settingSnapshotKeep').value = String(s.snapshotKeepDays);
      el('settingAiFeedbackOnly').checked = s.aiFeedbackOnly;
      el('settingAiSendShelves').checked = s.aiSendShelves;
      el('settingSkimView').checked = s.skimView;
      el('settingReviewNotes').value = s.reviewNotes;
      el('settingReviewPen').value = s.reviewPen;
    }

    /** The fields other parts draw, then the window's own two. */
    function syncPartFields() {
      app.keepWriting.syncSettingsFields();
      app.starterUi.syncSettingsFields();
      app.syncPhraseSettingsFields();
      app.earPassUi.fillVoiceSelects();
      put('settingMinimalChrome', 'checked', state.settings.chrome === 'minimal');
      put('settingFramelessWindow', 'checked', Boolean(state.settings.frameless));
    }

    function syncAiFields() {
      var s = state.settings;
      el('settingProvider').value = s.provider || 'none';
      el('settingApiKey').value = s.apiKey || '';
      el('settingModel').value = s.model || '';
      el('settingBaseUrl').value = s.baseUrl || 'http://localhost:11434';
      el('settingAzureEndpoint').value = s.azureEndpoint || '';
      el('settingAzureApiVersion').value = s.azureApiVersion || '';
      syncProviderRows(el('settingProvider').value);
    }

    function syncProviderRows(provider) {
      populateModelSelect(provider);
      el('aiModelRow').classList.toggle('wo-hidden', provider === 'none');
      el('aiBaseUrlRow').classList.toggle('wo-hidden', provider !== 'ollama');
      renderAzureRows();
      el('aiTestRow').classList.toggle('wo-hidden', provider === 'none');
      app.renderStoredAiKeys();
    }

    function syncSettingsModalFields() {
      syncLookFields();
      syncWritingFields();
      syncPartFields();
      syncAiFields();
    }

    /* What changing them does ---------------------------------------------------------------------- */

    function openFromToolbar() {
      app.modal.closePopovers(null);
      syncSettingsModalFields();
      el('testAiStatus').textContent = '';
      app.modal.open('settingsModal', document.activeElement);
    }

    function closeSettings() {
      app.modal.close('settingsModal');
    }

    function changeTheme(e) {
      var prevTheme = state.settings.theme;
      var nextTheme = e.target.value;
      // The new theme's font, size and marker, when they differ from the last theme's (THEMES' pairs).
      var pairs = SettingsView.pairsOnChange(prevTheme, nextTheme);
      state.settings.theme = nextTheme;
      if (pairs) {
        Object.assign(state.settings, pairs);
        syncSettingsModalFields();
      }
      app.saveSettings();
    }

    function changeGhostOpacity(e) {
      state.settings.ghostOpacity = Number(e.target.value) || Settings.DEFAULT_GHOST_OPACITY;
      put('settingGhostOpacityVal', 'textContent', String(state.settings.ghostOpacity));
      app.saveSettings();
    }

    function forgetCredentials() {
      Object.assign(state.settings, Settings.withoutCredentials(state.settings));
      ['settingApiKey', 'blogApiKeyInput', 'liClientSecretInput', 'liAccessTokenInput'].forEach(function (id) {
        put(id, 'value', '');
      });
      app.saveSettings();
      app.showToast('Session credentials forgotten');
    }

    /** A control whose value is kept under `name` as `read` gives it. */
    function keeps(id, type, name, read) {
      el(id).addEventListener(type, function (e) {
        state.settings[name] = read(e.target);
        app.saveSettings();
      });
    }

    /** A control the page may not have, kept as whether it is ticked. */
    function keepsTicked(id, name) {
      listen(id, 'change', function (e) {
        state.settings[name] = Boolean(e.target.checked);
        app.saveSettings();
      });
    }

    function value(node) { return node.value; }
    function trimmedValue(node) { return node.value.trim(); }
    function ticked(node) { return node.checked; }

    function bindLookControls() {
      el('settingTheme').addEventListener('change', changeTheme);
      keepsTicked('settingHighContrast', 'highContrast');
      listen('settingGhostOpacity', 'input', changeGhostOpacity);
      listen('forgetCredentialsBtn', 'click', forgetCredentials);
      keeps('settingFont', 'change', 'font', value);
      keeps('settingHighlight', 'change', 'highlight', value);
      el('settingFontSize').addEventListener('input', function (e) {
        state.settings.fontSize = Number(e.target.value) || 19;
        el('settingFontSizeVal').textContent = String(state.settings.fontSize);
        app.saveSettings();
      });
    }

    /** The first of Settings' listeners, before the parts that bind their own controls. */
    function bind() {
      el('settingsBtn').addEventListener('click', openFromToolbar);
      el('closeSettingsBtn').addEventListener('click', closeSettings);
      window.addEventListener('resize', showSelectedSettingsTab); // zoomed or turned, the chosen tab stays in sight in the strip (HO-16)
      el('saveSettingsBtn').addEventListener('click', closeSettings);
      bindLookControls();
      keeps('settingAudio', 'change', 'audio', ticked);
      keeps('settingAiFeedbackOnly', 'change', 'aiFeedbackOnly', ticked);
      keeps('settingAiSendShelves', 'change', 'aiSendShelves', ticked);
      el('settingSkimView').addEventListener('change', function (e) {
        app.setSkimView(Boolean(e.target.checked));
      });
      el('settingReviewNotes').addEventListener('change', function (e) {
        app.setReviewNotes(ReviewInk.style(e.target.value), state.settings.reviewPen);
      });
      el('settingReviewPen').addEventListener('change', function (e) {
        app.setReviewNotes(state.settings.reviewNotes, ReviewInk.pen(e.target.value));
      });
      el('settingSnapshotKeep').addEventListener('change', function (e) {
        state.settings.snapshotKeepDays = Snapshots.storedKeepDays(e.target.value);
        app.saveSettings();
        app.applySnapshotLimit();
      });
    }

    function bindWindowControls() {
      listen('formatDraftTypographyBtn', 'click', function () { app.formatDocumentTypography(); });
      listen('settingMinimalChrome', 'change', function (e) { app.toggleMinimalChrome(Boolean(e.target.checked)); });
      listen('settingFramelessWindow', 'change', function (e) { app.toggleFramelessWindow(Boolean(e.target.checked)); });
    }

    function chooseModel(e) {
      var val = e.target.value;
      if (val === '__custom__') {
        el('settingModel').focus();
        return;
      }
      state.settings.model = val;
      el('settingModel').value = val;
      app.saveSettings();
      renderAzureRows();
    }

    function bindAiFields() {
      el('settingProvider').addEventListener('change', function (e) {
        state.settings.provider = e.target.value;
        state.settings.model = '';
        syncSettingsModalFields();
        app.saveSettings();
      });
      keeps('settingApiKey', 'input', 'apiKey', trimmedValue);
      el('settingModelSelect').addEventListener('change', chooseModel);
      el('settingModel').addEventListener('input', function (e) {
        state.settings.model = e.target.value.trim();
        populateModelSelect(state.settings.provider);
        app.saveSettings();
        renderAzureRows();
      });
      keeps('settingBaseUrl', 'input', 'baseUrl', trimmedValue);
      [['settingAzureEndpoint', 'azureEndpoint'], ['settingAzureApiVersion', 'azureApiVersion']].forEach(function (pair) {
        el(pair[0]).addEventListener('input', function (e) {
          state.settings[pair[1]] = e.target.value.trim();
          app.saveSettings();
          renderAzureRows();
        });
      });
    }

    /** After Load models: the model the writer's words name, else the one kept, else the first. */
    function takeModel(models) {
      var hint = (state.settings.model || '').trim().toLowerCase();
      var match = hint && models.find(function (m) {
        return m.id.toLowerCase() === hint || m.id.toLowerCase().indexOf(hint) !== -1;
      });
      if (match) state.settings.model = match.id;
      else if (!state.settings.model) state.settings.model = models[0].id;
    }

    function connection() {
      return { provider: state.settings.provider, apiKey: app.aiKeyParam(), baseUrl: state.settings.baseUrl, azure: app.aiAzure() };
    }

    function failed(err) {
      return 'Failed: ' + (err.message || CHECK_FAILED);
    }

    async function showModels(provider, status) {
      var models = await AiProviders.fetchProviderModels(connection(), app.aiTransport());
      if (!models || models.length === 0) {
        status.textContent = 'No models returned for this account.';
        return;
      }
      state.fetchedModels[provider] = models;
      takeModel(models);
      el('settingModel').value = state.settings.model;
      populateModelSelect(provider);
      app.saveSettings();
      status.textContent = 'Loaded ' + models.length + ' model' + (models.length === 1 ? '' : 's') + ' from account.';
    }

    async function loadModels() {
      var status = el('testAiStatus');
      var provider = state.settings.provider;
      if (!provider || provider === 'none') return;
      status.textContent = 'Loading models…';
      el('loadModelsBtn').disabled = true;
      try {
        await showModels(provider, status);
      } catch (err) {
        status.textContent = failed(err);
      } finally {
        el('loadModelsBtn').disabled = false;
      }
    }

    /** The provider may answer with another model than the one asked: that one is kept. */
    function keepAnsweredModel(model) {
      if (!model || model === state.settings.model) return;
      state.settings.model = model;
      el('settingModel').value = model;
      populateModelSelect(state.settings.provider);
      app.saveSettings();
    }

    async function testConnection() {
      var status = el('testAiStatus');
      status.textContent = 'Testing…';
      try {
        var r = await AiProviders.requestAiAlternatives(Object.assign(connection(), {
          model: state.settings.model,
          targetText: 'clear',
          surroundingText: 'Write a clear sentence.',
          level: 'word'
        }), app.aiTransport());
        keepAnsweredModel(r.model);
        status.textContent = 'Connected via ' + (r.model || 'default') + ' (' + r.alternatives.join(', ') + ')';
      } catch (err) {
        status.textContent = failed(err);
      }
    }

    /** The rest of Settings' listeners, after the parts that bind their own controls. */
    function bindRest() {
      keepsTicked('settingSmartTypography', 'smartTypography');
      keepsTicked('settingSpellcheck', 'spellcheck');
      bindWindowControls();
      bindAiFields();
      el('loadModelsBtn').addEventListener('click', loadModels);
      el('testAiBtn').addEventListener('click', testConnection);
    }

    return {
      bind: bind,
      bindRest: bindRest,
      bindSections: bindSections,
      escapeSettingsSection: escapeSettingsSection,
      openGlossarySetting: openGlossarySetting,
      renderShortcutsList: renderShortcutsList,
      showSettingsFace: showSettingsFace,
      showSettingsSection: showSettingsSection,
      syncSettingsModalFields: syncSettingsModalFields
    };
  }

  root.WriteOnSettingsUi = { install: install };
})(globalThis);
