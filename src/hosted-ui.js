/*
 * Write_On's hosted-app server places (docs/adr/0006; slice 7e of the app split, stream #188): the server's
 * versions of the open draft (W5), AI keys kept on the server and the relay (W6), the AI choice and Goals &
 * habits that follow the account (W11, W12a) and the writing log added up across devices (W12b). A UI part
 * (docs/adr/0037-a-ui-part-per-place.md): app.js builds the app context and calls install(app) once; the
 * rules live in src/history.js, src/ai-keys.js, src/ai-choice.js, src/goals-sync.js and src/log-sync.js.
 * Opened as a file, or as the iPad's or the desktop app's build, none of this shows and nothing is fetched.
 */
(function (root) {
  'use strict';

  var Sync = root.WriteOnSync;
  var LogSync = root.WriteOnLogSync;
  var WritingLog = root.WriteOnWritingLog;

  /** The part, wired to the app context. Returns what app.js still calls (see the end of install). */
  function install(app) {
    var state = app.state;
    var el = app.el;
    var showToast = app.showToast;
    var saveSettings = app.saveSettings;
    var saveToStorage = app.saveToStorage;
    var activeDoc = app.activeDoc;
    var renderPageBlocks = app.renderPageBlocks;
    var writeClipboard = app.writeClipboard;
    var syncSettingsModalFields = app.syncSettingsModalFields;
    var applySettingsToDom = app.applySettingsToDom;
    var normalizeGoalSettings = app.normalizeGoalSettings;
    var closeTimelapse = app.closeTimelapse;
    var recordHistorySnapshot = app.recordHistorySnapshot;
    var openAccessibleModal = app.modal.open;
    var closeAccessibleModal = app.modal.close;
    var loadWritingLog = app.log.load;
    var keepWriting = app.keepWriting;
    var accountUi = app.accountUi;
    var account = accountUi.account;

    /* --------------------------------------------------------------------------
     * The hosted app: the server's versions of the open draft (docs/adr/0006, W5; logic in
     * src/history.js). Signed in, Time-Lapse offers them beside this device's own snapshots, which
     * stay as they are: read one, compare it with now, copy it, restore it as a new version on top
     * (through the sync, so another device's save in between is kept too), delete one or all but the
     * current one, and set how long versions are kept. Signed out or opened as a file, nothing shows.
     * ------------------------------------------------------------------------*/

    var History = root.WriteOnHistory;
    var serverHistory = { localId: null, draftId: null, versions: [], version: null, view: 'text', confirmed: null };

    function renderServerHistoryButton() {
      el('timelapseServerBtn').classList.toggle('wo-hidden', !(account.hosted && account.user));
    }

    function setHistoryStatus(message) {
      el('historyStatus').textContent = message || '';
    }

    /** Each change to the server's history leaves its promise here, for the journeys to wait on. */
    function historyWork(promise) {
      state.serverHistoryReady = promise;
      return promise;
    }

    function onHistoryLine(result) {
      setHistoryStatus(result.message);
    }

    function showHistoryVersion(shown) {
      el('historyVersion').classList.toggle('wo-hidden', !shown);
      if (!shown) serverHistory.version = null;
    }

    function renderServerVersions() {
      var list = el('historyList');
      list.innerHTML = '';
      var chosen = serverHistory.version && serverHistory.version.id;
      History.rows(serverHistory.versions, new Date()).forEach(function (row) {
        var li = document.createElement('li');
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wo-btn wo-btn-plain wo-btn-xs';
        btn.textContent = row.label;
        btn.setAttribute('data-version', row.id);
        if (row.id === chosen) btn.setAttribute('aria-current', 'true');
        li.appendChild(btn);
        list.appendChild(li);
      });
    }

    /** The list again, from the server; the open draft is synced first, so its newest edit is there. */
    function loadServerVersions() {
      var doc = activeDoc();
      var entry = account.user && doc ? Sync.book(accountUi.syncBooks(), account.user.id).map[doc.id] : null;
      serverHistory.localId = doc ? doc.id : null;
      serverHistory.draftId = entry ? entry.id : null;
      serverHistory.versions = [];
      renderServerVersions();
      if (!entry) {
        setHistoryStatus('This draft isn’t on the server yet: write in it and it’s sent at the next sync.');
        return Promise.resolve(false);
      }
      return History.versions(account.api, entry.id).then(function (r) {
        if (!r.ok) return accountUi.serverFailed(r, onHistoryLine);
        serverHistory.versions = r.versions;
        renderServerVersions();
        return true;
      });
    }

    function loadRetention() {
      return History.retention(account.api).then(function (r) {
        if (!r.ok) return accountUi.serverFailed(r, onHistoryLine);
        el('historyRetentionDays').value = r.retentionDays === null ? '' : String(r.retentionDays);
        el('historyRetentionText').textContent = History.retentionText(r.retentionDays);
        return true;
      });
    }

    function openServerHistory() {
      if (state.sourceMode) app.toggleSourceMode(); // what was typed there is synced, and not put over a version restored
      closeTimelapse();
      var doc = activeDoc();
      el('historyDraftTitle').textContent = doc ? doc.title : '';
      setHistoryStatus('');
      hideHistoryConfirm();
      showHistoryVersion(false);
      // Time-Lapse's button is in the closed stats popover, so focus comes back to what opens it.
      var back = ['statsPillBtn', 'mobileMoreBtn'].map(el).filter(function (b) { return b && b.offsetParent; })[0];
      openAccessibleModal('historyModal', back || el('statsPillBtn'));
      return historyWork(accountUi.syncNow().then(loadServerVersions).then(function (ok) {
        return ok && loadRetention();
      }));
    }

    function currentServerText() {
      var doc = activeDoc();
      return doc ? accountUi.syncBody(doc).text : '';
    }

    function renderHistoryCompare(text) {
      var box = el('historyCompare');
      box.innerHTML = '';
      var tags = { same: 'span', del: 'del', add: 'ins' };
      History.diff(text, currentServerText()).forEach(function (line) {
        var node = document.createElement(tags[line.type]);
        node.textContent = line.text;
        box.appendChild(node);
      });
    }

    function showHistoryView(view) {
      serverHistory.view = view;
      el('historyPreview').classList.toggle('wo-hidden', view !== 'text');
      el('historyCompare').classList.toggle('wo-hidden', view !== 'compare');
      el('historyTextBtn').setAttribute('aria-pressed', String(view === 'text'));
      el('historyCompareBtn').setAttribute('aria-pressed', String(view === 'compare'));
      if (view === 'compare' && serverHistory.version) renderHistoryCompare(serverHistory.version.text);
    }

    function chooseServerVersion(versionId) {
      hideHistoryConfirm();
      return historyWork(History.version(account.api, serverHistory.draftId, versionId).then(function (r) {
        if (!r.ok) return accountUi.serverFailed(r, onHistoryLine);
        serverHistory.version = r.version;
        var row = History.rows(serverHistory.versions, new Date()).filter(function (x) { return x.id === versionId; })[0];
        var current = Boolean(row && row.current);
        el('historyVersionHeading').textContent = row ? row.label : '';
        el('historyPreview').textContent = r.version.text;
        el('historyRestoreBtn').disabled = current;
        el('historyDeleteBtn').disabled = current;
        showHistoryVersion(true);
        showHistoryView(serverHistory.view);
        renderServerVersions();
        return true;
      }));
    }

    /** The chosen version becomes the draft here, then the sync saves it as a new version on top. */
    function restoreServerVersion() {
      var v = serverHistory.version;
      var doc = activeDoc();
      if (!v || !doc || doc.id !== serverHistory.localId || app.finishUi.refuses()) return Promise.resolve(false); // a finished draft is read-only (OQ-09)
      app.pushUndoSnapshot();
      recordHistorySnapshot('Before restoring a server version');
      accountUi.draftFromServer({ title: v.title, text: v.text, meta: v.meta, updatedAt: Date.now() }, doc);
      renderPageBlocks();
      saveToStorage();
      return historyWork(accountUi.syncNow().then(loadServerVersions).then(function (ok) {
        showHistoryVersion(false);
        if (ok) setHistoryStatus('Restored as a new version. Every version before it is still here.');
        showToast('Restored a version from the server');
        return ok;
      }));
    }

    function copyServerVersion() {
      if (!serverHistory.version) return Promise.resolve(false);
      return writeClipboard(serverHistory.version.text).then(function () { showToast('Version text copied'); });
    }

    function askHistory(question, yes, action) {
      serverHistory.confirmed = action;
      el('historyConfirmText').textContent = question;
      el('historyConfirmYesBtn').textContent = yes;
      el('historyConfirm').classList.remove('wo-hidden');
      el('historyConfirmNoBtn').focus();
    }

    function hideHistoryConfirm() {
      serverHistory.confirmed = null;
      el('historyConfirm').classList.add('wo-hidden');
    }

    function confirmHistory() {
      var action = serverHistory.confirmed;
      hideHistoryConfirm();
      if (action) historyWork(action());
    }

    function deleteServerVersion() {
      var v = serverHistory.version;
      if (!v) return;
      askHistory('Delete this version from the server? It can’t be brought back.', 'Delete the version', function () {
        return History.removeVersion(account.api, serverHistory.draftId, v.id).then(function (r) {
          if (!r.ok) return accountUi.serverFailed(r, onHistoryLine);
          showHistoryVersion(false);
          setHistoryStatus('Version deleted.');
          return loadServerVersions();
        });
      });
    }

    function deleteOlderServerVersions() {
      if (!serverHistory.draftId) return;
      askHistory('Delete every version of this draft but the current one from the server? They can’t be brought back.', 'Delete the older versions', function () {
        return History.removeOlder(account.api, serverHistory.draftId).then(function (r) {
          if (!r.ok) return accountUi.serverFailed(r, onHistoryLine);
          showHistoryVersion(false);
          setHistoryStatus('Deleted ' + r.deleted + (r.deleted === 1 ? ' older version.' : ' older versions.'));
          return loadServerVersions();
        });
      });
    }

    function saveRetention() {
      var parsed = History.parseRetention(el('historyRetentionDays').value);
      if (!parsed.ok) return setHistoryStatus(parsed.message);
      function save() {
        return History.setRetention(account.api, parsed.days).then(function (r) {
          if (!r.ok) return accountUi.serverFailed(r, onHistoryLine);
          el('historyRetentionText').textContent = History.retentionText(r.retentionDays);
          setHistoryStatus('Saved.');
          return loadServerVersions();
        });
      }
      if (parsed.days === null) return historyWork(save());
      askHistory('Versions older than ' + parsed.days + ' days will be deleted from the server now, in every draft, and from then on. Each draft keeps its current version.', 'Keep ' + parsed.days + ' days', save);
    }

    function bindServerHistory() {
      el('timelapseServerBtn').addEventListener('click', openServerHistory);
      el('closeHistoryBtn').addEventListener('click', function () { closeAccessibleModal('historyModal'); });
      el('historyList').addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-version]');
        if (btn) chooseServerVersion(btn.getAttribute('data-version'));
      });
      el('historyTextBtn').addEventListener('click', function () { showHistoryView('text'); });
      el('historyCompareBtn').addEventListener('click', function () { showHistoryView('compare'); });
      el('historyRestoreBtn').addEventListener('click', restoreServerVersion);
      el('historyCopyBtn').addEventListener('click', copyServerVersion);
      el('historyDeleteBtn').addEventListener('click', deleteServerVersion);
      el('historyDeleteOlderBtn').addEventListener('click', deleteOlderServerVersions);
      el('historyRetentionSaveBtn').addEventListener('click', saveRetention);
      el('historyConfirmYesBtn').addEventListener('click', confirmHistory);
      el('historyConfirmNoBtn').addEventListener('click', hideHistoryConfirm);
    }

    /* --------------------------------------------------------------------------
     * The hosted app: AI keys kept on the server and the relay (docs/adr/0006, decision 7; W6;
     * logic in src/ai-keys.js). Signed in, Settings, AI says whether the chosen provider's key is
     * kept on the server, keeps the typed key there and deletes it; while one is kept, the page's AI
     * calls go through POST /api/ai/relay and the key never comes to the page. A key typed in this
     * session works as before. The hosted page doesn't offer Ollama (the owner's decision of
     * 13 December 2026: its relay can't reach the writer's machine and the page talks only to its own
     * origin). Opened as a file, as the desktop app or the iPad's build, nothing here changes anything.
     * ------------------------------------------------------------------------*/

    var AiKeys = globalThis.WriteOnAiKeys;
    var aiKeys = { userId: null, loaded: false, keys: [], replacing: null, removing: null };
    var StorageWords = globalThis.WriteOnStorageWords;

    /** Is the chosen provider's key kept on the server, for the person signed in here? */
    function aiRelayed() {
      return Boolean(account.hosted && account.user) && AiKeys.has(aiKeys.keys, state.settings.provider);
    }

    /** The key the page's AI calls carry: a stand-in while the server holds it (it's never sent). */
    function aiKeyParam() {
      return aiRelayed() ? AiKeys.STORED : state.settings.apiKey;
    }

    /** The relay while the server holds the key; otherwise the page's own transport, as before. */
    function aiTransport() {
      return aiRelayed() ? AiKeys.transport(account.api, accountUi.serverSignedOut) : undefined;
    }

    function aiKeysWork(promise) {
      state.aiKeysReady = promise;
      return promise;
    }

    /** Where drafts and keys are kept, in words true for how the app runs now (DR3, src/storage-words.js). */
    function renderStorageWords() {
      var prov = state.settings.provider;
      var words = StorageWords.words({ hosted: account.hosted, signedIn: Boolean(account.user), keptKey: AiKeys.has(aiKeys.keys, prov), provider: prov, desktop: Boolean(window.electronAPI) });
      el('settingsDraftsWhere').textContent = words.drafts;
      el('aiKeysNote').textContent = words.keys;
      el('aiCredentialsNote').textContent = words.credentials;
    }

    /** Settings, AI's key rows: signed in with the provider's key kept, a ready line in place of the key box (W13). */
    function renderStoredAiKeys() {
      renderStorageWords();
      renderAiAccountNote();
      var prov = state.settings.provider;
      var shown = Boolean(account.hosted && account.user) && AiKeys.storable(prov);
      if (aiKeys.replacing !== prov) aiKeys.replacing = null; // another provider chosen: a half-made Replace or Remove is dropped
      if (aiKeys.removing !== prov) aiKeys.removing = null;
      var view = shown ? AiKeys.panel(aiKeys.keys, prov, aiKeys.replacing === prov) : { state: 'off', box: true };
      el('aiKeyRow').classList.toggle('wo-hidden', prov === 'none' || prov === 'ollama' || !view.box);
      el('aiStoredRow').classList.toggle('wo-hidden', !shown);
      if (shown) renderAiKeyPanel(view, prov);
    }

    function renderAiKeyPanel(view, prov) {
      var isReady = view.state === 'ready';
      var asking = isReady && aiKeys.removing === prov;
      el('aiStoredStatus').textContent = view.status;
      el('aiStoredTick').classList.toggle('wo-hidden', !(isReady && view.tick)); // the tick only for a key its provider took (HO-15)
      el('aiStoredRow').classList.toggle('is-refused', isReady && view.tried === 'refused');
      el('aiStoreKeyBtn').classList.toggle('wo-hidden', isReady);
      el('aiCancelReplaceBtn').classList.toggle('wo-hidden', view.state !== 'replace');
      el('aiReplaceKeyBtn').classList.toggle('wo-hidden', !isReady);
      el('aiDeleteStoredKeyBtn').classList.toggle('wo-hidden', !isReady);
      el('aiRemoveConfirm').classList.toggle('wo-hidden', !asking);
      if (asking) el('aiRemoveConfirmText').textContent = AiKeys.removeQuestion(prov);
    }

    function onKeysLine(result) {
      el('aiStoredStatus').textContent = result.message;
    }

    function loadStoredAiKeys() {
      return AiKeys.list(account.api).then(function (r) {
        if (!r.ok) return accountUi.serverFailed(r, onKeysLine);
        aiKeys.keys = r.keys;
        aiKeys.loaded = true;
        aiKeys.replacing = null;
        aiKeys.removing = null;
        renderStoredAiKeys();
        applySettingsToDom(); // the Lab names the provider it will use
        app.hosted.renderHolds();
        return true;
      });
    }

    /** The hosted page offers no Ollama; a provider of Ollama kept from before becomes Offline. */
    function withoutOllama() {
      var option = el('settingProvider').querySelector('option[value="ollama"]');
      if (option) option.remove();
      if (state.settings.provider !== 'ollama') return;
      state.settings.provider = 'none';
      state.settings.model = '';
      saveSettings();
      syncSettingsModalFields();
    }

    /** Follows sign-in and sign-out (from renderAccountButton): the account's AI choice and kept keys are loaded or forgotten. */
    function renderAiKeysForAccount() {
      if (account.hosted) withoutOllama();
      var userId = account.user ? account.user.id : null;
      if (userId === aiKeys.userId) return renderStoredAiKeys();
      aiKeys.userId = userId;
      aiKeys.keys = [];
      aiKeys.loaded = false;
      aiKeys.replacing = null;
      aiKeys.removing = null;
      aiChoice.forget(userId);
      renderStoredAiKeys();
      applySettingsToDom();
      if (userId) aiKeysWork(aiChoice.load(userId).then(function () { return account.user ? loadStoredAiKeys() : false; }));
    }

    /* --------------------------------------------------------------------------
     * The hosted app: a part of the settings that follows the account, the AI choice (ADR 0016) and
     * Goals & habits (ADR 0017) alike. Built once per part by followAccount from its module (of, same,
     * atSignIn, read, save) and the name of the field its answers carry. At sign-in the account's copy
     * is applied here (`apply`), or, when it has none, this device's is sent up; a change made here is
     * sent a moment later, and each send's promise is left at state[wait] for the journeys. A failure
     * keeps this device's copy and says why in the part's note (`note` renders it).
     * ------------------------------------------------------------------------*/

    var ACCOUNT_SEND_MS = 1000;

    function followAccount(part) {
      var mod = part.module;
      var f = { userId: null, loaded: false, known: null, timer: null, note: '' };

      /** Is this device following the signed-in account's copy (read from it already)? */
      function followed() {
        return Boolean(account && account.user) && f.loaded && f.userId === account.user.id;
      }

      function failed(result) {
        return accountUi.serverFailed(result, function (r) {
          f.note = r.message;
          part.note();
        });
      }

      f.forget = function (userId) {
        clearTimeout(f.timer);
        f.userId = userId;
        f.loaded = false;
        f.known = null;
        f.timer = null;
        f.note = '';
      };

      f.load = function (userId) {
        return mod.read(account.api).then(function (r) {
          if (f.userId !== userId) return false;
          if (!r.ok) return failed(r);
          f.loaded = true;
          f.known = r[part.field];
          var step = mod.atSignIn(r[part.field], mod.of(state.settings));
          if (step.apply) part.apply(step.apply);
          return step.send ? send() : true;
        });
      };

      /** Sends this device's copy to the account, unless the account already holds it. */
      function send() {
        f.timer = null;
        var here = mod.of(state.settings);
        if (!followed() || !here || mod.same(here, f.known)) return Promise.resolve(false);
        state[part.wait] = mod.save(account.api, here).then(function (r) {
          if (!r.ok) return failed(r);
          f.known = r[part.field];
          f.note = '';
          part.note();
          return true;
        });
        return state[part.wait];
      }

      /** From saveSettings: a change made here while following the account is sent a moment later. */
      f.changed = function () {
        if (!followed() || mod.same(mod.of(state.settings), f.known)) return;
        clearTimeout(f.timer);
        f.timer = setTimeout(send, ACCOUNT_SEND_MS);
      };

      return f;
    }

    /* --------------------------------------------------------------------------
     * The hosted app: the AI choice follows the account (issue #23, W11; docs/adr/0016; logic in
     * src/ai-choice.js). Signed in, the provider and model chosen in Settings, AI are kept with the
     * account, and every device signed in to it follows them, so a key kept on the server is used on
     * each without choosing the provider again. At sign-in the account's choice is applied here (or,
     * when it has none, this device's is sent up); a change made here is sent a moment later. Never a
     * key. A failure says so quietly and keeps this device's choice. Signed out, opened as a file, as
     * the desktop app or the iPad's build, nothing here runs and nothing is fetched.
     * ------------------------------------------------------------------------*/

    var AiChoice = globalThis.WriteOnAiChoice;
    var aiChoice = followAccount({ module: AiChoice, field: 'choice', apply: applyAiChoice, note: renderAiAccountNote, wait: 'aiChoiceSent' });

    /** Under the provider: why the choice wasn't kept, or, while this device uses no provider with a kept key, which ones have one. */
    function renderAiAccountNote() {
      var signedIn = Boolean(account.hosted && account.user);
      var keysLine = AiKeys.storable(state.settings.provider) ? '' : AiKeys.keptText(aiKeys.keys);
      var text = signedIn ? aiChoice.note || keysLine : '';
      el('aiAccountNote').textContent = text;
      el('aiAccountNote').classList.toggle('wo-hidden', !text);
    }

    function applyAiChoice(choice) {
      state.settings.provider = choice.provider;
      state.settings.model = choice.model;
      if (choice.provider === 'azure') {
        state.settings.azureEndpoint = choice.endpoint;
        state.settings.azureApiVersion = choice.apiVersion;
      }
      saveSettings();
      syncSettingsModalFields();
    }

    /* --------------------------------------------------------------------------
     * The hosted app: Goals & habits follow the account (issue #23, W12a; docs/adr/0017; logic in
     * src/goals-sync.js). Signed in, Settings › Goals & habits is kept with the account and every
     * device signed in to it follows it, the AI choice's way: at sign-in the account's goals are
     * applied here (or, when it has none, this device's are sent up); a change made here is sent a
     * moment later. Only the goals' fields leave the page; look and feel and every other setting stay
     * here. A failure says so quietly and keeps this device's goals. Signed out, opened as a file, as
     * the desktop app or the iPad's build, nothing here runs and nothing is fetched.
     * ------------------------------------------------------------------------*/

    var GoalsSync = globalThis.WriteOnGoalsSync;
    var Starting = globalThis.WriteOnStarting;
    var goalsSync = followAccount({ module: GoalsSync, field: 'goals', apply: applyGoals, note: renderGoalsAccountNote, wait: 'goalsSent' });

    function renderGoalsAccountNote() {
      var text = GoalsSync.note(Boolean(account.hosted && account.user), goalsSync.note);
      el('goalsAccountNote').textContent = text;
      el('goalsAccountNote').classList.toggle('wo-hidden', !text);
      el('settingDailyGoalNote').textContent = LogSync.goalNote(Boolean(account.hosted && account.user));
    }

    /** Follows sign-in and sign-out (from renderAccountButton): the account's goals are read, or forgotten. */
    function renderGoalsForAccount() {
      var userId = account.user ? account.user.id : null;
      if (userId !== goalsSync.userId) {
        goalsSync.forget(userId);
        if (userId) state.goalsReady = goalsSync.load(userId);
        forgetOtherLogs();
      }
      renderGoalsAccountNote();
    }

    /** The account's goals put into this device's settings, saved here too so the page still works offline. */
    function applyGoals(goals) {
      Object.assign(state.settings, GoalsSync.of(Starting.goalsRead(goals)));
      normalizeGoalSettings();
      if (!state.settings.nudge) keepWriting.liftNudge();
      keepWriting.forgetLeftOffWhenOff();
      goalsSync.known = GoalsSync.of(state.settings);
      saveSettings();
      syncSettingsModalFields();
    }

    /*
     * The hosted app: the writing log added up across devices (issue #23, W12b; docs/adr/0017; logic
     * in src/log-sync.js). In each sync pass, signed in, this device sends its own log (only when it
     * changed) under a random device id kept here, then reads every device's; the goal bar, confetti,
     * chain calendar, milestones and recap show them added up (shownLog). This device still writes
     * only its own log, so nothing is counted twice. A failure leaves the last logs read in place.
     * Signed out, opened as a file, as the desktop app or the iPad's build, nothing here runs.
     * ------------------------------------------------------------------------*/

    var logSync = { sent: null };

    function randomBytes(n) {
      var bytes = new Uint8Array(n);
      if (globalThis.crypto && globalThis.crypto.getRandomValues) return globalThis.crypto.getRandomValues(bytes);
      return bytes.map(function () { return Math.floor(Math.random() * 256); });
    }

    function deviceId() {
      var stored = null;
      try {
        stored = localStorage.getItem(LogSync.DEVICE_KEY);
      } catch (_) {
        // a new id this time; the account keeps the old one's log, still counted
      }
      var id = LogSync.deviceId(stored, randomBytes(16));
      if (id !== stored) {
        try { localStorage.setItem(LogSync.DEVICE_KEY, id); } catch (_) { /* as above */ }
      }
      return id;
    }

    /** Signed out or another account: only this device's words are shown again. */
    function forgetOtherLogs() {
      logSync = { sent: null };
      if (!state.otherLogs.length) return;
      state.otherLogs = [];
      keepWriting.renderGoalBar();
    }

    function sendWritingLog(device, map) {
      loadWritingLog(); // another window may have written since
      var out = LogSync.outgoing(state.writingLog, map);
      var text = JSON.stringify(out);
      if (!Object.keys(out.days).length || text === logSync.sent) return Promise.resolve();
      return LogSync.save(account.api, device, out).then(function (r) {
        if (r.ok) logSync.sent = text;
        return r;
      });
    }

    function takeOtherLogs(devices, device, map) {
      state.otherLogs = LogSync.incoming(devices, device, map).map(function (d) {
        return Object.assign({}, d, { log: WritingLog.parse(JSON.stringify(d.log)) });
      });
      keepWriting.renderGoalBar();
    }

    /** After the drafts and shelves: this device's log up, every device's down. The pass's status stays. */
    function syncWritingLog(user, run) {
      var device = deviceId();
      var map = LogSync.mapOf(Sync.book(accountUi.syncBooks(), user.id));
      return sendWritingLog(device, map).then(function (sent) {
        return sent && sent.signedOut ? sent : LogSync.read(account.api);
      }).then(function (r) {
        if (r.signedOut && account.user === user) { accountUi.serverSignedOut(); return run; }
        if (r.ok && account.user === user) takeOtherLogs(r.devices, device, map);
        return run;
      });
    }

    function storeAiKey() {
      var prov = state.settings.provider;
      // Azure's endpoint and API version go with the key, so the server can try it at the writer's resource (HO-15).
      var azure = { endpoint: state.settings.azureEndpoint, apiVersion: state.settings.azureApiVersion };
      return aiKeysWork(AiKeys.save(account.api, prov, state.settings.apiKey, azure).then(function (r) {
        if (!r.ok) return accountUi.serverFailed(r, onKeysLine);
        showToast(AiKeys.savedText(r.key));
        return loadStoredAiKeys();
      }));
    }

    function deleteStoredAiKey() {
      return aiKeysWork(AiKeys.remove(account.api, state.settings.provider).then(function (r) {
        if (!r.ok) return accountUi.serverFailed(r, onKeysLine);
        showToast('Key removed from your account');
        return loadStoredAiKeys();
      }));
    }

    /** Replace key… and Remove key from your account (W13): each holds for the provider it was asked for. */
    function askAiKey(field, value, focusId) {
      aiKeys[field] = value;
      renderStoredAiKeys();
      el(focusId).focus();
    }

    function bindStoredAiKeys() {
      el('aiStoreKeyBtn').addEventListener('click', storeAiKey);
      el('aiReplaceKeyBtn').addEventListener('click', function () { askAiKey('replacing', state.settings.provider, 'settingApiKey'); });
      el('aiCancelReplaceBtn').addEventListener('click', function () { askAiKey('replacing', null, 'aiReplaceKeyBtn'); });
      el('aiDeleteStoredKeyBtn').addEventListener('click', function () { askAiKey('removing', state.settings.provider, 'aiRemoveNoBtn'); });
      el('aiRemoveNoBtn').addEventListener('click', function () { askAiKey('removing', null, 'aiDeleteStoredKeyBtn'); });
      el('aiRemoveYesBtn').addEventListener('click', function () {
        aiKeys.removing = null;
        renderStoredAiKeys();
        return deleteStoredAiKey();
      });
    }

    /* --------------------------------------------------------------------------
     * The hosted app: the list of my pages in Publish › Write_On page (HO-01, stream #259; the rows are
     * src/pages.js's). A page outlives its draft, so each row takes its own page down, or publishes it
     * again from its draft where this device has it. A page whose draft isn't here asks first, in its
     * row: taken down, it can't come back from here. app.js sends the change (pageList.bind).
     * ------------------------------------------------------------------------*/

    var pageList = { items: [], asking: null, act: null };

    function pagePart(tag, className, text) {
      var part = document.createElement(tag);
      part.className = className;
      part.textContent = text;
      return part;
    }

    function pageRowButton(label, does, style) {
      var btn = pagePart('button', 'wo-btn wo-btn-xs ' + style, label);
      btn.type = 'button';
      btn.setAttribute('data-page-do', does);
      return btn;
    }

    /** The question in a row, the safe answer first. */
    function pageRowAsk(action) {
      var ask = pagePart('div', 'wo-page-list-ask', '');
      var answers = pagePart('div', 'wo-page-list-answers', '');
      ask.setAttribute('role', 'group');
      ask.setAttribute('aria-label', action.name);
      answers.append(pageRowButton('Keep it published', 'keep', 'wo-btn-outline'), pageRowButton('Take it down', action.kind, 'wo-btn-plain'));
      ask.append(pagePart('p', '', action.ask), answers);
      return ask;
    }

    function pageRowAction(item) {
      if (pageList.asking === item.draftId) return pageRowAsk(item.action);
      var btn = pageRowButton(item.action.label, item.action.ask ? 'ask' : item.action.kind, 'wo-btn-outline');
      btn.setAttribute('aria-label', item.action.name);
      return btn;
    }

    function pageRow(item) {
      var li = document.createElement('li');
      var link = pagePart('a', '', item.address);
      link.href = item.address;
      link.target = '_blank';
      link.rel = 'noopener';
      li.setAttribute('data-page', item.draftId);
      li.append(pagePart('span', 'wo-page-list-title', item.title), link, pagePart('span', 'wo-page-list-state', item.state));
      if (item.action) li.append(pageRowAction(item));
      return li;
    }

    function renderPageList(items) {
      pageList.items = items;
      el('pageListEmpty').classList.toggle('wo-hidden', items.length > 0);
      el('pageList').replaceChildren.apply(el('pageList'), items.map(pageRow));
    }

    /** Focus stays in the row that was acted on: on what it now offers, else on its address. */
    function focusPageRow(draftId) {
      var row = Array.prototype.filter.call(el('pageList').children, function (li) { return li.getAttribute('data-page') === draftId; })[0];
      if (row) (row.querySelector('button') || row.querySelector('a')).focus();
    }

    function askInPageRow(draftId, asking) {
      pageList.asking = asking ? draftId : null;
      renderPageList(pageList.items);
      focusPageRow(draftId);
    }

    /** A row's change, one at a time: its buttons wait while it is sent, then the row is as the server left it. */
    function sendPageRow(does, draftId) {
      pageList.asking = null;
      Array.prototype.forEach.call(el('pageList').querySelectorAll('button'), function (btn) { btn.disabled = true; });
      return pageList.act(does, draftId).then(function () {
        renderPageList(pageList.items);
        focusPageRow(draftId);
      });
    }

    function onPageListClick(ev) {
      var btn = ev.target.closest('[data-page-do]');
      if (!btn) return null;
      var draftId = btn.closest('li').getAttribute('data-page');
      var does = btn.getAttribute('data-page-do');
      if (does === 'ask' || does === 'keep') return askInPageRow(draftId, does === 'ask');
      return sendPageRow(does, draftId);
    }

    /** `act(kind, draftId)` sends a row's 'unpublish' or 'publish' and resolves when the list is as it now is. */
    function bindPageList(act) {
      pageList.act = act;
      el('pageList').addEventListener('click', onPageListClick);
    }

    return {
      pageList: { render: renderPageList, bind: bindPageList },
      aiChoice: aiChoice,
      goalsSync: goalsSync,
      aiKeyParam: aiKeyParam,
      aiTransport: aiTransport,
      renderStoredAiKeys: renderStoredAiKeys,
      /** The account's kept keys as the server listed them (which providers', never a key), or null before it has. */
      keysHeld: function () { return aiKeys.loaded ? aiKeys.keys : null; },
      forAccount: {
        renderHistoryButton: renderServerHistoryButton,
        renderAiKeys: renderAiKeysForAccount,
        renderGoals: renderGoalsForAccount,
        bindHistory: bindServerHistory,
        bindAiKeys: bindStoredAiKeys,
        syncLog: syncWritingLog
      }
    };
  }

  root.WriteOnHostedUi = { install: install };
})(globalThis);
