/*
 * Write_On Interactive UI Controller
 * Manages Page block editing, Inline & Paragraph Alternative Control,
 * Ghosting, Overflow stash, The Lab, Raw Source view, multi-draft storage,
 * and file/export workflows (Working .md, Clean .md, .docx, .tex).
 */
(function () {
  'use strict';

  var Core = globalThis.WriteOnCore;
  var Audio = globalThis.WriteOnAudio;
  var StoragePolicy = globalThis.WriteOnStoragePolicy;
  var Toolbar = globalThis.WriteOnToolbar;
  var Links = globalThis.WriteOnLinks;
  var Formats = globalThis.WriteOnFormats;
  var Emphasis = globalThis.WriteOnEmphasis;
  var Drafts = globalThis.WriteOnDrafts;
  var Shelf = globalThis.WriteOnDraftShelf;
  var Folders = globalThis.WriteOnFolders;
  var Tags = globalThis.WriteOnTags;
  var Commands = globalThis.WriteOnCommands;
  var Find = globalThis.WriteOnFind;
  var Alternatives = globalThis.WriteOnAlternatives;
  var SettingsView = globalThis.WriteOnSettingsView;
  var LabView = globalThis.WriteOnLabView;
  var Consistency = globalThis.WriteOnConsistency;
  var Slips = globalThis.WriteOnSlips;
  var PhraseLists = globalThis.WriteOnPhraseLists;
  var WatchList = globalThis.WriteOnWatchList;
  var Brief = globalThis.WriteOnBrief;
  var PieceKinds = globalThis.WriteOnPieceKinds;
  var Strategy = globalThis.WriteOnStrategy;
  var Claims = globalThis.WriteOnClaims;
  var Spell = globalThis.WriteOnSpellcheck;
  var Marketing = globalThis.WriteOnMarketingChecks;
  var Jargon = globalThis.WriteOnJargon;
  var ChannelPreview = globalThis.WriteOnChannelPreview;
  var Channels = globalThis.WriteOnChannels;
  var PromptCards = globalThis.WriteOnPromptCards;
  var Shelves = globalThis.WriteOnShelves;
  var ProblemLog = globalThis.WriteOnProblemLog;
  var Positioning = globalThis.WriteOnPositioning;
  var PositioningLaws = globalThis.WriteOnPositioningLaws;
  var Ladder = globalThis.WriteOnLadder;
  var Rhythm = globalThis.WriteOnRhythm;
  var Readability = globalThis.WriteOnReadability;
  var Repeats = globalThis.WriteOnRepeats;
  var ReadAloud = globalThis.WriteOnReadAloud;
  var Preflight = globalThis.WriteOnPreflight;
  var Guides = globalThis.WriteOnGuides;
  var FocusView = globalThis.WriteOnFocusView;
  var LineNav = globalThis.WriteOnLineNav;
  var ViewMode = globalThis.WriteOnViewMode;
  var Skim = globalThis.WriteOnSkim;
  var MarginNotes = globalThis.WriteOnMarginNotes;
  var ShowWords = globalThis.WriteOnShowWords;
  var WritingLog = globalThis.WriteOnWritingLog;
  var WritingChain = globalThis.WriteOnWritingChain;
  var Sprints = globalThis.WriteOnSprints;
  var Milestones = globalThis.WriteOnMilestones;
  var LogSync = globalThis.WriteOnLogSync;
  var LeftOff = globalThis.WriteOnLeftOff;
  var TodaysInk = globalThis.WriteOnTodaysInk;
  var Snapshots = globalThis.WriteOnSnapshots;
  var Starter = globalThis.WriteOnStarter;
  var Notes = globalThis.WriteOnNotes;
  var Critic = globalThis.WriteOnCritic;
  var LatexBundle = globalThis.WriteOnLatexBundle;
  var Outline = globalThis.WriteOnOutline;
  var FeedbackOnly = globalThis.WriteOnFeedbackOnly;
  var ReadersReport = globalThis.WriteOnReadersReport;
  var AiOptions = globalThis.WriteOnAiOptions;
  var Tour = globalThis.WriteOnTour;
  var FullScreen = globalThis.WriteOnFullScreen;
  var Tutorial = globalThis.WriteOnTutorial;
  var Experiments = globalThis.WriteOnExperiments;
  var Estimates = globalThis.WriteOnEstimates;
  var Readers = globalThis.WriteOnReaders;

  var STORAGE_DOCS_KEY = 'writeon_docs_v1';
  var FULL_SCREEN_TIP_MS = 6000; // the iPad's full-screen tip is a sentence to read (U13)
  var TOAST_ACTION_MS = 7000; // "Draft deleted · Undo" stays for several seconds (WH17)
  var STORAGE_SETTINGS_KEY = 'writeon_settings_v1';
  // The writing log (src/writing-log.js): words written per day, on this device only (issue #26).
  var STORAGE_LOG_KEY = 'writeon_log_v1';
  // Where each draft was left off (slice K5): on this device only, apart from the drafts.
  var STORAGE_PLACE_KEY = 'writeon_place_v1';
  // The starters the author keeps for later (slice K6): on this device only, apart from the drafts.
  var STORAGE_STARTERS_KEY = 'writeon_starters_v1';

  var state = {
    docs: [],
    activeDocId: null,
    settings: {
      theme: 'light',
      font: 'serif',
      highlight: 'squiggle',
      chrome: 'full',
      frameless: false,
      fontSize: 19,
      audio: false,
      highContrast: false,
      ghostOpacity: 58,
      smartTypography: true,
      spellcheck: true,
      customDictionary: [],
      provider: 'none',
      apiKey: '',
      model: '',
      baseUrl: 'http://localhost:11434',
      // Azure OpenAI (W15): the writer's resource and API version ('' for the default); the model is the deployment.
      azureEndpoint: '',
      azureApiVersion: '',
      ghost: {
        siteUrl: '',
        adminApiKey: '',
        proxyUrl: ''
      },
      linkedin: {
        clientId: '',
        clientSecret: '',
        accessToken: '',
        authorUrn: '',
        authorName: '',
        proxyUrl: ''
      },
      linkedinContacts: [],
      // Keep writing (issue #26): all off until the author turns them on.
      dailyGoal: 0,
      goalBar: false,
      goalConfetti: false,
      // The chain calendar (slice K2): off until turned on; rest days Saturday and Sunday.
      chainCalendar: false,
      chainRestDays: [0, 6],
      chainFreezes: 1,
      chainBy: 'day',
      chainWeekDays: 5,
      // Sprints and the keep-going nudge (slice K3): off until turned on; the nudge after a minute's pause.
      sprints: false,
      nudge: false,
      nudgeAfter: 60,
      // Milestones in the chain calendar and the weekly recap (slice K4): off until turned on.
      milestones: false,
      weeklyRecap: false,
      // Where you left off (slice K5): off until turned on.
      leftOff: false,
      // The starter (slice K6): off until turned on; even then it deals only when asked.
      starter: false,
      // The Lab's phrase lists (writing help 4b): the author's watch list, "never check", lists turned off.
      phraseWatchList: [],
      phraseNeverCheck: [],
      phraseListsOff: [],
      // The jargon translator's glossary (issue #42, CM4): the author's own terms and glosses.
      jargonGlossary: [],
      // The shelves (issue #42, CM10; src/shelves.js): proof, the reader's own words, lines admired.
      proofShelf: [],
      customerWords: [],
      swipeFile: [],
      // The problem log and positioning card (issue #147, TS3; src/problem-log.js, src/positioning.js):
      // for every draft, kept here and synced with an account like the shelves (ADR 0021).
      problemLog: [],
      positioning: [],
      // A law a week (issue #166, ML1; src/law-week.js, ADR 0026): its start date and notes; empty, it is off.
      lawWeek: [],
      // Read aloud (writing help item 7): the on-device voice chosen, by its id; '' for automatic.
      readAloudVoice: '',
      // Snapshots (writing help item 8): 0 keeps every one; else days to keep (ADR 0009).
      snapshotKeepDays: 0,
      // Folders (WH18, ADR 0013): the author's folders in order, so one can be empty, and those closed in the Drafts list.
      draftFolders: [],
      draftFoldersClosed: [],
      // AI gives feedback only (writing help item 13): off until turned on (the owner's decision).
      aiFeedbackOnly: false,
      // AI options (issue #42, CM11): the proof shelf and customer words are sent only once turned on.
      aiSendShelves: false,
      // Skim view (issue #42, CM5): not in the view switch until turned on (the owner's decision).
      skimView: false,
      // Review's notes (issue #42, CM7): Tidy until the author chooses By hand; the pen for the ink.
      reviewNotes: 'tidy',
      reviewPen: 'red'
    },
    writingLog: WritingLog.empty(),
    // The hosted app, signed in (W12b): the other devices' logs, added to this one's where it's shown.
    otherLogs: [],
    // The sprint running (src/sprints.js), or null; and the last one's result, shown in its dialog.
    sprint: null,
    // Margin notes by hand (issue #42, CM7): the note whose tidy card is open, and whether Esc hid the ink.
    handCard: null,
    handInkHidden: false,
    sprintResult: '',
    // This session, for focus mode's quiet line: when it began, and each draft's words when first shown.
    focusSession: { startedAt: Date.now(), startWords: {} },
    spineView: false,
    todaysInk: false,
    craftCadence: false,
    craftAbstract: false,
    craftEcho: true,
    // "Used often" (writing help item 6): off by default, like the rhythm view.
    craftRepeats: false,
    // Where each used-often card's Show me last went, by the card's key.
    usedOftenShown: {},
    shownWords: null,
    shownWordsTimer: null,
    // The sentences stumbled on while listening (writing help item 7), by draft, for this session.
    keptStumbles: {},
    activeLabLenses: [],
    labLensReport: null,
    activeStyleGuides: ['orwell', 'economist', 'strunk'],
    styleReport: null,
    echoReport: [],
    abstractReport: [],
    walkthroughActive: false,
    walkthroughIndex: 0,
    walkthroughLabel: '',
    earState: { active: false, playing: false, speed: 1.0, cues: [], currentIndex: 0, stumbles: [], timerId: null },
    timelapse: null, // the Time-Lapse bar, while open: { docId, shown, index }; the draft's blocks are never touched
    // Compare with an earlier snapshot (writing help item 8, ADR 0009): each draft's archive of
    // older snapshots as read (a promise), one archive write at a time, the storage warnings
    // given this session, the drafts with a Start of session snapshot, and whether Compare is on.
    snapshotArchives: {},
    snapshotQueue: Promise.resolve(),
    storageWarned: {},
    sessionStarted: {},
    timelapseSnapshots: [],
    timelapseCompare: false,
    blindState: null,
    sessionTouchedBlocks: {},
    startOfDayChecked: {},
    draggedOverflowId: null,
    multiBlockSelection: null,
    pointerDragAnchorBlockId: null,
    pointerMouseIsDown: false,
    imageTarget: null,
    mathTarget: null,
    sourceMode: false,
    draftsOpen: false,
    draftsShelf: 'drafts', // the list the Drafts sidebar shows (WH17): drafts, finished or deleted
    draftTagFilter: [], // the tag chips chosen in the Drafts list (WH19); not stored
    tagsRowId: null, // the Drafts row whose tag field is open (WH19)
    tagsOnPageId: null, // the draft whose tag bar the palette opened, though it has no tags yet (WH19)
    overflowOpen: false,
    labOpen: false,
    outlineOpen: false,
    labReport: null,
    labIgnored: {}, // the Lab's findings set aside this session, by key (not stored)
    readerReport: null, // the last reader's report, { docId, saying, comments } (not stored)
    readerAsking: false,
    aiReaders: null, // the last sceptic's or persona's report, { docId, kind, saying, comments } (not stored)
    aiAsking: false,
    trimProposals: [],
    activeBlockId: null,
    hoveredAlt: null, // { blockId, altId }
    hoveredPara: null, // the block id under the pointer: the arrows try its takes (slice 15d)
    lineGoalX: null, // Up and Down's goal column over a run of presses (line-nav.js)
    altTarget: null, // { mode: 'inline'|'block', blockId, altId }
    ghostTarget: null, // { blockId, ghostId }
    blockMenuId: null,
    selectionState: null, // { blockId, text, range }
    contextTarget: null,
    bypassNextContextMenu: false,
    undoStack: [],
    redoStack: [],
    seenDrafts: {}, // { [docId]: { text, at } }: each draft's text as last seen, for "last edited" (slice 16b)
    lastTypingUndoAt: 0,
    internalClipboard: '',
    fetchedModels: {}, // { [provider]: Array<{ id, label }> }
    lastExport: null,
    ignoredSpellWords: {},
    dirtySaveTimer: null,
    saveFailed: false,
    saveShown: { state: 'saved', text: 'Saved', title: '' }, // the save status's own state (slice U1)
    syncShown: null // the last sync pass, as the save status reads it: { status, waiting, kept }
  };

  function el(id) {
    return document.getElementById(id);
  }

  function activeDoc() {
    for (var i = 0; i < state.docs.length; i += 1) {
      if (state.docs[i].id === state.activeDocId) return state.docs[i];
    }
    return state.docs[0] || null;
  }

  function findBlock(doc, blockId) {
    if (!doc) return null;
    for (var i = 0; i < doc.blocks.length; i += 1) {
      if (doc.blocks[i].id === blockId) return doc.blocks[i];
    }
    return null;
  }

  function findBlockIndex(doc, blockId) {
    if (!doc) return -1;
    for (var i = 0; i < doc.blocks.length; i += 1) {
      if (doc.blocks[i].id === blockId) return i;
    }
    return -1;
  }

  /**
   * A toast; with `action` ({ label, run }) it carries a button and stays a few seconds longer
   * (WH17's Undo); `ms`, when given, is how long it stays.
   */
  function showToast(message, action, ms) {
    var container = el('toastContainer');
    if (!container) return;
    var node = document.createElement('div');
    node.className = 'wo-toast';
    node.textContent = message;
    function dismiss() {
      if (node.parentNode) node.parentNode.removeChild(node);
    }
    if (action) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-toast-act';
      btn.textContent = action.label;
      btn.addEventListener('click', function () {
        dismiss();
        action.run();
      });
      node.appendChild(btn);
    }
    container.appendChild(node);
    setTimeout(dismiss, ms || (action ? TOAST_ACTION_MS : 2400));
  }

  /* --------------------------------------------------------------------------
   * Storage & Settings Persistence
   * ------------------------------------------------------------------------*/

  var IDB_NAME = 'writeon_idb_v1';
  var IDB_STORE = 'kv';
  // Boot state for reconcileWithRecoveryStore (docs/adr/0002-boot-from-the-newer-stored-copy.md).
  var bootLocalDocsRaw = null;
  var bootNeedsFirstSave = false;
  var bootFromScriptable = false; // Scriptable's own store is authoritative on the iPad
  var bootMadeWelcome = false; // this boot made the Welcome draft: a first run, so the tour opens (slice T1)
  var idbConnection = null;

  // One connection, opened on first use and reused; dropped if the browser closes it.
  function openIdb() {
    if (idbConnection) return idbConnection;
    idbConnection = new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      var req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = function () {
        var db = req.result;
        db.onclose = function () { idbConnection = null; };
        db.onversionchange = function () { db.close(); idbConnection = null; };
        resolve(db);
      };
      req.onerror = function () {
        reject(req.error || new Error('IndexedDB open failed'));
      };
    });
    idbConnection.catch(function () { idbConnection = null; });
    return idbConnection;
  }

  function idbPut(key, val) {
    if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB unavailable'));
    return openIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(val, key);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error || new Error('IndexedDB write failed')); };
        tx.onabort = function () { reject(tx.error || new Error('IndexedDB write aborted')); };
      });
    });
  }

  function idbGet(key) {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return openIdb().then(function (db) {
      return new Promise(function (resolve) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { resolve(null); };
      });
    }).catch(function () {
      return null;
    });
  }

  function idbDelete(key) {
    if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB unavailable'));
    return openIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(key);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error || new Error('IndexedDB delete failed')); };
      });
    });
  }

  function settingsForPersistence() {
    var safe = JSON.parse(JSON.stringify(state.settings || {}));
    safe.apiKey = '';
    if (safe.ghost) safe.ghost.adminApiKey = '';
    if (safe.linkedin) {
      safe.linkedin.clientSecret = '';
      safe.linkedin.accessToken = '';
    }
    return safe;
  }

  function syncScriptableState() {
    if (window.scriptableAPI && typeof window.scriptableAPI.saveState === 'function') {
      try {
        window.scriptableAPI.saveState({
          activeDocId: state.activeDocId,
          docs: state.docs,
          settings: settingsForPersistence()
        }).catch(function () {});
      } catch (_) {
        // ignore bridge failures
      }
    }
  }

  /** Remember each draft's text as it is now, so a later save can tell whether it changed. */
  function rememberDraftTexts() {
    state.seenDrafts = {};
    state.docs.forEach(noteDraftEdit);
  }

  /** "Last edited" moves only when the draft's text (its working Markdown) differs from the text last seen. */
  function noteDraftEdit(doc) {
    var text = Core.serializeWorkingMarkdown(doc);
    var seen = state.seenDrafts[doc.id];
    logWordsWritten(doc.id, WritingLog.wordsAdded(seen && seen.text, text));
    doc.editedAt = Drafts.editedAfterSave(doc, text, seen, Date.now());
    state.seenDrafts[doc.id] = { text: text, at: doc.editedAt };
  }

  var SAVE_STATUS_EVERY_MS = 15000; // how often "Saved 5 minutes ago" is said again (slice U10)

  /**
   * The save status beside the title (slice U1, logic in Toolbar.saveStatus): calm while all is
   * well, one muted state whose words are still read out; forward only when the writer should act.
   */
  function renderSaveStatus() {
    var statusEl = el('saveStatus');
    var save = state.saveShown;
    var shown = Toolbar.saveStatus(save, state.syncShown, Date.now());
    if (statusEl.textContent !== shown.text) statusEl.textContent = shown.text;
    var tip = el('saveStatusTip');
    tip.innerHTML = '';
    shown.detail.forEach(function (line) {
      var row = document.createElement('div');
      row.textContent = line;
      tip.appendChild(row);
    });
    tip.appendChild(saveTipFoot());
    statusEl.classList.toggle('is-saved', save.state === 'saved' || save.state === 'recovery');
    statusEl.classList.toggle('is-error', save.state === 'failed');
    statusEl.classList.toggle('is-recovery', save.state === 'recovery');
    statusEl.classList.toggle('is-needs', shown.tone === 'needs');
    if (shown.act) statusEl.setAttribute('data-act', shown.act);
    else statusEl.removeAttribute('data-act');
    renderSaveNib(Toolbar.nibLook(shown));
    syncFocusSaved();
  }

  /**
   * The pen nib's look (slice U12, the owner's option D): the logo, unchanged, while calm; the lit
   * danger tile only when the writer is needed. The words beside the title are a tab stop only then.
   */
  function renderSaveNib(look) {
    var nib = el('saveNib');
    var needs = look === 'needs';
    nib.setAttribute('data-look', look);
    nib.classList.toggle('is-needs', needs);
    if (needs) {
      el('saveStatus').setAttribute('tabindex', '0');
      closeSavePopout();
    } else {
      el('saveStatus').removeAttribute('tabindex');
    }
  }

  /** The logo's own line, kept at the popout's foot (U12) and not read out with every status. */
  function saveTipFoot() {
    var foot = document.createElement('div');
    foot.className = 'wo-save-tip-foot';
    foot.setAttribute('aria-hidden', 'true');
    foot.textContent = 'Write_On — Alternative control, not version control';
    return foot;
  }

  /** Close the nib's popout opened by a tap (U12). */
  function closeSavePopout() {
    el('saveNib').parentNode.classList.remove('is-open');
  }

  /** The save status's action (`act` from Toolbar.saveStatus): retry the save, or open what the sync needs. */
  function doSaveAct(act, ev) {
    if (act === 'retry') {
      el('saveStatus').textContent = 'Retrying…';
      saveToStorage();
    } else if (act) {
      ev.stopPropagation();
      openWhatSyncNeeds(act);
    }
  }

  /**
   * The nib (U12): needing the writer, a click or Enter does the state's action; calm, a tap
   * toggles the popout (hover and keyboard focus show it by themselves). Esc and a tap outside
   * close it; after Esc it stays closed until focus leaves.
   */
  function wireSaveNib() {
    var nib = el('saveNib');
    var wrap = nib.parentNode;
    nib.addEventListener('click', function (ev) {
      var act = el('saveStatus').getAttribute('data-act');
      if (act) return doSaveAct(act, ev);
      wrap.classList.remove('is-shut');
      wrap.classList.toggle('is-open');
    });
    nib.addEventListener('blur', function () { wrap.classList.remove('is-shut'); });
    wrap.addEventListener('mouseleave', function () { wrap.classList.remove('is-shut'); });
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape' || !(wrap.classList.contains('is-open') || document.activeElement === nib)) return;
      closeSavePopout();
      wrap.classList.add('is-shut');
    });
    document.addEventListener('pointerdown', function (ev) {
      if (!wrap.contains(ev.target)) closeSavePopout();
    });
  }

  /** `more` adds to a save the status says in plain time (slice U10): { at, file }. */
  function showSave(saveState, text, title, more) {
    state.saveShown = Object.assign({ state: saveState, text: text, title: title || '' }, more);
    renderSaveStatus();
  }

  /** The name of the file the draft is kept in, or '' (the save status names it, slice U10). */
  function savedFile(doc) {
    return doc && doc.filePath ? baseName(doc.filePath) : '';
  }

  async function saveToStorage() {
    var doc = activeDoc();
    if (doc) {
      noteDraftEdit(doc);
      doc.updatedAt = Date.now();
    }
    var payload;
    try {
      payload = JSON.stringify({ activeDocId: state.activeDocId, docs: state.docs });
    } catch (err) {
      state.saveFailed = true;
      showSave('failed', 'Save failed — click to retry', 'The draft could not be prepared for saving. Click to retry, or use File & Export to make a backup.');
      return false;
    }
    warnOnce('drafts', Snapshots.fullWarning(Snapshots.fullness(payload.length, Snapshots.LOCAL_LIMIT), 'drafts'));

    var localOk = false;
    var idbOk = false;
    try {
      localStorage.setItem(STORAGE_DOCS_KEY, payload);
      localOk = true;
    } catch (_) {}
    try {
      await idbPut(STORAGE_DOCS_KEY, payload);
      idbOk = true;
    } catch (_) {}

    if (localOk || idbOk) {
      state.saveFailed = false;
      var file = savedFile(doc);
      showSave(localOk ? 'saved' : 'recovery', file || (localOk ? 'Saved locally' : 'Saved on this device'),
        localOk ? '' : 'Primary storage was unavailable; a recovery copy was saved.', { at: Date.now(), file: file });
      syncScriptableState();
      syncSoon();
      return true;
    }

    state.saveFailed = true;
    showSave('failed', 'Save failed — click to retry', 'Changes are still in this tab but were not persisted. Click to retry, or use File & Export to make a backup.');
    showToast('Save failed — export a backup or click the save status to retry');
    return false;
  }

  function scheduleSave() {
    showSave('saving', 'Saving…');
    if (state.dirtySaveTimer) clearTimeout(state.dirtySaveTimer);
    state.dirtySaveTimer = setTimeout(function () { saveToStorage(); }, 180);
    scheduleFindRefresh();
  }

  function mergeLoadedSettings(parsedSettings) {
    if (!parsedSettings || typeof parsedSettings !== 'object') return;
    var safeLoaded = JSON.parse(JSON.stringify(parsedSettings));
    safeLoaded.apiKey = '';
    if (safeLoaded.ghost) safeLoaded.ghost.adminApiKey = '';
    if (safeLoaded.linkedin) {
      safeLoaded.linkedin.clientSecret = '';
      safeLoaded.linkedin.accessToken = '';
    }
    parsedSettings = safeLoaded;
    var nextGhost = Object.assign({}, state.settings.ghost, parsedSettings.ghost || {});
    var nextLinkedin = Object.assign({}, state.settings.linkedin, parsedSettings.linkedin || {});
    var nextContacts = Array.isArray(parsedSettings.linkedinContacts)
      ? parsedSettings.linkedinContacts
      : state.settings.linkedinContacts;
    Object.assign(state.settings, parsedSettings);
    state.settings.ghost = nextGhost;
    state.settings.linkedin = nextLinkedin;
    state.settings.linkedinContacts = nextContacts;
    if (typeof state.settings.smartTypography !== 'boolean') state.settings.smartTypography = true;
    if (typeof state.settings.spellcheck !== 'boolean') state.settings.spellcheck = true;
    if (typeof state.settings.highContrast !== 'boolean') state.settings.highContrast = false;
    if (!Number.isFinite(Number(state.settings.ghostOpacity))) state.settings.ghostOpacity = 58;
    if (!Array.isArray(state.settings.customDictionary)) state.settings.customDictionary = [];
    normalizeGoalSettings();
    state.settings.phraseWatchList = WatchList.stored(state.settings.phraseWatchList);
    state.settings.phraseNeverCheck = WatchList.stored(state.settings.phraseNeverCheck);
    state.settings.phraseListsOff = WatchList.listsOff(state.settings.phraseListsOff, phraseListIds());
    state.settings.jargonGlossary = Jargon.stored(state.settings.jargonGlossary);
    state.settings.proofShelf = Shelves.proofShelf(state.settings.proofShelf);
    state.settings.customerWords = Shelves.customerWords(state.settings.customerWords);
    state.settings.swipeFile = Shelves.swipeFile(state.settings.swipeFile);
    state.settings.problemLog = ProblemLog.list(state.settings.problemLog);
    state.settings.positioning = Positioning.list(state.settings.positioning);
    state.settings.lawWeek = LawWeek.list(state.settings.lawWeek);
    state.settings.readAloudVoice = ReadAloud.storedVoice(state.settings.readAloudVoice);
    state.settings.snapshotKeepDays = Snapshots.storedKeepDays(state.settings.snapshotKeepDays);
    state.settings.draftFolders = Folders.stored(state.settings.draftFolders);
    state.settings.draftFoldersClosed = Folders.stored(state.settings.draftFoldersClosed);
    state.settings.aiFeedbackOnly = FeedbackOnly.isOn(state.settings);
    state.settings.aiSendShelves = AiOptions.sendsShelves(state.settings);
    state.settings.skimView = state.settings.skimView === true;
    state.settings.reviewNotes = MarginNotes.style(state.settings.reviewNotes);
    state.settings.reviewPen = MarginNotes.pen(state.settings.reviewPen);
  }

  /** Settings › Goals & habits, normalised: from storage, or from the account (W12a). */
  function normalizeGoalSettings() {
    state.settings.dailyGoal = WritingLog.normalizeGoal(state.settings.dailyGoal);
    ['goalBar', 'goalConfetti', 'chainCalendar', 'sprints', 'nudge', 'milestones', 'weeklyRecap', 'leftOff', 'starter'].forEach(function (name) {
      state.settings[name] = state.settings[name] === true;
    });
    setChainOptions(WritingChain.options(state.settings));
    state.settings.nudgeAfter = Sprints.normalizePause(state.settings.nudgeAfter);
  }

  function phraseListIds() {
    return PhraseLists.LISTS.map(function (l) { return l.id; });
  }

  /** The chain's settings, normalised (src/writing-chain.js), into the app's. */
  function setChainOptions(opts) {
    state.settings.chainRestDays = opts.restDays;
    state.settings.chainFreezes = opts.freezes;
    state.settings.chainBy = opts.by;
    state.settings.chainWeekDays = opts.weekDays;
  }

  function loadFromStorage() {
    var scriptBoot =
      typeof window !== 'undefined' &&
      window.__WRITE_ON_SCRIPTABLE_BOOT__ &&
      typeof window.__WRITE_ON_SCRIPTABLE_BOOT__ === 'object'
        ? window.__WRITE_ON_SCRIPTABLE_BOOT__
        : null;

    if (scriptBoot && scriptBoot.settings) {
      mergeLoadedSettings(scriptBoot.settings);
    }

    loadWritingLog();

    try {
      var rawSettings = localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (rawSettings) {
        mergeLoadedSettings(JSON.parse(rawSettings));
      }
    } catch (_) {
      // ignore
    }

    if (scriptBoot && Array.isArray(scriptBoot.docs) && scriptBoot.docs.length > 0) {
      state.docs = scriptBoot.docs;
      state.activeDocId = scriptBoot.activeDocId || scriptBoot.docs[0].id;
      bootFromScriptable = true;
      return;
    }

    try {
      bootLocalDocsRaw = localStorage.getItem(STORAGE_DOCS_KEY);
    } catch (_) {
      bootLocalDocsRaw = null;
    }
    var local = StoragePolicy.parseDocsPayload(bootLocalDocsRaw);
    if (local) {
      state.docs = local.docs;
      state.activeDocId = local.activeDocId;
      return;
    }

    // Not saved yet: the recovery store may still hold the drafts (reconcileWithRecoveryStore).
    var welcome = Core.createWelcomeDocument();
    state.docs = [welcome];
    state.activeDocId = welcome.id;
    bootNeedsFirstSave = true;
    bootMadeWelcome = true;
  }

  // Once booted, read the recovery copy; switch to it if it holds newer edits than the copy the
  // app booted from, as long as nothing has been edited yet. A fresh Welcome draft is saved
  // only after this, so it can never overwrite a recovery copy it has not read.
  function reconcileWithRecoveryStore() {
    return idbGet(STORAGE_DOCS_KEY).then(function (recoveryRaw) {
      var choice = StoragePolicy.chooseDocsPayload(bootLocalDocsRaw, recoveryRaw);
      if (choice.source === 'recovery' && state.undoStack.length === 0) {
        state.docs = choice.payload.docs;
        state.activeDocId = choice.payload.activeDocId;
        rememberDraftTexts();
        bootNeedsFirstSave = false;
        try {
          localStorage.setItem(STORAGE_DOCS_KEY, choice.raw);
        } catch (_) {
          // the recovery copy stays the only full copy; the next save reports it
        }
        renderPageBlocks();
        openWhereLeftOff();
        showToast('Your last words are here.');
        return 'recovery';
      }
      if (bootNeedsFirstSave) {
        bootNeedsFirstSave = false;
        saveToStorage();
      }
      return choice.source;
    });
  }

  function loadWritingLog() {
    try {
      state.writingLog = WritingLog.parse(localStorage.getItem(STORAGE_LOG_KEY));
    } catch (_) {
      state.writingLog = WritingLog.empty();
    }
  }

  function saveWritingLog() {
    try {
      localStorage.setItem(STORAGE_LOG_KEY, WritingLog.serialize(state.writingLog));
    } catch (_) {
      // the day's words stay in this tab; the next save tries again
    }
  }

  /** The log shown: this device's, with every other signed-in device's added up (W12b; src/log-sync.js). */
  function shownLog(own) {
    var log = own || state.writingLog;
    return state.otherLogs.length ? LogSync.merge(log, state.otherLogs) : log;
  }

  /** Add the words just written to today, then move the bar and, once a day, celebrate the goal. */
  function logWordsWritten(docId, words) {
    var now = new Date();
    loadWritingLog(); // another window may have written since
    var next = WritingLog.record(state.writingLog, docId, words, now, state.settings.dailyGoal);
    if (next === state.writingLog) return;
    if (state.sprint) state.sprint = Sprints.addWords(state.sprint, words);
    state.writingLog = next;
    if (state.settings.goalConfetti && WritingLog.dueCelebration(shownLog(next), state.settings.dailyGoal, now)) {
      state.writingLog = WritingLog.celebrate(next, now);
      showConfetti();
    }
    saveWritingLog();
    renderGoalBar();
  }

  /** The 2 px bar across the top of the page: today's words against the goal, shown only with a goal and the bar on. */
  function renderGoalBar() {
    var bar = el('goalBar');
    if (!bar) return;
    var goal = state.settings.dailyGoal;
    var shown = goal > 0 && state.settings.goalBar;
    bar.classList.toggle('wo-hidden', !shown);
    if (!shown) return;
    var words = WritingLog.wordsOn(shownLog(), new Date());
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

  /** The calendar's two ways in, the count popover and the Tools menu, shown only with it turned on. */
  function renderChainEntryPoints() {
    ['chainCalendarBtn', 'menuChainCalendar'].forEach(function (id) {
      if (el(id)) el(id).classList.toggle('wo-hidden', !state.settings.chainCalendar);
    });
  }

  function openChainCalendar(trigger) {
    var now = new Date();
    chainMonth = { year: now.getFullYear(), month: now.getMonth() };
    closeAllPopoversExcept(null);
    // Days logged before each day kept its goal take today's, once (the owner's choice, issue #26).
    loadWritingLog();
    var stamped = WritingLog.stampGoals(state.writingLog, state.settings.dailyGoal);
    if (stamped !== state.writingLog) {
      state.writingLog = stamped;
      saveWritingLog();
    }
    renderChainCalendar();
    openAccessibleModal('chainModal', trigger);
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

  /** One day of the grid: its number, its mark, whether it rested, was frozen or is today, and its milestones. */
  function chainDayCell(day, h, todayKey, marks, log) {
    var td = document.createElement('td');
    var info = h.days[day.key] || { mark: '', rest: false, frozen: false };
    var dayOfWeek = new Date(day.key + 'T12:00:00').getDay();
    var rest = info.rest || (!h.days[day.key] && state.settings.chainRestDays.indexOf(dayOfWeek) !== -1);
    var span = document.createElement('span');
    span.className = 'wo-chain-day';
    span.setAttribute('data-day', day.key);
    span.textContent = String(day.day);
    span.classList.toggle('wo-chain-outside', !day.inMonth);
    if (info.mark) span.classList.add('wo-chain-' + info.mark);
    span.classList.toggle('wo-chain-rest', rest);
    span.classList.toggle('wo-chain-frozen', info.frozen);
    span.classList.toggle('wo-chain-today', day.key === todayKey);
    if (day.key === todayKey) span.setAttribute('aria-current', 'date');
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
    var log = shownLog();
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
    setChainOptions(WritingChain.options(state.settings));
    syncChainSettingsFields();
    saveSettings();
  }

  function restDaysChecked() {
    return Array.prototype.filter.call(document.querySelectorAll('[data-rest-day]'), function (box) {
      return box.checked;
    }).map(function (box) { return Number(box.getAttribute('data-rest-day')); });
  }

  function bindChainCalendar() {
    el('settingChainCalendar').addEventListener('change', function (e) {
      state.settings.chainCalendar = Boolean(e.target.checked);
      saveSettings();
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
    el('closeChainBtn').addEventListener('click', function () { closeAccessibleModal('chainModal'); });
  }

  // Sprints (slice K3): a 15, 25 or 45-minute timer with a slim bar, ending in a one-line result logged to the day.
  var sprintTimer = null;

  /** The sprint's two ways in, the count popover and the Tools menu, shown only with sprints turned on. */
  function renderSprintEntryPoints() {
    ['sprintBtn', 'menuSprint'].forEach(function (id) {
      if (el(id)) el(id).classList.toggle('wo-hidden', !state.settings.sprints);
    });
  }

  /** Count what has been typed but not yet saved, so it lands on the right side of a sprint's start or end. */
  function flushWordsWritten() {
    var doc = activeDoc();
    if (doc) noteDraftEdit(doc);
  }

  function startSprint(minutes) {
    flushWordsWritten();
    state.sprint = Sprints.start(minutes, Date.now());
    clearInterval(sprintTimer);
    sprintTimer = setInterval(tickSprint, 1000);
    closeAccessibleModal('sprintModal');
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
      loadWritingLog(); // another window may have written since
      state.writingLog = WritingLog.addSprint(state.writingLog, entry);
      saveWritingLog();
    }
    state.sprintResult = Sprints.result(entry, sprint.minutes);
    showToast(state.sprintResult);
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

  function renderSprintDialog() {
    var running = Boolean(state.sprint);
    el('sprintChoices').classList.toggle('wo-hidden', running);
    el('sprintStopBtn').classList.toggle('wo-hidden', !running);
    var status = state.sprintResult ? 'Last: ' + state.sprintResult : 'Write for a set time; the words you add are counted.';
    if (running) status = Sprints.clock(Sprints.left(state.sprint, Date.now())) + ' left · ' + state.sprint.words + (state.sprint.words === 1 ? ' word' : ' words');
    el('sprintStatus').textContent = status;
  }

  function openSprintDialog(trigger) {
    closeAllPopoversExcept(null);
    flushWordsWritten();
    renderSprintDialog();
    openAccessibleModal('sprintModal', trigger);
  }

  function bindSprints() {
    el('settingSprints').addEventListener('change', function (e) {
      state.settings.sprints = Boolean(e.target.checked);
      saveSettings();
    });
    el('sprintBtn').addEventListener('click', function () { openSprintDialog(el('statsPillBtn')); });
    el('menuSprint').addEventListener('click', function () { openSprintDialog(el('toolsMenuBtn')); });
    document.querySelectorAll('[data-sprint-minutes]').forEach(function (button) {
      button.addEventListener('click', function () { startSprint(Number(button.getAttribute('data-sprint-minutes'))); });
    });
    el('sprintStopBtn').addEventListener('click', function () {
      if (state.sprint) endSprint();
      closeAccessibleModal('sprintModal');
    });
    el('closeSprintBtn').addEventListener('click', function () { closeAccessibleModal('sprintModal'); });
  }

  // The keep-going nudge (slice K3): after a pause in writing the page's edges slowly dim; typing brings them back.
  var nudgeTimer = null;

  function liftNudge() {
    clearTimeout(nudgeTimer);
    el('nudgeEdges').classList.remove('wo-nudge-dim');
  }

  /** Writing in the page or the source view: the page comes back, and the pause is waited for again. */
  function noteWriting(e) {
    var target = e.target;
    if (!target || !(el('pageView').contains(target) || target.id === 'sourceTextarea')) return;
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
      saveSettings();
    });
    el('settingNudgeAfter').addEventListener('change', function (e) {
      state.settings.nudgeAfter = Sprints.normalizePause(e.target.value);
      e.target.value = String(state.settings.nudgeAfter);
      saveSettings();
    });
  }

  // Milestones and the weekly recap (slice K4).

  /** A draft's title, for a milestone or the recap; '' for a draft no longer here. */
  function draftTitle(docId) {
    for (var i = 0; i < state.docs.length; i += 1) {
      if (state.docs[i].id === docId) return Shelf.title(state.docs[i].title);
    }
    return '';
  }

  /** On the first open of a week, one recap card of last week, with the recap on and a week to show. */
  function maybeShowRecap() {
    if (!state.settings.weeklyRecap) return;
    var now = new Date();
    loadWritingLog(); // another window may have shown it since
    if (!Milestones.recapDue(shownLog(), now)) return;
    var recap = Milestones.recap(shownLog(), now);
    if (!recap) return;
    state.writingLog = WritingLog.recapShown(state.writingLog, now);
    saveWritingLog();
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
      saveSettings();
    });
    el('settingWeeklyRecap').addEventListener('change', function (e) {
      state.settings.weeklyRecap = Boolean(e.target.checked);
      saveSettings();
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
    try {
      return LeftOff.parse(localStorage.getItem(STORAGE_PLACE_KEY));
    } catch (_) {
      return LeftOff.parse(null);
    }
  }

  /** Writes the book when it changed (`next` is not `book`). */
  function keepPlaces(book, next) {
    if (next === book) return;
    try {
      localStorage.setItem(STORAGE_PLACE_KEY, LeftOff.serialize(next));
    } catch (_) {
      // the place is a convenience: without storage, drafts open as before
    }
  }

  /** The caret's offset into `editable`'s text, or -1 when the selection is elsewhere. */
  function caretOffsetIn(editable) {
    var sel = window.getSelection();
    if (!sel || !sel.rangeCount || !editable.contains(sel.focusNode)) return -1;
    var range = document.createRange();
    range.selectNodeContents(editable);
    range.setEnd(sel.focusNode, sel.focusOffset);
    return range.toString().length;
  }

  /** An edit in the page: the draft's place is kept, and the last line put away. */
  function keepEditPlace(e) {
    var editable = e.target && e.target.closest ? e.target.closest('#editorContainer .wo-editable') : null;
    if (!editable) return;
    fadeLeftOffNoteOnEdit();
    if (!state.settings.leftOff) return;
    var blockEl = editable.closest('.wo-block');
    var book = loadPlaces(); // another window may have written since
    keepPlaces(book, LeftOff.remember(book, state.activeDocId, blockEl.getAttribute('data-block-id'), caretOffsetIn(editable)));
  }

  function forgetPlace(docId) {
    var book = loadPlaces();
    keepPlaces(book, LeftOff.forget(book, docId));
  }

  /** The caret at `offset` characters into `editable`'s text. */
  function placeCaretAt(editable, offset) {
    var walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT);
    var left = offset;
    var node = walker.nextNode();
    while (node && left > node.nodeValue.length) {
      left -= node.nodeValue.length;
      node = walker.nextNode();
    }
    var range = document.createRange();
    if (node) range.setStart(node, left);
    else range.selectNodeContents(editable);
    range.collapse(Boolean(node));
    editable.focus();
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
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
    placeCaretAt(editable, place.offset);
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

  /** With the switch on, the open draft's caret goes to its last edit, and its last line shows. */
  function openWhereLeftOff() {
    hideLeftOffNote();
    if (!state.settings.leftOff) return;
    var place = LeftOff.placeIn(loadPlaces(), state.activeDocId, pageBlocks());
    if (place && caretToPlace(place)) showLeftOffNote(place);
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
      state.settings.leftOff = Boolean(e.target.checked);
      forgetLeftOffWhenOff();
      saveSettings();
    });
  }

  /** With where you left off turned off (here or from the account), its note goes and the place kept is forgotten. */
  function forgetLeftOffWhenOff() {
    if (state.settings.leftOff) return;
    hideLeftOffNote();
    try {
      localStorage.removeItem(STORAGE_PLACE_KEY);
    } catch (_) {
      // nothing kept to forget
    }
  }


  // The starter (slice K6): three cards dealt on the page, only when the author asks.
  var starter = { hand: [], picked: null, made: null, asking: null };

  /** The starter's two ways in on the page, the Starter button and the Tools menu, shown only with it turned on. */
  function renderStarterEntryPoints() {
    ['starterBtn', 'menuStarter'].forEach(function (id) {
      if (el(id)) el(id).classList.toggle('wo-hidden', !state.settings.starter);
    });
    if (!state.settings.starter) putStarterAway();
  }

  function loadKeptStarters() {
    try {
      return Starter.parse(localStorage.getItem(STORAGE_STARTERS_KEY));
    } catch (_) {
      return Starter.parse(null);
    }
  }

  function saveKeptStarters(book) {
    try {
      localStorage.setItem(STORAGE_STARTERS_KEY, Starter.serialize(book));
      return true;
    } catch (_) {
      return false;
    }
  }

  function blockText(b) {
    return b.variants[b.activeVariant] || '';
  }

  /** The drafts as the starter reads them: words, and the passages set aside in Overflow as plain text (K6b). */
  function draftsForStarter() {
    return state.docs.map(function (d) {
      var overflow = (d.overflow || []).map(function (c) {
        return { id: c.id, text: Core.stripMarkdownFormatting(c.text || '') };
      });
      return { id: d.id, title: d.title, words: Core.computeDocumentStats(d).activeWords, updatedAt: d.updatedAt, overflow: overflow };
    });
  }

  /** Whether an AI provider is set up to be asked: a provider with a key, or a local Ollama. */
  function aiReady() {
    var s = state.settings;
    return Boolean(s.provider && s.provider !== 'none' && (aiKeyParam() || s.provider === 'ollama'));
  }

  /** Three new cards on the page, none of the last three where it can be helped. */
  function dealStarter() {
    if (!state.settings.starter) return;
    closeAllPopoversExcept(null);
    starter.hand = Starter.deal({
      today: new Date(),
      drafts: draftsForStarter(),
      customerWords: state.settings.customerWords,
      activeId: state.activeDocId,
      random: Math.random,
      previous: starter.hand.map(function (c) { return c.id; })
    });
    starter.picked = null;
    starter.made = null;
    el('starterAnswer').value = '';
    el('starterDeal').classList.remove('wo-hidden');
    renderStarter();
    var first = el('starterCards').querySelector('.wo-starter-card');
    if (first) first.focus();
    if (typeof el('starterDeal').scrollIntoView === 'function') el('starterDeal').scrollIntoView({ block: 'nearest' });
  }

  /** The cards put away, the answer with them; true if they were out. Focus inside them goes back to the text. */
  function putStarterAway() {
    var deal = el('starterDeal');
    if (!deal || deal.classList.contains('wo-hidden')) return false;
    var hadFocus = deal.contains(document.activeElement);
    deal.classList.add('wo-hidden');
    starter.picked = null;
    starter.made = null;
    el('starterAnswer').value = '';
    if (hadFocus) {
      var doc = activeDoc();
      var last = doc && doc.blocks[doc.blocks.length - 1];
      if (last) focusBlock(state.activeBlockId || last.id, true);
    }
    return true;
  }

  function starterCardButton(card) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'wo-starter-card' + (card.asks ? ' is-question' : '');
    b.setAttribute('data-starter-id', card.id);
    b.setAttribute('aria-pressed', starter.picked && starter.picked.id === card.id ? 'true' : 'false');
    starterCardFace(b, card);
    b.addEventListener('click', function () { pickStarter(card); });
    return b;
  }

  function starterCardFace(b, card) {
    [['wo-starter-tag', card.tag], ['wo-starter-topic', card.topic], ['wo-starter-why', card.why]].forEach(function (part) {
      var span = document.createElement('span');
      span.className = part[0];
      span.textContent = part[1];
      b.appendChild(span);
    });
  }

  function renderStarterCards() {
    var box = el('starterCards');
    box.textContent = '';
    starter.hand.forEach(function (card) { box.appendChild(starterCardButton(card)); });
    if (aiReady()) box.appendChild(starterAskButton());
  }

  /** The fourth card, with an AI key set (K6b): it asks AI for three more, only when clicked. */
  function starterAskButton() {
    var asking = starter.asking === starter.hand;
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'starterAskAi';
    b.className = 'wo-starter-card is-ask';
    b.disabled = asking;
    starterCardFace(b, {
      tag: 'Asked of AI · only when you ask',
      topic: asking ? 'Asking AI…' : 'Ask AI for three more',
      why: 'Uses your AI key. Nothing you have written is sent.'
    });
    b.addEventListener('click', askAiForStarters);
    return b;
  }

  function aiCards() {
    return el('starterCards').querySelectorAll('[data-starter-id^="ai-"]');
  }

  /**
   * Three more cards from AI, in place of any it dealt before. The prompt names only the cards on
   * the table from the built-in list, the time of year and the questions; none of the author's
   * writing is sent. Cards put away or dealt again meanwhile are left as they are.
   */
  async function askAiForStarters() {
    var hand = starter.hand;
    var prompt = Starter.aiPrompt(hand, new Date());
    starter.asking = hand;
    renderStarterCards();
    var more = null;
    try {
      more = Starter.fromAi(await Core.requestAiText({
        provider: state.settings.provider,
        apiKey: aiKeyParam(),
        model: state.settings.model,
        baseUrl: state.settings.baseUrl,
        azure: aiAzure()
      }, prompt.system, prompt.user, aiTransport()));
    } catch (_) {
      more = null;
    }
    if (starter.asking === hand) starter.asking = null;
    if (starter.hand !== hand || el('starterDeal').classList.contains('wo-hidden')) return;
    var got = Boolean(more && more.length);
    if (got) starter.hand = hand.filter(function (c) { return c.source !== 'ai'; }).concat(more);
    renderStarterCards();
    (got ? aiCards()[0] : el('starterAskAi')).focus();
    showToast(aiStartersNote(more));
  }

  function aiStartersNote(more) {
    if (!more) return 'AI didn’t answer: nothing changed';
    return more.length ? 'Three more from AI' : 'AI sent nothing to use: try again';
  }

  function pickStarter(card) {
    starter.picked = card;
    starter.made = null;
    el('starterAnswer').value = '';
    renderStarter();
    if (card.asks) el('starterAnswer').focus();
    else el('starterCards').querySelector('[data-starter-id="' + card.id + '"]').focus();
  }

  /** What the detail shows: the starter made from the answer, else the picked card, else for a question its example. */
  function shownStarter() {
    if (starter.made) return starter.made;
    var p = starter.picked;
    if (!p || !p.asks) return p;
    return Starter.fromAnswer(p, el('starterAnswer').value) || Starter.fromAnswer(p, p.example);
  }

  function renderStarterDetail() {
    var p = starter.picked;
    el('starterDetail').classList.toggle('wo-hidden', !p);
    if (!p) return;
    var asking = Boolean(p.asks) && !starter.made;
    el('starterAnswerBox').classList.toggle('wo-hidden', !asking);
    el('starterQuestion').textContent = p.asks ? p.topic : '';
    el('starterAnswer').placeholder = p.example || '';
    var s = shownStarter();
    el('starterLeadLabel').textContent = s.becomes ? 'Becomes (' + s.becomes + ')' : 'Angle';
    el('starterLead').textContent = s.becomes ? s.title : s.angle;
    el('starterFirst').textContent = s.first;
    el('starterShape').textContent = s.shape;
    el('starterActions').classList.toggle('wo-hidden', asking);
    el('starterUseBtn').textContent = s.draftId ? 'Open the draft' : 'Use this: put the title in';
    el('starterBothBtn').classList.toggle('wo-hidden', Boolean(s.draftId));
  }

  function renderStarterKept() {
    var book = loadKeptStarters();
    var list = el('starterKeptList');
    el('starterKeptBtn').textContent = 'Kept for later (' + book.kept.length + ')';
    list.textContent = '';
    book.kept.forEach(function (k) {
      var li = document.createElement('li');
      var title = document.createElement('span');
      title.className = 'wo-starter-kept-title';
      title.textContent = k.title + (k.answer ? ' (your answer: “' + k.answer + '”)' : '');
      li.appendChild(title);
      li.appendChild(keptButton('Open', 'Open kept starter: ' + k.title, function () { openKeptStarter(k); }));
      li.appendChild(keptButton('Delete', 'Delete kept starter: ' + k.title, function () { deleteKeptStarter(k.id); }));
      list.appendChild(li);
    });
  }

  function keptButton(label, aria, onClick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'wo-btn wo-btn-ghost wo-btn-xs';
    b.textContent = label;
    b.setAttribute('aria-label', aria);
    b.addEventListener('click', onClick);
    return b;
  }

  function renderStarter() {
    renderStarterCards();
    renderStarterDetail();
    renderStarterKept();
  }

  /** A kept starter opened in the detail, with its actions; its card is not one of the three. */
  function openKeptStarter(k) {
    starter.picked = k;
    starter.made = null;
    renderStarter();
    el('starterUseBtn').focus();
  }

  function deleteKeptStarter(id) {
    saveKeptStarters(Starter.remove(loadKeptStarters(), id));
    renderStarterKept();
    el('starterKeptBtn').focus();
    showToast('Kept starter deleted');
  }

  function turnAnswer() {
    var made = Starter.fromAnswer(starter.picked, el('starterAnswer').value);
    if (!made) {
      el('starterAnswer').focus();
      return;
    }
    starter.made = made;
    renderStarterDetail();
    el('starterUseBtn').focus();
  }

  function keepStarter() {
    var s = shownStarter();
    var book = loadKeptStarters(); // another window may have written since
    var next = Starter.keep(book, s, new Date());
    if (next !== book && !saveKeptStarters(next)) {
      showToast('Could not keep it: this browser is not saving');
      return;
    }
    renderStarterKept();
    showToast('Kept for later');
  }

  /**
   * The starter put to use: its title (and with `withFirst` its first line) in the open draft when
   * the draft is blank, otherwise in a new draft, so nothing written is replaced. An unfinished
   * draft's card opens that draft.
   */
  function useStarter(withFirst) {
    var s = shownStarter();
    putStarterAway();
    if (s.draftId) {
      switchDraft(s.draftId);
      return;
    }
    var doc = activeDoc();
    var blank = Starter.isBlank(doc.blocks.map(function (b) { return { type: b.type, text: blockText(b) }; }));
    if (!blank) {
      createNewDraft();
      doc = activeDoc();
    }
    var body = Core.createBlock('p', [withFirst ? s.first : '']);
    doc.title = s.title;
    doc.blocks = [Core.createBlock('h1', [s.title]), body];
    renderPageBlocks();
    renderDraftsList();
    focusBlock(body.id, true);
    saveToStorage();
    showToast(blank ? 'Starter put in' : 'Starter put in a new draft');
  }

  /** Typing in the text or the title puts the cards away. */
  function putStarterAwayOnTyping(e) {
    var t = e.target;
    if (t && (t.id === 'docTitleInput' || (t.closest && t.closest('#editorContainer')))) putStarterAway();
  }

  /*
   * A law a week (issue #166, ML1; logic in src/law-week.js, ADR 0026): an opt-in 22-week course in
   * Ries & Trout's laws (src/marketing-laws.js). Its start date and notes are a setting that syncs
   * with the shelves; turned off, the notes stay.
   */
  var LawWeek = globalThis.WriteOnLawWeek;
  var MarketingLaws = globalThis.WriteOnMarketingLaws;

  function lawWeekNow() {
    return LawWeek.current(state.settings.lawWeek, new Date());
  }

  function setLawWeek(list) {
    state.settings.lawWeek = LawWeek.list(list);
    saveSettings();
    renderLawWeek();
    syncSoon();
  }

  function renderLawWeekLine() {
    var now = lawWeekNow();
    el('lawWeekLine').classList.toggle('wo-hidden', !now);
    el('lawWeekLine').textContent = now ? now.line : '';
  }

  /** The week's one question in the Lab, while the course is on and this draft has the checks on. */
  function renderLabLawWeek(checksOn) {
    var ask = checksOn ? LawWeek.question(state.settings.lawWeek, new Date()) : null;
    el('labLawWeek').classList.toggle('wo-hidden', !ask);
    el('labLawWeekText').textContent = ask ? 'Week ' + ask.week + ' · ' + ask.text : '';
    el('labLawWeekSource').textContent = ask ? 'after ' + ask.source : '';
  }

  function renderLawWeek() {
    renderLawWeekLine();
    el('settingLawWeek').checked = LawWeek.isOn(state.settings.lawWeek);
    renderLabLawWeek(Brief.checksOn(ensureDocMeta(activeDoc())));
    if (!el('lawWeekModal').classList.contains('wo-hidden')) renderLawWeekModal();
  }

  function renderLawWeekModal() {
    var now = lawWeekNow();
    if (!now) {
      closeAccessibleModal('lawWeekModal');
      return;
    }
    el('lawWeekWhere').textContent = now.line;
    el('lawWeekLaw').classList.toggle('wo-hidden', now.finished);
    el('lawWeekDone').classList.toggle('wo-hidden', !now.finished);
    if (now.finished) return;
    el('lawWeekTitle').textContent = now.law.title;
    el('lawWeekText').textContent = now.law.line;
    var list = el('lawWeekQuestions');
    list.innerHTML = '';
    now.law.questions.forEach(function (q) {
      var li = document.createElement('li');
      li.textContent = q;
      list.appendChild(li);
    });
    el('lawWeekExercise').textContent = 'Ten minutes: ' + now.law.exercise;
    if (document.activeElement !== el('lawWeekNote')) el('lawWeekNote').value = now.note;
  }

  /** The course's exercise or notes as a new, ordinary draft; the draft open stays as it is. */
  function openLawWeekDraft(made, message) {
    closeAccessibleModal('lawWeekModal');
    createNewDraft();
    var doc = activeDoc();
    doc.title = made.title;
    doc.blocks = made.blocks.map(function (b) { return Core.createBlock(b.type, [b.text]); });
    renderPageBlocks();
    renderDraftsList();
    focusBlock(doc.blocks[doc.blocks.length - 1].id, true);
    saveToStorage();
    showToast(message);
  }

  function bindLawWeek() {
    el('lawWeekCredit').textContent = 'After ' + MarketingLaws.CREDIT + ': ' + MarketingLaws.BOOK + '. In Write_On’s own words.';
    el('settingLawWeek').addEventListener('change', function (e) {
      var list = state.settings.lawWeek;
      setLawWeek(e.target.checked ? LawWeek.begin(list, new Date()) : LawWeek.stop(list));
    });
    el('lawWeekLine').addEventListener('click', function () {
      renderLawWeekModal();
      openAccessibleModal('lawWeekModal', el('lawWeekLine'));
    });
    el('closeLawWeekBtn').addEventListener('click', function () { closeAccessibleModal('lawWeekModal'); });
    el('lawWeekNote').addEventListener('input', function (e) {
      var now = lawWeekNow();
      if (now && now.law) setLawWeek(LawWeek.withNote(state.settings.lawWeek, now.law.id, e.target.value));
    });
    el('lawWeekExerciseBtn').addEventListener('click', function () {
      openLawWeekDraft(LawWeek.exercise(lawWeekNow()), 'This week’s exercise is in a new draft');
    });
    el('lawWeekNotesBtn').addEventListener('click', function () {
      openLawWeekDraft(LawWeek.notesDraft(state.settings.lawWeek), 'Your notes on the laws are in a new draft');
    });
    el('lawWeekAgainBtn').addEventListener('click', function () {
      setLawWeek(LawWeek.begin(state.settings.lawWeek, new Date()));
      showToast('A law a week starts again: your notes are kept');
    });
    el('settingLawWeek').checked = LawWeek.isOn(state.settings.lawWeek);
  }

  function bindStarter() {
    el('settingStarter').addEventListener('change', function (e) {
      state.settings.starter = Boolean(e.target.checked);
      saveSettings();
    });
    el('starterBtn').addEventListener('click', dealStarter);
    el('menuStarter').addEventListener('click', dealStarter);
    el('starterDealBtn').addEventListener('click', dealStarter);
    el('starterCloseBtn').addEventListener('click', putStarterAway);
    el('starterTurnBtn').addEventListener('click', turnAnswer);
    el('starterAnswer').addEventListener('input', renderStarterDetail);
    el('starterAnswer').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        turnAnswer();
      }
    });
    el('starterUseBtn').addEventListener('click', function () { useStarter(false); });
    el('starterBothBtn').addEventListener('click', function () { useStarter(true); });
    el('starterKeepBtn').addEventListener('click', keepStarter);
    el('starterKeptBtn').addEventListener('click', function () {
      var open = el('starterKeptList').classList.toggle('wo-hidden') === false;
      el('starterKeptBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    document.addEventListener('input', putStarterAwayOnTyping);
  }

  function syncSprintSettingsFields() {
    el('settingSprints').checked = state.settings.sprints;
    el('settingNudge').checked = state.settings.nudge;
    el('settingNudgeAfter').value = String(state.settings.nudgeAfter);
    el('settingMilestones').checked = state.settings.milestones;
    el('settingWeeklyRecap').checked = state.settings.weeklyRecap;
    el('settingLeftOff').checked = state.settings.leftOff;
    el('settingStarter').checked = state.settings.starter;
    el('settingLawWeek').checked = LawWeek.isOn(state.settings.lawWeek);
  }

  function saveSettings() {
    try {
      var rawSet = JSON.stringify(settingsForPersistence());
      localStorage.setItem(STORAGE_SETTINGS_KEY, rawSet);
      idbPut(STORAGE_SETTINGS_KEY, rawSet).catch(function () {});
      syncScriptableState();
    } catch (_) {
      // ignore
    }
    applySettingsToDom();
    noteAiChoice(); // the hosted app, signed in: the provider and model go to the account (W11)
    noteGoals(); // the hosted app, signed in: Goals & habits go to the account (W12a)
  }

  var VALID_THEMES = ['system', 'light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  var VALID_FONTS = ['serif', 'sans', 'mono', 'alegreya', 'source-sans', 'inter-mono'];

  function hashSeed(str) {
    var s = String(str || '');
    var h = 0;
    for (var i = 0; i < s.length; i += 1) {
      h = (h * 31 + s.charCodeAt(i)) | 0;
    }
    return Math.abs(h) % 6;
  }

  function ensureDocMeta(doc) {
    if (!doc) return {};
    if (!doc.meta || typeof doc.meta !== 'object') {
      doc.meta = {};
    }
    if (typeof doc.meta.targetWords !== 'number') doc.meta.targetWords = 0;
    if (!doc.meta.botOptions || typeof doc.meta.botOptions !== 'object') doc.meta.botOptions = {};
    if (typeof doc.meta.overflowNotes !== 'string') doc.meta.overflowNotes = '';
    if (!doc.meta.images || typeof doc.meta.images !== 'object') doc.meta.images = {};
    if (!doc.meta.sessionStats || typeof doc.meta.sessionStats !== 'object') {
      doc.meta.sessionStats = { drafted: 0, ghosted: 0, settled: 0 };
    }
    if (!Array.isArray(doc.meta.historySnapshots)) doc.meta.historySnapshots = [];
    return doc.meta;
  }

  /**
   * A Time-Lapse snapshot of the draft as it is; one that
   * matches the last is skipped unless `keepSame`. Every snapshot is kept (writing help item 8,
   * ADR 0009): past the recent ones, the oldest move to this device's archive.
   */
  function recordHistorySnapshot(label, keepSame) {
    var doc = activeDoc();
    if (!doc) return;
    var meta = ensureDocMeta(doc);
    var live = doc.blocks;
    var blocksJson = JSON.stringify(live);
    var last = meta.historySnapshots.length ? meta.historySnapshots[meta.historySnapshots.length - 1] : null;
    if (!keepSame && last && last.blocksJson === blocksJson) return;
    meta.historySnapshots.push({
      id: Core.nextId('hist'),
      label: label || 'Edit milestone',
      timestamp: Date.now(),
      words: Core.computeDocumentStats({ blocks: live, meta: meta }).activeWords,
      blocksJson: blocksJson
    });
    archiveOldSnapshots(doc);
  }

  /* Each draft's archive of older snapshots, in IndexedDB beside the recovery copy (ADR 0009). */

  function snapshotArchiveRead(docId) {
    return idbGet(Snapshots.archiveKey(docId)).then(Snapshots.parse);
  }

  /** The draft's archived snapshots, read once and then kept in memory. */
  function loadSnapshotArchive(docId) {
    if (!state.snapshotArchives[docId]) {
      state.snapshotArchives[docId] = snapshotArchiveRead(docId);
    }
    return state.snapshotArchives[docId];
  }

  /** One archive write at a time, so two never read the same old list. */
  function queueSnapshotWork(work) {
    state.snapshotQueue = state.snapshotQueue.then(work, work);
    return state.snapshotQueue;
  }

  function writeSnapshotArchive(docId, list) {
    return idbPut(Snapshots.archiveKey(docId), Snapshots.serialize(list)).then(function () {
      state.snapshotArchives[docId] = Promise.resolve(list);
      return list;
    });
  }

  /**
   * Snapshots past the recent ones go to the archive, and leave the draft only once written there.
   * Where the archive can't be written they stay with the draft: none is dropped, and the writer is told once.
   */
  function archiveOldSnapshots(doc) {
    if (!Snapshots.overflow(doc.meta.historySnapshots).archive.length) return state.snapshotQueue;
    return queueSnapshotWork(function () {
      var moving = Snapshots.overflow(doc.meta.historySnapshots).archive;
      if (!moving.length) return null;
      return loadSnapshotArchive(doc.id).then(function (archived) {
        return writeSnapshotArchive(doc.id, Snapshots.merge(archived, moving));
      }).then(function () {
        doc.meta.historySnapshots = Snapshots.without(doc.meta.historySnapshots, moving);
        scheduleSave();
        checkStorageSpace();
      }, function () {
        state.snapshotArchives[doc.id] = null;
        warnOnce('archive', 'Older snapshots can’t be moved to this device’s database, so they stay with the draft. Nothing is dropped, but storage may fill: you can set a time limit for snapshots in Settings.');
      });
    });
  }

  /** Every snapshot of the draft, archived and recent, oldest first. */
  function allSnapshotsOf(doc, archived) {
    return Snapshots.merge(archived, ensureDocMeta(doc).historySnapshots);
  }

  function warnOnce(kind, message) {
    if (!message || state.storageWarned[kind]) return;
    state.storageWarned[kind] = true;
    showToast(message);
  }

  /** A warning before the browser's storage for the page is full, where the browser can say how full it is. */
  function checkStorageSpace() {
    var storage = typeof navigator !== 'undefined' ? navigator.storage : null;
    if (!storage || typeof storage.estimate !== 'function') return Promise.resolve(0);
    return storage.estimate().then(function (est) {
      var percent = Snapshots.fullness(est.usage, est.quota);
      warnOnce('device', Snapshots.fullWarning(percent, 'device'));
      return percent;
    }, function () { return 0; });
  }

  /** The optional time limit (Settings): older snapshots go, from the draft and its archive; the newest stays. */
  function applySnapshotLimit() {
    var days = state.settings.snapshotKeepDays;
    if (!days) return Promise.resolve(false);
    var now = Date.now();
    return Promise.all(state.docs.map(function (doc) {
      return queueSnapshotWork(function () {
        return loadSnapshotArchive(doc.id).then(function (archived) {
          var kept = Snapshots.prune(allSnapshotsOf(doc, archived), days, now);
          var gone = Snapshots.without(allSnapshotsOf(doc, archived), kept);
          if (!gone.length) return false;
          doc.meta.historySnapshots = Snapshots.without(doc.meta.historySnapshots, gone);
          var left = Snapshots.without(archived, gone);
          return (left.length === archived.length ? Promise.resolve() : writeSnapshotArchive(doc.id, left)).then(function () { return true; });
        });
      });
    })).then(function (changed) {
      if (changed.indexOf(true) !== -1) saveToStorage();
      return changed.indexOf(true) !== -1;
    });
  }

  function forgetSnapshotArchive(docId) {
    delete state.snapshotArchives[docId];
    return queueSnapshotWork(function () {
      return idbDelete(Snapshots.archiveKey(docId)).catch(function () {});
    });
  }

  /**
   * Before the first change of a new day, a "Start of day" snapshot of the draft as it stands, so
   * Today's Ink can tell what changed today (slice U3). Kept even when it matches the last snapshot,
   * since typing between snapshots leaves the last one behind. Checked once per draft per day.
   */
  function ensureStartOfDay() {
    var doc = activeDoc();
    if (!doc || state.timelapse) return;
    var day = TodaysInk.dayStart(Date.now());
    if (state.startOfDayChecked[doc.id] === day) return;
    state.startOfDayChecked[doc.id] = day;
    if (TodaysInk.needsStartOfDay(ensureDocMeta(doc).historySnapshots, day)) {
      recordHistorySnapshot(TodaysInk.START_LABEL, true);
      state.sessionStarted[doc.id] = true;
    }
    ensureStartOfSession(doc);
  }

  /**
   * Before the first change in each writing session (this page's life), a "Start of session"
   * snapshot, so the session's work can be compared (writing help item 8). A Start of day taken
   * at the same change stands for it.
   */
  function ensureStartOfSession(doc) {
    if (state.sessionStarted[doc.id]) return;
    state.sessionStarted[doc.id] = true;
    recordHistorySnapshot(Snapshots.SESSION_LABEL, true);
  }

  /** Today's Ink: { [blockId]: true } for each paragraph of the open draft changed today. */
  function todaysInkBlocks() {
    var doc = activeDoc();
    if (!doc) return {};
    return TodaysInk.todaysInk({
      blocks: doc.blocks,
      createdAt: doc.createdAt,
      snapshots: ensureDocMeta(doc).historySnapshots,
      sessionTouched: state.sessionTouchedBlocks,
      now: Date.now()
    });
  }

  function markSessionActivity(blockId, kind) {
    var doc = activeDoc();
    if (!doc) return;
    var meta = ensureDocMeta(doc);
    if (kind && typeof meta.sessionStats[kind] === 'number') {
      meta.sessionStats[kind] += 1;
    } else if (kind) {
      meta.sessionStats[kind] = 1;
    }
    if (blockId) state.sessionTouchedBlocks[blockId] = true;
  }

  var THEME_COLORS = {
    light: '#faf8f5',
    dark: '#161513',
    'jason-midnight': '#070a1e',
    'gwilym-light': '#fffff8',
    'gwilym-dark': '#161614'
  };

  function isTouchDevice() {
    if (typeof navigator !== 'undefined') {
      if (Number(navigator.maxTouchPoints) > 1) return true;
      if (/iPad|iPhone|iPod/i.test(navigator.userAgent || '')) return true;
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      try {
        if (window.matchMedia('(pointer: coarse)').matches) return true;
      } catch (_) {
        // ignore
      }
    }
    return false;
  }

  function syncOpenDrawersLayout() {
    var openCount = (state.overflowOpen ? 1 : 0) + (state.labOpen ? 1 : 0) + (state.outlineOpen ? 1 : 0);
    document.documentElement.setAttribute('data-open-drawers', String(openCount));
    if (el('minOverflowBtn')) {
      el('minOverflowBtn').classList.toggle('is-active', Boolean(state.overflowOpen));
    }
  }

  function syncFaviconForColorScheme(forceDark) {
    var fav = el('woFavicon');
    var lightLink = el('woFaviconLight');
    var darkLink = el('woFaviconDark');
    if (!fav || !lightLink || !darkLink) return;
    var hasMatchMedia = typeof window !== 'undefined' && typeof window.matchMedia === 'function';
    if (typeof forceDark !== 'boolean' && !hasMatchMedia) return;
    var isDark = typeof forceDark === 'boolean'
      ? forceDark
      : Boolean(window.matchMedia('(prefers-color-scheme: dark)').matches);
    var targetHref = isDark ? darkLink.getAttribute('href') : lightLink.getAttribute('href');
    if (targetHref && fav.getAttribute('href') !== targetHref) {
      fav.setAttribute('href', targetHref);
    }
    fav.setAttribute('data-active-scheme', isDark ? 'dark' : 'light');
  }

  /** The system's dark: as the desktop app tells it, else as the page's media query says. */
  function systemPrefersDark() {
    if (typeof state.systemDark === 'boolean') return state.systemDark;
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function applySettingsToDom() {
    var html = document.documentElement;
    var chosenTheme = VALID_THEMES.indexOf(state.settings.theme) !== -1 ? state.settings.theme : 'light';
    var theme = SettingsView.resolveTheme(chosenTheme, systemPrefersDark());
    var font = VALID_FONTS.indexOf(state.settings.font) !== -1 ? state.settings.font : 'serif';
    // DR7: a marker no longer offered draws as its nearest; its stored value is left as it is.
    var hl = SettingsView.markerDrawn(state.settings.highlight);
    if (!hl) {
      hl = theme === 'gwilym-light' || theme === 'gwilym-dark' ? 'dotted' : 'squiggle';
      state.settings.highlight = hl;
    }
    var chrome = state.settings.chrome === 'minimal' ? 'minimal' : 'full';
    var mode = currentViewMode();
    // Spelling underlines are a check's findings: they show only in Review (slice 16).
    var spellEnabled = state.settings.spellcheck !== false && ViewMode.shows(mode, 'spelling');

    html.setAttribute('data-theme', theme);
    html.setAttribute('data-font', font);
    html.setAttribute('data-hl', hl);
    checkChoice('settingTheme', chosenTheme);
    checkChoice('settingHighlight', hl);
    html.setAttribute('data-chrome', chrome);
    html.setAttribute('data-spellcheck', spellEnabled ? 'on' : 'off');
    html.setAttribute('data-touch', isTouchDevice() ? 'true' : 'false');
    syncPointerMode();
    renderViewMode(mode);
    html.setAttribute('data-spine', state.spineView ? 'on' : 'off');
    html.setAttribute('data-todays-ink', state.todaysInk ? 'on' : 'off');
    html.style.setProperty('--wo-editor-size', (Number(state.settings.fontSize) || 19) + 'px');
    html.style.setProperty('--wo-ghost-opacity', String(Math.max(0.35, Math.min(0.8, (Number(state.settings.ghostOpacity) || 58) / 100))));
    html.setAttribute('data-high-contrast', state.settings.highContrast ? 'on' : 'off');
    renderGoalBar();
    renderChainEntryPoints();
    renderSprintEntryPoints();
    renderStarterEntryPoints();
    syncOpenDrawersLayout();

    if (el('pageView')) {
      el('pageView').setAttribute('spellcheck', spellEnabled ? 'true' : 'false');
    }
    if (el('docTitleInput')) {
      el('docTitleInput').setAttribute('spellcheck', spellEnabled ? 'true' : 'false');
      el('docTitleInput').spellcheck = spellEnabled;
    }
    if (el('editorContainer')) {
      var editables = el('editorContainer').querySelectorAll('.wo-editable');
      for (var ei = 0; ei < editables.length; ei += 1) {
        editables[ei].setAttribute('spellcheck', spellEnabled ? 'true' : 'false');
        editables[ei].spellcheck = spellEnabled;
      }
    }
    if (
      state._lastElectronSpellcheck !== spellEnabled &&
      window.electronAPI &&
      typeof window.electronAPI.setSpellcheck === 'function'
    ) {
      state._lastElectronSpellcheck = spellEnabled;
      window.electronAPI.setSpellcheck(spellEnabled);
    }

    var themeMeta = el('themeColorMeta');
    if (themeMeta) {
      themeMeta.setAttribute('content', THEME_COLORS[theme] || '#faf8f5');
    }

    var hasElectronWin = Boolean(window.electronAPI && typeof window.electronAPI.windowAction === 'function');
    if (el('minimalHud')) el('minimalHud').classList.toggle('wo-hidden', chrome !== 'minimal');
    keepFocusTimeTicking(chrome === 'minimal');
    if (el('framelessSettingRow')) el('framelessSettingRow').classList.toggle('wo-hidden', !hasElectronWin);
    placeWindowControls(hasElectronWin && Boolean(state.settings.frameless), chrome === 'minimal');
    syncTitleBarColors(theme);

    if (Audio) Audio.setEnabled(Boolean(state.settings.audio));

    if (el('chromeToggleBtn')) {
      el('chromeToggleBtn').classList.toggle('is-active', chrome === 'minimal');
    }
    if (el('spineViewBtn')) el('spineViewBtn').classList.toggle('is-active', Boolean(state.spineView));
    if (el('earPassBtn')) el('earPassBtn').classList.toggle('is-active', Boolean(state.earState.active));

    var trimTag = el('labTrimSourceTag');
    if (trimTag) {
      var usingAi =
        state.settings.provider &&
        state.settings.provider !== 'none' &&
        (aiKeyParam() || state.settings.provider === 'ollama');
      trimTag.textContent = usingAi ? state.settings.provider.toUpperCase() : 'Offline';
    }
  }

  function baseName(p) {
    if (!p) return '';
    return String(p).split(/[\\/]/).pop();
  }

  function safeFilename(title, ext) {
    var clean = Shelf.title(title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return (clean || 'write-on-draft') + '.' + ext;
  }

  /* --------------------------------------------------------------------------
   * Inline DOM Rendering & Serialization
   * ------------------------------------------------------------------------*/

  function createEditableContent(block) {
    var spellOn = state.settings.spellcheck !== false;
    var editable = document.createElement('div');
    editable.className = 'wo-editable';
    editable.setAttribute('contenteditable', 'true');
    editable.setAttribute('spellcheck', spellOn ? 'true' : 'false');
    editable.spellcheck = spellOn;
    editable.setAttribute('data-block-id', block.id);
    editable.setAttribute('role', 'textbox');
    editable.setAttribute('aria-multiline', 'true');
    var blockPosition = findBlockIndex(activeDoc(), block.id) + 1;
    var blockKind = BLOCK_KINDS[block.type] || 'Paragraph';
    editable.setAttribute('aria-label', blockKind + ' ' + Math.max(1, blockPosition));
    if (block.type === 'code') {
      makeCodeEditable(editable, block);
      return editable;
    }
    if (block.type === 'h1') editable.setAttribute('data-placeholder', blockPosition === 1 ? Shelf.UNTITLED : 'Title…');
    else if (block.type === 'p') editable.setAttribute('data-placeholder', 'Write something…');

    renderBlockText(editable, block);
    return editable;
  }

  /**
   * A block's text on the page. A quote's typed opening and closing marks are kept on the editable
   * and not shown, as the page draws its own pair (U20, U22): the text, and so every export, keeps them.
   * Punctuation after the closing mark stays on screen, before the drawn mark.
   */
  function renderBlockText(editable, block) {
    var text = block.variants[block.activeVariant] || '';
    var parts = block.type === 'quote' ? Formats.quoteMarks(text) : null;
    keepQuoteMarks(editable, parts);
    renderRawVariantIntoElement(editable, parts ? parts.words + parts.tail : text);
  }

  var QUOTE_MARK_ATTRS = { open: 'data-quote-open', close: 'data-quote-close', tail: 'data-quote-tail' };

  function keepQuoteMarks(editable, parts) {
    Object.keys(QUOTE_MARK_ATTRS).forEach(function (key) {
      if (parts && parts[key]) editable.setAttribute(QUOTE_MARK_ATTRS[key], parts[key]);
      else editable.removeAttribute(QUOTE_MARK_ATTRS[key]);
    });
  }

  /** The opening mark a quote's editable keeps but doesn't show (U20); '' for anything else. */
  function hiddenQuoteMark(node) {
    return (node.getAttribute && node.getAttribute('data-quote-open')) || '';
  }

  /**
   * The Markdown shown at the end of a quote's editable with its kept closing mark put back (U22):
   * before the punctuation that followed it while that is still there, else after everything, as the
   * drawn mark shows. Anything else is returned as it is.
   */
  function withQuoteClosing(node, md) {
    var mark = node.getAttribute && node.getAttribute('data-quote-close');
    if (!mark) return md;
    var tail = node.getAttribute('data-quote-tail') || '';
    var cut = tail && spaced(md.slice(-tail.length)) === spaced(tail) ? md.length - tail.length : md.length;
    return md.slice(0, cut) + mark + md.slice(cut);
  }

  /**
   * Punctuation typed at the very end of a quote with a kept closing mark goes after that mark, as
   * the writer typed it (U22): “Gulls waited”. stays so. Words typed there go inside the marks.
   */
  function followQuoteClosing(editable, ev) {
    var tail = editable.getAttribute('data-quote-tail') || '';
    var typed = ev && ev.inputType === 'insertText' ? String(ev.data || '') : '';
    if (!editable.hasAttribute('data-quote-close') || !/^[.,;:!?\s]+$/.test(typed) || !isCaretAtEnd(editable)) return;
    if (spaced(serializeDomNodes(editable).slice(-(tail + typed).length)) !== spaced(tail + typed)) return;
    editable.setAttribute('data-quote-tail', tail + typed);
  }

  /** Text with the browser's no-break spaces (a space typed at the end of an editable) as spaces. */
  function spaced(text) {
    return text.replace(/\u00A0/g, ' ');
  }

  /** A quote's marks, just typed or with their words just deleted, hidden or shown again; the caret keeps its place. */
  function syncQuoteMarks(editable, text) {
    var parts = Formats.quoteMarks(text);
    var before = hiddenQuoteMark(editable);
    var same = Object.keys(QUOTE_MARK_ATTRS).every(function (key) {
      return (editable.getAttribute(QUOTE_MARK_ATTRS[key]) || '') === parts[key];
    });
    if (same) return;
    keepQuoteMarks(editable, parts);
    var shown = parts.words + parts.tail;
    if (serializeDomNodes(editable) === shown) return;
    var caret = caretOffsetIn(editable);
    renderRawVariantIntoElement(editable, shown);
    if (caret >= 0) placeCaretAt(editable, Math.max(0, caret + before.length - parts.open.length));
  }

  var BLOCK_KINDS = { h1: 'Heading', quote: 'Quotation', code: 'Code' };

  /*
   * A code block (slice M2): its text as it is, in monospace, nothing in it read as Markdown. The
   * text ends with one extra line break so an empty last line shows and takes the caret; codeText
   * leaves it out again.
   */
  function makeCodeEditable(editable, block) {
    editable.classList.add('wo-code');
    editable.setAttribute('spellcheck', 'false');
    editable.spellcheck = false;
    if (block.lang) editable.setAttribute('data-lang', block.lang);
    renderCodeInto(editable, block.variants[block.activeVariant] || '');
  }

  function renderCodeInto(editable, text) {
    editable.textContent = String(text) + '\n';
  }

  /** A code block's text from the page: line breaks as the browser left them, less the extra one at the end. */
  function codeText(editable) {
    function walk(node, first) {
      if (node.nodeType === 3) return node.nodeValue;
      if (node.tagName === 'BR') return '\n';
      var inner = Array.prototype.map.call(node.childNodes, function (c, i) { return walk(c, i === 0); }).join('');
      return /^(DIV|P)$/.test(node.tagName) && !first ? '\n' + inner : inner;
    }
    var text = walk(editable, true).replace(/[\u200B\u2060]/g, '');
    return text.slice(-1) === '\n' ? text.slice(0, -1) : text;
  }

  function appendFormattedRuns(parent, text) {
    var runs = Core.parseInlineRuns(text);
    var doc = activeDoc();
    var imgs = (doc && doc.meta && doc.meta.images) || {};
    for (var i = 0; i < runs.length; i += 1) {
      var r = runs[i];
      if (!r.text && !r.image && !r.math) continue;
      if (r.strike) {
        var struck = document.createElement('s');
        appendRun(struck, Object.assign({}, r, { strike: false }), imgs);
        parent.appendChild(struck);
      } else {
        appendRun(parent, r, imgs);
      }
    }
  }

  /** One run of words, a link, an equation or an image, as the page shows it. */
  function appendRun(parent, r, imgs) {
    if (r.math) {
      var mSpan = document.createElement('span');
      mSpan.className = 'wo-math' + (r.display ? ' is-display' : '');
      mSpan.setAttribute('contenteditable', 'false');
      mSpan.setAttribute('data-math-tex', encodeURIComponent(r.text));
      mSpan.setAttribute('data-math-display', r.display ? '1' : '0');
      mSpan.setAttribute(
        'title',
        (r.display ? '$$' + r.text + '$$' : '$' + r.text + '$') + ' — Click to edit equation'
      );
      mSpan.innerHTML = Core.renderLatex ? Core.renderLatex(r.text, Boolean(r.display)) : r.text;
      parent.appendChild(mSpan);
    } else if (r.image) {
      var rawSrc = String(r.src || '').trim();
      var rawAlt = String(r.alt || '');
      var imgId = rawSrc.indexOf('wo-img://') === 0 ? rawSrc.slice('wo-img://'.length) : '';
      var imgMeta = imgId && imgs[imgId] ? imgs[imgId] : null;
      var resolvedImgUrl =
        (imgMeta && imgMeta.dataUri) || (rawSrc && rawSrc.indexOf('wo-img://') !== 0 ? rawSrc : '');
      var iSpan = document.createElement('span');
      iSpan.className = 'wo-inline-image';
      iSpan.setAttribute('contenteditable', 'false');
      iSpan.setAttribute('data-img-src', encodeURIComponent(rawSrc));
      iSpan.setAttribute('data-img-alt', encodeURIComponent(rawAlt));
      iSpan.setAttribute('data-img-id', imgId);
      iSpan.setAttribute('data-card-width', (imgMeta && imgMeta.cardWidth) || 'regular');
      if (resolvedImgUrl) {
        var imgEl = document.createElement('img');
        imgEl.src = resolvedImgUrl;
        imgEl.alt = rawAlt;
        imgEl.draggable = false;
        iSpan.appendChild(imgEl);
      } else {
        var miss = document.createElement('span');
        miss.className = 'wo-inline-image-missing';
        miss.textContent = 'Missing image (' + rawSrc + ')';
        iSpan.appendChild(miss);
      }
      if (rawAlt.trim()) {
        var cap = document.createElement('span');
        cap.className = 'wo-inline-image-caption';
        cap.textContent = rawAlt;
        iSpan.appendChild(cap);
      }
      parent.appendChild(iSpan);
    } else if (r.link) {
      parent.appendChild(linkElement(r));
    } else if (r.code) {
      var code = document.createElement('code');
      code.textContent = r.text;
      parent.appendChild(code);
    } else if (r.hardBreak) {
      parent.appendChild(hardBreakElement());
    } else {
      parent.appendChild(styledWords(r));
    }
  }

  /** A hard line break on the page (slice M4): a br the writer knows from a browser's own. */
  function hardBreakElement() {
    var br = document.createElement('br');
    br.className = 'wo-br';
    return br;
  }

  /**
   * A run's words in their style (strong around em for both). An escaped mark (slice M3) is a
   * wo-esc span, so it is written back with its backslash.
   */
  function styledWords(r) {
    var node = document.createTextNode(r.text);
    if (r.escaped) {
      node = wrapIn('span', node);
      node.className = 'wo-esc';
    }
    if (r.italic) node = wrapIn('em', node);
    return r.bold ? wrapIn('strong', node) : node;
  }

  /**
   * A link on the page (slice M1): an anchor to its address when that is safe, opening in a new
   * tab, its words formatted as in the draft. The address as written is kept in data-href.
   */
  function linkElement(r) {
    var a = document.createElement('a');
    a.className = 'wo-link';
    a.setAttribute('data-href', r.href);
    var href = Links.safeHref(r.href);
    if (href) {
      a.setAttribute('href', href);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
      a.title = href;
    }
    appendFormattedRuns(a, r.text);
    var node = r.italic ? wrapIn('em', a) : a;
    return r.bold ? wrapIn('strong', node) : node;
  }

  function wrapIn(tag, child) {
    var wrap = document.createElement(tag);
    wrap.appendChild(child);
    return wrap;
  }

  function appendGhostDisplayRuns(parent, rawMd) {
    var tokens = Core.parseInlineTokens(rawMd);
    for (var i = 0; i < tokens.length; i += 1) {
      var tok = tokens[i];
      if (tok.kind === 'text') {
        appendFormattedRuns(parent, tok.value);
      } else if (tok.kind === 'alt') {
        appendFormattedRuns(parent, tok.options[tok.active] || '');
      } else if (tok.kind === 'ghost') {
        appendFormattedRuns(parent, tok.text);
      }
    }
  }

  function renderRawVariantIntoElement(editable, rawVariant) {
    editable.innerHTML = '';
    var tokens = Core.parseInlineTokens(rawVariant);

    for (var i = 0; i < tokens.length; i += 1) {
      var tok = tokens[i];
      if (tok.kind === 'text') {
        appendFormattedRuns(editable, tok.value);
      } else if (tok.kind === 'alt') {
        if (i === 0) editable.appendChild(document.createTextNode('\u200B'));
        var span = document.createElement('span');
        span.className = 'wo-alt';
        span.setAttribute('contenteditable', 'false');
        span.setAttribute('data-alt-id', tok.id);
        span.setAttribute('data-active', String(tok.active));
        span.setAttribute('data-seed', String(hashSeed(tok.options[0] || '')));
        span.setAttribute('data-options', encodeURIComponent(JSON.stringify(tok.options)));
        if (tok.chordGroup) {
          span.setAttribute('data-chord', tok.chordGroup);
        }

        var label = document.createElement('span');
        label.className = 'wo-alt-label';
        var displayOpt = Core.adaptOptionCaseForContext
          ? Core.adaptOptionCaseForContext(tokens, i, tok.options[tok.active] || '')
          : tok.options[tok.active] || '';
        appendFormattedRuns(label, displayOpt);

        var plainOpt = Core.stripMarkdownFormatting(displayOpt).trim();
        if (plainOpt && !/\s/.test(plainOpt)) {
          span.classList.add('wo-alt-nowrap');
        }

        var badge = document.createElement('sup');
        badge.className = 'wo-alt-badge';
        badge.textContent = tok.active + 1 + '/' + tok.options.length;

        var dotsWrap = document.createElement('span');
        dotsWrap.className = 'wo-alt-dots';
        dotsWrap.setAttribute('aria-hidden', 'true');
        dotsWrap.appendChild(document.createTextNode('\u2060'));
        for (var d = 0; d < tok.options.length; d += 1) {
          var dot = document.createElement('i');
          dot.className = 'wo-alt-dot';
          if (d === tok.active) {
            dot.classList.add('is-active');
            if (tok.active > 0) dot.classList.add('is-variation');
          }
          dotsWrap.appendChild(dot);
        }

        span.appendChild(label);
        span.appendChild(badge);
        span.appendChild(dotsWrap);
        if (tok.chordGroup) {
          var cTag = document.createElement('sup');
          cTag.className = 'wo-alt-chord-tag';
          cTag.textContent = '#' + tok.chordGroup;
          span.appendChild(cTag);
        }
        editable.appendChild(span);
        if (i === tokens.length - 1) editable.appendChild(document.createTextNode('\u200B'));
      } else if (tok.kind === 'ghost') {
        if (i === 0) editable.appendChild(document.createTextNode('\u200B'));
        var gSpan = document.createElement('span');
        gSpan.className = 'wo-ghost';
        gSpan.setAttribute('contenteditable', 'false');
        gSpan.setAttribute('data-ghost-id', tok.id);
        gSpan.setAttribute('data-ghost-text', encodeURIComponent(tok.text));
        appendGhostDisplayRuns(gSpan, tok.text);
        editable.appendChild(gSpan);
        if (i === tokens.length - 1) editable.appendChild(document.createTextNode('\u200B'));
      } else if (tok.kind === 'note') {
        editable.appendChild(noteSpan(tok));
        if (i === tokens.length - 1) editable.appendChild(document.createTextNode('\u200B'));
      } else if (tok.kind === 'newthought') {
        var nt = document.createElement('span');
        nt.className = 'wo-newthought';
        appendFormattedRuns(nt, tok.text);
        editable.appendChild(nt);
      }
    }
    Array.prototype.forEach.call(editable.querySelectorAll('.wo-ghost'), gapBesideGhost);
  }

  /**
   * One space beside a ghost goes into its own span, which Write hides with the ghost (DR4), so
   * "up front, {~~…~~} and" reads "up front, and" there. The page's text, and so the draft, is
   * unchanged: the span is read back as the space it holds.
   */
  function gapBesideGhost(ghost) {
    var prev = ghost.previousSibling;
    var next = ghost.nextSibling;
    var prevText = prev && prev.nodeType === 3 ? prev.nodeValue.replace(/\u200B/g, '') : '';
    var nextSpace = next && next.nodeType === 3 && next.nodeValue.charAt(0) === ' ';
    var gap = document.createElement('span');
    gap.className = 'wo-ghost-gap';
    gap.textContent = ' ';
    if (/ $/.test(prevText) && (nextSpace || !next)) {
      prev.nodeValue = prev.nodeValue.replace(/ (\u200B*)$/, '$1');
      ghost.parentNode.insertBefore(gap, ghost);
    } else if (!prevText && nextSpace) {
      next.nodeValue = next.nodeValue.slice(1);
      ghost.parentNode.insertBefore(gap, next);
    }
  }

  /**
   * A side note (numbered) or margin note on the page (writing help 14): one piece the caret steps
   * over, its words shown in the right margin, or inline under the line on a narrow screen. The
   * numbers are CSS counters, so they follow the page's order. Clicking it opens the note's editor.
   */
  function noteSpan(tok) {
    var span = document.createElement('span');
    span.className = 'wo-note wo-note-' + tok.style;
    span.setAttribute('contenteditable', 'false');
    span.setAttribute('data-note-style', tok.style);
    span.setAttribute('data-note-text', encodeURIComponent(tok.text));
    span.title = (tok.style === 'side' ? 'Side note' : 'Margin note') + ': click to edit';
    var ref = document.createElement('sup');
    ref.className = 'wo-note-ref';
    var body = document.createElement('span');
    body.className = 'wo-note-body';
    appendFormattedRuns(body, tok.text);
    span.appendChild(ref);
    span.appendChild(body);
    return span;
  }

  /**
   * Wrap the first use of phrase in the paragraph. A check's finding (outsideQuotes) never marks
   * words inside a quotation, which the checks leave alone.
   */
  function wrapPhraseMatchesInEditable(editable, phrase, className, titleText, outsideQuotes) {
    if (!editable || !phrase || phrase.length < 2) return;
    var textNodes = [];
    function collect(node) {
      if (node.nodeType === 3) {
        if (node.nodeValue) textNodes.push(node);
        return;
      }
      if (node.nodeType !== 1) return;
      if (
        node.classList &&
        (node.classList.contains('wo-alt') ||
          node.classList.contains('wo-ghost') ||
          node.classList.contains('wo-note') ||
          node.classList.contains('wo-math') ||
          node.classList.contains('wo-inline-image') ||
          node.classList.contains('wo-lens-mark') ||
          node.classList.contains('wo-trim-dim'))
      ) {
        return;
      }
      for (var c = 0; c < node.childNodes.length; c += 1) {
        collect(node.childNodes[c]);
      }
    }
    collect(editable);

    for (var i = 0; i < textNodes.length; i += 1) {
      var tn = textNodes[i];
      var val = tn.nodeValue || '';
      var idx = outsideQuotes ? Core.unquotedIndexOf(val, phrase) : val.indexOf(phrase);
      if (idx === -1 && !outsideQuotes) idx = val.toLowerCase().indexOf(phrase.toLowerCase());
      if (idx !== -1 && tn.parentNode) {
        var before = val.slice(0, idx);
        var mid = val.slice(idx, idx + phrase.length);
        var after = val.slice(idx + phrase.length);
        var wrap = document.createElement('span');
        wrap.className = className;
        wrap.textContent = mid;
        if (titleText) wrap.title = titleText;
        var parent = tn.parentNode;
        if (before) parent.insertBefore(document.createTextNode(before), tn);
        parent.insertBefore(wrap, tn);
        if (after) parent.insertBefore(document.createTextNode(after), tn);
        parent.removeChild(tn);
        return;
      }
    }
  }

  /** Dim each proposed cut in this block, as a ghost would be; the current one is also picked out. */
  function dimTrimCutsInBlock(editable, blockId) {
    state.trimProposals.forEach(function (cut, idx) {
      if (cut.blockId !== blockId) return;
      var current = idx === state.walkthroughIndex;
      wrapPhraseMatchesInEditable(editable, cut.phrase, 'wo-trim-dim' + (current ? ' wo-walk-spotlight' : ''), cut.reason || '');
    });
  }

  function applyDecorativeOverlaysToBlock(editable, block) {
    if (!editable || !block || block.type === 'hr') return;

    // 1. Spine View split (dim supporting sentences on paragraphs)
    if (state.spineView && block.type === 'p' && !block.ghosted) {
      var cleanPlain = Core.stripMarkdownFormatting(Core.resolveInlineClean(block.variants[block.activeVariant] || ''));
      var sents = Core.splitSentences(cleanPlain);
      if (sents.length >= 2 && editable.firstChild && editable.firstChild.nodeType === 3) {
        var firstSent = sents[0];
        var v = editable.firstChild.nodeValue || '';
        var endIdx = v.indexOf(firstSent);
        if (endIdx === 0 && v.length > firstSent.length) {
          var restVal = v.slice(firstSent.length);
          var leadSpan = document.createElement('span');
          leadSpan.className = 'wo-spine-lead';
          leadSpan.textContent = firstSent;
          var bodySpan = document.createElement('span');
          bodySpan.className = 'wo-spine-body';
          bodySpan.textContent = restVal;
          var origNode = editable.firstChild;
          editable.insertBefore(leadSpan, origNode);
          editable.insertBefore(bodySpan, origNode);
          editable.removeChild(origNode);
          for (var s = editable.childNodes.length - 1; s >= 0; s -= 1) {
            var sib = editable.childNodes[s];
            if (sib !== leadSpan && sib !== bodySpan && sib.nodeType === 3) {
              var bodyWrap = document.createElement('span');
              bodyWrap.className = 'wo-spine-body';
              editable.insertBefore(bodyWrap, sib);
              bodyWrap.appendChild(sib);
            }
          }
        }
      }
    }

    // 2. Lab Guide inline lens marks
    if (state.activeLabLenses && state.activeLabLenses.length > 0 && state.labLensReport) {
      state.labLensReport.findings.forEach(function (f) {
        if (f.blockId === block.id) {
          var lensLine = LabView.legend([f.lensId])[0];
          wrapPhraseMatchesInEditable(editable, f.phrase, 'wo-lens-mark ' + LabView.lensClass(f.lensId), lensLine ? lensLine.text + ': ' + f.message : f.message, true);
        }
      });
    }

    // 2b. Style Guide inline editorial marks
    if (state.activeStyleGuides && state.activeStyleGuides.length > 0 && state.styleReport && Array.isArray(state.styleReport.findings)) {
      state.styleReport.findings.forEach(function (f) {
        if (f.blockId === block.id && f.phrase) {
          var tip = (f.guideName || 'Style') + ': ' + (f.message || f.ruleLabel || '') + (f.suggestion ? ' -> ' + f.suggestion : '');
          wrapPhraseMatchesInEditable(editable, f.phrase, 'wo-lens-mark wo-style-mark ' + LabView.lensClass('style'), tip, true);
        }
      });
    }

    // 3. A trim's cuts, dimmed rather than rewritten, the one being walked through picked out
    if (state.walkthroughActive) dimTrimCutsInBlock(editable, block.id);

    // 4. Spoken-Ear Pass active sentence tracker
    if (state.earState && state.earState.active && state.earState.cues[state.earState.currentIndex]) {
      var curCue = state.earState.cues[state.earState.currentIndex];
      if (curCue.blockId === block.id) {
        wrapPhraseMatchesInEditable(editable, curCue.text, 'wo-ear-active');
      }
    }
  }

  /**
   * The Markdown of a paragraph's nodes, or of a piece of one. `standard` (a whole paragraph only)
   * writes bold and italic nested the standard way with the spaces outside the marks (slice M3);
   * a piece keeps its edge spaces inside, so pieces joined back together keep their looks.
   */
  function serializeDomNodes(rootNode, standard) {
    function walk(node) {
      if (node.nodeType === 3) {
        return (node.nodeValue || '').replace(/[\u200B\u2060]/g, '');
      }
      if (node.nodeType !== 1) return '';
      var tag = node.tagName;
      if (node.classList && node.classList.contains('wo-alt')) {
        var opts = [];
        try {
          opts = JSON.parse(decodeURIComponent(node.getAttribute('data-options') || '%5B%5D'));
        } catch (_) {
          opts = [];
        }
        var act = parseInt(node.getAttribute('data-active') || '0', 10) || 0;
        var chordGrp = node.getAttribute('data-chord') || null;
        var altTok = { kind: 'alt', options: opts, active: act };
        if (chordGrp) altTok.chordGroup = chordGrp;
        return Core.serializeInlineTokens([altTok]);
      }
      if (node.classList && node.classList.contains('wo-ghost')) {
        var gText = decodeURIComponent(node.getAttribute('data-ghost-text') || '');
        return '{~~' + gText + '~~}';
      }
      if (node.classList && node.classList.contains('wo-note')) {
        return Notes.markup(node.getAttribute('data-note-style'), decodeURIComponent(node.getAttribute('data-note-text') || ''));
      }
      if (node.classList && node.classList.contains('wo-math')) {
        var tex = decodeURIComponent(node.getAttribute('data-math-tex') || '');
        var isDisp = node.getAttribute('data-math-display') === '1';
        return isDisp ? '$$' + tex + '$$' : '$' + tex + '$';
      }
      if (node.classList && node.classList.contains('wo-inline-image')) {
        var imgSrc = decodeURIComponent(node.getAttribute('data-img-src') || '');
        var imgAlt = decodeURIComponent(node.getAttribute('data-img-alt') || '').replace(/[[\]\r\n]/g, ' ').trim();
        return '![' + imgAlt + '](' + imgSrc + ')';
      }
      if (tag === 'BR') return node.classList.contains('wo-br') ? '\\\n' : '';
      if (node.classList && node.classList.contains('wo-esc')) return Formats.escapeMarks(node.textContent);

      var inner = joinChildren(node);
      if (tag === 'A') return linkMarkdown(node, inner);
      if (tag === 'STRONG' || tag === 'B') {
        if (!inner) return '';
        if (!inner.trim()) return inner;
        return '**' + inner + '**';
      }
      if (tag === 'EM' || tag === 'I') {
        if (!inner) return '';
        if (!inner.trim()) return inner;
        return '*' + inner + '*';
      }
      if (tag === 'CODE') {
        if (!inner) return '';
        if (!inner.trim()) return inner;
        return Formats.codeSpan(inner);
      }
      if (tag === 'S' || tag === 'DEL' || tag === 'STRIKE') {
        if (!inner.trim()) return inner;
        return '~~' + inner + '~~';
      }
      if (node.classList && node.classList.contains('wo-newthought') && inner.trim()) return '[' + inner + ']{.newthought}';
      return inner;
    }

    /** A node's children's Markdown; bold (or italic) beside bold joins into one run, so a bold link in bold words stays **go [here](…)**. */
    function joinChildren(parent) {
      var out = '';
      var prevTag = '';
      for (var i = 0; i < parent.childNodes.length; i += 1) {
        var child = parent.childNodes[i];
        var md = walk(child);
        var tag = child.nodeType === 1 ? RUN_TAGS[child.tagName] || '' : '';
        var mark = tag === 'b' ? '**' : '*';
        out = tag && tag === prevTag && runsJoin(out, md, mark) ? out.slice(0, -mark.length) + md.slice(mark.length) : out + md;
        prevTag = tag;
      }
      return out;
    }

    /**
     * The paragraph as pieces for Emphasis.write (slice M3): its words with their bold and italic,
     * and everything else (links, code, escapes, notes, takes) as the Markdown walk writes for it.
     * Spans that only mark words (Find, the Lab, spelling) are looked through.
     */
    function flatten(parent, style, pieces) {
      for (var i = 0; i < parent.childNodes.length; i += 1) {
        var child = parent.childNodes[i];
        var tag = child.nodeType === 1 ? RUN_TAGS[child.tagName] : '';
        if (child.nodeType === 3) {
          pieces.push({ text: walk(child), bold: style.bold, italic: style.italic });
        } else if (tag) {
          flatten(child, { bold: style.bold || tag === 'b', italic: style.italic || tag === 'i' }, pieces);
        } else if (child.nodeType === 1 && !keptWhole(child)) {
          flatten(child, style, pieces);
        } else {
          pieces.push({ md: walk(child), bold: style.bold, italic: style.italic });
        }
      }
      return pieces;
    }

    var written = standard ? Emphasis.write(flatten(rootNode, { bold: false, italic: false }, []), Core.INLINE_ATOMS) : null;
    return written !== null ? written : joinChildren(rootNode);
  }

  var KEPT_WHOLE = ['wo-alt', 'wo-ghost', 'wo-note', 'wo-math', 'wo-inline-image', 'wo-esc', 'wo-newthought', 'wo-br'];
  var KEPT_WHOLE_TAGS = { A: true, CODE: true, S: true, DEL: true, STRIKE: true };

  /** Whether the writer keeps an element's Markdown whole rather than reading its words. */
  function keptWhole(node) {
    return KEPT_WHOLE_TAGS[node.tagName] || KEPT_WHOLE.some(function (c) { return node.classList.contains(c); });
  }

  var RUN_TAGS = { STRONG: 'b', B: 'b', EM: 'i', I: 'i' };

  /** Whether a run ending `out` and the next, `md`, both marked `mark` (and neither bold italic), join into one. */
  function runsJoin(out, md, mark) {
    return out.slice(-mark.length) === mark && md.slice(0, mark.length) === mark && out.slice(-3) !== '***' && md.slice(0, 3) !== '***';
  }

  /** A link's Markdown from the page: [words](address), brackets in the words escaped; its words alone when it has no address. */
  function linkMarkdown(node, inner) {
    var href = node.getAttribute('data-href') || node.getAttribute('href') || '';
    if (!href || !inner.trim()) return inner;
    return '[' + inner.replace(/([[\]])/g, '\\$1') + '](' + href + ')';
  }

  /**
   * Shift+Enter in a paragraph or quote (slice M4): a hard line break at the caret, in place of what
   * is selected, the caret after it. At the end, a plain br after it gives the new line its height;
   * the writer leaves that one out. Then the paragraph is stored as any edit stores it.
   */
  function insertHardBreak(editable) {
    var sel = window.getSelection();
    var range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
    if (!range || !editable.contains(range.startContainer)) return;
    pushUndoSnapshot();
    range.deleteContents();
    var br = hardBreakElement();
    range.insertNode(br);
    if (endsEditable(editable, br)) editable.appendChild(document.createElement('br'));
    var after = document.createRange();
    after.setStartAfter(br);
    after.collapse(true);
    sel.removeAllRanges();
    sel.addRange(after);
    editable.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertLineBreak' }));
  }

  /** Whether nothing that shows comes after node in the paragraph. */
  function endsEditable(editable, node) {
    var rest = document.createRange();
    rest.setStartAfter(node);
    rest.setEnd(editable, editable.childNodes.length);
    return rest.toString() === '' && !rest.cloneContents().querySelector('br, img, .wo-math, .wo-inline-image');
  }

  function serializeEditableDom(editable) {
    if (editable.classList && editable.classList.contains('wo-code')) return codeText(editable);
    var md = hiddenQuoteMark(editable) + withQuoteClosing(editable, serializeDomNodes(editable, true));
    return md.replace(/(\\\n)+$/, '');
  }

  /* --------------------------------------------------------------------------
   * Render Top-Level Views (Stats, Page Blocks, Drafts, Drawers)
   * ------------------------------------------------------------------------*/

  function updateBudgetAndSessionUi(doc, stats) {
    var meta = ensureDocMeta(doc);
    el('minOverflowCount').textContent = String(stats.overflowCount);

    var cap = Number(meta.targetWords) || 0;
    renderFocusLine(doc, stats.activeWords, cap, stats.activeChars);
    if (el('targetWordsInput') && document.activeElement !== el('targetWordsInput')) {
      el('targetWordsInput').value = cap > 0 ? String(cap) : '';
    }
    var statusEl = el('budgetStatusText');
    var guideBudgetBtn = el('guideBudgetTrimBtn');
    if (cap > 0) {
      var diff = stats.activeWords - cap;
      var msg =
        diff > 0
          ? diff + ' words over ' + cap + 'w cap'
          : Math.abs(diff) + ' words under ' + cap + 'w cap';
      if (statusEl) {
        statusEl.textContent = msg;
        statusEl.classList.toggle('is-over', diff > 0);
      }
      if (guideBudgetBtn) {
        guideBudgetBtn.classList.toggle('wo-hidden', diff <= 0);
        guideBudgetBtn.textContent = diff > 0 ? 'Cut to ' + cap + 'w (-' + diff + 'w)' : 'On Budget';
      }
    } else {
      if (statusEl) {
        statusEl.textContent = 'No target cap set';
        statusEl.classList.remove('is-over');
      }
      if (guideBudgetBtn) guideBudgetBtn.classList.add('wo-hidden');
    }

    if (el('sessionStatsText')) {
      var ss = meta.sessionStats || {};
      el('sessionStatsText').textContent =
        'Session: +' + (ss.drafted || 0) + ' edits · ' + (ss.ghosted || 0) + ' ghosted · ' + (ss.settled || 0) + ' kept';
    }
  }

  /**
   * Focus mode's quiet line (words, session time, words added, saved) and its hairline towards
   * the target. A draft's words are counted from when it is first shown in this session.
   */
  function renderFocusLine(doc, words, target, chars) {
    var session = state.focusSession;
    state.focusCount = { words: words, chars: chars };
    syncFocusCount();
    if (!(doc.id in session.startWords)) session.startWords[doc.id] = words;
    state.focusWords = words;
    var line = FocusView.focusLine({ words: words, startWords: session.startWords[doc.id], elapsedMs: Date.now() - session.startedAt });
    el('minWordsText').textContent = line.words;
    el('minSessionTime').textContent = line.time;
    el('minWordsAdded').textContent = line.added;
    syncFocusSaved();
    var hair = FocusView.targetLine(words, target);
    el('minTargetLine').classList.toggle('wo-hidden', !hair.shown);
    el('minTargetLine').classList.toggle('is-over', hair.over);
    el('minTargetLine').setAttribute('aria-valuenow', String(hair.percent));
    el('minTargetLine').setAttribute('aria-valuetext', hair.label);
    el('minTargetFill').style.width = hair.percent + '%';
  }

  /** Midnight blue's count line: the draft's words and characters, or the selection's. */
  function syncFocusCount() {
    var sel = window.getSelection ? window.getSelection() : null;
    var text = sel && !sel.isCollapsed && el('editorContainer').contains(sel.anchorNode) ? sel.toString() : '';
    var picked = text ? { words: Core.countWords(text), chars: text.length } : null;
    var count = el('minCountText');
    var line = FocusView.countLine(state.focusCount || {}, picked);
    count.textContent = line;
    count.setAttribute('aria-label', line);
    count.setAttribute('data-short', FocusView.shortCount(state.focusCount || {}, picked));
    syncFocusCountTitle();
  }

  /** A phone, where Midnight blue's count reads "162 w" (U18). */
  var FOCUS_PHONE_QUERY = '(max-width: 640px)';

  /** A phone in Midnight blue, where the count reads "162 w" and the leave button "Leave ×" (U18, U19). */
  function midnightPhone() {
    return document.documentElement.getAttribute('data-theme') === 'jason-midnight' &&
      typeof window.matchMedia === 'function' && window.matchMedia(FOCUS_PHONE_QUERY).matches;
  }

  /**
   * A tap on the count: on a phone in Midnight blue it shows the full count (U19, the dots step the
   * views there); elsewhere it steps the views, as since slice 16.
   */
  function onFocusCountTap() {
    if (!midnightPhone()) return commandActions.viewModeNext();
    var sel = window.getSelection ? window.getSelection() : null;
    var text = sel && !sel.isCollapsed && el('editorContainer').contains(sel.anchorNode) ? sel.toString() : '';
    showToast(FocusView.fullCount(state.focusCount || {}, text ? { words: Core.countWords(text), chars: text.length } : null));
  }

  /** The count's title: on a phone the full count, which it no longer shows; else the view, as before. */
  function syncFocusCountTitle() {
    var count = el('minCountText');
    var onPhone = typeof window.matchMedia === 'function' && window.matchMedia(FOCUS_PHONE_QUERY).matches;
    count.title = onPhone ? count.textContent : (count.getAttribute('data-view-title') || '');
  }

  /** The quiet line's "Saved", as the save status reads. */
  function syncFocusSaved() {
    var status = el('saveStatus').classList;
    el('minSavedText').textContent = FocusView.savedWord({ error: status.contains('is-error'), saving: !status.contains('is-saved') });
  }

  /** The session's time, kept current only while focus mode shows it. */
  function keepFocusTimeTicking(on) {
    if (!on) {
      clearInterval(state.focusTimer);
      state.focusTimer = null;
    } else if (!state.focusTimer) {
      state.focusTimer = setInterval(function () {
        el('minSessionTime').textContent = FocusView.duration(Date.now() - state.focusSession.startedAt);
      }, 30 * 1000);
    }
  }

  /** The toolbar's word pill: the count, and a meter filling towards the target when one is set. */
  function renderWordPill(words, target) {
    var pill = Toolbar.wordPill(words, target);
    el('statsSummaryText').textContent = pill.label;
    el('wordTargetText').textContent = pill.target;
    el('wordTargetText').classList.toggle('wo-hidden', !pill.target);
    el('wordMeter').classList.toggle('wo-hidden', !pill.target);
    el('wordMeter').classList.toggle('is-over', pill.over);
    el('wordMeterFill').style.width = (pill.fraction * 100).toFixed(2).replace(/\.?0+$/, '') + '%';
  }

  /**
   * The readability gauge in the word-count popover (src/readability.js, writing help item 5): reading
   * ease, grade and the average sentence of the paragraphs less the headings, and the three hardest,
   * each a button that shows it.
   */
  function renderReadability(doc) {
    var v = Readability.view(Readability.measure(bodyParagraphs(doc)), Preflight.numbered(doc.blocks));
    el('readabilityEmpty').classList.toggle('wo-hidden', !v.empty);
    el('readabilityScores').classList.toggle('wo-hidden', v.empty);
    el('readEase').textContent = v.ease;
    el('readEaseBand').textContent = v.easeBand ? 'Reading ease: ' + v.easeBand : 'Reading ease';
    el('readGrade').textContent = v.grade;
    el('readAverage').textContent = v.average;
    el('readabilityHardestTitle').classList.toggle('wo-hidden', !v.hardest.length);
    var list = el('readabilityHardest');
    list.textContent = '';
    v.hardest.forEach(function (h) {
      var item = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-btn wo-btn-ghost wo-btn-xs';
      btn.textContent = h.label;
      btn.title = 'Show paragraph ' + h.number;
      btn.addEventListener('click', function () {
        closeAllPopoversExcept(null);
        focusBlock(h.id);
        focusAndPulseBlock(h.id);
      });
      item.appendChild(btn);
      list.appendChild(item);
    });
  }

  function refreshStatsAndLabIndicators() {
    var doc = activeDoc();
    if (!doc) return;
    var stats = Core.computeDocumentStats(doc);
    renderWordPill(stats.activeWords, ensureDocMeta(doc).targetWords);
    el('statActiveWords').textContent = String(stats.activeWords);
    el('statReadingTime').textContent = stats.readingTimeMinutes + 'm';
    el('statSentences').textContent = String(stats.sentences);
    el('statActiveChars').textContent = String(stats.activeChars);
    el('statGhostedWords').textContent = String(stats.ghostedWords);
    el('statAlternatives').textContent = String(stats.alternativeCount);
    el('overflowBadge').textContent = String(stats.overflowCount);
    renderReadability(doc);

    updateBudgetAndSessionUi(doc, stats);

    state.labReport = Core.analyzeLab(doc);
    if (state.outlineOpen) renderOutlinePanel();
    var labCount = labWorthALook().length;
    el('labBadge').textContent = String(labCount);
    el('minLabCount').textContent = String(labCount);
    el('labToggleBtn').title = labButtonTitle(labCount);

    if (state.activeLabLenses && state.activeLabLenses.length > 0 && Core.analyzeLabGuideLenses) {
      state.labLensReport = Core.analyzeLabGuideLenses(doc, state.activeLabLenses);
      updateLabGuideLensBadges();
    } else {
      state.labLensReport = null;
    }

    if (state.craftAbstract && Core.analyzeAbstraction) {
      state.abstractReport = Core.analyzeAbstraction(doc);
    } else {
      state.abstractReport = [];
    }

    if (state.labOpen) {
      renderLabDrawer();
    }
    if (state.overflowOpen) {
      renderOverflowDrawer();
    }
    applyLabMarkersToBlocks();
    renderHandInk();
  }

  function applyLabMarkersToBlocks() {
    var container = el('editorContainer');
    if (!container) return;
    var severityByBlock = {};
    if (state.labOpen && state.labReport) {
      labWorthALook().forEach(function (f) {
        if (f.severity === 'high') {
          severityByBlock[f.blockId] = 'high';
        } else if (f.severity === 'warn' && severityByBlock[f.blockId] !== 'high') {
          severityByBlock[f.blockId] = 'warn';
        }
      });
    }
    var nodes = container.querySelectorAll('.wo-block');
    var ink = todaysInkBlocks();
    var inkFlags = [];
    for (var t = 0; t < nodes.length; t += 1) {
      inkFlags.push(Boolean(ink[nodes[t].getAttribute('data-block-id')]));
    }
    var inkRuns = TodaysInk.runs(inkFlags);
    for (var i = 0; i < nodes.length; i += 1) {
      var bid = nodes[i].getAttribute('data-block-id');
      var sev = severityByBlock[bid];
      var run = inkRuns[i];
      nodes[i].classList.toggle('is-lab-high', sev === 'high');
      nodes[i].classList.toggle('is-lab-warn', sev === 'warn');
      nodes[i].classList.toggle('is-session-touched', Boolean(state.sessionTouchedBlocks[bid]));
      nodes[i].classList.toggle('is-todays-ink', Boolean(run));
      nodes[i].classList.toggle('is-ink-start', Boolean(run && run.start));
      nodes[i].classList.toggle('is-ink-mid', Boolean(run && run.mid));
      nodes[i].classList.toggle('is-ink-end', Boolean(run && run.end));
      if (
        run &&
        !run.end &&
        typeof nodes[i].getBoundingClientRect === 'function' &&
        typeof nodes[i + 1].getBoundingClientRect === 'function'
      ) {
        var curRect = nodes[i].getBoundingClientRect();
        var nextRect = nodes[i + 1].getBoundingClientRect();
        var rawGap = nextRect.top - curRect.bottom;
        var gapPx = rawGap > 0 ? Math.round(rawGap + 2) + 'px' : '18px';
        nodes[i].style.setProperty('--wo-ink-gap', gapPx);
      } else {
        nodes[i].style.removeProperty('--wo-ink-gap');
      }
    }
  }

  var SHELF_NAMES = { drafts: 'Drafts', finished: 'Finished', deleted: 'Recently deleted' };
  var SHELF_EMPTY = { drafts: 'No drafts match.', finished: 'Nothing finished yet.', deleted: 'Nothing deleted in the last 30 days.' };

  /** The sidebar's list entries (WH17): Drafts, Finished and Recently deleted, with counts, the one shown marked. */
  function renderShelfButtons(counts) {
    var buttons = el('draftsShelves').querySelectorAll('[data-shelf]');
    for (var i = 0; i < buttons.length; i += 1) {
      var shelf = buttons[i].getAttribute('data-shelf');
      var n = shelf === 'drafts' ? 0 : counts[shelf];
      buttons[i].textContent = SHELF_NAMES[shelf] + (n ? ' (' + n + ')' : '');
      if (shelf === state.draftsShelf) buttons[i].setAttribute('aria-current', 'true');
      else buttons[i].removeAttribute('aria-current');
    }
  }

  /** The drafts sidebar (slice 4): one row per draft on the list shown (WH17) that the search keeps, the current one marked. */
  function renderDraftsList() {
    var list = el('draftsList');
    if (!list) return;
    renderLawWeekLine();
    var counts = Shelf.counts(state.docs);
    el('draftsCountLabel').textContent = 'Library (' + counts.drafts + ')';
    renderShelfButtons(counts);
    if (!state.draftsOpen) return;
    list.innerHTML = '';
    var now = Date.now();
    var shelf = state.draftsShelf;
    var query = el('draftsSearchInput').value;
    renderTagChips();
    var rows = Tags.filter(Drafts.filter(Shelf.on(state.docs, shelf).map(function (d) {
      var row = Drafts.summarize(d, Core.computeDocumentStats(d), Core.serializeCleanMarkdown(d), now);
      row.title = Shelf.title(d.title);
      row.doc = d;
      return row;
    }), query), state.draftTagFilter);
    var searching = Boolean(query.trim() || state.draftTagFilter.length);
    if (shelf === 'deleted') rows.forEach(function (r) { list.appendChild(deletedRow(r, now)); });
    else renderFolderGroups(list, rows, shelf, searching);
    if (!rows.length && !list.querySelector('.wo-folder')) {
      var none = document.createElement('p');
      none.className = 'wo-drawer-sub';
      none.textContent = searching ? 'No drafts match.' : SHELF_EMPTY[shelf];
      list.appendChild(none);
    }
  }

  /** Drafts and Finished (WH18): unfiled drafts at the top, then each folder as a group that opens and closes. */
  function renderFolderGroups(list, rows, shelf, searching) {
    var folders = Folders.list(state.settings.draftFolders, state.docs);
    var layout = Folders.group(rows, folders, {
      closed: state.settings.draftFoldersClosed,
      showEmpty: shelf === 'drafts',
      searching: searching
    });
    layout.loose.forEach(function (r) { appendDraftRow(list, r, shelf, folders); });
    layout.groups.forEach(function (g) {
      var box = document.createElement('section');
      box.className = 'wo-folder';
      box.setAttribute('aria-label', 'Folder ' + g.name);
      box.appendChild(folderHead(g));
      if (g.open) g.rows.forEach(function (r) { appendDraftRow(box, r, shelf, folders); });
      if (g.open && !g.rows.length) box.appendChild(draftSpan('wo-drawer-sub wo-folder-empty', 'No drafts in this folder.'));
      list.appendChild(box);
    });
  }

  function folderHead(g) {
    var head = document.createElement('div');
    head.className = 'wo-folder-head';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wo-folder-toggle';
    btn.setAttribute('aria-expanded', g.open ? 'true' : 'false');
    btn.textContent = (g.open ? '▾ ' : '▸ ') + g.name + ' (' + g.rows.length + ')';
    btn.addEventListener('click', function () { toggleFolderOpen(g.name); });
    head.appendChild(btn);
    head.appendChild(rowAction('×', 'Delete folder ' + g.name, function () { deleteFolder(g.name); }, 'wo-icon-btn wo-icon-btn-sm wo-draft-act'));
    return head;
  }

  /** The folder a draft is in, chosen on its row (WH18): "No folder" or one of the folders. */
  function folderPicker(r, folders) {
    var pick = document.createElement('select');
    pick.className = 'wo-draft-folder wo-draft-act';
    pick.setAttribute('aria-label', 'Folder for ' + r.title);
    pick.title = 'Move to a folder';
    [''].concat(folders).forEach(function (name) {
      var opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name || 'No folder';
      pick.appendChild(opt);
    });
    pick.value = Folders.folderOf(r.doc);
    pick.addEventListener('click', function (ev) { ev.stopPropagation(); });
    pick.addEventListener('change', function () { moveDraftToFolder(r.id, pick.value); });
    return pick;
  }

  function toggleFolderOpen(name) {
    state.settings.draftFoldersClosed = Folders.toggleClosed(state.settings.draftFoldersClosed, name);
    saveSettings();
    renderDraftsList();
  }

  function moveDraftToFolder(docId, folder) {
    var doc = draftById(docId);
    if (!doc) return;
    Folders.moveTo(doc, folder);
    saveToStorage();
    renderDraftsList();
  }

  function showNewFolderForm(show) {
    el('newFolderForm').classList.toggle('wo-hidden', !show);
    el('newFolderBtn').setAttribute('aria-expanded', show ? 'true' : 'false');
    el('newFolderInput').value = '';
    if (show) el('newFolderInput').focus();
  }

  /** "+ Folder": a new, empty folder at the end of the list. */
  function addFolder(typed) {
    var out = Folders.add(state.settings.draftFolders, typed);
    if (!out.name) return '';
    state.settings.draftFolders = out.folders;
    saveSettings();
    showNewFolderForm(false);
    state.draftsShelf = 'drafts';
    renderDraftsList();
    return out.name;
  }

  /** The folder's × (WH18): its drafts move to the top level, none is deleted; Undo puts the folder and its drafts back. */
  function deleteFolder(name) {
    var before = state.settings.draftFolders.slice();
    var out = Folders.remove(before, state.docs, name);
    state.settings.draftFolders = out.folders;
    saveSettings();
    saveToStorage();
    renderDraftsList();
    showToast('Folder deleted', {
      label: 'Undo',
      run: function () {
        state.settings.draftFolders = before;
        out.moved.forEach(function (id) {
          var doc = draftById(id);
          if (doc) Folders.moveTo(doc, name);
        });
        saveSettings();
        saveToStorage();
        renderDraftsList();
      }
    });
  }

  /** A draft's row, and its tag field below it while open (WH19). */
  function appendDraftRow(parent, r, shelf, folders) {
    parent.appendChild(draftRow(r, shelf, folders));
    if (state.tagsRowId === r.id) parent.appendChild(tagEditor(r.doc, true));
  }

  /** The drafts whose tags the chips count and suggest: every one not in Recently deleted. */
  function taggableDocs() {
    return state.docs.filter(function (d) { return Shelf.shelfOf(d) !== 'deleted'; });
  }

  /** The Drafts list's tag chips (WH19): each filters the list with the search box; Delete tag is in its
   *  context menu (DR2b). Only the tags of the drafts on the list shown (DR2), so a chosen tag the list
   *  doesn't use is dropped. */
  function renderTagChips() {
    var box = el('draftTagChips');
    var live = Shelf.on(state.docs, state.draftsShelf);
    state.draftTagFilter = Tags.keepUsed(state.draftTagFilter, live);
    var used = Tags.used(live);
    box.innerHTML = '';
    box.classList.toggle('wo-hidden', !used.length);
    used.forEach(function (u) {
      var item = draftSpan('wo-tag-chip', '');
      var btn = rowAction(u.name + ' (' + u.count + ')', 'Filter by tag ' + u.name, function () {
        state.draftTagFilter = Tags.toggle(state.draftTagFilter, u.name);
        renderDraftsList();
      }, 'wo-tag-filter');
      var chosen = Tags.toggle(state.draftTagFilter, u.name).length < state.draftTagFilter.length;
      btn.setAttribute('aria-pressed', chosen ? 'true' : 'false');
      item.appendChild(btn);
      bindChipMenu(item, btn, u.name);
      box.appendChild(item);
    });
  }

  /** A draft's tags with a × each, and a field to add more that suggests the tags already used (WH19). */
  function tagEditor(doc, onRow) {
    var title = Shelf.title(doc.title);
    var box = document.createElement('div');
    box.className = 'wo-tag-editor' + (onRow ? ' wo-tag-editor-row' : '');
    box.setAttribute('aria-label', 'Tags for this draft: ' + title);
    Tags.tagsOf(doc).forEach(function (t) {
      var item = draftSpan('wo-tag-chip', '#' + t);
      item.appendChild(rowAction('×', 'Remove tag ' + t + ' from ' + title, function () {
        Tags.removeFrom(doc, t);
        tagsChanged();
      }, 'wo-icon-btn wo-icon-btn-sm wo-tag-act'));
      box.appendChild(item);
    });
    var form = document.createElement('form');
    form.className = 'wo-tag-form';
    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'wo-tag-input';
    input.maxLength = 120;
    input.placeholder = 'Add a tag';
    input.setAttribute('aria-label', 'Add a tag to ' + title);
    input.setAttribute('list', 'tagSuggestions');
    input.addEventListener('focus', function () { fillTagSuggestions(doc); });
    input.addEventListener('click', function (ev) { ev.stopPropagation(); });
    form.appendChild(input);
    if (!onRow) input.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      ev.stopPropagation();
      closePageTags(ev);
    });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (!onRow && !input.value.trim()) { closePageTags(); return; }
      Tags.addTo(doc, input.value, Tags.used(state.docs).map(function (u) { return u.name; }));
      tagsChanged();
      var again = (onRow ? el('draftsList') : el('draftTags')).querySelector('.wo-tag-input');
      if (again) again.focus();
    });
    box.appendChild(form);
    return box;
  }

  function fillTagSuggestions(doc) {
    var list = el('tagSuggestions');
    list.innerHTML = '';
    Tags.suggest(taggableDocs(), doc).forEach(function (t) {
      var opt = document.createElement('option');
      opt.value = t;
      list.appendChild(opt);
    });
  }

  /** After tags change: stored, the Drafts list and the page's tag bar drawn again. */
  function tagsChanged() {
    saveToStorage();
    renderDraftsList();
    renderPageTags();
  }

  /** The row's tag button: opens its tag field, or closes it. */
  function toggleRowTags(docId) {
    state.tagsRowId = state.tagsRowId === docId ? null : docId;
    renderDraftsList();
    var field = el('draftsList').querySelector('.wo-tag-editor-row .wo-tag-input');
    if (field) field.focus();
  }

  /** The page's tags (DR9): one quiet line, "#council #roads", while the draft has tags; a click or tap
   *  on it, or the palette, opens the editor in place, which Esc, Enter on an empty field or a press
   *  outside close back to the line. */
  function renderPageTags() {
    var bar = el('draftTags');
    var doc = activeDoc();
    var tags = doc ? Tags.tagsOf(doc) : [];
    var editing = Boolean(doc) && state.tagsOnPageId === doc.id;
    bar.classList.toggle('wo-hidden', !editing && !tags.length);
    bar.innerHTML = '';
    if (editing) bar.appendChild(tagEditor(doc, false));
    else if (tags.length) bar.appendChild(pageTagsLine(tags));
  }

  function pageTagsLine(tags) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wo-page-tags-line';
    btn.appendChild(draftSpan('wo-page-tags-text', tags.map(function (t) { return '#' + t; }).join(' ')));
    btn.setAttribute('aria-label', 'Tags: ' + tags.join(', ') + '. Edit');
    btn.addEventListener('click', openPageTags);
    return btn;
  }

  /** "Tags for this draft" (the palette), or the line: the page's tag editor, with its field ready. */
  function openPageTags() {
    var doc = activeDoc();
    if (!doc) return;
    state.tagsOnPageId = doc.id;
    renderPageTags();
    el('draftTags').querySelector('.wo-tag-input').focus();
  }

  /** The editor back to the line; the focus to the line when it was in the editor. */
  function closePageTags(ev) {
    if (!state.tagsOnPageId) return;
    if (ev) ev.preventDefault();
    var bar = el('draftTags');
    var hadFocus = bar.contains(document.activeElement);
    state.tagsOnPageId = null;
    renderPageTags();
    var line = bar.querySelector('.wo-page-tags-line');
    if (hadFocus && line) line.focus();
  }

  /** A press outside the page's open tag editor closes it. */
  function closePageTagsOutside(ev) {
    if (state.tagsOnPageId && !el('draftTags').contains(ev.target)) closePageTags();
  }

  /** A tag chip's Delete tag (WH19; in its context menu since DR2b): the tag comes off every draft, none is deleted; Undo puts it back. */
  function deleteTag(name) {
    var had = Tags.removeEverywhere(state.docs, name);
    tagsChanged();
    showToast('Tag deleted', {
      label: 'Undo',
      run: function () {
        had.forEach(function (h) {
          var doc = draftById(h.id);
          if (doc) Tags.addTo(doc, h.tag);
        });
        tagsChanged();
      }
    });
  }

  function showShelf(shelf) {
    state.draftsShelf = SHELF_NAMES[shelf] ? shelf : 'drafts';
    renderDraftsList();
  }

  function rowAction(text, label, run, className) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className || 'wo-btn wo-btn-ghost wo-btn-xs wo-draft-act';
    btn.title = label.split(':')[0];
    btn.setAttribute('aria-label', label);
    btn.textContent = text;
    btn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      run();
    });
    return btn;
  }

  /* DR2b: a small menu by a button, for a row's `…` (by touch) and a tag chip's context menu. Its
   * items are { label, run } or { label, items } for a menu inside it (Folder ▸); `checked` marks
   * the current choice, `danger` a delete. Esc, Tab and a tap outside close it, and focus goes back
   * to the button; an action closes it and, unless the action took the focus, does the same. */
  var popupMenu = null;

  function openPopupMenu(anchor, label, items) {
    closePopupMenu(false);
    var box = document.createElement('div');
    box.className = 'wo-menu wo-context-menu wo-popup-menu';
    box.setAttribute('role', 'menu');
    box.setAttribute('aria-label', label);
    box.addEventListener('keydown', popupMenuKey);
    document.body.appendChild(box);
    popupMenu = { box: box, anchor: anchor, label: anchor.getAttribute('aria-label') };
    if (anchor.hasAttribute('aria-expanded')) anchor.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', popupMenuOutside, true);
    fillPopupMenu(items);
  }

  function fillPopupMenu(items) {
    var box = popupMenu.box;
    box.innerHTML = '';
    items.forEach(function (item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-menu-item' + (item.danger ? ' wo-menu-danger' : '');
      btn.setAttribute('role', 'checked' in item ? 'menuitemradio' : 'menuitem');
      if ('checked' in item) btn.setAttribute('aria-checked', item.checked ? 'true' : 'false');
      btn.textContent = (item.checked ? '✓ ' : '') + item.label;
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (item.items) fillPopupMenu(item.items());
        else runPopupItem(item.run);
      });
      box.appendChild(btn);
    });
    placePopupMenu(box, popupMenu.anchor);
    box.querySelector('.wo-menu-item').focus();
  }

  function runPopupItem(run) {
    var label = popupMenu.label;
    closePopupMenu(false);
    run();
    var active = document.activeElement;
    if (active && active !== document.body && document.contains(active)) return;
    var again = sidebarButton(label);
    if (again) again.focus();
  }

  /** The Drafts sidebar's button with this label, after the list was drawn again. */
  function sidebarButton(label) {
    return Array.prototype.filter.call(el('draftsSidebar').querySelectorAll('button'), function (b) {
      return b.getAttribute('aria-label') === label;
    })[0];
  }

  function closePopupMenu(refocus) {
    var open = popupMenu;
    if (!open) return;
    popupMenu = null;
    document.removeEventListener('pointerdown', popupMenuOutside, true);
    open.box.remove();
    if (open.anchor.hasAttribute('aria-expanded')) open.anchor.setAttribute('aria-expanded', 'false');
    var back = document.contains(open.anchor) ? open.anchor : sidebarButton(open.label);
    if (refocus && back) back.focus();
  }

  function popupMenuOutside(ev) {
    if (!popupMenu.box.contains(ev.target) && !popupMenu.anchor.contains(ev.target)) closePopupMenu(false);
  }

  function popupMenuKey(ev) {
    var step = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
    if (step) {
      ev.preventDefault();
      var items = Array.prototype.slice.call(popupMenu.box.querySelectorAll('.wo-menu-item'));
      var at = items.indexOf(document.activeElement);
      items[(at + step + items.length) % items.length].focus();
      return;
    }
    if (ev.key !== 'Escape' && ev.key !== 'Tab') return;
    ev.preventDefault();
    ev.stopPropagation();
    closePopupMenu(true);
  }

  /** Under the button, its right edge at the button's, kept inside the window (above it if there's no room below). */
  function placePopupMenu(box, anchor) {
    var r = anchor.getBoundingClientRect();
    var w = box.offsetWidth;
    var h = box.offsetHeight;
    var top = r.bottom + 4 + h > window.innerHeight - 8 ? r.top - 4 - h : r.bottom + 4;
    box.style.left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)) + 'px';
    box.style.top = Math.max(8, top) + 'px';
  }

  /** A chip's menu (DR2b): Delete tag, by right-click, Shift+F10 or the menu key, and by a long-press
   *  (iOS Safari fires no contextmenu for one); the tap that ends a long-press doesn't also filter. */
  function bindChipMenu(item, filter, name) {
    var press = { timer: 0, x: 0, y: 0, swallow: false };
    function open() {
      openPopupMenu(filter, 'Tag ' + name, [{ label: 'Delete tag ' + name, danger: true, run: function () { deleteTag(name); } }]);
    }
    function cancel() { clearTimeout(press.timer); }
    item.addEventListener('contextmenu', function (ev) {
      ev.preventDefault();
      cancel();
      open();
    });
    item.addEventListener('pointerdown', function (ev) {
      cancel();
      press.swallow = false;
      if (ev.pointerType !== 'touch') return;
      press.x = ev.clientX;
      press.y = ev.clientY;
      press.timer = setTimeout(function () {
        press.swallow = true;
        open();
      }, 500);
    });
    item.addEventListener('pointermove', function (ev) {
      if (Math.abs(ev.clientX - press.x) + Math.abs(ev.clientY - press.y) > 10) cancel();
    });
    item.addEventListener('pointerup', cancel);
    item.addEventListener('pointercancel', cancel);
    item.addEventListener('click', function (ev) {
      if (!press.swallow) return;
      press.swallow = false;
      ev.stopPropagation();
      ev.preventDefault();
    }, true);
  }

  /** The `…` menu's items (DR2b): Folder ▸ (when folders exist), Tags…, Mark as finished or Move back, Delete. */
  function rowMenuItems(r, shelf, folders) {
    var items = [];
    if (folders.length) items.push({ label: 'Folder ▸', items: function () { return folderMenuItems(r, folders); } });
    items.push({ label: 'Tags…', run: function () { toggleRowTags(r.id); } });
    items.push(shelf === 'finished'
      ? { label: 'Move back', run: function () { moveDraftBack(r.id); } }
      : { label: 'Mark as finished', run: function () { markDraftFinished(r.id); } });
    if (Shelf.canDelete(state.docs, r.id)) items.push({ label: 'Delete', danger: true, run: function () { removeDraft(r.id); } });
    return items;
  }

  function folderMenuItems(r, folders) {
    var now = Folders.folderOf(r.doc);
    return [''].concat(folders).map(function (name) {
      return { label: name || 'No folder', checked: name === now, run: function () { moveDraftToFolder(r.id, name); } };
    });
  }

  /** A row's `…` (DR2b): by touch it stands for the row's actions, which hide (styles.css). */
  function rowMoreButton(r, shelf, folders) {
    var label = 'Actions for ' + r.title;
    var btn = rowAction('…', label, function () {
      if (popupMenu && popupMenu.anchor === btn) closePopupMenu(true);
      else openPopupMenu(btn, label, rowMenuItems(r, shelf, folders));
    }, 'wo-icon-btn wo-icon-btn-sm wo-draft-more');
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    return btn;
  }

  /** A row in Recently deleted: when it goes for good, Restore and Delete now (WH17). */
  function deletedRow(r, now) {
    var row = document.createElement('div');
    row.className = 'wo-draft-row';
    var what = draftSpan('wo-draft-gone', '');
    what.appendChild(draftSpan('wo-draft-select-title', r.title));
    what.appendChild(draftSpan('wo-draft-select-meta', r.words + ' · ' + Shelf.goneIn(r.doc, now)));
    row.appendChild(what);
    row.appendChild(rowAction('Restore', 'Restore ' + r.title, function () { restoreDraft(r.id, false); }));
    row.appendChild(rowAction('Delete now', 'Delete now ' + r.title, function () { deleteDraft(r.id); }));
    return row;
  }

  function draftSpan(className, text) {
    var span = document.createElement('span');
    span.className = className;
    span.textContent = text;
    return span;
  }

  /** The line under a row's title (DR2): words and when edited, its marks, then its tags. */
  function draftRowLine(r) {
    var line = draftSpan('wo-draft-select-line', '');
    line.appendChild(draftSpan('wo-draft-select-meta', r.words + (r.edited ? ' · ' + r.edited : '')));
    if (r.alternatives) line.appendChild(draftSpan('wo-draft-mark wo-draft-mark-alt', '⇄ ' + r.alternatives)).title = 'Open takes';
    if (r.ghosts) line.appendChild(draftSpan('wo-draft-mark wo-draft-mark-ghost', 'ghosts')).title = 'Has ghosted text';
    var tags = Tags.tagsOf(r.doc);
    if (tags.length) line.appendChild(draftSpan('wo-draft-tags', tags.map(function (t) { return '#' + t; }).join(' ')));
    return line;
  }

  /** A row's main button: opens the draft; its title on a line of its own (DR2), then marks, words, tags and its first line. */
  function draftRowButton(r, current) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wo-draft-select';
    if (current) btn.setAttribute('aria-current', 'true');
    btn.appendChild(draftSpan('wo-draft-select-title', r.title));
    btn.appendChild(draftRowLine(r));
    if (r.firstLine) btn.appendChild(draftSpan('wo-draft-first-line', r.firstLine));
    btn.addEventListener('click', function () {
      switchDraft(r.id);
      if (window.innerWidth <= 960) toggleDraftsSidebar(false);
    });
    return btn;
  }

  /** A row's actions (DR2b): with a fine pointer they show on the row's hover and focus, and always on
   *  the open draft's row; by touch the row's `…` stands for them (styles.css). */
  function draftRowActs(r, shelf, folders) {
    var acts = document.createElement('div');
    acts.className = 'wo-draft-acts';
    if (folders.length) acts.appendChild(folderPicker(r, folders));
    var tagBtn = rowAction('#', 'Tags for ' + r.title, function () { toggleRowTags(r.id); }, 'wo-icon-btn wo-icon-btn-sm wo-draft-act');
    tagBtn.setAttribute('aria-expanded', state.tagsRowId === r.id ? 'true' : 'false');
    acts.appendChild(tagBtn);
    if (shelf === 'finished') {
      acts.appendChild(rowAction('Move back', 'Move back to Drafts: ' + r.title, function () { moveDraftBack(r.id); }));
    } else {
      acts.appendChild(rowAction('✓', 'Mark as finished: ' + r.title, function () { markDraftFinished(r.id); }, 'wo-icon-btn wo-icon-btn-sm wo-draft-act'));
    }
    if (Shelf.canDelete(state.docs, r.id)) {
      acts.appendChild(rowAction('×', 'Delete draft ' + r.title, function () { removeDraft(r.id); }, 'wo-icon-btn wo-icon-btn-sm'));
    }
    return acts;
  }

  function draftRow(r, shelf, folders) {
    var current = r.id === state.activeDocId;
    var row = document.createElement('div');
    row.className = 'wo-draft-row' + (current ? ' is-current' : '');
    row.appendChild(draftRowButton(r, current));
    row.appendChild(draftRowActs(r, shelf, folders));
    row.appendChild(rowMoreButton(r, shelf, folders));
    return row;
  }

  function toggleDraftsSidebar(force) {
    state.draftsOpen = typeof force === 'boolean' ? force : !state.draftsOpen;
    el('draftsSidebar').classList.toggle('wo-hidden', !state.draftsOpen);
    el('draftsMenuBtn').setAttribute('aria-expanded', state.draftsOpen ? 'true' : 'false');
    el('draftsMenuBtn').classList.toggle('is-active', state.draftsOpen);
    if (el('minDraftsBtn')) el('minDraftsBtn').classList.toggle('is-active', state.draftsOpen);
    renderDraftsList();
  }

  /** "Back up all drafts (.zip)": every draft as its working .md, in one .zip. An export; nothing stored changes. */
  async function backupAllDrafts() {
    var now = Date.now();
    var files = Drafts.backupFiles(state.docs.map(function (d) {
      return { title: d.title, content: Tags.frontMatter(Tags.tagsOf(d)) + Core.serializeWorkingMarkdown(d), folder: Folders.zipDir(Folders.folderOf(d)) };
    }));
    var bytes = Core.buildStoredZip(files);
    var filename = Drafts.backupName(now);
    state.lastExport = { kind: 'drafts-zip', filename: filename, data: bytes };
    if (window.electronAPI && typeof window.electronAPI.exportFile === 'function') {
      var res = await window.electronAPI.exportFile({ format: 'zip', defaultName: filename, bytes: Array.from(bytes) });
      if (res && !res.canceled) showToast('Backed up ' + files.length + ' drafts');
      return bytes;
    }
    if (isStandaloneWebApp()) {
      await shareFileOrDownload(filename, bytes, 'application/zip', false);
    } else {
      triggerBrowserDownload(filename, bytes, 'application/zip');
      showToast('Backed up ' + files.length + ' drafts (' + filename + ')');
    }
    return bytes;
  }

  function renderBlockGutterDecorations(gutter, block) {
    var oldRail = gutter.querySelector('.wo-para-rail');
    if (oldRail && oldRail.parentNode) oldRail.parentNode.removeChild(oldRail);
    var oldStumble = gutter.querySelector('.wo-ear-stumble-badge');
    if (oldStumble && oldStumble.parentNode) oldStumble.parentNode.removeChild(oldStumble);

    if (state.earState && Array.isArray(state.earState.stumbles) && state.earState.stumbles.length > 0) {
      var stumbleForBlk = state.earState.stumbles.find(function (s) {
        return s.blockId === block.id;
      });
      if (stumbleForBlk) {
        var stBtn = document.createElement('button');
        stBtn.type = 'button';
        stBtn.className = 'wo-ear-stumble-badge';
        stBtn.textContent = 'Ear!';
        stBtn.title = 'Ear stumble — click to open takes of the phrasing';
        stBtn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          openBlockAltPopover(block.id, stBtn);
        });
        gutter.insertBefore(stBtn, gutter.firstChild);
      }
    }

    if (block.variants.length > 1) {
      var rail = document.createElement('div');
      rail.className = 'wo-para-rail';
      rail.title = 'Paragraph variation track';

      var dots = document.createElement('div');
      dots.className = 'wo-para-rail-dots';
      for (var d = 0; d < block.variants.length; d += 1) {
        (function (takeIdx) {
          var dot = document.createElement('span');
          dot.className = 'wo-para-rail-dot' + (takeIdx === block.activeVariant ? ' is-active' : '');
          dot.title = 'Switch to paragraph take ' + (takeIdx + 1);
          dot.addEventListener('click', function (ev) {
            ev.stopPropagation();
            var blk = findBlock(activeDoc(), block.id);
            if (!blk) return;
            blk.activeVariant = takeIdx;
            renderSingleBlock(block.id);
            if (state.altTarget && state.altTarget.blockId === block.id) {
              if (state.altTarget.mode === 'block') renderAltPopoverContent();
              else {
                el('altPopover').classList.add('wo-hidden');
                state.altTarget = null;
              }
            }
            if (Audio) Audio.playTick(takeIdx);
            scheduleSave();
          });
          dots.appendChild(dot);
        })(d);
      }

      var bar = document.createElement('div');
      bar.className = 'wo-para-rail-bar';
      rail.appendChild(dots);
      rail.appendChild(bar);
      gutter.insertBefore(rail, gutter.firstChild);
    }
  }

  /** What each mark on a rhythm bar means: its flag in src/rhythm.js, its class and its words. */
  var RHYTHM_MARKS = [
    { flag: 'shortRun', className: 'is-short-run', text: 'one of a run of short sentences' },
    { flag: 'evenRun', className: 'is-even', text: 'one of a run of sentences much the same length' },
    { flag: 'opener', className: 'is-opener', text: 'opens like the sentence next to it' },
    { flag: 'longest', className: 'is-longest', text: 'the longest in the draft' }
  ];

  /** One sentence's bar on the rhythm rail: a pixel a word, its marks as classes and in its title. */
  function rhythmBar(s, idx) {
    var marks = RHYTHM_MARKS.filter(function (m) { return s[m.flag]; });
    var row = document.createElement('div');
    row.className = 'wo-cadence-bar-row';
    row.title = ['Sentence ' + (idx + 1) + ': ' + s.words + (s.words === 1 ? ' word' : ' words')].concat(
      marks.map(function (m) { return m.text; })).join(', ');
    var bar = document.createElement('div');
    bar.className = ['wo-cadence-bar'].concat(marks.map(function (m) { return m.className; })).join(' ');
    bar.style.width = Rhythm.barWidth(s.words) + 'px';
    var len = document.createElement('span');
    len.className = 'wo-cadence-len';
    len.textContent = s.words + 'w';
    row.appendChild(bar);
    row.appendChild(len);
    return row;
  }

  /**
   * The rail beside a paragraph: the rhythm view's bar per sentence (writing help item 3, built on
   * the Cadence & Breath Map's rail, which it replaces) and the Abstraction Thermometer's pill.
   * While the rhythm view is on every paragraph but a rule has a rail, a heading's empty, so the
   * text lines up.
   */
  function renderBlockCadenceRail(blockEl, block) {
    var old = blockEl.querySelector('.wo-cadence-rail');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    if (block.type === 'hr') return;
    var rhythmOn = Boolean(state.craftCadence);
    var absRow = null;
    if (state.craftAbstract && Array.isArray(state.abstractReport)) {
      absRow = state.abstractReport.find(function (a) {
        return a.blockId === block.id;
      });
    }
    if (!rhythmOn && !absRow) return;

    var rail = document.createElement('div');
    rail.className = 'wo-cadence-rail';
    var row = rhythmOn ? Rhythm.forBlock(rhythmReport(activeDoc()), block.id) : null;
    if (row) {
      rail.setAttribute('aria-label', 'Sentence lengths');
      row.sentences.forEach(function (s, idx) { rail.appendChild(rhythmBar(s, idx)); });
    }

    if (absRow) {
      var pill = document.createElement('span');
      pill.className = 'wo-abstract-pill' + (absRow.isAbstractHeavy ? ' is-cool' : '');
      pill.textContent = absRow.label;
      rail.appendChild(pill);
    }

    // Before a list item's marker, so the indent moves the text but not the rail: every block's
    // rail stays in one column (the owner's decision of 14 December 2026, slice U11a).
    var before = blockEl.querySelector('.wo-list-marker') || blockEl.querySelector('.wo-editable');
    if (before) before.parentNode.insertBefore(rail, before);
    else blockEl.appendChild(rail);
  }

  function moveBlock(blockId, delta) {
    var doc = activeDoc();
    var idx = findBlockIndex(doc, blockId);
    if (idx === -1) return false;
    var nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= doc.blocks.length) return false;
    pushUndoSnapshot();
    var item = doc.blocks.splice(idx, 1)[0];
    doc.blocks.splice(nextIdx, 0, item);
    renderPageBlocks();
    saveToStorage();
    showToast(delta < 0 ? 'Moved paragraph up' : 'Moved paragraph down');
    return true;
  }

  /** What the page draws: the draft, or, while Time-Lapse shows one of its snapshots, that snapshot. */
  function pageDraft(doc) {
    var shown = state.timelapse && state.timelapse.docId === doc.id ? state.timelapse.shown : null;
    return shown ? Object.assign({}, doc, { blocks: shown }) : doc;
  }

  function renderPageBlocks() {
    var live = activeDoc();
    if (!live) return;
    var doc = pageDraft(live);

    if (state.craftAbstract && Core.analyzeAbstraction) state.abstractReport = Core.analyzeAbstraction(doc);
    else state.abstractReport = [];
    if (state.activeLabLenses && state.activeLabLenses.length > 0 && Core.analyzeLabGuideLenses) {
      state.labLensReport = Core.analyzeLabGuideLenses(doc, state.activeLabLenses);
    } else {
      state.labLensReport = null;
    }
    refreshStyleReport(doc);

    el('docTitleInput').value = Shelf.isUntitled(doc.title) ? '' : doc.title;
    document.title = Shelf.windowTitle(doc.title);
    el('finishedNote').classList.toggle('wo-hidden', Shelf.shelfOf(doc) !== 'finished');
    renderPageTags();
    var container = el('editorContainer');
    container.innerHTML = '';
    // A snapshot on show is a picture of the past, not a place to type (the draft is not touched).
    container.toggleAttribute('inert', doc !== live);

    var listNumbers = Formats.numbers(doc.blocks);
    for (var i = 0; i < doc.blocks.length; i += 1) {
      var block = doc.blocks[i];

      var blockEl = document.createElement('div');
      blockEl.className = 'wo-block' + (block.ghosted ? ' is-ghosted' : '') + (block.fullwidth ? ' is-fullwidth' : '');
      if (state.sessionTouchedBlocks[block.id]) blockEl.classList.add('is-session-touched');
      blockEl.setAttribute('data-block-id', block.id);
      blockEl.setAttribute('data-type', block.type);
      if (Formats.levelOf(block) > 0) blockEl.setAttribute('data-indent', String(Formats.levelOf(block)));

      // Drag-drop Overflow card directly onto a draft block
      (function (bId, bNode) {
        bNode.addEventListener('dragover', function (ev) {
          if (!state.draggedOverflowId) return;
          ev.preventDefault();
          if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
        });
        bNode.addEventListener('drop', function (ev) {
          var ovId = state.draggedOverflowId;
          if (!ovId && ev.dataTransfer) ovId = ev.dataTransfer.getData('text/wo-overflow-id');
          if (!ovId) return;
          ev.preventDefault();
          state.draggedOverflowId = null;
          state.activeBlockId = bId;
          insertOverflowCard(ovId);
        });
      })(block.id, blockEl);
      bindParagraphHover(block.id, blockEl);

      // Left Margin Gutter
      var gutter = document.createElement('div');
      gutter.className = 'wo-block-gutter';
      var gutterBtn = document.createElement('button');
      gutterBtn.type = 'button';
      gutterBtn.className = 'wo-gutter-btn';
      gutterBtn.title = 'Block actions & paragraph takes';

      if (block.variants.length > 1) {
        gutterBtn.classList.add('has-badge', 'has-alts');
        gutterBtn.textContent = block.activeVariant + 1 + '/' + block.variants.length;
      } else {
        gutterBtn.textContent = '⋮';
      }

      // The button is passed in: `gutterBtn` is reassigned for each block, so the click would
      // otherwise anchor to the last block's gutter (found in slice 15f).
      (function (bId, btn) {
        btn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          var blk = findBlock(activeDoc(), bId);
          if (blk && blk.variants.length > 1 && !ev.shiftKey) {
            openBlockAltPopover(bId, btn);
          } else {
            openBlockMenu(bId, btn);
          }
        });
      })(block.id, gutterBtn);

      gutter.appendChild(gutterBtn);
      renderBlockGutterDecorations(gutter, block);
      blockEl.appendChild(gutter);

      // Spine Reorder Controls
      var spineCtrl = document.createElement('div');
      spineCtrl.className = 'wo-spine-controls';
      var upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'wo-spine-move';
      upBtn.textContent = '↑';
      upBtn.title = 'Move paragraph up';
      var downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'wo-spine-move';
      downBtn.textContent = '↓';
      downBtn.title = 'Move paragraph down';
      (function (bId) {
        upBtn.addEventListener('click', function () {
          moveBlock(bId, -1);
        });
        downBtn.addEventListener('click', function () {
          moveBlock(bId, 1);
        });
      })(block.id);
      spineCtrl.appendChild(upBtn);
      spineCtrl.appendChild(downBtn);
      blockEl.appendChild(spineCtrl);

      if (Formats.isItem(block)) {
        var marker = document.createElement('span');
        marker.className = 'wo-list-marker';
        marker.textContent = block.type === 'ol' ? listNumbers[i] + '.' : BULLETS[Formats.levelOf(block)];
        blockEl.appendChild(marker);
      }

      if (block.type === 'hr') {
        var hr = document.createElement('div');
        hr.className = 'wo-hr-line';
        blockEl.appendChild(hr);
      } else {
        var editable = createEditableContent(block);
        wireEditableEvents(editable, block.id);
        blockEl.appendChild(editable);
        if (block.type !== 'code') applyDecorativeOverlaysToBlock(editable, block);
      }

      renderBlockCadenceRail(blockEl, block);
      container.appendChild(blockEl);
    }

    refreshStatsAndLabIndicators();
    if (typeof refreshMultiBlockSelectionClasses === 'function') refreshMultiBlockSelectionClasses();
    if (state.altTarget && state.altTarget.mode === 'inline' && typeof syncAltTargetDomIdsForBlock === 'function') {
      syncAltTargetDomIdsForBlock(state.altTarget.blockId);
    }
    markCaretBlock(state.activeBlockId);
    renderDraftsList();
    refreshSkimIfShown();
  }

  var BULLETS = ['\u2022', '\u25e6', '\u25aa'];

  function renderSingleBlock(blockId) {
    var doc = activeDoc();
    var block = findBlock(doc, blockId);
    if (!block) return;
    var blockEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"]');
    if (!blockEl) {
      renderPageBlocks();
      return;
    }

    if (state.craftAbstract && Core.analyzeAbstraction) state.abstractReport = Core.analyzeAbstraction(doc);
    if (state.activeLabLenses && state.activeLabLenses.length > 0 && Core.analyzeLabGuideLenses) {
      state.labLensReport = Core.analyzeLabGuideLenses(doc, state.activeLabLenses);
    }
    refreshStyleReport(doc);

    var editable = blockEl.querySelector('.wo-editable');
    if (editable && block.type === 'code') {
      renderCodeInto(editable, block.variants[block.activeVariant] || '');
    } else if (editable && block.type !== 'hr') {
      renderBlockText(editable, block);
      applyDecorativeOverlaysToBlock(editable, block);
    }
    var gutter = blockEl.querySelector('.wo-block-gutter');
    var gutterBtn = blockEl.querySelector('.wo-gutter-btn');
    if (gutterBtn) {
      gutterBtn.classList.remove('has-badge', 'has-alts', 'is-ghost-badge');
      if (block.variants.length > 1) {
        gutterBtn.classList.add('has-badge', 'has-alts');
        gutterBtn.textContent = block.activeVariant + 1 + '/' + block.variants.length;
      } else {
        gutterBtn.textContent = '⋮';
      }
    }
    if (gutter) renderBlockGutterDecorations(gutter, block);
    renderBlockCadenceRail(blockEl, block);
    blockEl.classList.toggle('is-ghosted', Boolean(block.ghosted));
    blockEl.classList.toggle('is-fullwidth', Boolean(block.fullwidth));
    blockEl.classList.toggle('is-session-touched', Boolean(state.sessionTouchedBlocks[blockId]));
    blockEl.setAttribute('data-type', block.type);
    refreshStatsAndLabIndicators();
    if (typeof syncAltTargetDomIdsForBlock === 'function') syncAltTargetDomIdsForBlock(blockId);
  }

  /* --------------------------------------------------------------------------
   * Typing on a phone (slice U1): with the keyboard open, the caret and its line stay in view,
   * above the keyboard and the bar over it and below the top bar (logic in Toolbar.caretScroll).
   * ------------------------------------------------------------------------*/

  /** A phone or a touch screen, where the on-screen keyboard can hide the caret. */
  function typingOnTouch() {
    if (el('mobileBar').getClientRects().length > 0) return true;
    return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  }

  /** Where the caret is: the collapsed selection's last box, or the foot line of the element it is in. */
  function caretRect(sel) {
    var range = sel.getRangeAt(0).cloneRange();
    range.collapse(false);
    var rects = typeof range.getClientRects === 'function' ? range.getClientRects() : [];
    if (rects.length) return rects[rects.length - 1];
    var node = sel.focusNode.nodeType === 1 ? sel.focusNode : sel.focusNode.parentNode;
    var box = node.getBoundingClientRect();
    var line = parseFloat(window.getComputedStyle(node).lineHeight) || 24;
    return { top: Math.max(box.top, box.bottom - line), bottom: box.bottom };
  }

  /** The part of the screen the writing shows in: below the top bar, above the keyboard and the phone's bar. */
  function visibleWritingArea() {
    var vv = window.visualViewport;
    var bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    var bar = el('mobileBar');
    if (bar.getClientRects().length > 0) bottom = Math.min(bottom, bar.getBoundingClientRect().top);
    var top = Math.max(0, el('pageContainer').getBoundingClientRect().top, document.querySelector('.wo-topbar').getBoundingClientRect().bottom);
    return { top: top, bottom: bottom };
  }

  function keepCaretInView() {
    var sel = window.getSelection ? window.getSelection() : null;
    if (!sel || !sel.rangeCount || !el('editorContainer').contains(sel.focusNode) || !typingOnTouch()) return;
    var rect = caretRect(sel);
    var shift = Toolbar.caretScroll(rect, visibleWritingArea(), Math.max(24, 2 * (rect.bottom - rect.top)));
    if (shift) el('pageContainer').scrollTop += shift;
  }

  /** "Write something…" shows only in the empty paragraph that holds the caret (slice U1; the stylesheet keys on is-caret). */
  function markCaretBlock(blockId) {
    var container = el('editorContainer');
    Array.prototype.forEach.call(container.querySelectorAll('.wo-block.is-caret'), function (node) {
      node.classList.remove('is-caret');
    });
    var block = container.querySelector('.wo-block[data-block-id="' + blockId + '"]');
    if (block) block.classList.add('is-caret');
  }

  function focusBlock(blockId, atEnd) {
    var blockEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"] .wo-editable');
    if (!blockEl) return;
    if (atEnd && blockEl.classList.contains('wo-code')) {
      placeCaretAt(blockEl, codeText(blockEl).length); // before the extra line break
      return;
    }
    blockEl.focus();
    try {
      var range = document.createRange();
      var sel = window.getSelection();
      range.selectNodeContents(blockEl);
      range.collapse(!atEnd);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch (_) {
      // ignore in headless DOM
    }
  }

  /* --------------------------------------------------------------------------
   * Block Editable Events (Caret-safe Input, Markdown Triggers, Enter/Backspace)
   * ------------------------------------------------------------------------*/

  /** Whether there is a block beyond in `dir` and the selection's focus is on the editable's first (-1) or last (1) line. */
  function caretOnEdgeLine(editable, idx, dir) {
    var sel = window.getSelection();
    if (!activeDoc().blocks[idx + dir] || !sel || !sel.focusNode) return false;
    return LineNav.onEdgeLine(editable, sel.focusNode, sel.focusOffset, dir);
  }

  /** The editable of the next text block from block `idx` in `dir` (rules stepped over), or null. */
  function neighbourEditable(idx, dir) {
    var blocks = activeDoc().blocks;
    var n = LineNav.nextTextBlock(blocks.map(function (b) { return b.type; }), idx, dir);
    if (n === -1) return null;
    return el('editorContainer').querySelector('.wo-block[data-block-id="' + blocks[n].id + '"] .wo-editable');
  }

  /** Up or Down to the goal column on the line above or below, across blocks (line-nav.js). */
  function moveCaretByLine(editable, idx, ev) {
    var dir = LineNav.direction(ev);
    var sel = window.getSelection();
    if (!dir || !sel || !sel.focusNode) return false;
    var move = LineNav.target(editable, sel.focusNode, sel.focusOffset, dir, state.lineGoalX, neighbourEditable(idx, dir));
    var pos = move && !(move.crossed && ev.shiftKey) ? LineNav.positionAt(move.editable, move.point) : null;
    if (!pos) return false;
    ev.preventDefault();
    state.lineGoalX = move.goal;
    if (move.crossed) move.editable.focus({ preventScroll: true });
    if (ev.shiftKey) sel.extend(pos.node, pos.offset);
    else sel.collapse(pos.node, pos.offset);
    return true;
  }

  /**
   * Left at the very start of a paragraph goes to the end of the text block before it, Right at
   * the very end to the start of the next (slice U11a; rules stepped over, line-nav.js).
   */
  function moveCaretAcrossBlock(editable, idx, ev) {
    var dir = LineNav.sideways(ev);
    var sel = window.getSelection();
    if (!dir || !sel || sel.rangeCount === 0) return false;
    var caret = { collapsed: sel.isCollapsed, atStart: isCaretAtStart(editable), atEnd: isCaretAtEnd(editable) };
    var neighbour = LineNav.crosses(dir, caret) ? neighbourEditable(idx, dir) : null;
    if (!neighbour) return false;
    ev.preventDefault();
    focusBlock(neighbour.closest('.wo-block').getAttribute('data-block-id'), dir < 0);
    return true;
  }

  function isCaretAtStart(editable) {
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return false;
    var range = sel.getRangeAt(0);
    if (!range.collapsed) return false;
    var probe = range.cloneRange();
    probe.selectNodeContents(editable);
    probe.setEnd(range.startContainer, range.startOffset);
    return probe.toString().replace(/\u200B/g, '').length === 0;
  }

  function isCaretAtEnd(editable) {
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return false;
    var range = sel.getRangeAt(0);
    if (!range.collapsed) return false;
    try {
      var probe = range.cloneRange();
      probe.selectNodeContents(editable);
      probe.setStart(range.endContainer, range.endOffset);
      return probe.toString().replace(/\u200B/g, '').length === 0;
    } catch (_) {
      return false;
    }
  }

  function isOffsetInsideMathOrCode(textBefore) {
    var inCode = false;
    var inDisplayMath = false;
    var inInlineMath = false;
    for (var i = 0; i < textBefore.length; i += 1) {
      var ch = textBefore[i];
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (!inDisplayMath && !inInlineMath && ch === '`') {
        inCode = !inCode;
        continue;
      }
      if (!inCode && ch === '$') {
        if (!inInlineMath && textBefore[i + 1] === '$') {
          inDisplayMath = !inDisplayMath;
          i += 1;
        } else if (!inDisplayMath) {
          inInlineMath = !inInlineMath;
        }
      }
    }
    return inCode || inDisplayMath || inInlineMath;
  }

  function applyLiveSmartTypographyAtCaret(editable, block) {
    if (!state.settings || state.settings.smartTypography === false) return;
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return;
    var range = sel.getRangeAt(0);
    var node = range.startContainer;
    if (!node || node.nodeType !== 3 || !editable.contains(node)) return;

    var curEl = node.parentElement;
    while (curEl && curEl !== editable) {
      if (
        curEl.tagName === 'CODE' ||
        curEl.tagName === 'PRE' ||
        (curEl.classList &&
          (curEl.classList.contains('wo-math') ||
            curEl.classList.contains('wo-alt') ||
            curEl.classList.contains('wo-ghost') ||
            curEl.classList.contains('wo-note') ||
            curEl.classList.contains('wo-inline-image')))
      ) {
        return;
      }
      curEl = curEl.parentElement;
    }

    var val = node.nodeValue || '';
    var offset = range.startOffset;
    if (offset <= 0 || offset > val.length) return;
    var before = val.slice(0, offset);
    var after = val.slice(offset);

    if (isOffsetInsideMathOrCode(before)) return;
    if (/https?:\/\/[^\s]*$/i.test(before)) return;
    if (/!\[[^\]]*\]\([^)]*$/.test(before)) return;
    if (block && block.type === 'p' && /^\s*-{1,3}$/.test(val)) return;

    var nextBefore = before;
    if (/\u2013-$/.test(before)) {
      nextBefore = before.slice(0, -2) + '\u2014';
    } else if (/---$/.test(before)) {
      nextBefore = before.slice(0, -3) + '\u2014';
    } else if (/(?:^|[^\-\u2013\u2014])--$/.test(before)) {
      nextBefore = before.slice(0, -2) + '\u2013';
    } else if (/\.\.\.$/.test(before)) {
      nextBefore = before.slice(0, -3) + '\u2026';
    } else if (/\(c\)$/i.test(before)) {
      nextBefore = before.slice(0, -3) + '\u00a9';
    } else if (/\(r\)$/i.test(before)) {
      nextBefore = before.slice(0, -3) + '\u00ae';
    } else if (/\(tm\)$/i.test(before)) {
      nextBefore = before.slice(0, -4) + '\u2122';
    } else if (/->$/.test(before)) {
      nextBefore = before.slice(0, -2) + '\u2192';
    } else if (/<-$/.test(before)) {
      nextBefore = before.slice(0, -2) + '\u2190';
    } else if (/\+-$/.test(before)) {
      nextBefore = before.slice(0, -2) + '\u00b1';
    } else if (before.endsWith('"')) {
      var prevDbl = before.length >= 2 ? before[before.length - 2] : '';
      var isOpenDbl = !prevDbl || /[\s([\u2014\u2013\u2018]/.test(prevDbl);
      nextBefore = before.slice(0, -1) + (isOpenDbl ? '\u201c' : '\u201d');
    } else if (before.endsWith("'")) {
      var prevSgl = before.length >= 2 ? before[before.length - 2] : '';
      var isOpenSgl = !prevSgl || /[\s([\u201c\u2014\u2013]/.test(prevSgl);
      nextBefore = before.slice(0, -1) + (isOpenSgl ? '\u2018' : '\u2019');
    }

    if (nextBefore !== before) {
      node.nodeValue = nextBefore + after;
      try {
        var nextRange = document.createRange();
        nextRange.setStart(node, nextBefore.length);
        nextRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nextRange);
      } catch (_) {
        // ignore selection restore error in headless DOM
      }
    }
  }

  /* --------------------------------------------------------------------------
   * Slice M2: code blocks, nested lists and bare addresses linked as they're typed
   * ------------------------------------------------------------------------*/

  /** "```" (and a language) then Enter: the paragraph becomes an empty code block. */
  function startCodeBlock(block, lang) {
    pushUndoSnapshot();
    Formats.retype(block, 'code');
    if (lang) block.lang = lang;
    block.variants[block.activeVariant] = '';
    renderPageBlocks();
    focusBlock(block.id, false);
    scheduleSave();
  }

  /**
   * Enter in a code block: a new line. On an empty last line (Enter twice at the end), the line
   * goes and a paragraph follows the code. Shift+Enter is always a new line.
   */
  function codeEnter(editable, block, idx, shift) {
    var text = codeText(editable);
    var at = caretOffsetIn(editable);
    pushUndoSnapshot();
    if (!shift && at >= text.length && /\n$/.test(text)) {
      block.variants[block.activeVariant] = text.slice(0, -1);
      var para = Core.createBlock('p', ['']);
      activeDoc().blocks.splice(idx + 1, 0, para);
      renderPageBlocks();
      focusBlock(para.id, false);
    } else {
      var caret = at === -1 ? text.length : at;
      block.variants[block.activeVariant] = text.slice(0, caret) + '\n' + text.slice(caret);
      renderCodeInto(editable, block.variants[block.activeVariant]);
      placeCaretAt(editable, caret + 1);
    }
    scheduleSave();
  }

  /** Tab (+1) or Shift+Tab (-1) on a list item: a level in or out, the caret kept. False when it can't move. */
  function indentListItem(editable, idx, delta) {
    var blocks = activeDoc().blocks;
    var probe = blocks.map(function (b) { return Object.assign({}, b); });
    if (!Formats.indent(probe, idx, delta)) return false;
    var offset = caretOffsetIn(editable);
    pushUndoSnapshot();
    Formats.indent(blocks, idx, delta);
    Formats.settleStarts(blocks);
    renderPageBlocks();
    var moved = blockEditable(blocks[idx].id);
    if (offset !== -1) placeCaretAt(moved, offset);
    else focusBlock(blocks[idx].id, false);
    scheduleSave();
    return true;
  }

  /** A caret given as an element and a child offset, as the text node just before it and that node's end. */
  function textPointOf(container, offset) {
    var before = container && container.nodeType === 1 ? container.childNodes[offset - 1] : null;
    if (before && before.nodeType === 3) return { node: before, offset: before.nodeValue.length };
    return { node: container, offset: offset };
  }

  /** Inside a link, code, or an alternative, ghost, note, equation or image: no address is linked there. */
  function insideLinkOrAtom(node, editable) {
    var parent = node.parentElement;
    return Boolean(findAtomicTokenInEditable(node, editable) || (parent && parent.closest('a, code') && editable.contains(parent.closest('a, code'))));
  }

  /**
   * A bare web address becomes a link once the space after it is typed. What was typed is kept
   * as an undo step first, so Ctrl+Z straight after takes back only the link.
   */
  function linkBareAddressAtCaret(editable, block, ev) {
    if (!ev || ev.inputType !== 'insertText' || !/\s$/.test(ev.data || '')) return false;
    var sel = window.getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed) return false;
    var at = textPointOf(sel.getRangeAt(0).startContainer, sel.getRangeAt(0).startOffset);
    var node = at.node;
    var offset = at.offset;
    if (!node || node.nodeType !== 3 || insideLinkOrAtom(node, editable)) return false;
    var hit = Links.bareBefore(node.nodeValue.slice(0, offset));
    if (!hit) return false;
    block.variants[block.activeVariant] = serializeEditableDom(editable);
    pushUndoSnapshot();
    var address = node.splitText(hit.start);
    var rest = address.splitText(hit.end - hit.start);
    address.parentNode.replaceChild(linkElement({ text: address.nodeValue, href: hit.href }), address);
    var range = document.createRange();
    range.setStart(rest, offset - hit.end);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    return true;
  }

  function wireEditableEvents(editable, blockId) {
    var dirtySinceFocus = false;

    editable.addEventListener('focus', function () {
      state.activeBlockId = blockId;
      markCaretBlock(blockId);
      dirtySinceFocus = false;
    });

    editable.addEventListener('blur', function () {
      if (
        dirtySinceFocus &&
        (state.spineView ||
          (state.activeLabLenses && state.activeLabLenses.length > 0) ||
          (state.activeStyleGuides && state.activeStyleGuides.length > 0) ||
          state.walkthroughActive)
      ) {
        if (state.styleReport && state.styleReport.source !== 'ai') {
          state.styleReport = null;
        }
        renderSingleBlock(blockId);
      }
      dirtySinceFocus = false;
    });

    editable.addEventListener('beforeinput', function (ev) {
      if (ev && ev.inputType === 'formatBold') {
        ev.preventDefault();
        toggleFormatOnSelection('**');
        return;
      }
      if (ev && ev.inputType === 'formatItalic') {
        ev.preventDefault();
        toggleFormatOnSelection('*');
        return;
      }
      var now = Date.now();
      if (now - state.lastTypingUndoAt > 1200) {
        pushUndoSnapshot();
        state.lastTypingUndoAt = now;
        markSessionActivity(blockId, 'drafted');
      }
    });

    editable.addEventListener('input', function (ev) {
      dirtySinceFocus = true;
      var doc = activeDoc();
      var block = findBlock(doc, blockId);
      if (!block) return;

      var liveSel = window.getSelection && window.getSelection();
      if (liveSel && liveSel.rangeCount > 0 && liveSel.isCollapsed) {
        var liveNode = liveSel.getRangeAt(0).startContainer;
        if (
          liveNode &&
          liveNode.nodeType === 3 &&
          liveNode.nodeValue &&
          liveNode.nodeValue.indexOf('\u200B') !== -1 &&
          liveNode.nodeValue.replace(/[\u200B\u2060]/g, '').length > 0
        ) {
          var curOff = liveSel.getRangeAt(0).startOffset;
          var beforeCaretClean = liveNode.nodeValue.slice(0, curOff).replace(/\u200B/g, '');
          liveNode.nodeValue = liveNode.nodeValue.replace(/\u200B/g, '');
          try {
            var cleanedRange = document.createRange();
            cleanedRange.setStart(liveNode, Math.min(beforeCaretClean.length, liveNode.nodeValue.length));
            cleanedRange.collapse(true);
            liveSel.removeAllRanges();
            liveSel.addRange(cleanedRange);
          } catch (_) {
            // ignore
          }
        }
      }

      if (block.type !== 'code' && (!ev || (!ev.isComposing && String(ev.inputType || '').indexOf('delete') !== 0))) {
        applyLiveSmartTypographyAtCaret(editable, block);
      }

      state.sessionTouchedBlocks[blockId] = true;
      var blockNode = editable.closest ? editable.closest('.wo-block') : null;
      if (blockNode) blockNode.classList.add('is-session-touched');

      ensureStartOfDay();
      if (block.type === 'code') {
        block.variants[block.activeVariant] = codeText(editable);
        refreshStatsAndLabIndicators();
        scheduleSave();
        return;
      }
      linkBareAddressAtCaret(editable, block, ev);
      if (block.type === 'quote') followQuoteClosing(editable, ev);
      var serialized = serializeEditableDom(editable);
      block.variants[block.activeVariant] = serialized;
      if (block.type === 'quote' && !(ev && ev.isComposing)) syncQuoteMarks(editable, serialized);
      applyLabMarkersToBlocks();

      // Markdown block prefix shortcuts when starting a paragraph
      if (block.type === 'p') {
        var prefixMatch = null;
        var hashes = /^(#{1,6})\s/.exec(serialized);
        if (hashes) prefixMatch = { type: 'h' + hashes[1].length, rest: serialized.slice(hashes[0].length) };
        else if (/^>\s/.test(serialized)) prefixMatch = { type: 'quote', rest: serialized.slice(2) };
        else if (/^[-*]\s/.test(serialized)) prefixMatch = { type: 'ul', rest: serialized.slice(2) };
        else if (/^\d{1,9}\.\s/.test(serialized)) prefixMatch = { type: 'ol', rest: serialized.replace(/^\d{1,9}\.\s/, ''), start: parseInt(serialized, 10) };
        else if (/^---\s*$/.test(serialized)) prefixMatch = { type: 'hr', rest: '---' };

        if (prefixMatch) {
          block.type = prefixMatch.type;
          block.variants[block.activeVariant] = prefixMatch.rest;
          if (prefixMatch.start !== undefined) block.start = prefixMatch.start;
          Formats.settleStarts(doc.blocks);
          if (prefixMatch.type === 'hr') {
            var idx = findBlockIndex(doc, blockId);
            var nextBlk = Core.createBlock('p', ['']);
            doc.blocks.splice(idx + 1, 0, nextBlk);
            renderPageBlocks();
            focusBlock(nextBlk.id, false);
          } else {
            renderPageBlocks();
            focusBlock(blockId, false);
          }
          scheduleSave();
          return;
        }
      }

      // Sync title if editing first H1
      if (block.type === 'h1' && findBlockIndex(doc, blockId) === 0 && !block.ghosted) {
        // Emptied, the draft is untitled again: "Untitled draft" shows as a placeholder (WH17).
        var cleanTitle = Core.stripMarkdownFormatting(Core.resolveInlineClean(serialized)).trim();
        doc.title = cleanTitle;
        el('docTitleInput').value = cleanTitle;
        document.title = Shelf.windowTitle(cleanTitle);
      }

      refreshStatsAndLabIndicators();

      if (state.altTarget && state.altTarget.blockId === blockId && !el('altPopover').classList.contains('wo-hidden')) {
        if (state.altTarget.mode === 'block') {
          var activeRow = el('altOptionsList') ? el('altOptionsList').querySelector('.wo-alt-option-row.is-active .wo-alt-option-input') : null;
          if (activeRow && document.activeElement !== activeRow) {
            activeRow.value = block.variants[block.activeVariant] || '';
            autoSizeAltTextarea(activeRow);
          }
          if (el('altBlindSettleBtn')) {
            el('altBlindSettleBtn').disabled = countDistinctCleanOptions(block.variants) < 2;
          }
        } else {
          renderAltPopoverContent();
        }
      }

      scheduleSave();
    });

    editable.addEventListener('keydown', function (ev) {
      var doc = activeDoc();
      var idx = findBlockIndex(doc, blockId);
      if (idx === -1) return;
      var block = doc.blocks[idx];

      if (state.multiBlockSelection && (ev.key === 'Backspace' || ev.key === 'Delete')) {
        ev.preventDefault();
        if (typeof deleteMultiSelectedBlocks === 'function') deleteMultiSelectedBlocks();
        return;
      }

      if (ev.shiftKey && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) {
        var deltaStep = ev.key === 'ArrowDown' ? 1 : -1;
        if (
          state.multiBlockSelection ||
          (deltaStep > 0 && isCaretAtEnd(editable)) ||
          (deltaStep < 0 && isCaretAtStart(editable)) ||
          caretOnEdgeLine(editable, idx, deltaStep)
        ) {
          if (typeof extendMultiBlockSelectionByStep === 'function') {
            ev.preventDefault();
            extendMultiBlockSelectionByStep(blockId, deltaStep);
            return;
          }
        }
      }

      if (block.type === 'code' && ev.key === 'Enter' && !ev.ctrlKey && !ev.metaKey) {
        ev.preventDefault();
        codeEnter(editable, block, idx, ev.shiftKey);
        return;
      }

      if (ev.key === 'Tab' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && Formats.isItem(block)) {
        if (indentListItem(editable, idx, ev.shiftKey ? -1 : 1)) ev.preventDefault();
        return;
      }

      if (ev.key === 'Enter' && ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        ev.preventDefault();
        if (block.type === 'p' || block.type === 'quote') insertHardBreak(editable);
        return;
      }

      if (ev.key === 'Enter' && !ev.shiftKey && !ev.ctrlKey && !ev.metaKey && block.type === 'p' && Formats.codeTrigger(serializeEditableDom(editable))) {
        ev.preventDefault();
        startCodeBlock(block, Formats.codeTrigger(serializeEditableDom(editable)).lang);
        return;
      }

      if (ev.key === 'Enter' && !ev.shiftKey && !ev.ctrlKey && !ev.metaKey) {
        ev.preventDefault();
        pushUndoSnapshot();
        var nextType = block.type === 'ul' || block.type === 'ol' ? block.type : 'p';
        var tailText = '';
        try {
          var sel = window.getSelection();
          if (sel && sel.rangeCount > 0) {
            var range = sel.getRangeAt(0);
            var afterRange = range.cloneRange();
            afterRange.setStart(range.endContainer, range.endOffset);
            afterRange.setEnd(editable, editable.childNodes.length);
            var frag = afterRange.extractContents();
            var tmp = document.createElement('div');
            tmp.appendChild(frag);
            tailText = serializeEditableDom(tmp);
            block.variants[block.activeVariant] = serializeEditableDom(editable);
          }
        } catch (_) {
          // fallback: create empty paragraph below
        }
        if ((block.type === 'ul' || block.type === 'ol') && block.variants[block.activeVariant].trim() === '' && tailText === '') {
          // An empty item: back a level, or, at the top, the list ends
          if (!Formats.indent(doc.blocks, idx, -1)) Formats.retype(block, 'p');
          Formats.settleStarts(doc.blocks);
          renderPageBlocks();
          focusBlock(block.id, false);
          scheduleSave();
          return;
        }
        var newBlk = Core.createBlock(nextType, [tailText]);
        if (Formats.isItem(newBlk) && block.indent) newBlk.indent = block.indent;
        doc.blocks.splice(idx + 1, 0, newBlk);
        renderPageBlocks();
        focusBlock(newBlk.id, false);
        scheduleSave();
        return;
      }

      if (ev.key === 'Backspace' && isCaretAtStart(editable)) {
        if (Formats.isItem(block) && Formats.levelOf(block) > 0) {
          ev.preventDefault();
          indentListItem(editable, idx, -1);
          return;
        }
        if (block.type !== 'p') {
          ev.preventDefault();
          pushUndoSnapshot();
          Formats.retype(block, 'p');
          Formats.settleStarts(doc.blocks);
          renderPageBlocks();
          focusBlock(block.id, false);
          scheduleSave();
          return;
        }
        if (idx > 0 && doc.blocks[idx - 1].type !== 'hr') {
          ev.preventDefault();
          pushUndoSnapshot();
          var prev = doc.blocks[idx - 1];
          var curText = serializeEditableDom(editable);
          prev.variants[prev.activeVariant] = (prev.variants[prev.activeVariant] || '') + curText;
          doc.blocks.splice(idx, 1);
          renderPageBlocks();
          focusBlock(prev.id, true);
          scheduleSave();
          return;
        }
      }

      if (!state.hoveredAlt && moveCaretByLine(editable, idx, ev)) return;
      if (moveCaretAcrossBlock(editable, idx, ev)) return;

      if (ev.key === 'ArrowUp' && !state.hoveredAlt && !ev.shiftKey && isCaretAtStart(editable) && idx > 0) {
        var prevIndex = idx - 1;
        while (prevIndex >= 0 && doc.blocks[prevIndex].type === 'hr') prevIndex -= 1;
        if (prevIndex >= 0) {
          ev.preventDefault();
          focusBlock(doc.blocks[prevIndex].id, true);
        }
      }

      if (ev.key === 'ArrowDown' && !state.hoveredAlt && !ev.shiftKey && isCaretAtEnd(editable) && idx < doc.blocks.length - 1) {
        var nextIndex = idx + 1;
        while (nextIndex < doc.blocks.length && doc.blocks[nextIndex].type === 'hr') nextIndex += 1;
        if (nextIndex < doc.blocks.length) {
          ev.preventDefault();
          focusBlock(doc.blocks[nextIndex].id, false);
        }
      }
    });

    // Click a link, inline alt, ghost, math, or inline image span
    editable.addEventListener('click', function (ev) {
      var linkEl = ev.target && ev.target.closest ? ev.target.closest('a.wo-link') : null;
      if (linkEl) {
        ev.preventDefault(); // the editor never follows a link itself
        if (!linkEl.closest('.wo-alt, .wo-ghost, .wo-note')) {
          ev.stopPropagation();
          onLinkClick(linkEl, ev);
          return;
        }
      }
      var altSpan = ev.target && ev.target.closest ? ev.target.closest('.wo-alt') : null;
      if (altSpan) {
        ev.stopPropagation();
        var altId = altSpan.getAttribute('data-alt-id');
        if (ev.altKey) {
          cycleInlineAlt(blockId, altId, 1);
        } else {
          openInlineAltPopover(blockId, altId, altSpan);
        }
        return;
      }

      var ghostSpan = ev.target && ev.target.closest ? ev.target.closest('.wo-ghost') : null;
      if (ghostSpan) {
        ev.stopPropagation();
        openGhostPopover(blockId, ghostSpan.getAttribute('data-ghost-id'), ghostSpan);
        return;
      }

      var noteEl = ev.target && ev.target.closest ? ev.target.closest('.wo-note') : null;
      if (noteEl) {
        ev.stopPropagation();
        openNotePopover(blockId, Array.prototype.indexOf.call(editable.querySelectorAll('.wo-note'), noteEl));
        return;
      }

      var mathSpan = ev.target && ev.target.closest ? ev.target.closest('.wo-math') : null;
      if (mathSpan && typeof openMathPopover === 'function') {
        ev.stopPropagation();
        openMathPopover(blockId, mathSpan);
        return;
      }

      var imgSpan = ev.target && ev.target.closest ? ev.target.closest('.wo-inline-image') : null;
      if (imgSpan && typeof openImagePopover === 'function') {
        ev.stopPropagation();
        openImagePopover(blockId, imgSpan);
      }
    });

    editable.addEventListener('paste', function (ev) {
      if (!ev.clipboardData || !ev.clipboardData.items || typeof insertImageFiles !== 'function') return;
      var imgFiles = [];
      for (var c = 0; c < ev.clipboardData.items.length; c += 1) {
        var item = ev.clipboardData.items[c];
        if (item.kind === 'file' && item.type && item.type.indexOf('image/') === 0) {
          var f = item.getAsFile();
          if (f) imgFiles.push(f);
        }
      }
      if (imgFiles.length > 0) {
        ev.preventDefault();
        insertImageFiles(imgFiles, blockId);
      }
    });

    // Text, when no image took the paste (slice M1).
    editable.addEventListener('paste', function (ev) {
      if (ev.defaultPrevented || !ev.clipboardData || typeof ev.clipboardData.getData !== 'function') return;
      pasteText(ev, blockId, editable, ev.clipboardData.getData('text/plain'));
    });

    editable.addEventListener('drop', function (ev) {
      if (!ev.dataTransfer || !ev.dataTransfer.files || ev.dataTransfer.files.length === 0 || typeof insertImageFiles !== 'function') return;
      var imgFiles = [];
      for (var fIdx = 0; fIdx < ev.dataTransfer.files.length; fIdx += 1) {
        var file = ev.dataTransfer.files[fIdx];
        if (file && file.type && file.type.indexOf('image/') === 0) imgFiles.push(file);
      }
      if (imgFiles.length > 0) {
        ev.preventDefault();
        insertImageFiles(imgFiles, blockId);
      }
    });

    editable.addEventListener('mouseover', function (ev) {
      var altSpan = ev.target && ev.target.closest ? ev.target.closest('.wo-alt') : null;
      if (altSpan) {
        state.hoveredAlt = { blockId: blockId, altId: altSpan.getAttribute('data-alt-id') };
      }
    });

    editable.addEventListener('mouseout', function (ev) {
      var altSpan = ev.target && ev.target.closest ? ev.target.closest('.wo-alt') : null;
      if (altSpan && (!ev.relatedTarget || !altSpan.contains(ev.relatedTarget))) {
        state.hoveredAlt = null;
      }
    });
  }

  /* --------------------------------------------------------------------------
   * Selection Toolbar & Text Range Helpers
   * ------------------------------------------------------------------------*/

  function positionFloatingElement(node, rect, preferAbove) {
    if (!node || !rect) return;
    // Measured from the left edge: a fixed node's shrink-to-fit width narrows where it was last put.
    node.style.left = '0px';
    var size = { width: node.offsetWidth, height: node.offsetHeight };
    var view = { width: window.innerWidth, height: window.innerHeight };
    var at = Toolbar.floatingPosition(rect, size, view, preferAbove);
    node.style.left = at.left + 'px';
    node.style.top = at.top + 'px';
  }

  function isRangeEndAtStartOfEditable(editable, range) {
    try {
      var probe = document.createRange();
      probe.selectNodeContents(editable);
      probe.setEnd(range.endContainer, range.endOffset);
      return probe.toString().replace(/\u200B/g, '').length === 0;
    } catch (_) {
      return false;
    }
  }

  function getMultiSelectedBlockRange() {
    if (!state.multiBlockSelection) return null;
    var doc = activeDoc();
    if (!doc) return null;
    var aIdx = findBlockIndex(doc, state.multiBlockSelection.anchorBlockId);
    var fIdx = findBlockIndex(doc, state.multiBlockSelection.focusBlockId);
    if (aIdx === -1 || fIdx === -1) return null;
    var lo = Math.min(aIdx, fIdx);
    var hi = Math.max(aIdx, fIdx);
    return {
      lo: lo,
      hi: hi,
      blocks: doc.blocks.slice(lo, hi + 1)
    };
  }

  function refreshMultiBlockSelectionClasses() {
    var container = el('editorContainer');
    if (!container) return;
    var mb = getMultiSelectedBlockRange();
    var selectedSet = {};
    if (mb) {
      for (var i = 0; i < mb.blocks.length; i += 1) {
        selectedSet[mb.blocks[i].id] = true;
      }
    }
    var nodes = container.querySelectorAll('.wo-block');
    for (var n = 0; n < nodes.length; n += 1) {
      var bid = nodes[n].getAttribute('data-block-id');
      nodes[n].classList.toggle('is-multi-selected', Boolean(selectedSet[bid]));
    }
  }

  function getMultiSelectedText(asMarkdown) {
    var mb = getMultiSelectedBlockRange();
    if (!mb || mb.blocks.length === 0) return '';
    var parts = [];
    var nums = Formats.numbers(mb.blocks);
    for (var i = 0; i < mb.blocks.length; i += 1) {
      var b = mb.blocks[i];
      if (b.type === 'hr' || b.type === 'code') {
        var code = b.variants[b.activeVariant] || '';
        parts.push({ line: b.type === 'hr' ? '---' : (asMarkdown ? Formats.fence(code, b.lang) : code), isList: false });
        continue;
      }
      var clean = Core.resolveInlineClean(b.variants[b.activeVariant] || '', { keepNotes: asMarkdown }).trim();
      if (!asMarkdown) {
        clean = Core.stripMarkdownFormatting(clean);
      } else {
        if (/^h[1-6]$/.test(b.type)) clean = '#'.repeat(Number(b.type[1])) + ' ' + clean;
        else if (b.type === 'quote') clean = '> ' + clean;
        else if (b.type === 'ul') clean = Formats.indentText(Formats.levelOf(b)) + '- ' + clean;
        else if (b.type === 'ol') clean = Formats.indentText(Formats.levelOf(b)) + nums[i] + '. ' + clean;
      }
      parts.push({ line: clean, isList: b.type === 'ul' || b.type === 'ol' });
    }
    var out = '';
    for (var j = 0; j < parts.length; j += 1) {
      if (j === 0) {
        out = parts[j].line;
      } else {
        var sep = parts[j - 1].isList && parts[j].isList ? '\n' : '\n\n';
        out += sep + parts[j].line;
      }
    }
    return out;
  }

  function clearMultiBlockSelection() {
    var had = Boolean(state.multiBlockSelection);
    state.multiBlockSelection = null;
    refreshMultiBlockSelectionClasses();
    if (had) {
      state.selectionState = null;
      if (el('selectionToolbar')) el('selectionToolbar').classList.add('wo-hidden');
    }
  }

  function setMultiBlockSelection(anchorBlockId, focusBlockId) {
    var doc = activeDoc();
    if (!doc) return null;
    var aIdx = findBlockIndex(doc, anchorBlockId);
    var fIdx = findBlockIndex(doc, focusBlockId);
    if (aIdx === -1 || fIdx === -1) return null;
    if (aIdx === fIdx) {
      clearMultiBlockSelection();
      return null;
    }
    state.multiBlockSelection = {
      anchorBlockId: doc.blocks[aIdx].id,
      focusBlockId: doc.blocks[fIdx].id
    };
    state.activeBlockId = doc.blocks[fIdx].id;
    clearBrowserSelection();
    refreshMultiBlockSelectionClasses();
    updateSelectionToolbar();
    return getMultiSelectedBlockRange();
  }

  function extendMultiBlockSelectionByStep(fromBlockId, delta) {
    var doc = activeDoc();
    if (!doc) return null;
    var anchorId = state.multiBlockSelection ? state.multiBlockSelection.anchorBlockId : fromBlockId;
    var curFocusId = state.multiBlockSelection ? state.multiBlockSelection.focusBlockId : fromBlockId;
    var focusIdx = findBlockIndex(doc, curFocusId);
    if (focusIdx === -1) return null;
    var nextIdx = Math.max(0, Math.min(doc.blocks.length - 1, focusIdx + (delta >= 0 ? 1 : -1)));
    if (nextIdx === focusIdx) return null;
    return setMultiBlockSelection(anchorId, doc.blocks[nextIdx].id);
  }

  function deleteMultiSelectedBlocks() {
    var mb = getMultiSelectedBlockRange();
    if (!mb) return false;
    var doc = activeDoc();
    pushUndoSnapshot();
    doc.blocks.splice(mb.lo, mb.blocks.length);
    if (doc.blocks.length === 0) {
      doc.blocks.push(Core.createBlock('p', ['']));
    }
    var focusIdx = Math.min(mb.lo, doc.blocks.length - 1);
    var nextFocusId = doc.blocks[focusIdx].id;
    clearMultiBlockSelection();
    renderPageBlocks();
    focusBlock(nextFocusId, false);
    saveToStorage();
    showToast('Deleted ' + mb.blocks.length + ' selected blocks');
    return true;
  }

  function updateSelectionToolbar() {
    var toolbar = el('selectionToolbar');
    if (state.sourceMode) {
      toolbar.classList.add('wo-hidden');
      return;
    }
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      if (state.multiBlockSelection) {
        var mbRange = getMultiSelectedBlockRange();
        if (mbRange && mbRange.blocks.length >= 2) {
          var mbText = getMultiSelectedText(true);
          var firstBlkEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + mbRange.blocks[0].id + '"]');
          var firstEditableEl = firstBlkEl ? firstBlkEl.querySelector('.wo-editable') : null;
          state.selectionState = {
            multiBlock: true,
            blockId: mbRange.blocks[0].id,
            startBlockId: mbRange.blocks[0].id,
            endBlockId: mbRange.blocks[mbRange.blocks.length - 1].id,
            text: mbText,
            range: null,
            editable: firstEditableEl
          };
          toolbar.classList.remove('wo-hidden');
          if (firstBlkEl) {
            var mbRect = firstBlkEl.getBoundingClientRect ? firstBlkEl.getBoundingClientRect() : null;
            if (mbRect) placeSelectionToolbar(toolbar, mbRect);
          }
          return;
        }
      }
      toolbar.classList.add('wo-hidden');
      state.selectionState = null;
      return;
    }
    var rawRange = sel.getRangeAt(0);
    var text = rawRange.toString();
    if (!text.trim()) {
      toolbar.classList.add('wo-hidden');
      state.selectionState = null;
      return;
    }

    var startEl = rawRange.startContainer.nodeType === 1
      ? rawRange.startContainer
      : rawRange.startContainer.parentElement;
    var endEl = rawRange.endContainer.nodeType === 1
      ? rawRange.endContainer
      : rawRange.endContainer.parentElement;
    var startEditable = startEl && startEl.closest ? startEl.closest('.wo-editable') : null;
    var endEditable = endEl && endEl.closest ? endEl.closest('.wo-editable') : null;

    var range = rawRange.cloneRange();
    var editable = null;
    var multiBlock = false;
    var startBlockId = null;
    var endBlockId = null;

    if (startEditable && (!endEditable || startEditable === endEditable)) {
      editable = startEditable;
    } else if (startEditable && endEditable && startEditable !== endEditable) {
      if (isRangeEndAtStartOfEditable(endEditable, rawRange)) {
        try {
          range.setEnd(startEditable, startEditable.childNodes.length);
        } catch (_) {
          // keep original end
        }
        editable = startEditable;
        text = range.toString();
      } else {
        multiBlock = true;
        editable = startEditable;
        startBlockId = startEditable.getAttribute('data-block-id');
        endBlockId = endEditable.getAttribute('data-block-id');
      }
    }

    if (!editable || (!multiBlock && editable.classList.contains('wo-code'))) {
      toolbar.classList.add('wo-hidden'); // code is code: no formats inside it
      return;
    }

    if (!multiBlock && state.multiBlockSelection) {
      state.multiBlockSelection = null;
      refreshMultiBlockSelectionClasses();
    }

    var blockId = editable.getAttribute('data-block-id');
    state.selectionState = {
      multiBlock: multiBlock,
      blockId: blockId,
      startBlockId: startBlockId || blockId,
      endBlockId: endBlockId || blockId,
      text: text,
      range: range,
      editable: editable
    };

    el('selSuggestBtn').classList.toggle('wo-hidden', !multiBlock && !suggestOffered(text));
    toolbar.classList.remove('wo-hidden');
    var rect = typeof rawRange.getBoundingClientRect === 'function'
      ? rawRange.getBoundingClientRect()
      : editable.getBoundingClientRect();
    placeSelectionToolbar(toolbar, rect.width ? rect : editable.getBoundingClientRect());
  }

  /** Was the last touch, click or pen a finger? Before any, whether the device is a touch one. */
  function touchMode() {
    return state.lastPointerType ? state.lastPointerType === 'touch' : isTouchDevice();
  }

  /** By touch the page shows no key hints (DR4): data-pointer is "touch" or "fine", for styles.css. */
  function syncPointerMode() {
    document.documentElement.setAttribute('data-pointer', touchMode() ? 'touch' : 'fine');
  }

  /**
   * Show the selection toolbar by the selection. By touch (slice M1) it is the compact one, formats
   * first, above the selection (below when there is no room) inside what the keyboard leaves.
   */
  function placeSelectionToolbar(toolbar, rect) {
    var touch = touchMode();
    toolbar.classList.toggle('is-touch', touch);
    if (!touch) {
      positionFloatingElement(toolbar, rect, true);
      return;
    }
    toolbar.style.left = '0px';
    var vv = window.visualViewport;
    var view = vv ? { width: vv.width, height: vv.height, top: vv.offsetTop } : { width: window.innerWidth, height: window.innerHeight, top: 0 };
    var at = Toolbar.touchPosition(rect, { width: toolbar.offsetWidth, height: toolbar.offsetHeight }, view);
    toolbar.style.left = at.left + 'px';
    toolbar.style.top = at.top + 'px';
  }

  /* --------------------------------------------------------------------------
   * Inline Images, KaTeX Equations & Smart Typography
   * ------------------------------------------------------------------------*/

  function escapeRegexLiteral(str) {
    return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function insertImageDataUri(dataUri, filename, altText, targetBlockId) {
    var doc = activeDoc();
    if (!doc || !dataUri) return null;
    ensureDocMeta(doc);
    pushUndoSnapshot();

    var imgId = Core.nextId('img');
    var cleanName = String(filename || 'image.png').replace(/[^A-Za-z0-9._-]/g, '_');
    var safeAlt = String(altText || '').replace(/[[\]\r\n]/g, ' ').trim();
    doc.meta.images[imgId] = {
      id: imgId,
      filename: cleanName,
      dataUri: dataUri,
      cardWidth: 'regular',
      alt: safeAlt
    };

    var imgRef = 'wo-img://' + imgId;
    var mdToken = '![' + safeAlt + '](' + imgRef + ')';
    var anchorId = targetBlockId || state.activeBlockId;
    var anchorIdx = anchorId ? findBlockIndex(doc, anchorId) : -1;
    var anchorBlk = anchorIdx !== -1 ? doc.blocks[anchorIdx] : null;
    var destBlk;

    if (anchorBlk && anchorBlk.type === 'p' && !(anchorBlk.variants[anchorBlk.activeVariant] || '').trim()) {
      anchorBlk.variants[anchorBlk.activeVariant] = mdToken;
      destBlk = anchorBlk;
    } else {
      destBlk = Core.createBlock('p', [mdToken]);
      var insertIdx = anchorIdx !== -1 ? anchorIdx + 1 : doc.blocks.length;
      doc.blocks.splice(insertIdx, 0, destBlk);
    }

    state.activeBlockId = destBlk.id;
    state.sessionTouchedBlocks[destBlk.id] = true;
    markSessionActivity(destBlk.id, 'drafted');
    renderPageBlocks();
    saveToStorage();
    showToast('Inserted inline image');
    return { id: imgId, ref: imgRef, blockId: destBlk.id };
  }

  function readFileAsDataUri(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        resolve(String(reader.result || ''));
      };
      reader.onerror = function () {
        reject(new Error('Failed to read image file.'));
      };
      reader.readAsDataURL(file);
    });
  }

  async function insertImageFiles(fileList, targetBlockId) {
    var files = Array.prototype.slice.call(fileList || []).filter(function (f) {
      return f && f.type && f.type.indexOf('image/') === 0;
    });
    if (files.length === 0) {
      showToast('Choose a PNG, JPEG, GIF, or WebP image file');
      return [];
    }
    var inserted = [];
    var curAnchor = targetBlockId || state.activeBlockId;
    for (var i = 0; i < files.length; i += 1) {
      var dataUri = await readFileAsDataUri(files[i]);
      var defaultAlt = String(files[i].name || '').replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim();
      var res = insertImageDataUri(dataUri, files[i].name, defaultAlt, curAnchor);
      if (res) {
        inserted.push(res);
        curAnchor = res.blockId;
      }
    }
    return inserted;
  }

  function updateImageTokenInBlock(blockId, imgSrc, nextAltOrNull) {
    var doc = activeDoc();
    var blk = findBlock(doc, blockId);
    if (!blk) return false;
    var raw = blk.variants[blk.activeVariant] || '';
    var srcEsc = escapeRegexLiteral(imgSrc);
    var re = new RegExp('!\\[([^\\]]*)\\]\\(\\s*' + srcEsc + '\\s*\\)');
    if (!re.test(raw)) return false;

    pushUndoSnapshot();
    if (nextAltOrNull === null) {
      blk.variants[blk.activeVariant] = raw.replace(re, '').replace(/\s{2,}/g, ' ').trim();
      if (blk.variants.length === 1 && !blk.variants[0] && doc.blocks.length > 1) {
        doc.blocks.splice(findBlockIndex(doc, blockId), 1);
        renderPageBlocks();
      } else {
        renderSingleBlock(blockId);
      }
    } else {
      var cleanAlt = String(nextAltOrNull || '').replace(/[[\]\r\n]/g, ' ').trim();
      blk.variants[blk.activeVariant] = raw.replace(re, '![' + cleanAlt + '](' + imgSrc + ')');
      if (imgSrc.indexOf('wo-img://') === 0) {
        ensureDocMeta(doc);
        var id = imgSrc.slice('wo-img://'.length);
        if (doc.meta.images[id]) doc.meta.images[id].alt = cleanAlt;
      }
      renderSingleBlock(blockId);
    }
    saveToStorage();
    return true;
  }

  function openImagePopover(blockId, imgSpan) {
    closeAllPopoversExcept('imagePopover');
    var doc = activeDoc();
    if (!doc || !imgSpan) return;
    ensureDocMeta(doc);

    var imgSrc = decodeURIComponent(imgSpan.getAttribute('data-img-src') || '');
    var imgAlt = decodeURIComponent(imgSpan.getAttribute('data-img-alt') || '');
    var imgId = imgSpan.getAttribute('data-img-id') || (imgSrc.indexOf('wo-img://') === 0 ? imgSrc.slice('wo-img://'.length) : '');
    var imgMeta = imgId && doc.meta.images[imgId] ? doc.meta.images[imgId] : null;
    var curWidth = (imgMeta && imgMeta.cardWidth) || imgSpan.getAttribute('data-card-width') || 'regular';

    state.imageTarget = {
      blockId: blockId,
      imgSrc: imgSrc,
      imgId: imgId
    };

    el('imgCaptionInput').value = imgAlt;
    var widthBtns = el('imagePopover').querySelectorAll('.js-img-width');
    for (var i = 0; i < widthBtns.length; i += 1) {
      widthBtns[i].classList.toggle('is-current', widthBtns[i].getAttribute('data-width') === curWidth);
    }
    var isFeature = doc.meta.featureImageRef === imgSrc;
    el('imgSetFeatureBtn').textContent = isFeature ? 'Feature image ✓' : 'Set as feature image';

    el('imagePopover').classList.remove('wo-hidden');
    if (typeof imgSpan.getBoundingClientRect === 'function') {
      positionFloatingElement(el('imagePopover'), imgSpan.getBoundingClientRect(), false);
    }
  }

  function findNthMathTokenRangeInRaw(rawText, targetIndex) {
    var str = String(rawText || '');
    var runs = Core.parseInlineRuns(str);
    var mathRuns = [];
    var pos = 0;
    for (var i = 0; i < runs.length; i += 1) {
      var r = runs[i];
      if (r.math) {
        var needle = r.display ? '$$' + r.text + '$$' : '$' + r.text + '$';
        var foundAt = str.indexOf(needle, pos);
        if (foundAt !== -1) {
          mathRuns.push({ start: foundAt, end: foundAt + needle.length, tex: r.text, display: Boolean(r.display) });
          pos = foundAt + needle.length;
        }
      }
    }
    if (targetIndex >= 0 && targetIndex < mathRuns.length) return mathRuns[targetIndex];
    return mathRuns[0] || null;
  }

  function refreshMathPreviewBox() {
    var box = el('mathPreviewBox');
    var input = el('mathInput');
    var chk = el('mathDisplayCheck');
    if (!box || !input) return;
    var tex = input.value.trim();
    if (!tex) {
      box.innerHTML = '<span class="wo-setting-status">Type LaTeX to preview…</span>';
      return;
    }
    box.innerHTML = Core.renderLatex ? Core.renderLatex(tex, Boolean(chk && chk.checked)) : tex;
  }

  function openMathPopover(blockId, mathSpan) {
    closeAllPopoversExcept('mathPopover');
    if (!mathSpan) return;
    var blockEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"]');
    var allMath = blockEl ? Array.prototype.slice.call(blockEl.querySelectorAll('.wo-math')) : [];
    var mathIndex = Math.max(0, allMath.indexOf(mathSpan));
    var tex = decodeURIComponent(mathSpan.getAttribute('data-math-tex') || '');
    var isDisplay = mathSpan.getAttribute('data-math-display') === '1';

    state.mathTarget = {
      blockId: blockId,
      mathIndex: mathIndex
    };

    el('mathInput').value = tex;
    el('mathDisplayCheck').checked = isDisplay;
    refreshMathPreviewBox();
    el('mathPopover').classList.remove('wo-hidden');
    if (typeof mathSpan.getBoundingClientRect === 'function') {
      positionFloatingElement(el('mathPopover'), mathSpan.getBoundingClientRect(), false);
    }
    el('mathInput').focus();
  }

  function applyMathPopoverChanges(removeToken) {
    var target = state.mathTarget;
    if (!target) return false;
    var doc = activeDoc();
    var blk = findBlock(doc, target.blockId);
    if (!blk) return false;

    var raw = blk.variants[blk.activeVariant] || '';
    var tokRange = findNthMathTokenRangeInRaw(raw, target.mathIndex);
    if (!tokRange) return false;

    pushUndoSnapshot();
    var nextTex = el('mathInput').value.trim();
    var isDisp = Boolean(el('mathDisplayCheck').checked);
    var replacement = removeToken || !nextTex ? '' : (isDisp ? '$$' + nextTex + '$$' : '$' + nextTex + '$');
    blk.variants[blk.activeVariant] = (raw.slice(0, tokRange.start) + replacement + raw.slice(tokRange.end))
      .replace(/[ \t]{2,}/g, ' ')
      .trim();

    closeAllPopoversExcept(null);
    renderSingleBlock(target.blockId);
    saveToStorage();
    return true;
  }

  function insertOrWrapMathSelection(explicitBlockId, explicitSelInfo) {
    var doc = activeDoc();
    if (!doc) return null;
    var selInfo =
      explicitSelInfo ||
      (state.selectionState && !state.selectionState.multiBlock ? state.selectionState : null) ||
      expandCaretToWordIfCollapsed();

    if (selInfo && selInfo.editable && selInfo.range && !selInfo.multiBlock && selInfo.text && selInfo.text.trim()) {
      var blkSel = findBlock(doc, selInfo.blockId);
      if (blkSel) {
        var parts = splitEditableSelectionMarkdown(selInfo.editable, selInfo.range);
        var cleanTex = Core.stripMarkdownFormatting(parts.selectedMd).replace(/^\$+|\$+$/g, '').trim() || 'E = mc^2';
        pushUndoSnapshot();
        var priorCount = Core.parseInlineRuns(parts.beforeMd).filter(function (r) { return r.math; }).length;
        blkSel.variants[blkSel.activeVariant] = parts.beforeMd + '$' + cleanTex + '$' + parts.afterMd;
        el('selectionToolbar').classList.add('wo-hidden');
        state.selectionState = null;
        clearBrowserSelection();
        renderSingleBlock(blkSel.id);
        saveToStorage();

        var blockElSel = el('editorContainer').querySelector('.wo-block[data-block-id="' + blkSel.id + '"]');
        var spansSel = blockElSel ? blockElSel.querySelectorAll('.wo-math') : [];
        var targetSpanSel = spansSel[priorCount] || spansSel[spansSel.length - 1];
        if (targetSpanSel) openMathPopover(blkSel.id, targetSpanSel);
        return blkSel.id;
      }
    }

    var bid = explicitBlockId || state.activeBlockId || (doc.blocks[0] && doc.blocks[0].id);
    var blk = findBlock(doc, bid);
    if (!blk || blk.type === 'hr') {
      blk = Core.createBlock('p', ['']);
      doc.blocks.push(blk);
      bid = blk.id;
    }

    pushUndoSnapshot();
    var existing = blk.variants[blk.activeVariant] || '';
    var prefixCount = Core.parseInlineRuns(existing).filter(function (r) { return r.math; }).length;
    var spacer = existing && !/\s$/.test(existing) ? ' ' : '';
    blk.variants[blk.activeVariant] = existing + spacer + '$E = mc^2$';
    renderPageBlocks();
    saveToStorage();

    var blkNode = el('editorContainer').querySelector('.wo-block[data-block-id="' + bid + '"]');
    var spans = blkNode ? blkNode.querySelectorAll('.wo-math') : [];
    var newSpan = spans[prefixCount] || spans[spans.length - 1];
    if (newSpan) openMathPopover(bid, newSpan);
    return bid;
  }

  function formatDocumentTypography() {
    var doc = activeDoc();
    if (!doc || !Core.applySmartTypography) return 0;
    pushUndoSnapshot();
    var changedCount = 0;
    doc.blocks.forEach(function (blk) {
      if (blk.type === 'hr') return;
      blk.variants = blk.variants.map(function (v) {
        var nextV = Core.applySmartTypography(v);
        if (nextV !== v) changedCount += 1;
        return nextV;
      });
    });
    renderPageBlocks();
    saveToStorage();
    showToast(changedCount > 0 ? 'Formatted typography in ' + changedCount + ' block(s)' : 'Typography already crisp');
    return changedCount;
  }

  function expandCaretToWordIfCollapsed() {
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    var range = sel.getRangeAt(0);
    var node = range.startContainer;
    var editable = (node.nodeType === 1 ? node : node.parentElement).closest('.wo-editable');
    if (!editable) return null;

    if (!range.collapsed && range.toString().trim()) {
      return {
        blockId: editable.getAttribute('data-block-id'),
        text: range.toString(),
        range: range.cloneRange(),
        editable: editable
      };
    }

    if (node.nodeType === 3) {
      var val = node.nodeValue || '';
      var pos = range.startOffset;
      var left = pos;
      var right = pos;
      while (left > 0 && /[A-Za-z0-9'\u2019-]/.test(val[left - 1])) left -= 1;
      while (right < val.length && /[A-Za-z0-9'\u2019-]/.test(val[right])) right += 1;
      while (left < right && /['\u2019-]/.test(val[left])) left += 1;
      while (right > left && /['\u2019-]/.test(val[right - 1])) right -= 1;
      if (right > left) {
        var wordRange = document.createRange();
        wordRange.setStart(node, left);
        wordRange.setEnd(node, right);
        return {
          blockId: editable.getAttribute('data-block-id'),
          text: wordRange.toString(),
          range: wordRange,
          editable: editable
        };
      }
    }
    return null;
  }

  function pushUndoSnapshot() {
    var doc = activeDoc();
    if (!doc) return;
    ensureStartOfDay();
    var snap = JSON.stringify(doc);
    var last = state.undoStack.length ? state.undoStack[state.undoStack.length - 1] : null;
    if (last && last.docId === doc.id && last.json === snap) return;
    state.undoStack.push({ docId: doc.id, json: snap });
    if (state.undoStack.length > 40) state.undoStack.shift();
    state.redoStack = [];
  }

  function restoreSnapshot(snap, targetPushStack) {
    if (!snap) return false;
    var current = activeDoc();
    if (current && targetPushStack) {
      targetPushStack.push({ docId: current.id, json: JSON.stringify(current) });
    }
    var restored = JSON.parse(snap.json);
    var replaced = false;
    for (var i = 0; i < state.docs.length; i += 1) {
      if (state.docs[i].id === restored.id) {
        state.docs[i] = restored;
        replaced = true;
        break;
      }
    }
    if (!replaced) state.docs.unshift(restored);
    state.activeDocId = restored.id;
    closeAllPopoversExcept(null);
    renderPageBlocks();
    saveToStorage();
    return true;
  }

  function performUndo() {
    if (state.undoStack.length === 0) return false;
    var snap = state.undoStack.pop();
    if (restoreSnapshot(snap, state.redoStack)) {
      showToast('Undid change');
      return true;
    }
    return false;
  }

  function performRedo() {
    if (state.redoStack.length === 0) return false;
    var snap = state.redoStack.pop();
    if (restoreSnapshot(snap, state.undoStack)) {
      showToast('Redid change');
      return true;
    }
    return false;
  }

  function findAtomicTokenInEditable(node, editable) {
    var cur = node && node.nodeType === 1 ? node : (node ? node.parentElement : null);
    while (cur && cur !== editable) {
      if (
        cur.classList &&
        (cur.classList.contains('wo-alt') ||
          cur.classList.contains('wo-ghost') ||
          cur.classList.contains('wo-note') ||
          cur.classList.contains('wo-math') ||
          cur.classList.contains('wo-inline-image'))
      ) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return null;
  }

  /* --------------------------------------------------------------------------
   * Links and pasting (slice M1)
   * ------------------------------------------------------------------------*/

  /** The length of the text the Markdown shows on the page. */
  function renderedLength(md) {
    var probe = document.createElement('div');
    renderRawVariantIntoElement(probe, md);
    return probe.textContent.length;
  }

  /** Put the caret in the block just before the words `afterMd` shows at its end. */
  function caretBeforeTail(blockId, afterMd) {
    var editable = blockEditable(blockId);
    if (editable) placeCaretAt(editable, editable.textContent.length - renderedLength(afterMd));
  }

  /**
   * A paste of text (slice M1): an address over a selection links it; several lines become their
   * own blocks, read as Markdown; one line goes in at the caret and shows its formats at once.
   */
  function pasteText(ev, blockId, editable, text) {
    var sel = window.getSelection();
    var range = sel && sel.rangeCount && editable.contains(sel.getRangeAt(0).startContainer) ? sel.getRangeAt(0) : null;
    var kind = Links.pasteKind(text, Boolean(range && range.toString().trim()));
    var blk = findBlock(activeDoc(), blockId);
    if (kind === 'none' || !range || !blk) return;
    ev.preventDefault();
    pushUndoSnapshot();
    markSessionActivity(blockId, 'drafted');
    var parts = splitEditableSelectionMarkdown(editable, range);
    if (kind === 'blocks') {
      pasteBlocks(blk, parts, text);
      return;
    }
    var md = kind === 'link' ? Links.markdown(parts.selectedMd, Links.normalizeUrl(text)) : text;
    blk.variants[blk.activeVariant] = parts.beforeMd + md + parts.afterMd;
    renderSingleBlock(blockId);
    caretBeforeTail(blockId, parts.afterMd);
    saveToStorage();
  }

  /** Several pasted lines: the first joins the paragraph at the caret, the rest follow as blocks, and the words after the caret close the last. */
  function pasteBlocks(blk, parts, text) {
    var doc = activeDoc();
    var pasted = Core.parseWorkingMarkdown(text).blocks;
    var first = pasted.shift();
    var lead = /^\s/.test(text) && /\S$/.test(parts.beforeMd) ? ' ' : '';
    if (!parts.beforeMd.trim() && blk.type === 'p') blk.type = first.type;
    blk.variants[blk.activeVariant] = parts.beforeMd + lead + first.variants[first.activeVariant];
    var last = pasted.length ? pasted[pasted.length - 1] : blk;
    if (last.type === 'hr' && parts.afterMd.trim()) {
      last = Core.createBlock('p', ['']);
      pasted.push(last);
    }
    if (last.type !== 'hr') last.variants[last.activeVariant] += parts.afterMd;
    doc.blocks.splice.apply(doc.blocks, [findBlockIndex(doc, blk.id) + 1, 0].concat(pasted));
    renderPageBlocks();
    if (last.type === 'hr') focusBlock(blk.id, true);
    else caretBeforeTail(last.id, parts.afterMd);
    saveToStorage();
  }

  /** Which of its block's links (an index into Links.find of the raw text) the link on the page is. */
  function linkIndexOf(a) {
    var editable = a.closest('.wo-editable');
    var blk = findBlock(activeDoc(), editable.getAttribute('data-block-id'));
    var label = serializeDomNodes(a);
    var href = a.getAttribute('data-href');
    var same = Array.prototype.filter.call(editable.querySelectorAll('a.wo-link'), function (x) {
      return !x.closest('.wo-alt, .wo-ghost, .wo-note') && x.getAttribute('data-href') === href && serializeDomNodes(x) === label;
    });
    return Links.nth(blk.variants[blk.activeVariant] || '', label, href, same.indexOf(a));
  }

  /** The link the range sits in, or null. */
  function linkAround(range) {
    var node = range.commonAncestorContainer;
    var elNode = node.nodeType === 1 ? node : node.parentElement;
    var a = elNode && elNode.closest ? elNode.closest('a.wo-link') : null;
    return a && !a.closest('.wo-alt, .wo-ghost, .wo-note') ? a : null;
  }

  /** The link box for an existing link, under it. */
  function editLink(a, focusInput) {
    var blockId = a.closest('.wo-editable').getAttribute('data-block-id');
    var target = { blockId: blockId, index: linkIndexOf(a), href: a.getAttribute('data-href') };
    openLinkPopover(target, a.getBoundingClientRect(), focusInput);
  }

  /** A click on a link in the page: Ctrl or Cmd opens it; a plain click shows its box (the caret stays where it was put). */
  function onLinkClick(a, ev) {
    if (ev.ctrlKey || ev.metaKey) {
      closeAllPopoversExcept(null);
      openExternalUrl(Links.safeHref(a.getAttribute('data-href')));
      return;
    }
    editLink(a, false);
  }

  function openLinkPopover(target, rect, focusInput) {
    closeAllPopoversExcept('linkPopover');
    state.linkTarget = target;
    el('linkUrlInput').value = target.href || '';
    el('linkStatus').textContent = '';
    el('linkRemoveBtn').classList.toggle('wo-hidden', target.index == null);
    el('linkOpenBtn').classList.toggle('wo-hidden', !Links.safeHref(target.href));
    el('selectionToolbar').classList.add('wo-hidden');
    el('linkPopover').classList.remove('wo-hidden');
    positionFloatingElement(el('linkPopover'), rect, false);
    if (focusInput) el('linkUrlInput').focus();
  }

  /** The caret's place, when it is in a paragraph: { blockId, range, editable }. */
  function caretInfo() {
    var range = liveRange();
    var node = range ? range.startContainer : null;
    var elNode = node && (node.nodeType === 1 ? node : node.parentElement);
    var editable = elNode && elNode.closest ? elNode.closest('#editorContainer .wo-editable') : null;
    return editable ? { blockId: editable.getAttribute('data-block-id'), range: range.cloneRange(), editable: editable } : null;
  }

  /**
   * Link (slice M1): the selected words, else the word at the caret, else the caret's place, get
   * an address from the link box; on a link's words the box edits that link.
   */
  /** What Link acts on: the selection given, else the toolbar's, else the word at the caret, else the caret. */
  function linkPlace(explicit) {
    var picked = state.selectionState && !state.selectionState.multiBlock ? state.selectionState : null;
    var info = explicit || picked || expandCaretToWordIfCollapsed() || caretInfo();
    return info && info.range && info.editable ? info : null;
  }

  function startLink(explicit) {
    var info = linkPlace(explicit);
    if (!info) {
      showToast('Put the caret in a paragraph to add a link');
      return;
    }
    var a = linkAround(info.range);
    if (a) {
      editLink(a, true);
      return;
    }
    var rect = info.range.getBoundingClientRect ? info.range.getBoundingClientRect() : null;
    var target = { blockId: info.blockId || info.editable.getAttribute('data-block-id'), parts: splitEditableSelectionMarkdown(info.editable, info.range) };
    openLinkPopover(target, rect && rect.width ? rect : info.editable.getBoundingClientRect(), true);
  }

  /** The block's text with the new link in it: the selected words linked, or the address itself at the caret. */
  function textWithNewLink(parts, url) {
    var spacer = !parts.selectedMd && /\S$/.test(parts.beforeMd) ? ' ' : '';
    return parts.beforeMd + spacer + Links.markdown(parts.selectedMd, url) + parts.afterMd;
  }

  /** Put the caret just after the block's nth link on the page. */
  function caretAfterLink(blockId, n) {
    var editable = blockEditable(blockId);
    var a = editable ? editable.querySelectorAll('a.wo-link')[n] : null;
    if (!a) return;
    var outer = a;
    while (outer.parentNode !== editable) outer = outer.parentNode;
    var range = document.createRange();
    range.setStartAfter(outer);
    range.collapse(true);
    editable.focus();
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  /** Apply the link box: a new link, or the link's new address. False when the address isn't one. */
  function applyLink() {
    var t = state.linkTarget;
    var blk = t ? findBlock(activeDoc(), t.blockId) : null;
    if (!blk) return false;
    var url = Links.normalizeUrl(el('linkUrlInput').value);
    if (!url) {
      el('linkStatus').textContent = 'Enter a web address, such as https://example.com';
      return false;
    }
    pushUndoSnapshot();
    var raw = blk.variants[blk.activeVariant] || '';
    blk.variants[blk.activeVariant] = t.parts ? textWithNewLink(t.parts, url) : Links.replace(raw, t.index, url);
    var n = t.parts ? Links.find(t.parts.beforeMd).length : t.index;
    closeAllPopoversExcept(null);
    renderSingleBlock(t.blockId);
    caretAfterLink(t.blockId, n);
    saveToStorage();
    return true;
  }

  /** Remove the link the box shows, keeping its words. */
  function removeLink() {
    var t = state.linkTarget;
    var blk = t ? findBlock(activeDoc(), t.blockId) : null;
    if (!blk || t.index == null) return;
    pushUndoSnapshot();
    blk.variants[blk.activeVariant] = Links.unlink(blk.variants[blk.activeVariant] || '', t.index);
    closeAllPopoversExcept(null);
    renderSingleBlock(t.blockId);
    saveToStorage();
  }

  function splitEditableSelectionMarkdown(editable, range) {
    var normRange = range.cloneRange();
    var startAtom = findAtomicTokenInEditable(normRange.startContainer, editable);
    var endAtom = findAtomicTokenInEditable(normRange.endContainer, editable);
    if (startAtom && startAtom === endAtom) {
      normRange.setStartBefore(startAtom);
      normRange.setEndAfter(startAtom);
    } else {
      if (startAtom) normRange.setStartBefore(startAtom);
      if (endAtom) normRange.setEndAfter(endAtom);
    }

    var beforeRange = document.createRange();
    beforeRange.setStart(editable, 0);
    beforeRange.setEnd(normRange.startContainer, normRange.startOffset);
    var beforeMd = hiddenQuoteMark(editable) + serializeDomNodes(beforeRange.cloneContents());

    var afterRange = document.createRange();
    afterRange.setStart(normRange.endContainer, normRange.endOffset);
    afterRange.setEnd(editable, editable.childNodes.length);
    var afterMd = withQuoteClosing(editable, serializeDomNodes(afterRange.cloneContents()));

    var selRoot = document.createElement('div');
    selRoot.appendChild(normRange.cloneContents());
    var ancestor = normRange.commonAncestorContainer.nodeType === 1
      ? normRange.commonAncestorContainer
      : normRange.commonAncestorContainer.parentElement;
    while (ancestor && ancestor !== editable) {
      var aTag = ancestor.tagName;
      if (aTag === 'STRONG' || aTag === 'B' || aTag === 'EM' || aTag === 'I' || aTag === 'CODE') {
        var wrap = document.createElement(aTag);
        while (selRoot.firstChild) {
          wrap.appendChild(selRoot.firstChild);
        }
        selRoot.appendChild(wrap);
      }
      ancestor = ancestor.parentElement;
    }
    var selectedMd = serializeDomNodes(selRoot);

    return {
      beforeMd: beforeMd,
      selectedMd: selectedMd,
      afterMd: afterMd,
      range: normRange
    };
  }

  function clearBrowserSelection() {
    try {
      var curSel = window.getSelection();
      if (curSel && curSel.removeAllRanges) curSel.removeAllRanges();
    } catch (_) {
      // ignore
    }
  }

  function makeInlineAltFromSelection(selInfo, initialOptions) {
    if (!selInfo || !selInfo.editable || !selInfo.range) return;
    var doc = activeDoc();
    var blk = findBlock(doc, selInfo.blockId);
    if (!blk) return;

    var parts = splitEditableSelectionMarkdown(selInfo.editable, selInfo.range);
    var wsMatch = parts.selectedMd.match(/^(\s*)([\s\S]*?)(\s*)$/);
    var leadWs = wsMatch ? wsMatch[1] : '';
    var coreMd = wsMatch ? wsMatch[2] : parts.selectedMd.trim();
    var trailWs = wsMatch ? wsMatch[3] : '';
    if (!coreMd) return;

    // Full-paragraph selection promotes cleanly to Paragraph Alternatives instead of nesting whole-block inline takes
    if (
      !Array.isArray(initialOptions) &&
      !parts.beforeMd.trim() &&
      !parts.afterMd.trim() &&
      (blk.variants.length > 1 || Core.countWords(coreMd) >= 10)
    ) {
      el('selectionToolbar').classList.add('wo-hidden');
      state.selectionState = null;
      clearBrowserSelection();
      openBlockAltPopover(selInfo.blockId);
      el('altNewInput').focus();
      return;
    }

    var priorAltCount = Core.parseInlineTokens(parts.beforeMd).filter(function (t) {
      return t.kind === 'alt';
    }).length;

    var opts = Array.isArray(initialOptions) && initialOptions.length >= 2
      ? initialOptions
      : [coreMd, coreMd];

    pushUndoSnapshot();
    blk.variants[blk.activeVariant] =
      parts.beforeMd +
      leadWs +
      Core.serializeInlineTokens([{ kind: 'alt', options: opts, active: 0 }]) +
      trailWs +
      parts.afterMd;
    renderSingleBlock(selInfo.blockId);
    el('selectionToolbar').classList.add('wo-hidden');
    state.selectionState = null;
    clearBrowserSelection();
    scheduleSave();

    var blockEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + selInfo.blockId + '"]');
    var spans = blockEl ? blockEl.querySelectorAll('.wo-alt') : [];
    var targetSpan =
      priorAltCount >= 0 && spans[priorAltCount]
        ? spans[priorAltCount]
        : (spans.length ? spans[spans.length - 1] : null);
    if (targetSpan) {
      openInlineAltPopover(selInfo.blockId, targetSpan.getAttribute('data-alt-id'), targetSpan);
      el('altNewInput').focus();
    }
  }

  function ghostInlineSelection(selInfo) {
    if (!selInfo || !selInfo.editable || !selInfo.range) return false;
    var doc = activeDoc();
    var blk = findBlock(doc, selInfo.blockId);
    if (!blk) return false;

    var parts = splitEditableSelectionMarkdown(selInfo.editable, selInfo.range);
    if (!parts.selectedMd.trim()) return false;

    pushUndoSnapshot();
    var innerGhost = parts.selectedMd.replace(/\{~~([\s\S]*?)~~\}/g, '$1');
    blk.variants[blk.activeVariant] = parts.beforeMd + '{~~' + innerGhost + '~~}' + parts.afterMd;
    markSessionActivity(selInfo.blockId, 'ghosted');
    recordHistorySnapshot('Ghosted selection');
    renderSingleBlock(selInfo.blockId);
    el('selectionToolbar').classList.add('wo-hidden');
    state.selectionState = null;
    clearBrowserSelection();
    if (Audio) Audio.playSweep();
    saveToStorage();
    showToast('Ghosted selection (excluded from word count & exports)');
    return true;
  }

  function ghostSelectionOrActiveBlock() {
    var selInfo = state.selectionState;
    if (selInfo && selInfo.multiBlock) {
      var doc = activeDoc();
      var startIdx = findBlockIndex(doc, selInfo.startBlockId);
      var endIdx = findBlockIndex(doc, selInfo.endBlockId);
      if (startIdx !== -1 && endIdx !== -1) {
        pushUndoSnapshot();
        var lo = Math.min(startIdx, endIdx);
        var hi = Math.max(startIdx, endIdx);
        for (var i = lo; i <= hi; i += 1) {
          doc.blocks[i].ghosted = true;
        }
        if (typeof clearMultiBlockSelection === 'function') clearMultiBlockSelection();
        renderPageBlocks();
        el('selectionToolbar').classList.add('wo-hidden');
        state.selectionState = null;
        clearBrowserSelection();
        if (Audio) Audio.playSweep();
        saveToStorage();
        showToast('Ghosted selected blocks');
        return true;
      }
    }
    if (selInfo && selInfo.text.trim()) {
      if (ghostInlineSelection(selInfo)) return true;
    }
    if (state.activeBlockId) {
      return toggleGhostBlock(state.activeBlockId);
    }
    return false;
  }

  function extractMultiBlockSelectionMarkdown(doc, selInfo, lo, hi) {
    var chunks = [];
    var olCount = 0;
    for (var i = lo; i <= hi; i += 1) {
      var blkItem = doc.blocks[i];
      if (!blkItem) continue;
      if (blkItem.type === 'ol') olCount += 1;
      else olCount = 0;
      var edEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + blkItem.id + '"] .wo-editable');
      if (selInfo.range && i === lo && edEl && edEl.contains(selInfo.range.startContainer)) {
        try {
          var startSlice = document.createRange();
          startSlice.setStart(selInfo.range.startContainer, selInfo.range.startOffset);
          startSlice.setEnd(edEl, edEl.childNodes.length);
          var startMd = splitEditableSelectionMarkdown(edEl, startSlice).selectedMd.trim();
          if (startMd) chunks.push(startMd);
          continue;
        } catch (_) {
          // fall through to clean variant
        }
      } else if (selInfo.range && i === hi && edEl && edEl.contains(selInfo.range.endContainer)) {
        try {
          var endSlice = document.createRange();
          endSlice.setStart(edEl, 0);
          endSlice.setEnd(selInfo.range.endContainer, selInfo.range.endOffset);
          var endMd = splitEditableSelectionMarkdown(edEl, endSlice).selectedMd.trim();
          if (endMd) chunks.push(endMd);
          continue;
        } catch (_) {
          // fall through to clean variant
        }
      }
      var clean = Core.resolveInlineClean(blkItem.variants[blkItem.activeVariant], { keepNotes: true }).trim();
      if (clean) {
        if (blkItem.type === 'ul') chunks.push('- ' + clean);
        else if (blkItem.type === 'ol') chunks.push(olCount + '. ' + clean);
        else chunks.push(clean);
      }
    }
    return chunks.join('\n\n') || selInfo.text.trim();
  }

  function sweepSelectionOrBlockToOverflow(explicitSelInfo) {
    var doc = activeDoc();
    var validExplicit =
      explicitSelInfo &&
      typeof explicitSelInfo.text === 'string' &&
      (explicitSelInfo.range || explicitSelInfo.multiBlock)
        ? explicitSelInfo
        : null;
    var selInfo = validExplicit || state.selectionState;

    if (selInfo && selInfo.text.trim()) {
      pushUndoSnapshot();
      var text = '';

      if (selInfo.multiBlock) {
        var startIdx = findBlockIndex(doc, selInfo.startBlockId);
        var endIdx = findBlockIndex(doc, selInfo.endBlockId);
        var lo = startIdx === -1 ? 0 : Math.min(startIdx, endIdx);
        var hi = endIdx === -1 ? doc.blocks.length - 1 : Math.max(startIdx, endIdx);
        var affectedIds = doc.blocks.slice(lo, hi + 1).map(function (b) { return b.id; });
        text = extractMultiBlockSelectionMarkdown(doc, selInfo, lo, hi);

        if (selInfo.range) {
          selInfo.range.deleteContents();
          for (var a = 0; a < affectedIds.length; a += 1) {
            var bid = affectedIds[a];
            var bIdx = findBlockIndex(doc, bid);
            if (bIdx === -1) continue;
            var blkItem = doc.blocks[bIdx];
            var edEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + bid + '"] .wo-editable');
            if (edEl) {
              blkItem.variants[blkItem.activeVariant] = serializeEditableDom(edEl).replace(/[ \t]{2,}/g, ' ').trim();
            }
            if (blkItem.variants.length === 1 && blkItem.variants[0] === '' && doc.blocks.length > 1) {
              doc.blocks.splice(bIdx, 1);
            }
          }
        } else {
          doc.blocks.splice(lo, hi - lo + 1);
          if (doc.blocks.length === 0) {
            doc.blocks.push(Core.createBlock('p', ['']));
          }
        }
        if (typeof clearMultiBlockSelection === 'function') clearMultiBlockSelection();
        doc.overflow.unshift({ id: Core.nextId('ov'), text: text, createdAt: Date.now() });
        renderPageBlocks();
      } else {
        var parts = splitEditableSelectionMarkdown(selInfo.editable, selInfo.range);
        text = parts.selectedMd.trim() || selInfo.text.trim();
        var blk = findBlock(doc, selInfo.blockId);
        if (blk) {
          blk.variants[blk.activeVariant] = Core.joinMarkdownSegments(parts.beforeMd, parts.afterMd)
            .replace(/[ \t]{2,}/g, ' ')
            .trim();
        }
        doc.overflow.unshift({ id: Core.nextId('ov'), text: text, createdAt: Date.now() });
        if (blk && blk.variants.length === 1 && blk.variants[0] === '' && doc.blocks.length > 1) {
          doc.blocks.splice(findBlockIndex(doc, selInfo.blockId), 1);
          renderPageBlocks();
        } else {
          renderSingleBlock(selInfo.blockId);
        }
      }

      clearBrowserSelection();
      el('selectionToolbar').classList.add('wo-hidden');
      state.selectionState = null;
      if (Audio) Audio.playSweep();
      saveToStorage();
      showToast('Swept selection to Overflow');
      return true;
    }
    if (state.activeBlockId) {
      return sweepBlockToOverflow(state.activeBlockId);
    }
    return false;
  }

  function isIgnoredEditableChrome(node) {
    return Boolean(
      node &&
        node.nodeType === 1 &&
        node.classList &&
        (node.classList.contains('wo-alt-badge') ||
          node.classList.contains('wo-alt-dots') ||
          node.classList.contains('wo-alt-chord-tag') ||
          node.classList.contains('wo-inline-image-caption') ||
          node.classList.contains('wo-inline-image-missing') ||
          node.classList.contains('wo-math'))
    );
  }

  function isVisibleTextNodeInEditable(textNode, editable) {
    var cur = textNode ? textNode.parentElement : null;
    while (cur && cur !== editable) {
      if (isIgnoredEditableChrome(cur)) return false;
      cur = cur.parentElement;
    }
    return true;
  }

  function measureVisibleOffsetAtBoundary(editable, targetContainer, targetOffset) {
    var count = 0;
    var found = false;
    function walk(node) {
      if (found) return;
      if (node === targetContainer) {
        if (node.nodeType === 3) {
          var slice = (node.nodeValue || '').slice(0, targetOffset).replace(/[\u200B\u2060]/g, '');
          count += slice.length;
          found = true;
          return;
        }
        for (var c = 0; c < targetOffset && c < node.childNodes.length; c += 1) {
          walk(node.childNodes[c]);
          if (found) return;
        }
        found = true;
        return;
      }
      if (node.nodeType === 3) {
        if (isVisibleTextNodeInEditable(node, editable)) {
          count += (node.nodeValue || '').replace(/[\u200B\u2060]/g, '').length;
        }
        return;
      }
      if (node.nodeType !== 1 || isIgnoredEditableChrome(node)) return;
      for (var i = 0; i < node.childNodes.length; i += 1) {
        walk(node.childNodes[i]);
        if (found) return;
      }
    }
    walk(editable);
    return count;
  }

  function resolveVisibleOffsetBoundary(editable, targetChars) {
    var acc = 0;
    var result = null;
    var lastVisible = null;
    function walk(node) {
      if (result) return;
      if (node.nodeType === 3) {
        if (!isVisibleTextNodeInEditable(node, editable)) return;
        var val = node.nodeValue || '';
        var clean = val.replace(/[\u200B\u2060]/g, '');
        lastVisible = { node: node, offset: val.length };
        if (targetChars <= acc + clean.length) {
          var want = Math.max(0, targetChars - acc);
          var seen = 0;
          var rawOff = 0;
          while (rawOff < val.length && seen < want) {
            if (val[rawOff] !== '\u200B' && val[rawOff] !== '\u2060') seen += 1;
            rawOff += 1;
          }
          result = { node: node, offset: rawOff };
          return;
        }
        acc += clean.length;
        return;
      }
      if (node.nodeType !== 1 || isIgnoredEditableChrome(node)) return;
      for (var i = 0; i < node.childNodes.length; i += 1) {
        walk(node.childNodes[i]);
        if (result) return;
      }
    }
    walk(editable);
    if (result) return result;
    if (lastVisible) return lastVisible;
    return { node: editable, offset: 0 };
  }

  function selectPlainOffsetRangeInEditable(editable, startChars, endChars) {
    if (!editable) return;
    try {
      editable.focus();
      var startPos = resolveVisibleOffsetBoundary(editable, startChars);
      var endPos = endChars <= startChars ? startPos : resolveVisibleOffsetBoundary(editable, endChars);
      var r = document.createRange();
      r.setStart(startPos.node, startPos.offset);
      r.setEnd(endPos.node, endPos.offset);
      var sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(r);
      }
    } catch (_) {
      // ignore in headless DOM
    }
    updateSelectionToolbar();
  }

  function findAncestorFormattingTag(node, editable, marker) {
    var wantA = marker === '**' ? 'STRONG' : 'EM';
    var wantB = marker === '**' ? 'B' : 'I';
    var cur = node && node.nodeType === 1 ? node : (node ? node.parentElement : null);
    while (cur && cur !== editable) {
      if (cur.tagName === wantA || cur.tagName === wantB) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  function isCaretAtEndOfNode(fmtEl, range) {
    try {
      var probe = range.cloneRange();
      probe.selectNodeContents(fmtEl);
      probe.setStart(range.endContainer, range.endOffset);
      return probe.toString().replace(/[\u200B\u2060]/g, '').length === 0;
    } catch (_) {
      return false;
    }
  }

  function toggleMarkerOnRawVariant(rawVariant, marker) {
    var raw = String(rawVariant == null ? '' : rawVariant);
    if (!raw.trim()) return raw;
    var runs = Core.parseInlineRuns(raw);
    if (marker === '**') {
      if (runs.length === 1 && runs[0].bold && runs[0].italic) return '*' + runs[0].text + '*';
      if (runs.length === 1 && runs[0].bold) return runs[0].text;
      if (runs.length === 1 && runs[0].italic) return '***' + runs[0].text + '***';
      return !/[{`]/.test(raw) ? '**' + raw.replace(/\*\*/g, '') + '**' : '**' + raw + '**';
    }
    if (runs.length === 1 && runs[0].bold && runs[0].italic) return '**' + runs[0].text + '**';
    if (runs.length === 1 && runs[0].italic) return runs[0].text;
    if (runs.length === 1 && runs[0].bold) return '***' + runs[0].text + '***';
    return !/[{`]/.test(raw) ? '*' + raw.replace(/(?<!\*)\*(?!\*)/g, '') + '*' : '*' + raw + '*';
  }

  function toggleFormatInSourceMode(marker) {
    var ta = el('sourceTextarea');
    if (!ta) return false;
    var val = ta.value || '';
    var start = typeof ta.selectionStart === 'number' ? ta.selectionStart : 0;
    var end = typeof ta.selectionEnd === 'number' ? ta.selectionEnd : start;
    var selected = val.slice(start, end);
    var mLen = marker.length;
    var leftStars = 0;
    while (start - 1 - leftStars >= 0 && val[start - 1 - leftStars] === '*') leftStars += 1;
    var rightStars = 0;
    while (end + rightStars < val.length && val[end + rightStars] === '*') rightStars += 1;
    var shared = Math.min(leftStars, rightStars);

    var nextVal;
    var nextStart;
    var nextEnd;

    if (marker === '**' && shared >= 2) {
      nextVal = val.slice(0, start - 2) + selected + val.slice(end + 2);
      nextStart = start - 2;
      nextEnd = end - 2;
    } else if (marker === '*' && (shared === 1 || shared >= 3)) {
      nextVal = val.slice(0, start - 1) + selected + val.slice(end + 1);
      nextStart = start - 1;
      nextEnd = end - 1;
    } else if (shared === 0 && /^\*{3}[\s\S]*\*{3}$/.test(selected) && selected.length >= 6) {
      var trimmed3 = selected.slice(mLen, -mLen);
      nextVal = val.slice(0, start) + trimmed3 + val.slice(end);
      nextStart = start;
      nextEnd = start + trimmed3.length;
    } else if (
      shared === 0 &&
      selected.length >= mLen * 2 &&
      selected.slice(0, mLen) === marker &&
      selected.slice(-mLen) === marker &&
      (marker === '*' || selected.slice(0, 3) !== '***')
    ) {
      var inner = selected.slice(mLen, -mLen);
      nextVal = val.slice(0, start) + inner + val.slice(end);
      nextStart = start;
      nextEnd = start + inner.length;
    } else {
      nextVal = val.slice(0, start) + marker + selected + marker + val.slice(end);
      nextStart = start + mLen;
      nextEnd = nextStart + selected.length;
    }

    ta.value = nextVal;
    ta.focus();
    if (typeof ta.setSelectionRange === 'function') {
      ta.setSelectionRange(nextStart, nextEnd);
    }
    scheduleSave();
    return true;
  }

  function toggleFormatOnMultiBlock(marker) {
    var mb = getMultiSelectedBlockRange();
    if (!mb || mb.blocks.length === 0) return false;
    var nonEmptyBlocks = mb.blocks.filter(function (b) {
      return b && b.type !== 'hr' && String(b.variants[b.activeVariant] || '').trim();
    });
    if (nonEmptyBlocks.length === 0) return false;

    var allAlreadyFormatted = nonEmptyBlocks.every(function (b) {
      var runs = Core.parseInlineRuns(b.variants[b.activeVariant] || '');
      return runs.length > 0 && runs.every(function (r) {
        return !String(r.text || '').trim() || (marker === '**' ? Boolean(r.bold) : Boolean(r.italic));
      });
    });

    pushUndoSnapshot();
    var anchorId = mb.blocks[0].id;
    var focusId = mb.blocks[mb.blocks.length - 1].id;
    nonEmptyBlocks.forEach(function (b) {
      var raw = b.variants[b.activeVariant] || '';
      var runs = Core.parseInlineRuns(raw);
      if (allAlreadyFormatted) {
        b.variants[b.activeVariant] = toggleMarkerOnRawVariant(raw, marker);
      } else {
        var alreadyHasMarker = runs.length > 0 && runs.every(function (r) {
          return !String(r.text || '').trim() || (marker === '**' ? Boolean(r.bold) : Boolean(r.italic));
        });
        if (!alreadyHasMarker) {
          b.variants[b.activeVariant] = toggleMarkerOnRawVariant(raw, marker);
        }
      }
    });
    renderPageBlocks();
    setMultiBlockSelection(anchorId, focusId);
    scheduleSave();
    return true;
  }

  /** Strikethrough (slice M2) on the selection or the word at the caret, or off when it is all struck. One undo step. */
  function toggleStrike(explicitSelInfo) {
    var selInfo = explicitSelInfo && explicitSelInfo.range ? explicitSelInfo : state.selectionState || expandCaretToWordIfCollapsed();
    if (state.sourceMode || !selInfo || selInfo.multiBlock || !selInfo.editable || !selInfo.range || !selInfo.text.trim()) return false;
    var blk = findBlock(activeDoc(), selInfo.blockId);
    if (!blk || blk.type === 'code') return false;
    var parts = splitEditableSelectionMarkdown(selInfo.editable, selInfo.range);
    var ws = parts.selectedMd.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!ws[2]) return false;
    var visStart = measureVisibleOffsetAtBoundary(selInfo.editable, parts.range.startContainer, parts.range.startOffset);
    var visEnd = measureVisibleOffsetAtBoundary(selInfo.editable, parts.range.endContainer, parts.range.endOffset);
    pushUndoSnapshot();
    var combined = Core.joinMarkdownSegments(parts.beforeMd, ws[1] + Formats.toggleStrike(ws[2]) + ws[3]);
    blk.variants[blk.activeVariant] = Core.joinMarkdownSegments(combined, parts.afterMd);
    renderSingleBlock(selInfo.blockId);
    scheduleSave();
    selectPlainOffsetRangeInEditable(blockEditable(selInfo.blockId), visStart, visEnd);
    return true;
  }

  function toggleFormatOnSelection(marker, explicitSelInfo) {
    if (state.sourceMode) {
      return toggleFormatInSourceMode(marker);
    }
    var validExplicit =
      explicitSelInfo && typeof explicitSelInfo.text === 'string' && explicitSelInfo.range
        ? explicitSelInfo
        : null;
    if (!validExplicit && state.multiBlockSelection) {
      return toggleFormatOnMultiBlock(marker);
    }

    var curSel = typeof window !== 'undefined' && window.getSelection ? window.getSelection() : null;
    var curRange = curSel && curSel.rangeCount > 0 ? curSel.getRangeAt(0) : null;
    var curNode = curRange ? curRange.startContainer : null;
    var curEditable = curNode
      ? (curNode.nodeType === 1 ? curNode : curNode.parentElement).closest('.wo-editable')
      : null;

    if (!validExplicit && !state.selectionState && curRange && curRange.collapsed && curEditable) {
      var fmtAncestor = findAncestorFormattingTag(curRange.startContainer, curEditable, marker);
      if (fmtAncestor) {
        var fmtPlain = (fmtAncestor.textContent || '').replace(/[\u200B\u2060]/g, '');
        if (!fmtPlain.length) {
          var parentAfterRemove = fmtAncestor.parentNode;
          var nextCaretTarget = document.createTextNode('');
          parentAfterRemove.insertBefore(nextCaretTarget, fmtAncestor);
          parentAfterRemove.removeChild(fmtAncestor);
          try {
            var rmRange = document.createRange();
            rmRange.setStart(nextCaretTarget, 0);
            rmRange.collapse(true);
            curSel.removeAllRanges();
            curSel.addRange(rmRange);
          } catch (_) {
            // ignore
          }
          state.liveFormatEntered = null;
          updateSelectionToolbar();
          return true;
        }
        if (state.liveFormatEntered && state.liveFormatEntered.el === fmtAncestor && isCaretAtEndOfNode(fmtAncestor, curRange)) {
          var zwExit = document.createTextNode('\u200B');
          fmtAncestor.parentNode.insertBefore(zwExit, fmtAncestor.nextSibling);
          try {
            var exitRange = document.createRange();
            exitRange.setStart(zwExit, 1);
            exitRange.collapse(true);
            curSel.removeAllRanges();
            curSel.addRange(exitRange);
          } catch (_) {
            // ignore
          }
          state.liveFormatEntered = null;
          updateSelectionToolbar();
          return true;
        }
      }

      var wordCheck = expandCaretToWordIfCollapsed();
      if (!wordCheck) {
        var fmtTag = document.createElement(marker === '**' ? 'strong' : 'em');
        var zwIn = document.createTextNode('\u200B');
        fmtTag.appendChild(zwIn);
        try {
          var insertR = curRange.cloneRange();
          insertR.insertNode(fmtTag);
          var insideR = document.createRange();
          insideR.setStart(zwIn, 1);
          insideR.collapse(true);
          curSel.removeAllRanges();
          curSel.addRange(insideR);
          state.liveFormatEntered = { el: fmtTag, marker: marker };
        } catch (_) {
          // ignore
        }
        updateSelectionToolbar();
        return true;
      }
    }

    var wasCollapsedWord = Boolean(
      !validExplicit && !state.selectionState && curRange && curRange.collapsed && curEditable
    );
    var selInfo = validExplicit || state.selectionState || expandCaretToWordIfCollapsed();
    if (!selInfo || selInfo.multiBlock || !selInfo.editable || !selInfo.range || !selInfo.text.trim()) return false;

    var blk = findBlock(activeDoc(), selInfo.blockId);
    if (!blk) return false;

    var parts = splitEditableSelectionMarkdown(selInfo.editable, selInfo.range);
    if (!parts.selectedMd.trim()) return false;

    var visStart = measureVisibleOffsetAtBoundary(
      selInfo.editable,
      parts.range.startContainer,
      parts.range.startOffset
    );
    var visEnd = measureVisibleOffsetAtBoundary(
      selInfo.editable,
      parts.range.endContainer,
      parts.range.endOffset
    );
    var visCaret = wasCollapsedWord
      ? measureVisibleOffsetAtBoundary(selInfo.editable, curRange.startContainer, curRange.startOffset)
      : visStart;

    var wsMatch = parts.selectedMd.match(/^(\s*)([\s\S]*?)(\s*)$/);
    var leadWs = wsMatch ? wsMatch[1] : '';
    var core = wsMatch ? wsMatch[2] : parts.selectedMd;
    var trailWs = wsMatch ? wsMatch[3] : '';
    if (!core) return false;

    var runs = Core.parseInlineRuns(core);
    var nextCore = core;
    if (marker === '**') {
      if (runs.length === 1 && runs[0].bold && runs[0].italic) {
        nextCore = '*' + runs[0].text + '*';
      } else if (runs.length === 1 && runs[0].bold) {
        nextCore = runs[0].text;
      } else if (runs.length === 1 && runs[0].italic) {
        nextCore = '***' + runs[0].text + '***';
      } else if (!/[{`]/.test(core)) {
        nextCore = '**' + core.replace(/\*\*/g, '') + '**';
      } else {
        nextCore = '**' + core + '**';
      }
    } else if (marker === '*') {
      if (runs.length === 1 && runs[0].bold && runs[0].italic) {
        nextCore = '**' + runs[0].text + '**';
      } else if (runs.length === 1 && runs[0].italic) {
        nextCore = runs[0].text;
      } else if (runs.length === 1 && runs[0].bold) {
        nextCore = '***' + runs[0].text + '***';
      } else if (!/[{`]/.test(core)) {
        nextCore = '*' + core.replace(/(?<!\*)\*(?!\*)/g, '') + '*';
      } else {
        nextCore = '*' + core + '*';
      }
    }

    pushUndoSnapshot();
    var combined = Core.joinMarkdownSegments(parts.beforeMd, leadWs + nextCore + trailWs);
    combined = Core.joinMarkdownSegments(combined, parts.afterMd);
    blk.variants[blk.activeVariant] = combined;
    renderSingleBlock(selInfo.blockId);
    state.liveFormatEntered = null;

    var refreshedEditable = el('editorContainer')
      ? el('editorContainer').querySelector('.wo-block[data-block-id="' + selInfo.blockId + '"] .wo-editable')
      : null;
    // The toggles join Markdown by hand; stored as the editor writes it, nesting is standard (slice M3).
    if (refreshedEditable) blk.variants[blk.activeVariant] = serializeEditableDom(refreshedEditable);
    scheduleSave();
    if (refreshedEditable) {
      if (wasCollapsedWord) {
        selectPlainOffsetRangeInEditable(refreshedEditable, visCaret, visCaret);
      } else {
        selectPlainOffsetRangeInEditable(refreshedEditable, visStart, visEnd);
      }
    } else {
      clearBrowserSelection();
      if (el('selectionToolbar')) el('selectionToolbar').classList.add('wo-hidden');
      state.selectionState = null;
    }
    return true;
  }

  /* --------------------------------------------------------------------------
   * Inline & Paragraph Alternative Control
   * ------------------------------------------------------------------------*/

  function syncAltTargetDomIdsForBlock(blockId) {
    var target = state.altTarget;
    if (!target || target.mode !== 'inline' || target.blockId !== blockId) return;
    var blockEl = el('editorContainer') ? el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"]') : null;
    if (!blockEl) return;
    var spans = blockEl.querySelectorAll('.wo-alt');
    if (!spans.length) return;
    var idx = typeof target.domOrder === 'number' && spans[target.domOrder] ? target.domOrder : (spans.length === 1 ? 0 : -1);
    if (idx !== -1 && spans[idx]) {
      target.altId = spans[idx].getAttribute('data-alt-id');
      target.domOrder = idx;
    }
  }

  function getAltTokenContext(blockId, altId, explicitDomOrder) {
    var doc = activeDoc();
    var blk = findBlock(doc, blockId);
    if (!blk) return null;
    var raw = blk.variants[blk.activeVariant] || '';
    var tokens = Core.parseInlineTokens(raw);
    var blockEl = el('editorContainer') ? el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"]') : null;
    var allSpans = blockEl ? blockEl.querySelectorAll('.wo-alt') : [];
    var span = blockEl && altId ? blockEl.querySelector('.wo-alt[data-alt-id="' + altId + '"]') : null;

    var altIndex = -1;
    if (blockEl && span) {
      for (var s = 0; s < allSpans.length; s += 1) {
        if (allSpans[s] === span) {
          altIndex = s;
          break;
        }
      }
    } else if (typeof explicitDomOrder === 'number' && explicitDomOrder >= 0) {
      altIndex = explicitDomOrder;
    } else if (
      state.altTarget &&
      state.altTarget.mode === 'inline' &&
      state.altTarget.blockId === blockId &&
      typeof state.altTarget.domOrder === 'number' &&
      state.altTarget.domOrder >= 0
    ) {
      altIndex = state.altTarget.domOrder;
    } else if (allSpans.length === 1) {
      altIndex = 0;
    } else {
      var altCount = tokens.filter(function (t) { return t.kind === 'alt'; }).length;
      if (altCount === 1) altIndex = 0;
    }

    var seenAlt = 0;
    for (var i = 0; i < tokens.length; i += 1) {
      if (tokens[i].kind === 'alt') {
        if ((altId && tokens[i].id === altId) || (altIndex !== -1 && seenAlt === altIndex)) {
          if (state.altTarget && state.altTarget.mode === 'inline' && state.altTarget.blockId === blockId) {
            state.altTarget.domOrder = seenAlt;
            if (allSpans[seenAlt]) state.altTarget.altId = allSpans[seenAlt].getAttribute('data-alt-id');
          }
          return { doc: doc, block: blk, tokens: tokens, tokenIndex: i, token: tokens[i], domOrder: seenAlt };
        }
        seenAlt += 1;
      }
    }
    return null;
  }

  function commitInlineTokens(blockId, tokens, domOrderToRebind) {
    var doc = activeDoc();
    var blk = findBlock(doc, blockId);
    if (!blk) return;

    // Propagate linked chord switches across sibling chords in the block and document
    if (typeof domOrderToRebind === 'number') {
      var seen = 0;
      var changedAlt = null;
      for (var t = 0; t < tokens.length; t += 1) {
        if (tokens[t].kind === 'alt') {
          if (seen === domOrderToRebind) {
            changedAlt = tokens[t];
            break;
          }
          seen += 1;
        }
      }
      if (changedAlt && changedAlt.chordGroup) {
        var cGroup = changedAlt.chordGroup;
        var cIdx = changedAlt.active;
        for (var k = 0; k < tokens.length; k += 1) {
          if (tokens[k].kind === 'alt' && tokens[k] !== changedAlt && tokens[k].chordGroup === cGroup) {
            tokens[k].active = Math.max(0, Math.min(cIdx, tokens[k].options.length - 1));
          }
        }
        doc.blocks.forEach(function (otherBlk) {
          if (otherBlk.id === blockId) return;
          var otherRaw = otherBlk.variants[otherBlk.activeVariant] || '';
          var otherToks = Core.parseInlineTokens(otherRaw);
          var touchedOther = false;
          otherToks.forEach(function (ot) {
            if (ot.kind === 'alt' && ot.chordGroup === cGroup) {
              var clamped = Math.max(0, Math.min(cIdx, ot.options.length - 1));
              if (ot.active !== clamped) {
                ot.active = clamped;
                touchedOther = true;
              }
            }
          });
          if (touchedOther) {
            if (Core.syncArticlesInTokens) otherToks = Core.syncArticlesInTokens(otherToks).tokens;
            otherBlk.variants[otherBlk.activeVariant] = Core.serializeInlineTokens(Core.mergeAdjacentTextTokens(otherToks));
            renderSingleBlock(otherBlk.id);
          }
        });
      }
    }

    if (Core.syncArticlesInTokens) {
      tokens = Core.syncArticlesInTokens(tokens).tokens;
    }

    blk.variants[blk.activeVariant] = Core.serializeInlineTokens(Core.mergeAdjacentTextTokens(tokens));
    renderSingleBlock(blockId);

    if (typeof domOrderToRebind === 'number') {
      var blockEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"]');
      var spans = blockEl ? blockEl.querySelectorAll('.wo-alt') : [];
      if (spans[domOrderToRebind]) {
        var nextAltId = spans[domOrderToRebind].getAttribute('data-alt-id');
        if (state.altTarget && state.altTarget.mode === 'inline' && state.altTarget.blockId === blockId) {
          state.altTarget.altId = nextAltId;
          state.altTarget.domOrder = domOrderToRebind;
        }
        if (state.hoveredAlt && state.hoveredAlt.blockId === blockId) {
          state.hoveredAlt.altId = nextAltId;
        }
      }
    }
    scheduleSave();
  }

  function cycleInlineAlt(blockId, altId, delta) {
    var ctx = getAltTokenContext(blockId, altId);
    if (!ctx) return false;
    var opts = ctx.token.options;
    var next = (ctx.token.active + delta + opts.length) % opts.length;
    ctx.token.active = next;
    commitInlineTokens(blockId, ctx.tokens, ctx.domOrder);
    if (Audio) Audio.playTick(next);
    if (state.altTarget && state.altTarget.mode === 'inline' && state.altTarget.blockId === blockId) {
      renderAltPopoverContent();
    }
    return true;
  }

  function normalizeOptionKey(rawMd) {
    return Core.stripMarkdownFormatting(Core.resolveInlineClean(String(rawMd == null ? '' : rawMd)))
      .replace(/\s+/g, ' ')
      .trim();
  }

  function countDistinctCleanOptions(list) {
    if (!Array.isArray(list)) return 0;
    var seen = {};
    var count = 0;
    for (var i = 0; i < list.length; i += 1) {
      var key = normalizeOptionKey(list[i]);
      if (key && !seen[key]) {
        seen[key] = true;
        count += 1;
      }
    }
    return count;
  }

  function normalizeWholeBlockInlineAlts(blk) {
    if (!blk || !Array.isArray(blk.variants)) return false;
    var unpacked = [];
    var changed = false;
    var nextActive = 0;

    for (var i = 0; i < blk.variants.length; i += 1) {
      var raw = blk.variants[i] || '';
      var tokens = Core.parseInlineTokens(raw);
      var altTokens = [];
      var hasOtherContent = false;
      for (var t = 0; t < tokens.length; t += 1) {
        if (tokens[t].kind === 'alt') altTokens.push(tokens[t]);
        else if (tokens[t].kind === 'text' && !tokens[t].value.trim()) continue;
        else {
          hasOtherContent = true;
          break;
        }
      }

      if (!hasOtherContent && altTokens.length === 1 && altTokens[0].options.length >= 2) {
        changed = true;
        var opts = altTokens[0].options;
        var activeOptIdx = Math.max(0, Math.min(altTokens[0].active || 0, opts.length - 1));
        var isPlaceholderPair =
          opts.length === 2 && normalizeOptionKey(opts[0]) && normalizeOptionKey(opts[0]) === normalizeOptionKey(opts[1]);
        var toPush = isPlaceholderPair ? [opts[0]] : opts;
        if (i === blk.activeVariant) {
          nextActive = unpacked.length + (isPlaceholderPair ? 0 : activeOptIdx);
        }
        for (var o = 0; o < toPush.length; o += 1) {
          unpacked.push(toPush[o]);
        }
      } else {
        if (i === blk.activeVariant) nextActive = unpacked.length;
        unpacked.push(raw);
      }
    }

    if (changed && unpacked.length > 0) {
      blk.variants = unpacked;
      blk.activeVariant = Math.max(0, Math.min(nextActive, unpacked.length - 1));
      return true;
    }
    return false;
  }

  /** Remember the paragraph under the pointer, so the arrows can try its takes in place. */
  function bindParagraphHover(blockId, node) {
    node.addEventListener('mouseover', function () {
      state.hoveredPara = blockId;
    });
    node.addEventListener('mouseout', function (ev) {
      if (!ev.relatedTarget || !node.contains(ev.relatedTarget)) state.hoveredPara = null;
    });
  }

  /** Up or Down alone, as the step through a paragraph's takes; 0 for any other key. */
  function paragraphHoverStep(ev) {
    var step = { ArrowDown: 1, ArrowUp: -1 }[ev.key] || 0;
    return ev.shiftKey || ev.altKey || ev.ctrlKey || ev.metaKey ? 0 : step;
  }

  /**
   * With the pointer on a paragraph that has takes and the caret not in the page or a field, Up
   * and Down try its takes in place, as they do for a hovered word (his "same thing at the
   * paragraph level"). While someone is typing, the arrows stay the caret's.
   */
  function handleParagraphHoverArrows(ev) {
    var step = paragraphHoverStep(ev);
    if (!step || !state.hoveredPara) return false;
    var active = document.activeElement;
    if (active && active.closest && active.closest('.wo-editable, input, textarea, select')) return false;
    if (!cycleBlockAlt(state.hoveredPara, step)) return false;
    ev.preventDefault();
    return true;
  }

  function cycleBlockAlt(blockId, delta) {
    var doc = activeDoc();
    var blk = findBlock(doc, blockId);
    if (!blk || blk.variants.length < 2) return false;
    blk.activeVariant = (blk.activeVariant + delta + blk.variants.length) % blk.variants.length;
    renderSingleBlock(blockId);
    if (Audio) Audio.playTick(blk.activeVariant);
    if (state.altTarget && state.altTarget.blockId === blockId) {
      if (state.altTarget.mode === 'block') {
        renderAltPopoverContent();
      } else {
        el('altPopover').classList.add('wo-hidden');
        state.altTarget = null;
      }
    }
    scheduleSave();
    return true;
  }

  function openInlineAltPopover(blockId, altId, anchorEl) {
    closeAllPopoversExcept('altPopover');
    var domOrder = 0;
    var blockEl = el('editorContainer') ? el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"]') : null;
    if (blockEl) {
      var spans = blockEl.querySelectorAll('.wo-alt');
      for (var s = 0; s < spans.length; s += 1) {
        if ((anchorEl && spans[s] === anchorEl) || (altId && spans[s].getAttribute('data-alt-id') === altId)) {
          domOrder = s;
          break;
        }
      }
    }
    state.altTarget = { mode: 'inline', blockId: blockId, altId: altId, domOrder: domOrder };
    state.altSentenceOffer = false;
    renderAltPopoverContent();
    state.altAnchor = null;
    showAltPopover();
  }

  /** Open the alternatives popover with More closed, beside the word or paragraph it is for. */
  function showAltPopover() {
    setAltMoreOpen(false);
    el('altPopover').classList.remove('wo-hidden');
    holdAltWidth();
    positionAltPopover();
  }

  /** What the popover points at: the alternative's word, or the paragraph's badge. */
  function altAnchorEl() {
    var target = state.altTarget;
    var blockEl = target && el('editorContainer').querySelector('.wo-block[data-block-id="' + target.blockId + '"]');
    if (!blockEl) return null;
    if (target.mode === 'inline') return blockEl.querySelectorAll('.wo-alt')[target.domOrder] || null;
    return state.altAnchor && state.altAnchor.isConnected ? state.altAnchor : blockEl;
  }

  /** The block the popover is for carries `is-alt-target`, so a theme can set it apart (slice 15). */
  function markAltTargetBlock(anchor) {
    var marked = el('editorContainer').querySelectorAll('.wo-block.is-alt-target');
    for (var i = 0; i < marked.length; i += 1) marked[i].classList.remove('is-alt-target');
    anchor.closest('.wo-block').classList.add('is-alt-target');
  }

  /** Under the word with a pointer at it, or above it near the foot; always in the viewport. */
  function positionAltPopover() {
    var pop = el('altPopover');
    var anchor = altAnchorEl();
    if (!anchor || pop.classList.contains('wo-hidden')) return;
    markAltTargetBlock(anchor);
    var place = Alternatives.placeBeside(
      anchor.getBoundingClientRect(),
      { width: pop.offsetWidth || 390, height: pop.offsetHeight || 300 },
      { width: window.innerWidth || 1024, height: window.innerHeight || 768 }
    );
    pop.style.left = place.left + 'px';
    pop.style.top = place.top + 'px';
    pop.setAttribute('data-side', place.side);
    pop.querySelector('.wo-alt-pointer').style.left = place.arrowX + 'px';
  }

  function setAltMoreOpen(open) {
    el('altMoreMenu').classList.toggle('wo-hidden', !open);
    el('altMoreBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  /** Try the previous or next take in place, from the popover's stepper or the arrow keys. */
  function cyclePopoverAlt(delta) {
    var target = state.altTarget;
    if (!target) return;
    if (target.mode === 'inline') cycleInlineAlt(target.blockId, target.altId, delta);
    else cycleBlockAlt(target.blockId, delta);
  }

  /** A plain Up or Down, with no modifier. */
  function isPlainUpDown(ev) {
    var upDown = ev.key === 'ArrowUp' || ev.key === 'ArrowDown';
    return upDown && !(ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey);
  }

  /** True where the arrows are the focused control's own: a text field, the page, a menu. */
  function arrowsBelongToFocus() {
    var focus = document.activeElement;
    if (!focus) return false;
    return /^(INPUT|TEXTAREA|SELECT)$/.test(focus.tagName) || focus.isContentEditable || Boolean(focus.closest('.wo-menu'));
  }

  /** Up and Down with the popover open try the takes in place, unless the focus uses them. */
  function handleAltPopoverArrows(ev) {
    if (!isPlainUpDown(ev) || !state.altTarget || el('altPopover').classList.contains('wo-hidden')) return false;
    if (arrowsBelongToFocus()) return false;
    ev.preventDefault();
    cyclePopoverAlt(ev.key === 'ArrowDown' ? 1 : -1);
    return true;
  }

  function autoSizeAltTextarea(ta) {
    if (!ta) return;
    ta.style.height = 'auto';
    if (ta.scrollHeight > 0) {
      ta.style.height = ta.scrollHeight + 'px';
    }
  }

  function autoSizeAllAltTextareas() {
    var list = el('altOptionsList');
    if (!list) return;
    var areas = list.querySelectorAll('.wo-alt-option-textarea');
    for (var i = 0; i < areas.length; i += 1) {
      autoSizeAltTextarea(areas[i]);
    }
  }

  function openBlockAltPopover(blockId, anchorEl) {
    var doc = activeDoc();
    var blk = findBlock(doc, blockId);
    if (!blk) return;
    // Opening the tab never adds a take (slice U11a): with one version it offers "Write another version".
    if (normalizeWholeBlockInlineAlts(blk)) {
      renderSingleBlock(blockId);
      scheduleSave();
    }
    closeAllPopoversExcept('altPopover');
    state.altSentenceOffer = false;
    state.altTarget = { mode: 'block', blockId: blockId };
    state.altAnchor = anchorEl || null;
    renderAltPopoverContent();
    showAltPopover();
    openUntouchedCopy(blk);
    autoSizeAllAltTextareas();
  }

  /** Two identical takes: the second is a copy to rewrite (the Lab's shorter take), so it opens for editing. */
  function openUntouchedCopy(blk) {
    if (blk.variants.length !== 2 || normalizeOptionKey(blk.variants[0]) !== normalizeOptionKey(blk.variants[1])) return;
    var row = el('altOptionsList').querySelectorAll('.wo-alt-option-row')[1];
    openTakeEditor(row, row.querySelector('.wo-alt-option-input'));
  }

  function activateAltOptionInPlace(idx) {
    var target = state.altTarget;
    if (!target) return;
    var activeIdx = idx;
    var total;

    if (target.mode === 'inline') {
      var ctx = getAltTokenContext(target.blockId, target.altId);
      if (!ctx) return;
      total = ctx.token.options.length;
      activeIdx = Math.max(0, Math.min(idx, total - 1));
      if (ctx.token.active === activeIdx) return;
      ctx.token.active = activeIdx;
      commitInlineTokens(target.blockId, ctx.tokens, ctx.domOrder);
    } else {
      var blk = findBlock(activeDoc(), target.blockId);
      if (!blk) return;
      total = blk.variants.length;
      activeIdx = Math.max(0, Math.min(idx, total - 1));
      if (blk.activeVariant === activeIdx) return;
      blk.activeVariant = activeIdx;
      renderSingleBlock(target.blockId);
      scheduleSave();
    }

    if (Audio) Audio.playTick(activeIdx);
    if (target.mode === 'block' && !el('altOptionsList').contains(document.activeElement)) renderAltPopoverContent();
    else markShowingTake(activeIdx);
    holdAltWidth();
    positionAltPopover();
  }

  /** Mark the take on the page as showing, and name it on the Keep button. */
  function markShowingTake(activeIdx) {
    var rows = el('altOptionsList').querySelectorAll('.wo-alt-option-row');
    for (var r = 0; r < rows.length; r += 1) {
      var showing = r === activeIdx;
      rows[r].classList.toggle('is-active', showing);
      rows[r].querySelector('.wo-alt-radio').setAttribute('aria-checked', showing ? 'true' : 'false');
      var prov = rows[r].querySelector('.wo-alt-prov');
      prov.textContent = Alternatives.takeLabel(rows[r].getAttribute('data-source'), showing);
      if (showing) el('altSettleBtn').textContent = Alternatives.keepLabel(rows[r].querySelector('.wo-alt-option-input').value);
    }
  }

  function renderAltPopoverContent() {
    var target = state.altTarget;
    if (!target) return;

    var list = el('altOptionsList');
    list.innerHTML = '';

    var options = [];
    var active = 0;
    var ctx = null;

    if (target.mode === 'inline') {
      ctx = getAltTokenContext(target.blockId, target.altId);
      if (!ctx) {
        el('altPopover').classList.add('wo-hidden');
        return;
      }
      options = ctx.token.options;
      active = ctx.token.active;
    } else {
      var blk = findBlock(activeDoc(), target.blockId);
      if (!blk) {
        el('altPopover').classList.add('wo-hidden');
        return;
      }
      options = blk.variants;
      active = blk.activeVariant;
    }

    var activeTab = target.mode === 'block' ? 'paragraph' : 'word';
    if (target.mode === 'inline' && ctx && ctx.token) {
      var curPlain = Core.stripMarkdownFormatting(options[active] || options[0] || '');
      if ((curPlain.match(/\S+/g) || []).length > 4) activeTab = 'sentence';
    }
    if (state.altSentenceOffer) activeTab = 'sentence';
    if (el('altTabWord')) el('altTabWord').classList.toggle('is-active', activeTab === 'word');
    if (el('altTabSentence')) el('altTabSentence').classList.toggle('is-active', activeTab === 'sentence');
    if (el('altTabParagraph')) el('altTabParagraph').classList.toggle('is-active', activeTab === 'paragraph');
    showOneVersion(target, ctx, options);
    if (state.altSentenceOffer) return;
    var around = target.mode === 'inline' ? Alternatives.sentenceAround(ctx.tokens, ctx.tokenIndex, Core.stripMarkdownFormatting) : null;

    var meta = ensureDocMeta(activeDoc());
    var botMap = meta.botOptions || {};
    var hasBotOpt = false;

    options.forEach(function (optText, idx) {
      var row = document.createElement('div');
      row.className = 'wo-alt-option-row' + (idx === active ? ' is-active' : '') + (target.mode === 'block' ? ' is-multiline' : '');

      var source = Alternatives.takeSource(botMap[String(optText || '').trim()]);
      var isBot = source !== 'you';
      if (isBot) hasBotOpt = true;
      row.setAttribute('data-source', source);

      var prov = document.createElement('span');
      prov.className = 'wo-alt-prov' + (isBot ? ' is-bot' : '');
      prov.title = Alternatives.takeTitle(source);

      var radio = document.createElement('button');
      radio.type = 'button';
      radio.className = 'wo-alt-radio';
      radio.setAttribute('role', 'radio');
      radio.setAttribute('aria-label', 'Show take ' + (idx + 1));
      radio.title = prov.title;
      radio.addEventListener('click', function (ev) {
        ev.stopPropagation();
        activateAltIndex(idx);
      });

      var input;
      if (target.mode === 'block') {
        input = document.createElement('textarea');
        input.rows = 1;
        input.className = 'wo-alt-option-input wo-alt-option-textarea';
      } else {
        input = document.createElement('input');
        input.type = 'text';
        input.className = 'wo-alt-option-input';
      }
      input.value = optText;
      if (around) input.size = Math.max(3, String(optText).length + 1);
      input.setAttribute('aria-label', 'Take ' + (idx + 1));
      input.addEventListener('focus', function () {
        activateAltOptionInPlace(idx);
      });
      input.addEventListener('click', function (ev) {
        ev.stopPropagation();
        activateAltOptionInPlace(idx);
      });
      bindTakeReturn(input);
      input.addEventListener('input', function () {
        if (target.mode === 'block') autoSizeAltTextarea(input);
        else input.size = Math.max(3, input.value.length + 1);
        updateAltOptionText(idx, input.value);
      });

      row.addEventListener('click', function (ev) {
        if (ev.target && ev.target.closest && (ev.target.closest('.wo-icon-btn') || ev.target.closest('.wo-alt-radio'))) return;
        activateAltOptionInPlace(idx);
        if (ev.target !== input) {
          try { input.focus(); } catch (_) {}
        }
      });

      row.appendChild(radio);
      if (target.mode === 'block') {
        row.appendChild(blockTakeBody(optText, options[active], idx === active, input));
      } else if (around) {
        var sentence = document.createElement('span');
        sentence.className = 'wo-alt-sentence';
        sentence.appendChild(altContext(around.before));
        sentence.appendChild(input);
        sentence.appendChild(altContext(around.after));
        row.appendChild(sentence);
      } else {
        row.appendChild(input);
      }
      row.appendChild(prov);
      if (target.mode === 'block') row.appendChild(editTakeButton(row, input));

      if (options.length > 1) {
        var delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'wo-icon-btn wo-icon-btn-sm';
        delBtn.title = 'Remove option';
        delBtn.textContent = '×';
        delBtn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          removeAltOption(idx);
        });
        row.appendChild(delBtn);
      }

      list.appendChild(row);
    });
    markShowingTake(active);

    if (el('altClearBotBtn')) {
      el('altClearBotBtn').classList.toggle('wo-hidden', !(hasBotOpt && options.length > 1));
    }
    var takes = target.mode === 'inline' ? options : options.map(function (v) { return Core.resolveInlineClean(v); });
    var offered = suggestOffered(takes[active] || takes[0], takes);
    el('altAiSuggestBtn').classList.toggle('wo-hidden', !offered);
    el('altNewInput').placeholder = Alternatives.addPlaceholder(offered);
    describeMoreItems(target, ctx, takes, active);
    var distinctCount = countDistinctCleanOptions(options);
    if (el('altBlindSettleBtn')) {
      el('altBlindSettleBtn').disabled = distinctCount < 2;
      el('altBlindSettleBtn').title =
        distinctCount < 2
          ? 'Add or edit a second distinct option to compare'
          : 'Compare shuffled variations without bias';
    }
    el('altSettleBtn').disabled = options.length < 2;
    if (target.mode === 'block' && el('altPopover') && !el('altPopover').classList.contains('wo-hidden')) {
      autoSizeAllAltTextareas();
    }
    holdAltWidth();
    positionAltPopover();
  }

  /**
   * More's two items in plain words, each with its note (slice U11a, 5B1): linking applies to a
   * word or a sentence; setting aside names the take kept and the takes it moves to Overflow.
   */
  function describeMoreItems(target, ctx, takes, active) {
    var inline = target.mode === 'inline' && Boolean(ctx && ctx.token);
    el('altChordBtn').classList.toggle('wo-hidden', !inline);
    if (inline) {
      el('altChordLabel').textContent = Alternatives.chordLabel(ctx.token.chordGroup);
      el('altChordNote').textContent = Alternatives.CHORD_NOTE;
      el('altChordBtn').classList.toggle('is-active', Boolean(ctx.token.chordGroup));
    }
    var others = takes.filter(function (t, i) { return i !== active; });
    el('altStashNote').textContent = Alternatives.asideNote(takes[active], others);
  }

  /**
   * One version so far (slice U11a, 1A): a paragraph with one take, or the Sentence tab opened on a
   * word, shows the text once and offers "Write another version"; nothing is added until then.
   */
  function showOneVersion(target, ctx, options) {
    var offer = Boolean(state.altSentenceOffer);
    var single = offer || (target.mode === 'block' && options.length < 2);
    var pop = el('altPopover');
    pop.classList.toggle('is-one-version', single);
    pop.classList.toggle('is-offer', offer);
    el('altOneVersion').classList.toggle('wo-hidden', !single);
    el('altReadKey').classList.toggle('wo-hidden', target.mode !== 'block' || single);
    el('altParaHint').classList.add('wo-hidden');
    if (!offer) return;
    var parts = sentenceParts(ctx);
    var row = document.createElement('div');
    row.className = 'wo-alt-option-row is-active is-multiline';
    var read = document.createElement('div');
    read.className = 'wo-alt-read';
    read.textContent = Core.stripMarkdownFormatting(parts.prefix + parts.showing + parts.suffix);
    row.appendChild(read);
    el('altOptionsList').appendChild(row);
    positionAltPopover();
  }

  /** A paragraph's take as it will print, or, for the showing take, with its inline choices dotted. */
  function blockTakeBody(raw, showingRaw, isShowing, input) {
    var body = document.createElement('div');
    body.className = 'wo-alt-take';
    var read = document.createElement('div');
    read.className = 'wo-alt-read';
    if (isShowing) readShowingTake(read, raw);
    else readOtherTake(read, raw, showingRaw);
    input.classList.add('wo-hidden');
    read.addEventListener('click', function () { openTakeEditor(body.closest('.wo-alt-option-row'), input); });
    body.appendChild(read);
    body.appendChild(input);
    return body;
  }

  function plainTake(raw) {
    return Core.stripMarkdownFormatting(Core.resolveInlineClean(raw));
  }

  function readShowingTake(read, raw) {
    Core.parseInlineTokens(raw).forEach(function (tok) {
      if (tok.kind === 'text') read.appendChild(document.createTextNode(Core.stripMarkdownFormatting(tok.value)));
      if (tok.kind !== 'alt') return;
      var choice = document.createElement('span');
      choice.className = 'wo-alt-read-choice';
      choice.textContent = Core.stripMarkdownFormatting(tok.options[tok.active] || tok.options[0] || '');
      read.appendChild(choice);
    });
  }

  var DIFF_TAGS = { added: 'mark', cut: 'del' };

  function readOtherTake(read, raw, showingRaw) {
    Alternatives.wordDiff(plainTake(showingRaw), plainTake(raw)).forEach(function (seg, i) {
      if (i > 0) read.appendChild(document.createTextNode(' '));
      if (seg.change === 'same') {
        read.appendChild(document.createTextNode(seg.text));
        return;
      }
      var mark = document.createElement(DIFF_TAGS[seg.change]);
      mark.className = seg.change === 'added' ? 'wo-alt-diff' : 'wo-alt-cut';
      mark.textContent = seg.text;
      read.appendChild(mark);
    });
  }

  /** Edit opens a paragraph take's raw text, the markup included (slice U11a, 1A). */
  function editTakeButton(row, input) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wo-alt-edit-btn';
    btn.textContent = 'Edit';
    btn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      openTakeEditor(row, input);
    });
    return btn;
  }

  function openTakeEditor(row, input) {
    row.classList.add('is-editing');
    row.querySelector('.wo-alt-read').classList.add('wo-hidden');
    input.classList.remove('wo-hidden');
    el('altParaHint').classList.remove('wo-hidden');
    autoSizeAltTextarea(input);
    try { input.focus(); } catch (_) {}
    positionAltPopover();
  }

  /** "Write another version": a copy of the paragraph to change, or the sentence made a take. */
  function writeAnotherVersion() {
    var target = state.altTarget;
    if (!target) return;
    if (state.altSentenceOffer) {
      state.altSentenceOffer = false;
      makeSentenceTakes();
    } else {
      var blk = findBlock(activeDoc(), target.blockId);
      if (!blk) return;
      blk.variants.push(blk.variants[blk.activeVariant] || blk.variants[0] || '');
      renderSingleBlock(target.blockId);
      scheduleSave();
      renderAltPopoverContent();
    }
    var rows = el('altOptionsList').querySelectorAll('.wo-alt-option-row');
    var last = rows[rows.length - 1];
    var input = last.querySelector('.wo-alt-option-input');
    if (target.mode === 'block') openTakeEditor(last, input);
    else input.focus();
  }

  /**
   * While the popover is open, a word's alternative keeps the width of its longest take, so the
   * text after it doesn't move as ↑/↓ try each take (slice U11a, 5C1). Released on close.
   */
  function holdAltWidth() {
    releaseAltWidth();
    var target = state.altTarget;
    if (!target || target.mode !== 'inline' || el('altPopover').classList.contains('wo-hidden')) return;
    var span = altAnchorEl();
    var ctx = getAltTokenContext(target.blockId, target.altId);
    var editable = span && span.closest('.wo-editable');
    if (!ctx || !editable || !span.getBoundingClientRect().width) return;
    var widest = widestTake(span, ctx.token.options);
    if (widest > editable.clientWidth * 0.6) return;
    span.classList.add('is-held');
    span.style.minWidth = widest + 'px';
  }

  function releaseAltWidth() {
    var held = el('editorContainer').querySelectorAll('.wo-alt.is-held');
    for (var i = 0; i < held.length; i += 1) {
      held[i].classList.remove('is-held');
      held[i].style.minWidth = '';
    }
  }

  /** The widest the alternative's span would be with each take showing, measured off screen. */
  function widestTake(span, options) {
    var probe = span.cloneNode(true);
    probe.classList.add('is-held', 'wo-alt-probe');
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    span.parentNode.insertBefore(probe, span);
    var label = probe.querySelector('.wo-alt-label') || probe;
    var widest = 0;
    options.forEach(function (opt) {
      label.textContent = Core.stripMarkdownFormatting(opt);
      widest = Math.max(widest, probe.getBoundingClientRect().width);
    });
    probe.remove();
    return Math.ceil(widest);
  }

  /**
   * Whether `ev`, in a take, is a Return (slice U10, Alternatives.isReturn). A held Enter's keydown
   * is noted until its line break's beforeinput, which follows in the same task, has passed.
   */
  function takeReturn(ev) {
    if (ev.type === 'keydown' && Alternatives.heldEnter(ev)) {
      state.heldEnter = true;
      setTimeout(function () { state.heldEnter = false; }, 0);
    }
    return Alternatives.isReturn(ev, state.heldEnter);
  }

  /**
   * Return in a take opens the new take line (slice U10); in a paragraph's take too, where
   * Shift+Return makes a line break (slice U11a, the owner's decision of 13 December 2026).
   */
  function bindTakeReturn(input) {
    input.addEventListener('keydown', returnToNewTake);
    input.addEventListener('beforeinput', returnToNewTake);
  }

  /** Return in a word's or a sentence's take: the caret goes to the new take line under the takes. */
  function returnToNewTake(ev) {
    if (!takeReturn(ev)) return;
    ev.preventDefault();
    el('altNewInput').focus();
  }

  /**
   * Return on the new take line adds it (slice U10). Done here, not left to the form: Safari's
   * on-screen keyboard may send only a beforeinput, and in Midnight blue the form's buttons are
   * hidden, so the browser's own submit on Return can't be counted on.
   */
  function returnAddsTake(ev) {
    if (!takeReturn(ev)) return;
    ev.preventDefault();
    el('altAddForm').dispatchEvent(new Event('submit', { cancelable: true }));
  }

  /** The words of the sentence either side of a take, read but not edited. */
  function altContext(text) {
    var span = document.createElement('span');
    span.className = 'wo-alt-context';
    span.textContent = text;
    return span;
  }

  /** The keys, listed at the popover's foot from the registry. */
  function renderAltKeys() {
    var settle = Commands.COMMANDS.filter(function (c) { return c.id === 'alt.settle'; })[0];
    var parts = [[['↑', '↓'], 'try in place'], [[shortcutLabel(settle.keys)], 'keep'], [['Esc'], 'close']];
    var foot = el('altKeys');
    foot.textContent = '';
    parts.forEach(function (part) {
      var item = document.createElement('span');
      part[0].forEach(function (key) { item.appendChild(keyCap(key)); });
      item.appendChild(document.createTextNode(' ' + part[1]));
      foot.appendChild(item);
    });
  }

  var RETURN_KEY = '\u21A9\uFE0E';

  /**
   * A key as a <kbd>; Return's arrow is drawn as a small line in the key's ink, so no browser can
   * draw it as an emoji keycap (slice U11a, 4A). The text stays for reading aloud.
   */
  function keyCap(key) {
    var kbd = document.createElement('kbd');
    var at = key.indexOf(RETURN_KEY);
    if (at === -1) {
      kbd.textContent = key;
      return kbd;
    }
    kbd.appendChild(document.createTextNode(key.slice(0, at)));
    var said = document.createElement('span');
    said.className = 'wo-sr-only';
    said.textContent = RETURN_KEY;
    kbd.appendChild(said);
    kbd.insertAdjacentHTML('beforeend', '<svg class="wo-key-return" viewBox="0 0 12 12" aria-hidden="true"><path d="M10 2.5v4H2.5M5 4L2.5 6.5 5 9" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>');
    kbd.appendChild(document.createTextNode(key.slice(at + RETURN_KEY.length)));
    return kbd;
  }

  function activateAltIndex(idx) {
    var target = state.altTarget;
    if (!target) return;
    if (target.mode === 'inline') {
      var ctx = getAltTokenContext(target.blockId, target.altId);
      if (!ctx) return;
      ctx.token.active = Math.max(0, Math.min(idx, ctx.token.options.length - 1));
      commitInlineTokens(target.blockId, ctx.tokens, ctx.domOrder);
    } else {
      var blk = findBlock(activeDoc(), target.blockId);
      if (!blk) return;
      blk.activeVariant = Math.max(0, Math.min(idx, blk.variants.length - 1));
      renderSingleBlock(target.blockId);
      scheduleSave();
    }
    if (Audio) Audio.playTick(idx);
    renderAltPopoverContent();
  }

  function updateAltOptionText(idx, text) {
    var target = state.altTarget;
    if (!target) return;
    var optionsRef = null;
    if (target.mode === 'inline') {
      var ctx = getAltTokenContext(target.blockId, target.altId);
      if (!ctx) return;
      ctx.token.options[idx] = text;
      optionsRef = ctx.token.options;
      commitInlineTokens(target.blockId, ctx.tokens, ctx.domOrder);
    } else {
      var blk = findBlock(activeDoc(), target.blockId);
      if (!blk) return;
      blk.variants[idx] = text;
      optionsRef = blk.variants;
      renderSingleBlock(target.blockId);
      scheduleSave();
    }
    if (el('altBlindSettleBtn') && optionsRef) {
      var distinctCount = countDistinctCleanOptions(optionsRef);
      el('altBlindSettleBtn').disabled = distinctCount < 2;
      el('altBlindSettleBtn').title =
        distinctCount < 2
          ? 'Add or edit a second distinct option to compare'
          : 'Compare shuffled variations without bias';
    }
  }

  /**
   * Add takes to the open alternative. `isBotSource` is who suggested them ('ai' or 'offline'; true
   * reads as 'ai'), recorded in the draft so each take keeps its source; falsy for the author's own.
   */
  /*
   * A take typed in the takes list's last row (slice 15f). In Midnight blue the page shows it as
   * it's typed, as the reference does; only the page's look changes, and the take is added on
   * Return as before. A word's take fills the word's label; a paragraph's take shows in a copy
   * of the paragraph laid over it, so nothing the editor reads from the page is touched.
   */
  var takePreview = null; // { span, label, html } or { editable, node }

  function previewShowsWhileTyping() {
    return document.documentElement.getAttribute('data-theme') === 'jason-midnight';
  }

  function clearTakePreview() {
    var p = takePreview;
    takePreview = null;
    if (!p) return;
    if (p.span) {
      p.span.classList.remove('is-previewing');
      p.label.innerHTML = p.html;
      return;
    }
    p.editable.classList.remove('is-previewed');
    if (p.node.parentNode) p.node.parentNode.removeChild(p.node);
  }

  function startWordPreview(blockEl, altId) {
    var span = blockEl.querySelector('.wo-alt[data-alt-id="' + altId + '"]');
    var label = span ? span.querySelector('.wo-alt-label') : null;
    if (!label) return null;
    span.classList.add('is-previewing');
    return { span: span, label: label, html: label.innerHTML };
  }

  function startParagraphPreview(blockEl) {
    var editable = blockEl.querySelector('.wo-editable');
    if (!editable) return null;
    var node = editable.cloneNode(false);
    ['contenteditable', 'id', 'data-block-id', 'spellcheck', 'role', 'tabindex', 'aria-label', 'aria-multiline'].forEach(function (name) {
      node.removeAttribute(name);
    });
    node.classList.add('wo-take-preview');
    node.setAttribute('aria-hidden', 'true');
    editable.classList.add('is-previewed');
    editable.parentNode.insertBefore(node, editable.nextSibling);
    return { editable: editable, node: node };
  }

  function startTakePreview(target) {
    var blockEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + target.blockId + '"]');
    if (!blockEl) return null;
    return target.mode === 'inline' ? startWordPreview(blockEl, target.altId) : startParagraphPreview(blockEl);
  }

  /** The preview on the page, started afresh if a render has replaced the one there was. */
  function livePreview() {
    if (takePreview && !(takePreview.span || takePreview.editable).isConnected) clearTakePreview();
    if (!takePreview) takePreview = startTakePreview(state.altTarget);
    return takePreview;
  }

  function showTakePreview(typed) {
    var text = previewShowsWhileTyping() && state.altTarget ? Alternatives.typedPreview(typed) : '';
    if (!text) {
      clearTakePreview();
      return;
    }
    var preview = livePreview();
    if (preview) (preview.label || preview.node).textContent = text;
  }

  function appendAltOptions(newItems, activateFirstNew, isBotSource) {
    var target = state.altTarget;
    if (!target || !Array.isArray(newItems) || newItems.length === 0) return [];

    var doc = activeDoc();
    var meta = ensureDocMeta(doc);
    var ctx = null;
    var blk = null;
    var currentText = '';
    var existingOpts = [];

    if (target.mode === 'inline') {
      ctx = getAltTokenContext(target.blockId, target.altId);
      if (!ctx) return [];
      existingOpts = ctx.token.options.slice();
      currentText = ctx.token.options[ctx.token.active] || ctx.token.options[0] || '';
    } else {
      blk = findBlock(doc, target.blockId);
      if (!blk) return [];
      existingOpts = blk.variants.slice();
      currentText = blk.variants[blk.activeVariant] || blk.variants[0] || '';
    }

    var accepted = [];
    if (isBotSource) {
      accepted = Core.filterDistinctAlternatives(
        newItems,
        currentText,
        existingOpts,
        newItems.length
      );
    } else {
      var hadPlaceholderSlot =
        existingOpts.length === 2 &&
        normalizeOptionKey(existingOpts[0]) === normalizeOptionKey(existingOpts[1]);
      var effectiveExisting = hadPlaceholderSlot ? [existingOpts[0]] : existingOpts;
      var seenManual = {};
      effectiveExisting.forEach(function (opt) {
        var mk = String(opt == null ? '' : opt).replace(/\s+/g, ' ').trim().toLowerCase();
        if (mk) seenManual[mk] = true;
      });
      newItems.forEach(function (item) {
        var s = String(item == null ? '' : item).trim();
        var sk = s.replace(/\s+/g, ' ').trim().toLowerCase();
        if (s && sk && !seenManual[sk]) {
          seenManual[sk] = true;
          accepted.push(s);
        }
      });
    }
    if (!accepted.length) return [];

    if (isBotSource) {
      accepted.forEach(function (item) {
        if (item) meta.botOptions[String(item).trim()] = isBotSource === true ? 'ai' : isBotSource;
      });
    }

    if (target.mode === 'inline') {
      var hadDupPlaceholder =
        ctx.token.options.length === 2 &&
        normalizeOptionKey(ctx.token.options[0]) === normalizeOptionKey(ctx.token.options[1]);
      if (hadDupPlaceholder) {
        ctx.token.options.pop();
        ctx.token.active = 0;
      }
      var startIdx = ctx.token.options.length;
      accepted.forEach(function (item) {
        if (item && ctx.token.options.indexOf(item) === -1) ctx.token.options.push(item);
      });
      if (ctx.token.options.length < 2) {
        ctx.token.options.push(ctx.token.options[0] || '');
      }
      if (activateFirstNew && ctx.token.options.length > startIdx && startIdx > 0) {
        ctx.token.active = startIdx;
      }
      commitInlineTokens(target.blockId, ctx.tokens, ctx.domOrder);
    } else {
      var hadBlkPlaceholder =
        blk.variants.length === 2 &&
        normalizeOptionKey(blk.variants[0]) === normalizeOptionKey(blk.variants[1]);
      if (hadBlkPlaceholder) {
        blk.variants.pop();
        blk.activeVariant = 0;
      }
      var blkStartIdx = blk.variants.length;
      accepted.forEach(function (item) {
        if (item && blk.variants.indexOf(item) === -1) blk.variants.push(item);
      });
      if (activateFirstNew && blk.variants.length > blkStartIdx) {
        blk.activeVariant = blkStartIdx;
      }
      renderSingleBlock(target.blockId);
      scheduleSave();
    }
    if (Audio) Audio.playTick(accepted.length);
    renderAltPopoverContent();
    return accepted;
  }

  /** Run one of a take's actions from a menu: on that take, with the popovers closed. */
  function runOnTakes(target, action) {
    closeAllPopoversExcept(null);
    if (!target) return;
    state.altTarget = target;
    action();
    if (el('altPopover').classList.contains('wo-hidden')) state.altTarget = null;
  }

  function clearBotAlternatives() {
    var target = state.altTarget;
    if (!target) return false;
    var doc = activeDoc();
    var meta = ensureDocMeta(doc);
    var botMap = meta.botOptions || {};
    pushUndoSnapshot();

    if (target.mode === 'inline') {
      var ctx = getAltTokenContext(target.blockId, target.altId);
      if (!ctx) return false;
      var kept = ctx.token.options.filter(function (o) {
        return !botMap[String(o || '').trim()];
      });
      if (kept.length === 0) kept = [ctx.token.options[0] || ''];
      if (kept.length === 1) {
        ctx.tokens[ctx.tokenIndex] = { kind: 'text', value: kept[0] };
        commitInlineTokens(target.blockId, ctx.tokens);
        el('altPopover').classList.add('wo-hidden');
        state.altTarget = null;
      } else {
        ctx.token.options = kept;
        ctx.token.active = 0;
        commitInlineTokens(target.blockId, ctx.tokens, ctx.domOrder);
        renderAltPopoverContent();
      }
    } else {
      var blk = findBlock(doc, target.blockId);
      if (!blk) return false;
      var keptV = blk.variants.filter(function (v) {
        return !botMap[String(v || '').trim()];
      });
      if (keptV.length === 0) keptV = [blk.variants[0] || ''];
      blk.variants = keptV;
      blk.activeVariant = 0;
      renderSingleBlock(target.blockId);
      saveToStorage();
      if (blk.variants.length <= 1) {
        el('altPopover').classList.add('wo-hidden');
        state.altTarget = null;
      } else {
        renderAltPopoverContent();
      }
    }
    showToast('Cleared AI suggestions');
    return true;
  }

  function linkInlineChords(explicitGroup) {
    var target = state.altTarget;
    if (!target || target.mode !== 'inline') return false;
    var ctx = getAltTokenContext(target.blockId, target.altId);
    if (!ctx) return false;

    pushUndoSnapshot();
    if (ctx.token.chordGroup && !explicitGroup) {
      delete ctx.token.chordGroup;
      commitInlineTokens(target.blockId, ctx.tokens, ctx.domOrder);
      renderAltPopoverContent();
      showToast('Unlinked chord');
      return true;
    }

    var grp = explicitGroup || '1';
    ctx.token.chordGroup = grp;
    ctx.tokens.forEach(function (t) {
      if (t.kind === 'alt' && !t.chordGroup) {
        t.chordGroup = grp;
      }
    });
    commitInlineTokens(target.blockId, ctx.tokens, ctx.domOrder);
    renderAltPopoverContent();
    showToast('Linked chord #' + grp + ' across paired takes');
    return true;
  }

  function switchAltGranularityTab(tab) {
    var target = state.altTarget;
    if (!target) return;
    if (tab === 'paragraph') {
      openBlockAltPopover(target.blockId);
      return;
    }
    if (tab === 'word') {
      state.altSentenceOffer = false;
      if (target.mode === 'block') {
        var blockEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + target.blockId + '"]');
        var firstAlt = blockEl ? blockEl.querySelector('.wo-alt') : null;
        if (firstAlt) {
          openInlineAltPopover(target.blockId, firstAlt.getAttribute('data-alt-id'), firstAlt);
        } else {
          showToast('Select any word and press + Take for its takes');
        }
      } else {
        renderAltPopoverContent();
      }
      return;
    }
    if (tab === 'sentence') {
      if (target.mode !== 'inline') {
        openBlockAltPopover(target.blockId);
        return;
      }
      // Opening the tab never changes the draft (slice U11a): a word's sentence is offered as one
      // version, made a take only by "Write another version".
      if (!el('altTabSentence').classList.contains('is-active')) state.altSentenceOffer = true;
      renderAltPopoverContent();
    }
  }

  /** The sentence around a word's alternative: the text before and after it, and either side. */
  function sentenceParts(ctx) {
    var beforeStr = '';
    for (var i = 0; i < ctx.tokenIndex; i += 1) beforeStr += shownTokenText(ctx.tokens[i]);
    var afterStr = '';
    for (var j = ctx.tokenIndex + 1; j < ctx.tokens.length; j += 1) afterStr += shownTokenText(ctx.tokens[j]);
    var sentStartOff = Math.max(beforeStr.lastIndexOf('. ') + 2, beforeStr.lastIndexOf('! ') + 2, beforeStr.lastIndexOf('? ') + 2, 0);
    if (beforeStr.lastIndexOf('. ') === -1 && beforeStr.lastIndexOf('! ') === -1 && beforeStr.lastIndexOf('? ') === -1) {
      sentStartOff = 0;
    }
    var sentEndMatch = afterStr.match(/[.!?](?=\s|$)/);
    var sentEndOff = sentEndMatch ? sentEndMatch.index + 1 : afterStr.length;
    return {
      head: beforeStr.slice(0, sentStartOff),
      prefix: beforeStr.slice(sentStartOff),
      suffix: afterStr.slice(0, sentEndOff),
      tail: afterStr.slice(sentEndOff),
      showing: ctx.token.options[ctx.token.active] || ctx.token.options[1] || ctx.token.options[0] || ''
    };
  }

  function shownTokenText(t) {
    if (t.kind === 'text') return t.value;
    return t.kind === 'ghost' ? '' : t.options[t.active] || '';
  }

  /** The word's alternative becomes the sentence's: its first take and the showing one (slice 7). */
  function makeSentenceTakes() {
    var target = state.altTarget;
    var ctx = getAltTokenContext(target.blockId, target.altId);
    if (!ctx) return;
    var parts = sentenceParts(ctx);
    var optA = parts.prefix + (ctx.token.options[0] || '') + parts.suffix;
    var optB = parts.prefix + parts.showing + parts.suffix;
    var nextTokens = [];
    if (parts.head) nextTokens.push({ kind: 'text', value: parts.head });
    nextTokens.push({ kind: 'alt', options: optA === optB ? [optA, optA] : [optA, optB], active: optA === optB ? 0 : 1 });
    if (parts.tail) nextTokens.push({ kind: 'text', value: parts.tail });
    var headAltCount = Core.parseInlineTokens(parts.head).filter(function (t) { return t.kind === 'alt'; }).length;
    commitInlineTokens(target.blockId, nextTokens, headAltCount);
    renderAltPopoverContent();
  }

  function buildBlindPreviewHtml(candidateText, optMeta, candidateIdx) {
    var cand = Core.resolveInlineClean(candidateText);
    if (optMeta && optMeta.mode === 'inline' && Array.isArray(optMeta.tokens)) {
      var cloned = optMeta.tokens.map(function (t) {
        return Object.assign({}, t, t.options ? { options: t.options.slice() } : {});
      });
      var tIdx = optMeta.tokenIndex;
      if (cloned[tIdx]) {
        if (optMeta.chordGroup && typeof candidateIdx === 'number') {
          for (var k = 0; k < cloned.length; k += 1) {
            if (k !== tIdx && cloned[k].kind === 'alt' && cloned[k].chordGroup === optMeta.chordGroup) {
              cloned[k].active = Math.max(0, Math.min(candidateIdx, cloned[k].options.length - 1));
            }
          }
        }
        cloned[tIdx] = { kind: 'alt', options: [cand], active: 0 };
        if (Core.syncArticlesInTokens) {
          cloned = Core.syncArticlesInTokens(cloned, tIdx).tokens;
        }
        cloned[tIdx] = { kind: 'text', value: '\uE000' + cand + '\uE001' };
      }
      var full = Core.resolveInlineClean(Core.serializeInlineTokens(cloned));
      full = full
        .replace(/[ \t]+\uE000[ \t]+/g, ' \uE000')
        .replace(/[ \t]+\uE001[ \t]+/g, '\uE001 ')
        .replace(/[ \t]*\uE001[ \t]*([,.;:!?)\]])/g, '\uE001$1');
      var sIdx = full.indexOf('\uE000');
      var eIdx = full.indexOf('\uE001');
      if (sIdx !== -1 && eIdx !== -1 && eIdx >= sIdx) {
        var prefix = full.slice(0, sIdx);
        var mid = full.slice(sIdx + 1, eIdx);
        var suffix = full.slice(eIdx + 1);
        if (prefix.length > 90) {
          prefix = '…' + prefix.slice(-90).replace(/^\S*[ \t]/, '');
        }
        if (suffix.length > 90) {
          suffix = suffix.slice(0, 90).replace(/[ \t]\S*$/, '') + '…';
        }
        return { prefix: prefix, mid: mid, suffix: suffix };
      }
    }
    return { prefix: '', mid: cand, suffix: '' };
  }

  function renderBlindRound() {
    var bs = state.blindState;
    if (!bs) return;
    if (bs.leftIdx === null && bs.queue.length > 0) bs.leftIdx = bs.queue.shift();
    if (bs.rightIdx === null && bs.queue.length > 0) bs.rightIdx = bs.queue.shift();

    if (bs.leftIdx !== null && bs.rightIdx === null && bs.queue.length === 0) {
      var winIdx = bs.leftIdx;
      var settleAndStash = el('blindStashLosersCheck') ? el('blindStashLosersCheck').checked : false;
      state.altTarget = Object.assign({}, bs.target);
      if (settleAndStash) {
        activateAltIndex(winIdx);
        settleActiveAlt(true);
      } else {
        pushUndoSnapshot();
        activateAltIndex(winIdx);
        markSessionActivity(bs.target.blockId, 'flipped');
        recordHistorySnapshot('Selected Blind A/B winner');
        refreshStatsAndLabIndicators();
        saveToStorage();
        showToast('Blind A/B winner selected — the other takes kept');
      }
      closeAccessibleModal('blindSettleModal');
      state.blindState = null;
      // Started from a menu (slice 15e), no takes list is open: leave no take as the open one.
      if (el('altPopover').classList.contains('wo-hidden')) state.altTarget = null;
      return;
    }

    el('blindRoundLabel').textContent = 'Round ' + bs.round + ' · Order shuffled & provenance hidden';

    function fillCard(cardEl, textStr, candIdx) {
      cardEl.innerHTML = '';
      var parts = buildBlindPreviewHtml(textStr, bs.inlineContext, candIdx);
      if (bs.inlineContext) {
        if (parts.prefix) appendFormattedRuns(cardEl, parts.prefix);
        var hi = document.createElement('strong');
        hi.className = 'wo-blind-spot';
        appendFormattedRuns(hi, parts.mid);
        cardEl.appendChild(hi);
        if (parts.suffix) appendFormattedRuns(cardEl, parts.suffix);
      } else {
        appendFormattedRuns(cardEl, parts.mid);
      }
    }

    fillCard(el('blindCardLeft'), bs.options[bs.leftIdx] || '', bs.leftIdx);
    fillCard(el('blindCardRight'), bs.options[bs.rightIdx] || '', bs.rightIdx);
  }

  function startBlindSettle() {
    var target = state.altTarget;
    if (!target) return false;
    var options = [];
    var currentActiveIdx = 0;
    var inlineContext = null;
    var nextTarget = Object.assign({}, target);

    if (target.mode === 'inline') {
      var ctx = getAltTokenContext(target.blockId, target.altId);
      if (!ctx || ctx.token.options.length < 2) return false;
      options = ctx.token.options.slice();
      currentActiveIdx = ctx.token.active || 0;
      nextTarget.domOrder = ctx.domOrder;
      inlineContext = {
        mode: 'inline',
        tokens: ctx.tokens.map(function (t) {
          return Object.assign({}, t, t.options ? { options: t.options.slice() } : {});
        }),
        tokenIndex: ctx.tokenIndex,
        chordGroup: ctx.token.chordGroup || null
      };
    } else {
      var blk = findBlock(activeDoc(), target.blockId);
      if (!blk || blk.variants.length < 2) return false;
      options = blk.variants.slice();
      currentActiveIdx = blk.activeVariant || 0;
    }

    if (el('blindStashLosersCheck')) {
      el('blindStashLosersCheck').checked = false;
    }

    // Deduplicate identical clean phrasings so Blind Settle never compares identical copies
    var uniqueIndices = [];
    var seenByKey = {};
    for (var idx = 0; idx < options.length; idx += 1) {
      var key = normalizeOptionKey(options[idx]);
      if (!key) continue;
      if (Object.prototype.hasOwnProperty.call(seenByKey, key)) {
        if (idx === currentActiveIdx) {
          uniqueIndices[seenByKey[key]] = idx;
        }
      } else {
        seenByKey[key] = uniqueIndices.length;
        uniqueIndices.push(idx);
      }
    }

    if (uniqueIndices.length < 2) {
      showToast('Add or edit a second distinct variation before running Blind A/B');
      if (el('altNewInput')) el('altNewInput').focus();
      return false;
    }

    for (var s = uniqueIndices.length - 1; s > 0; s -= 1) {
      var r = Math.floor(Math.random() * (s + 1));
      var tmp = uniqueIndices[s];
      uniqueIndices[s] = uniqueIndices[r];
      uniqueIndices[r] = tmp;
    }

    state.blindState = {
      target: nextTarget,
      options: options,
      inlineContext: inlineContext,
      queue: uniqueIndices,
      leftIdx: null,
      rightIdx: null,
      round: 1
    };

    renderBlindRound();
    if (el('blindSettleModal')) openAccessibleModal('blindSettleModal', document.activeElement);
    return true;
  }

  function chooseBlindCandidate(side) {
    var bs = state.blindState;
    if (!bs) return false;
    var winner = side === 'right' ? bs.rightIdx : bs.leftIdx;
    bs.leftIdx = winner;
    bs.rightIdx = null;
    bs.round += 1;
    renderBlindRound();
    return true;
  }

  function removeAltOption(idx) {
    var target = state.altTarget;
    if (!target) return;
    if (target.mode === 'inline') {
      var ctx = getAltTokenContext(target.blockId, target.altId);
      if (!ctx || ctx.token.options.length <= 1) return;
      ctx.token.options.splice(idx, 1);
      ctx.token.active = Math.max(0, Math.min(ctx.token.active, ctx.token.options.length - 1));
      if (ctx.token.options.length === 1) {
        ctx.tokens[ctx.tokenIndex] = { kind: 'text', value: ctx.token.options[0] };
        commitInlineTokens(target.blockId, ctx.tokens);
        el('altPopover').classList.add('wo-hidden');
        state.altTarget = null;
        return;
      }
      commitInlineTokens(target.blockId, ctx.tokens, ctx.domOrder);
    } else {
      var blk = findBlock(activeDoc(), target.blockId);
      if (!blk || blk.variants.length <= 1) return;
      blk.variants.splice(idx, 1);
      blk.activeVariant = Math.max(0, Math.min(blk.activeVariant, blk.variants.length - 1));
      renderSingleBlock(target.blockId);
      scheduleSave();
      if (blk.variants.length === 1) {
        el('altPopover').classList.add('wo-hidden');
        state.altTarget = null;
        return;
      }
    }
    renderAltPopoverContent();
  }

  function settleActiveAlt(stashUnused) {
    var target = state.altTarget;
    if (!target) return false;
    pushUndoSnapshot();
    var doc = activeDoc();

    if (target.mode === 'inline') {
      var ctx = getAltTokenContext(target.blockId, target.altId);
      if (!ctx) return false;
      var chosen = ctx.token.options[ctx.token.active] || '';
      if (stashUnused) {
        var stashedInline = {};
        var chosenKey = normalizeOptionKey(chosen);
        if (chosenKey) stashedInline[chosenKey] = true;
        ctx.token.options.forEach(function (opt, idx) {
          var optKey = normalizeOptionKey(opt);
          if (idx !== ctx.token.active && optKey && !stashedInline[optKey]) {
            stashedInline[optKey] = true;
            doc.overflow.unshift({ id: Core.nextId('ov'), text: opt.trim(), createdAt: Date.now() });
          }
        });
      }
      ctx.tokens[ctx.tokenIndex] = { kind: 'text', value: chosen };
      commitInlineTokens(target.blockId, ctx.tokens, ctx.domOrder);
    } else {
      var blk = findBlock(doc, target.blockId);
      if (!blk) return false;
      var activeTake = blk.variants[blk.activeVariant] || '';
      if (stashUnused) {
        var stashedBlock = {};
        var activeTakeKey = normalizeOptionKey(activeTake);
        if (activeTakeKey) stashedBlock[activeTakeKey] = true;
        blk.variants.forEach(function (v, idx) {
          var vKey = normalizeOptionKey(v);
          if (idx !== blk.activeVariant && vKey && !stashedBlock[vKey]) {
            stashedBlock[vKey] = true;
            doc.overflow.unshift({ id: Core.nextId('ov'), text: v.trim(), createdAt: Date.now() });
          }
        });
      }
      blk.variants = [activeTake];
      blk.activeVariant = 0;
      renderSingleBlock(target.blockId);
      saveToStorage();
    }

    markSessionActivity(target.blockId, 'settled');
    recordHistorySnapshot('Kept a take');
    refreshStatsAndLabIndicators();
    if (Audio) Audio.playSettle();
    el('altPopover').classList.add('wo-hidden');
    state.altTarget = null;
    showToast(stashUnused ? 'Kept the take showing & stashed the others' : 'Kept the take showing');
    return true;
  }

  /**
   * Whether ?? has a take to offer for text (writing help item 6, the owner's decision of 13
   * December 2026: nothing is shown that isn't available): an AI provider is set up, or the
   * offline generator has a take not already among existing.
   */
  function suggestOffered(text, existing) {
    var clean = Core.stripMarkdownFormatting(String(text || '').trim());
    var offline = clean ? Core.suggestOfflineAlternatives(clean, '', '', existing || [clean]).alternatives : [];
    return Alternatives.canSuggest(FeedbackOnly.wordingSettings(state.settings), offline);
  }

  async function triggerSuggestForCurrentAlt(steer, opts) {
    var target = state.altTarget;
    if (!target) return [];
    var suggestOpts = opts || {};
    var doc = activeDoc();
    var targetText = '';
    var surrounding = '';
    var existingOptions = [];
    var level = 'phrase';
    var blockType = 'p';

    if (target.mode === 'inline') {
      var ctx = getAltTokenContext(target.blockId, target.altId);
      if (!ctx) return [];
      targetText = ctx.token.options[ctx.token.active] || ctx.token.options[0] || '';
      existingOptions = ctx.token.options.slice();
      level = Core.inferAlternativeLevel(targetText, 'inline');
      blockType = ctx.block.type || 'p';
      surrounding = Core.buildAlternativeContext(doc, {
        blockId: target.blockId,
        mode: 'inline',
        targetText: targetText,
        tokens: ctx.tokens,
        tokenIndex: ctx.tokenIndex
      });
    } else {
      var blk = findBlock(doc, target.blockId);
      if (!blk) return [];
      targetText = Core.resolveInlineClean(blk.variants[blk.activeVariant]);
      existingOptions = blk.variants.map(function (v) {
        return Core.resolveInlineClean(v);
      });
      level = 'paragraph';
      blockType = blk.type || 'p';
      surrounding = Core.buildAlternativeContext(doc, {
        blockId: target.blockId,
        mode: 'block',
        targetText: targetText
      });
    }

    function collapseUntouchedPlaceholderIfNeeded() {
      if (!suggestOpts.collapsePlaceholderOnEmpty) return;
      if (target.mode === 'inline') {
        var latestCtx = getAltTokenContext(target.blockId, target.altId);
        if (
          latestCtx &&
          latestCtx.token &&
          latestCtx.token.options.length === 2 &&
          normalizeOptionKey(latestCtx.token.options[0]) === normalizeOptionKey(latestCtx.token.options[1])
        ) {
          latestCtx.tokens[latestCtx.tokenIndex] = { kind: 'text', value: latestCtx.token.options[0] };
          commitInlineTokens(target.blockId, latestCtx.tokens, latestCtx.domOrder);
          el('altPopover').classList.add('wo-hidden');
          state.altTarget = null;
        }
      } else {
        var latestBlk = findBlock(activeDoc(), target.blockId);
        if (
          latestBlk &&
          latestBlk.variants.length === 2 &&
          normalizeOptionKey(latestBlk.variants[0]) === normalizeOptionKey(latestBlk.variants[1])
        ) {
          latestBlk.variants.pop();
          latestBlk.activeVariant = 0;
          renderSingleBlock(target.blockId);
          scheduleSave();
          el('altPopover').classList.add('wo-hidden');
          state.altTarget = null;
        }
      }
    }

    var suggestBtn = el('altAiSuggestBtn');
    var prevLabel = suggestBtn.textContent;
    suggestBtn.disabled = true;
    suggestBtn.textContent = 'Thinking…';
    try {
      var wording = FeedbackOnly.wordingSettings(state.settings);
      var res = FeedbackOnly.alternatives(await Core.requestAiAlternatives({
        provider: wording.provider,
        apiKey: aiKeyParam(),
        model: state.settings.model,
        baseUrl: state.settings.baseUrl,
        azure: aiAzure(),
        targetText: targetText,
        surroundingText: surrounding,
        existingOptions: existingOptions,
        level: level,
        blockType: blockType,
        steer: steer || ''
      }, aiTransport()), state.settings);
      var alts = Core.filterDistinctAlternatives(
        res && Array.isArray(res.alternatives) ? res.alternatives : [],
        targetText,
        existingOptions,
        3
      );
      if (target.mode === 'inline' && alts.length) {
        var targetRuns = Core.parseInlineRuns(targetText);
        if (targetRuns.length === 1 && (targetRuns[0].bold || targetRuns[0].italic)) {
          var empDelim =
            targetRuns[0].bold && targetRuns[0].italic ? '***' : (targetRuns[0].bold ? '**' : '*');
          alts = alts.map(function (item) {
            return item && item.indexOf('*') === -1 ? empDelim + item + empDelim : item;
          });
        }
      }
      var added = appendAltOptions(alts, true, Alternatives.suggestionSource(res)) || [];
      if (added.length === 0) {
        collapseUntouchedPlaceholderIfNeeded();
        if (res && res.source === 'offline') {
          showToast(
            'No offline synonyms for "' +
              Core.stripMarkdownFormatting(targetText) +
              '" — connect AI in Settings or type your own'
          );
        } else {
          showToast('No new distinct takes found');
        }
        return [];
      }
      showToast(
        'Added ' + added.length + ' ' + res.source + ' take' + (added.length === 1 ? '' : 's')
      );
      return added;
    } catch (err) {
      collapseUntouchedPlaceholderIfNeeded();
      showToast(err && err.message ? err.message : 'Suggestion failed');
      return [];
    } finally {
      suggestBtn.disabled = false;
      suggestBtn.textContent = prevLabel;
    }
  }

  /* --------------------------------------------------------------------------
   * Ghost Span Popover & Block Menu Actions
   * ------------------------------------------------------------------------*/

  function getGhostTokenContext(blockId, ghostId) {
    var doc = activeDoc();
    var blk = findBlock(doc, blockId);
    if (!blk) return null;
    var tokens = Core.parseInlineTokens(blk.variants[blk.activeVariant] || '');
    var blockEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"]');
    var span = blockEl ? blockEl.querySelector('.wo-ghost[data-ghost-id="' + ghostId + '"]') : null;
    var ghostOrder = -1;
    if (blockEl && span) {
      var allGhosts = blockEl.querySelectorAll('.wo-ghost');
      for (var g = 0; g < allGhosts.length; g += 1) {
        if (allGhosts[g] === span) {
          ghostOrder = g;
          break;
        }
      }
    }
    var seen = 0;
    for (var i = 0; i < tokens.length; i += 1) {
      if (tokens[i].kind === 'ghost') {
        if (tokens[i].id === ghostId || (ghostOrder !== -1 && seen === ghostOrder)) {
          return { doc: doc, block: blk, tokens: tokens, tokenIndex: i, token: tokens[i] };
        }
        seen += 1;
      }
    }
    return null;
  }

  function openGhostPopover(blockId, ghostId, anchorEl) {
    closeAllPopoversExcept('ghostPopover');
    var ctx = getGhostTokenContext(blockId, ghostId);
    if (!ctx) return;
    state.ghostTarget = { blockId: blockId, ghostId: ghostId };
    var previewEl = el('ghostPreviewText');
    previewEl.innerHTML = '';
    appendGhostDisplayRuns(previewEl, ctx.token.text);
    var pop = el('ghostPopover');
    pop.classList.remove('wo-hidden');
    if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') {
      positionFloatingElement(pop, anchorEl.getBoundingClientRect(), false);
    }
  }

  function collapseSplicedTextNeighborSpaces(tokens, seamIndex) {
    if (seamIndex > 0 && seamIndex < tokens.length) {
      var prevTok = tokens[seamIndex - 1];
      var nextTok = tokens[seamIndex];
      if (prevTok.kind === 'text' && nextTok.kind === 'text') {
        var mergedVal = Core.joinMarkdownSegments(prevTok.value, nextTok.value);
        var stripped = (prevTok.value.length + nextTok.value.length - mergedVal.length) / 2;
        var seam = prevTok.value.length - stripped;
        if (seam > 0 && seam < mergedVal.length && mergedVal[seam - 1] === ' ' && mergedVal[seam] === ' ') {
          mergedVal = mergedVal.slice(0, seam) + mergedVal.slice(seam + 1);
        }
        tokens.splice(seamIndex - 1, 2, { kind: 'text', value: mergedVal });
      }
    }
    return Core.mergeAdjacentTextTokens(tokens);
  }

  function resolveGhostAction(action) {
    var target = state.ghostTarget;
    if (!target) return;
    var ctx = getGhostTokenContext(target.blockId, target.ghostId);
    if (!ctx) return;
    pushUndoSnapshot();

    if (action === 'restore') {
      ctx.tokens[ctx.tokenIndex] = { kind: 'text', value: ctx.token.text };
      ctx.tokens = Core.mergeAdjacentTextTokens(ctx.tokens);
      showToast('Restored ghosted text');
    } else if (action === 'overflow') {
      ctx.doc.overflow.unshift({
        id: Core.nextId('ov'),
        text: ctx.token.text.trim(),
        createdAt: Date.now()
      });
      ctx.tokens.splice(ctx.tokenIndex, 1);
      ctx.tokens = collapseSplicedTextNeighborSpaces(ctx.tokens, ctx.tokenIndex);
      if (Audio) Audio.playSweep();
      showToast('Moved ghosted text to Overflow');
    } else if (action === 'delete') {
      ctx.tokens.splice(ctx.tokenIndex, 1);
      ctx.tokens = collapseSplicedTextNeighborSpaces(ctx.tokens, ctx.tokenIndex);
      showToast('Deleted ghosted text');
    }

    ctx.block.variants[ctx.block.activeVariant] = Core.serializeInlineTokens(ctx.tokens);
    renderSingleBlock(target.blockId);
    saveToStorage();
    el('ghostPopover').classList.add('wo-hidden');
    state.ghostTarget = null;
  }

  function openBlockMenu(blockId, anchorEl) {
    closeAllPopoversExcept('blockMenu');
    state.blockMenuId = blockId;
    var blk = findBlock(activeDoc(), blockId);
    if (!blk) return;

    var menu = el('blockMenu');
    el('blkFlipAltBtn').disabled = blk.variants.length < 2;
    el('blkSettleAltBtn').disabled = blk.variants.length < 2;
    el('blkBlindAltBtn').disabled = blk.variants.length < 2;
    el('blkStashUnusedBtn').disabled = blk.variants.length < 2;
    el('blkGhostToggleBtn').querySelector('span').textContent = blk.ghosted
      ? 'Restore paragraph'
      : 'Ghost paragraph';

    var chips = menu.querySelectorAll('.js-blk-type');
    for (var i = 0; i < chips.length; i += 1) {
      chips[i].classList.toggle('is-current', chips[i].getAttribute('data-type') === blk.type);
    }

    menu.classList.remove('wo-hidden');
    if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') {
      positionFloatingElement(menu, anchorEl.getBoundingClientRect(), false);
    }
  }

  function toggleGhostBlock(blockId) {
    var doc = activeDoc();
    var blk = findBlock(doc, blockId);
    if (!blk) return false;
    pushUndoSnapshot();
    blk.ghosted = !blk.ghosted;
    if (blk.ghosted) markSessionActivity(blockId, 'ghosted');
    recordHistorySnapshot(blk.ghosted ? 'Ghosted paragraph' : 'Restored paragraph');
    renderSingleBlock(blockId);
    if (Audio) Audio.playSweep();
    saveToStorage();
    showToast(blk.ghosted ? 'Paragraph ghosted (excluded from exports)' : 'Paragraph restored');
    return true;
  }

  function sweepBlockToOverflow(blockId) {
    var doc = activeDoc();
    var idx = findBlockIndex(doc, blockId);
    if (idx === -1) return false;
    pushUndoSnapshot();
    var blk = doc.blocks[idx];
    var cleanText = Core.resolveInlineClean(blk.variants[blk.activeVariant], { keepNotes: true });
    if (cleanText) {
      doc.overflow.unshift({
        id: Core.nextId('ov'),
        text: Core.formatBlockWithPrefix(blk.type, cleanText, 1),
        createdAt: Date.now()
      });
    }
    if (doc.blocks.length === 1) {
      doc.blocks[0] = Core.createBlock('p', ['']);
    } else {
      doc.blocks.splice(idx, 1);
    }
    recordHistorySnapshot('Swept paragraph to Overflow');
    renderPageBlocks();
    if (Audio) Audio.playSweep();
    saveToStorage();
    showToast('Swept block to Overflow');
    return true;
  }

  /* --------------------------------------------------------------------------
   * Place 2: Overflow Drawer (Cards, Drag-Drop, Inline Edit & Scratchpad)
   * ------------------------------------------------------------------------*/

  function renderOverflowDrawer() {
    var doc = activeDoc();
    var list = el('overflowList');
    if (!doc || !list) return;
    var meta = ensureDocMeta(doc);

    var scratch = el('overflowScratchpad');
    if (scratch && document.activeElement !== scratch) {
      scratch.value = meta.overflowNotes || '';
    }

    list.innerHTML = '';

    if (doc.overflow.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'wo-empty-state';
      empty.textContent = 'Overflow is empty. Write a note to keep it here, or select lines or blocks and sweep them here to keep spare thoughts nearby.';
      list.appendChild(empty);
      return;
    }

    doc.overflow.forEach(function (card, idx) {
      list.appendChild(buildOverflowCard(doc, card, idx));
    });
  }

  /** A plain Enter adds or keeps (U2); Shift+Enter is a new line, and an IME's Enter ends its word. */
  function isPlainEnter(ev) {
    return ev.key === 'Enter' && !ev.shiftKey && !ev.altKey && !ev.isComposing;
  }

  function overflowCardButton(label, onClick) {
    var btn = document.createElement('button');
    btn.type = 'button';
    // Quiet words in the card's size, no box; by touch a 44 px target that isn't drawn (U11c).
    btn.className = 'wo-btn wo-btn-ghost wo-btn-quiet wo-btn-xs';
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  }

  function wireOverflowCardDrag(cardEl, card) {
    cardEl.setAttribute('draggable', 'true');
    cardEl.addEventListener('dragstart', function (ev) {
      state.draggedOverflowId = card.id;
      cardEl.classList.add('is-dragging');
      if (ev.dataTransfer) {
        // A move, not a copy: iPadOS draws a green "+" on a copy (slice U10).
        ev.dataTransfer.effectAllowed = 'move';
        try {
          ev.dataTransfer.setData('text/wo-overflow-id', card.id);
          ev.dataTransfer.setData('text/plain', card.text);
        } catch (_) {
          // ignore
        }
      }
    });
    cardEl.addEventListener('dragend', function () {
      state.draggedOverflowId = null;
      cardEl.classList.remove('is-dragging');
    });
  }

  /**
   * A card's text edited in place (U2): a tap, click or Edit turns it into a box with the caret at
   * the end; Enter or leaving keeps it (Shift+Enter a new line, Ctrl+Enter as before), Escape
   * leaves it as it was. The card doesn't drag while its text is being edited.
   */
  function beginOverflowCardEdit(cardEl, textEl, card) {
    if (cardEl.querySelector('.wo-card-editor')) return;
    var ta = document.createElement('textarea');
    ta.className = 'wo-card-editor';
    ta.rows = 3;
    ta.value = card.text;
    ta.setAttribute('aria-label', 'Edit this Overflow card');
    cardEl.setAttribute('draggable', 'false');
    cardEl.replaceChild(ta, textEl);
    ta.focus();
    ta.selectionStart = ta.selectionEnd = ta.value.length;
    var keep = true;
    var done = false;
    ta.addEventListener('blur', function () {
      if (done) return;
      done = true;
      var nextVal = ta.value.trim();
      if (keep && nextVal) card.text = nextVal;
      renderOverflowDrawer();
      refreshStatsAndLabIndicators();
      saveToStorage();
    });
    ta.addEventListener('keydown', function (kev) {
      if (kev.key === 'Escape') keep = false;
      if (kev.key === 'Escape' || isPlainEnter(kev) || ((kev.ctrlKey || kev.metaKey) && kev.key === 'Enter')) {
        kev.preventDefault();
        kev.stopPropagation();
        ta.blur();
      }
    });
  }

  function buildOverflowCard(doc, card, idx) {
    var cardEl = document.createElement('div');
    cardEl.className = 'wo-card';
    cardEl.setAttribute('data-overflow-id', card.id);
    wireOverflowCardDrag(cardEl, card);

    var textEl = document.createElement('p');
    textEl.className = 'wo-card-text';
    textEl.title = 'Tap or click to edit · Use, or drag into the page';
    appendGhostDisplayRuns(textEl, card.text);
    function edit() {
      beginOverflowCardEdit(cardEl, textEl, card);
    }
    textEl.addEventListener('click', edit);

    var actions = document.createElement('div');
    actions.className = 'wo-card-actions';
    var useBtn = overflowCardButton('Use', function () {
      useOverflowCard(card.id);
    });
    useBtn.classList.add('wo-card-use');
    useBtn.setAttribute('aria-label', 'Use: put this card into the page at the caret');
    actions.appendChild(useBtn);
    actions.appendChild(overflowCardButton('Edit', edit));
    actions.appendChild(overflowCardButton('Copy', function () {
      copyToClipboard(card.text, 'Copied Overflow card');
    }));
    actions.appendChild(overflowCardButton('Delete', function () {
      doc.overflow.splice(idx, 1);
      refreshStatsAndLabIndicators();
      saveToStorage();
    }));

    cardEl.appendChild(textEl);
    cardEl.appendChild(actions);
    return cardEl;
  }

  /** Use (U2): the card goes in as a drop on the caret's paragraph would; on a phone Overflow then closes. */
  function useOverflowCard(cardId) {
    if (!insertOverflowCard(cardId)) return;
    if (window.innerWidth <= 640) toggleOverflowDrawer(false);
  }

  /** The writing box as tall as its note, nothing scrolled inside; empty, its two rows again (U11c). */
  function fitOverflowInput() {
    var input = el('overflowInput');
    input.style.height = '';
    if (!input.value) return;
    input.style.height = (input.scrollHeight + input.offsetHeight - input.clientHeight) + 'px';
  }

  /** Stash the "Write a note…" field's text as a new card at the top; false when it was empty. */
  function addOverflowNoteFromInput() {
    var input = el('overflowInput');
    var txt = input.value.trim();
    if (!txt) return false;
    activeDoc().overflow.unshift({ id: Core.nextId('ov'), text: txt, createdAt: Date.now() });
    input.value = '';
    fitOverflowInput();
    if (Audio) Audio.playSweep();
    refreshStatsAndLabIndicators();
    saveToStorage();
    return true;
  }

  function insertOverflowCard(cardId) {
    var doc = activeDoc();
    var idx = -1;
    for (var i = 0; i < doc.overflow.length; i += 1) {
      if (doc.overflow[i].id === cardId) {
        idx = i;
        break;
      }
    }
    if (idx === -1) return false;
    pushUndoSnapshot();
    var card = doc.overflow[idx];
    var parsed = Core.stripBlockPrefix(card.text);
    var newBlk = Core.createBlock(parsed.type, [parsed.text]);
    var insertPos = doc.blocks.length;
    if (state.activeBlockId) {
      var activeIdx = findBlockIndex(doc, state.activeBlockId);
      if (activeIdx !== -1) insertPos = activeIdx + 1;
    }
    doc.blocks.splice(insertPos, 0, newBlk);
    doc.overflow.splice(idx, 1);
    markSessionActivity(newBlk.id, 'drafted');
    recordHistorySnapshot('Inserted Overflow card');
    renderPageBlocks();
    focusBlock(newBlk.id, true);
    if (Audio) Audio.playSettle();
    saveToStorage();
    showToast('Inserted card back into draft');
    return true;
  }

  /* --------------------------------------------------------------------------
   * Place 3: The Lab, Style Guides Copy Desk, Lab Guide & Craft Lenses
   * ------------------------------------------------------------------------*/

  /** A paragraph scrolled to the middle of the page; null when it isn't on the page. */
  function scrollToBlock(blockId) {
    var blkEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"]');
    if (blkEl && typeof blkEl.scrollIntoView === 'function') blkEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return blkEl;
  }

  function focusAndPulseBlock(blockId) {
    var blkEl = scrollToBlock(blockId);
    if (!blkEl) return;
    blkEl.classList.add('is-pulse');
    setTimeout(function () {
      blkEl.classList.remove('is-pulse');
    }, 1100);
  }

  function replaceFirstPhraseWithAlt(rawVariant, phrase, suggestion) {
    if (!rawVariant || !phrase || !suggestion) return { applied: false, text: rawVariant };
    var tokens = Core.parseInlineTokens(rawVariant);
    for (var i = 0; i < tokens.length; i += 1) {
      if (tokens[i].kind !== 'text') continue;
      var val = tokens[i].value || '';
      var idx = val.indexOf(phrase);
      if (idx === -1) idx = val.toLowerCase().indexOf(phrase.toLowerCase());
      if (idx !== -1) {
        var matched = val.slice(idx, idx + phrase.length);
        var rep = suggestion;
        if (/^[A-Z]/.test(matched) && /^[a-z]/.test(rep)) {
          rep = rep.charAt(0).toUpperCase() + rep.slice(1);
        }
        var replacementTokens = [];
        var before = val.slice(0, idx);
        var after = val.slice(idx + phrase.length);
        if (before) replacementTokens.push({ kind: 'text', value: before });
        replacementTokens.push({ kind: 'alt', options: [matched, rep], active: 1 });
        if (after) replacementTokens.push({ kind: 'text', value: after });
        tokens.splice.apply(tokens, [i, 1].concat(replacementTokens));
        if (Core.syncArticlesInTokens) tokens = Core.syncArticlesInTokens(tokens).tokens;
        return { applied: true, text: Core.serializeInlineTokens(Core.mergeAdjacentTextTokens(tokens)) };
      }
    }
    return { applied: false, text: rawVariant };
  }

  function applyStyleFindingAsAlt(blockId, phrase, suggestion) {
    var doc = activeDoc();
    var blk = findBlock(doc, blockId);
    if (!blk || !phrase || !suggestion) return false;
    var res = replaceFirstPhraseWithAlt(blk.variants[blk.activeVariant], phrase, suggestion);
    if (!res.applied) return false;
    pushUndoSnapshot();
    blk.variants[blk.activeVariant] = res.text;
    state.styleReport = null;
    recordHistorySnapshot('Stacked style suggestion as Alt');
    renderSingleBlock(blockId);
    if (state.labOpen) renderLabDrawer();
    saveToStorage();
    if (Audio) Audio.playTick(1);
    showToast('Stacked "' + suggestion + '" as a take');
    return true;
  }

  function applyStyleFindingAsGhost(blockId, phrase) {
    var doc = activeDoc();
    var blk = findBlock(doc, blockId);
    if (!blk || !phrase) return false;
    var res = Core.applyTrimToVariant(blk.variants[blk.activeVariant], { phrase: phrase, replacement: '' });
    if (!res.applied) return false;
    pushUndoSnapshot();
    blk.variants[blk.activeVariant] = res.text;
    state.styleReport = null;
    markSessionActivity(blockId, 'ghosted');
    recordHistorySnapshot('Ghosted style flag');
    renderSingleBlock(blockId);
    if (state.labOpen) renderLabDrawer();
    saveToStorage();
    if (Audio) Audio.playSweep();
    showToast('Ghosted flagged phrase');
    return true;
  }

  /**
   * The style guides' report on this draft as it is now: made again whenever the draft, the take
   * shown, the ghosting or the guides change, so the Lab never shows another draft's findings.
   * An AI review stands only while the draft it read is unchanged.
   */
  function refreshStyleReport(doc) {
    var ids = state.activeStyleGuides || [];
    if (!doc || !ids.length || !Core.analyzeStyleGuides) {
      state.styleReport = null;
      return null;
    }
    var key = LabView.draftKey(doc, ids);
    if (!state.styleReport || state.styleReport.draftKey !== key) {
      state.styleReport = Core.analyzeStyleGuides(doc, ids);
      state.styleReport.draftKey = key;
    }
    return state.styleReport;
  }

  /** A craft lens's report on this draft as it is now, made once per change of the draft. */
  var lensReports = { key: null, reports: {} };
  function craftLensReport(name, doc, make) {
    var key = LabView.draftKey(doc, []);
    if (lensReports.key !== key) lensReports = { key: key, reports: {} };
    if (!lensReports.reports[name]) lensReports.reports[name] = make();
    return lensReports.reports[name];
  }

  function toggleStyleGuide(guideId, force) {
    var list = Array.isArray(state.activeStyleGuides) ? state.activeStyleGuides.slice() : [];
    var idx = list.indexOf(guideId);
    var shouldEnable = typeof force === 'boolean' ? force : idx === -1;
    if (shouldEnable && idx === -1) list.push(guideId);
    else if (!shouldEnable && idx !== -1) list.splice(idx, 1);
    state.activeStyleGuides = list;
    state.styleReport = null;
    if (state.labOpen) renderStyleGuidesSection();
    renderPageBlocks();
    return state.activeStyleGuides;
  }

  function renderStyleGuidesSection() {
    var doc = activeDoc();
    if (!doc) return;
    var activeIds = state.activeStyleGuides || [];

    var chips = document.querySelectorAll('.js-style-guide-chip');
    for (var i = 0; i < chips.length; i += 1) {
      var gid = chips[i].getAttribute('data-guide');
      chips[i].classList.toggle('is-active', activeIds.indexOf(gid) !== -1);
    }

    var report = refreshStyleReport(doc) || { scorecard: {}, findings: [] };
    var scoreEl = el('styleScorecardGrid');
    var listEl = el('styleFindingsList');
    if (!scoreEl || !listEl) return;

    scoreEl.innerHTML = '';
    var sc = report.scorecard || {};
    [
      { label: 'Flags', val: sc.flags || 0 },
      { label: 'Passive verbs', val: sc.passive || 0 },
      { label: 'Words you could cut', val: sc.wordsToCut || 0 }
    ].forEach(function (item) {
      var chip = document.createElement('span');
      chip.className = 'wo-count-chip';
      chip.textContent = item.label + ': ' + item.val;
      scoreEl.appendChild(chip);
    });

    listEl.innerHTML = '';
    var shown = labWorthALook().filter(function (f) { return f.lens === 'style'; });
    if (!shown.length) {
      var msg = document.createElement('div');
      msg.className = 'wo-empty-state';
      msg.textContent = activeIds.length
        ? 'Nothing from the style guides that the Lab hasn’t said already.'
        : 'Select one or more Style Guides above (Orwell, Economist, Strunk & White, Zinsser, Tufte, Plain English, Hemingway).';
      listEl.appendChild(msg);
      return;
    }
    shown.forEach(function (f) {
      listEl.appendChild(labFindingCard(f));
    });
  }

  async function runAiStyleReview() {
    var doc = activeDoc();
    if (!doc || !Core.requestAiStyleReview) return null;
    var btn = el('aiStyleReviewBtn');
    var prev = btn ? btn.textContent : '';
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Reviewing…';
    }
    try {
      var res = FeedbackOnly.styleReview(await Core.requestAiStyleReview({
        provider: state.settings.provider,
        apiKey: aiKeyParam(),
        model: state.settings.model,
        baseUrl: state.settings.baseUrl,
        azure: aiAzure(),
        blocks: doc.blocks,
        guideIds: state.activeStyleGuides
      }, aiTransport()), state.settings);
      res.draftKey = LabView.draftKey(doc, state.activeStyleGuides);
      state.styleReport = res;
      renderStyleGuidesSection();
      renderPageBlocks();
      showToast(['Editorial Desk refreshed (' + (res.source || 'offline') + ')', FeedbackOnly.droppedNote(res.dropped)].filter(Boolean).join('. '));
      return res;
    } catch (err) {
      showToast(err && err.message ? err.message : 'AI style review failed');
      return null;
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = prev || 'Deepen w/ AI';
      }
    }
  }

  function renderEchoRadarList() {
    var listEl = el('echoRadarList');
    if (!listEl) return;
    listEl.innerHTML = '';

    if (el('craftCadenceToggle')) el('craftCadenceToggle').checked = Boolean(state.craftCadence);
    if (el('craftAbstractToggle')) el('craftAbstractToggle').checked = Boolean(state.craftAbstract);
    if (el('craftEchoToggle')) el('craftEchoToggle').checked = Boolean(state.craftEcho);
    el('craftRepeatsToggle').checked = Boolean(state.craftRepeats);
    if (el('craftSpineToggle')) el('craftSpineToggle').checked = Boolean(state.spineView);
    if (el('craftTodaysInkToggle')) el('craftTodaysInkToggle').checked = Boolean(state.todaysInk);

    if (!state.craftEcho || !Core.analyzeEchoRadar) return;
    var echoes = Core.analyzeEchoRadar(activeDoc(), 60);
    state.echoReport = echoes;

    if (echoes.length === 0) {
      var clean = document.createElement('div');
      clean.className = 'wo-empty-state';
      clean.textContent = 'Echo Radar clear — no unintentional repeated words within 60 words.';
      listEl.appendChild(clean);
      return;
    }

    echoes.slice(0, 8).forEach(function (ec) {
      var card = document.createElement('div');
      card.className = 'wo-card wo-finding-card';

      var badge = document.createElement('span');
      badge.className = 'wo-finding-kind';
      badge.textContent = 'Echo · ' + ec.distanceWords + 'w apart';

      var msg = document.createElement('p');
      msg.className = 'wo-card-text';
      msg.textContent = '"' + ec.word + '" repeats nearby.';

      var acts = document.createElement('div');
      acts.className = 'wo-card-actions';
      // A chip only for a synonym there is (writing help item 6, the owner's decision of 13 December).
      (ec.suggestions || []).slice(0, 3).forEach(function (syn) {
        acts.appendChild(cardButton('+ Take: ' + syn, function () {
          applyStyleFindingAsAlt(ec.secondBlockId, ec.word, syn);
        }));
      });
      acts.appendChild(showMeButton('Show me', function () {
        showLabFinding({ kind: 'nearEcho', matches: [ec.word], blockId: ec.secondBlockId, alsoIn: [ec.firstBlockId] });
      }));

      card.addEventListener('click', function () {
        focusAndPulseBlock(ec.secondBlockId);
      });
      card.appendChild(badge);
      card.appendChild(msg);
      card.appendChild(acts);
      listEl.appendChild(card);
    });
  }

  /**
   * Where the draft disagrees with itself (src/consistency.js, writing help item 2a): its shown,
   * unghosted paragraphs as plain text, quotations left out of the words it counts.
   */
  function consistencyClashes(doc) {
    return Consistency.clashes(plainParagraphs(doc), Guides.withoutQuotes);
  }

  /** The likely slips (src/slips.js, writing help item 2b), asked of the same plain paragraphs. */
  function likelySlips(doc) {
    return Slips.slips(plainParagraphs(doc), Guides.withoutQuotes);
  }

  /**
   * The phrase lists' findings (src/phrase-lists.js, writing help item 4a), asked of the same
   * plain paragraphs, with the author's watch list and "never check" (src/watch-list.js, item 4b).
   */
  function listedPhrases(doc) {
    var opts = WatchList.options(state.settings, phraseListIds());
    opts.unquote = Guides.withoutQuotes;
    return PhraseLists.find(plainParagraphs(doc), opts);
  }

  /**
   * The claims that need proof (src/claims.js, issue #42 CM2), asked of the same plain paragraphs,
   * less those the author ticked as backed in this draft.
   */
  function claimsFound(doc) {
    return Claims.find(plainParagraphs(doc), { unquote: Guides.withoutQuotes, backed: doc.meta.backedClaims });
  }

  function isHeading(b) {
    return /^h[1-6]$/.test(b.type);
  }

  /**
   * The specs and features with no "so what" (src/marketing-checks.js, issue #42 CM3), asked of
   * the plain paragraphs less the headings: a heading names a topic, it doesn't sell one.
   */
  function benefitsFound(doc) {
    return Marketing.benefits(bodyParagraphs(doc), { unquote: Guides.withoutQuotes });
  }

  /**
   * The words and phrases used often across the draft (src/repeats.js, writing help item 6), asked
   * of the paragraphs less the headings, without the author's "never check" phrases.
   */
  function usedOftenFound(doc) {
    return Repeats.find(bodyParagraphs(doc), {
      unquote: Guides.withoutQuotes, skip: WatchList.stored(state.settings.phraseNeverCheck)
    }).items;
  }

  /**
   * Show me: a finding's paragraph, or for one in several (used often), the next of them each time.
   * A finding about repeated words marks the words (slice U8); any other pulses the paragraph.
   */
  function showLabFinding(f) {
    var target = f.blockId;
    if (f.blockIds) {
      target = Repeats.nextPlace(f, state.usedOftenShown[f.key]);
      state.usedOftenShown[f.key] = target;
    }
    if (markShownWords(f, target)) scrollToBlock(target);
    else focusAndPulseBlock(target);
  }

  /* --------------------------------------------------------------------------
   * "Show me" marks the words (slice U8, issue #21; logic in src/show-words.js). The owner's
   * decision of 13 December: B where the margin left of the text has room (a soft accent fill, a
   * hand-drawn circle round each occurrence, a bracket joining their lines and a note in Caveat),
   * the bracket the margin notes' wavy rule, clear of the gutter (U18, the owner's decision of 15 December),
   * A where it hasn't (the fill alone). An overlay: the text and what is stored are untouched. The
   * marks clear on typing, a click, the next Show me or after a few seconds, and follow a resize.
   * ------------------------------------------------------------------------*/

  /** Mark f's words, with target the paragraph shown; false when f names no words or none are on the page. */
  function markShownWords(f, target) {
    clearShownWords();
    var words = ShowWords.wordsFor(f);
    if (!words) return false;
    state.shownWords = { finding: f, words: words, target: target };
    if (!drawShownWords()) {
      clearShownWords();
      return false;
    }
    state.shownWordsTimer = setTimeout(clearShownWords, ShowWords.LASTS);
    redrawWhenHandLoads();
    return true;
  }

  /**
   * Outside Midnight blue the note is the first thing in Caveat, so the font may still be loading
   * when the marks are first drawn: draw them again once it is in, sized for it (U8 follow-up).
   */
  function redrawWhenHandLoads() {
    var shown = state.shownWords;
    if (!document.fonts || !document.fonts.load) return;
    document.fonts.load('22px Caveat').then(function () {
      if (state.shownWords === shown && !drawShownWords()) clearShownWords();
    }, function () {});
  }

  /** The Show me whose marks are showing: it reads Hide and takes them away (U11c). */
  var shownButton = null;

  /** Show me, as a quiet button that reads Hide while its marks show; label names it to a screen reader. */
  function showMeButton(label, show) {
    var btn = cardButton('Show me', function () {
      if (shownButton === btn) {
        clearShownWords();
        return;
      }
      show();
      if (state.shownWords) holdShowMe(btn, true);
    });
    btn.classList.add('wo-show-me');
    btn.setAttribute('data-show-label', label);
    if (label !== 'Show me') btn.setAttribute('aria-label', label);
    return btn;
  }

  function holdShowMe(btn, on) {
    var label = btn.getAttribute('data-show-label');
    btn.textContent = on ? 'Hide' : 'Show me';
    if (label !== 'Show me') btn.setAttribute('aria-label', on ? label.replace(/^Show me/, 'Hide') : label);
    shownButton = on ? btn : null;
  }

  /** Esc takes Show me's marks away first, when there are any. */
  function escapeShownWords() {
    if (!state.shownWords) return false;
    clearShownWords();
    return true;
  }

  function clearShownWords() {
    if (shownButton) holdShowMe(shownButton, false);
    clearTimeout(state.shownWordsTimer);
    state.shownWordsTimer = null;
    state.shownWords = null;
    el('shownWords').innerHTML = '';
    el('shownWords').removeAttribute('data-layout');
  }

  /** Each occurrence's rects, a rect a line, relative to origin, in one paragraph's editable. */
  function occurrenceRects(editable, words, origin) {
    var nodes = textNodesOf(editable);
    var texts = nodes.map(function (t) { return t.nodeValue; });
    var text = texts.join('');
    var found = [];
    words.words.forEach(function (w) { found = found.concat(ShowWords.occurrences(text, w, words.opener)); });
    return found.map(function (o) {
      var start = ShowWords.point(texts, o.start, true);
      var end = ShowWords.point(texts, o.end);
      var range = document.createRange();
      range.setStart(nodes[start.node], start.offset);
      range.setEnd(nodes[end.node], end.offset);
      return Array.prototype.filter.call(range.getClientRects(), function (r) { return r.width > 0; })
        .map(function (r) { return relRect(r, origin); });
    }).filter(function (rects) { return rects.length; });
  }

  /** The marked paragraphs on the page: each one's id, text left and occurrences' rects. */
  function shownWordsPlaces(shown, origin) {
    return ShowWords.places(shown.finding).map(function (id, index) {
      var editable = el('editorContainer').querySelector('.wo-block[data-block-id="' + id + '"] .wo-editable');
      if (!editable || !editable.getClientRects().length) return null;
      var box = editable.getBoundingClientRect();
      var rails = editable.closest('.wo-block').querySelectorAll('.wo-cadence-rail');
      var left = ShowWords.edge(box.left, Array.prototype.map.call(rails, function (r) { return r.getBoundingClientRect().left; }));
      return {
        id: id, edge: left, left: left - origin.left, gutter: gutterLeft(editable, origin), seed: index,
        found: occurrenceRects(editable, shown.words, origin)
      };
    }).filter(function (p) { return p && p.found.length; });
  }

  function svgRect(svg, r, className) {
    var rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('x', String(r.left - 2));
    rect.setAttribute('y', String(r.top));
    rect.setAttribute('width', String(r.right - r.left + 4));
    rect.setAttribute('height', String(r.bottom - r.top));
    rect.setAttribute('rx', '3');
    rect.setAttribute('class', className);
    svg.appendChild(rect);
  }

  /** How far B's note ends left of the rule's line: the rule's wobble and lean, and 14 px clear. */
  var SHOWN_NOTE_GAP = 22;

  /**
   * B's note, right-aligned before the rule at the shown paragraph's first marked line, at its
   * widest starting at the page's edge (U8 follow-up: it was 2 px past it); room is from the
   * page's edge to the rule's line.
   */
  function shownWordsNote(box, text, span, room) {
    var note = document.createElement('p');
    note.className = 'wo-shown-note';
    note.textContent = text;
    note.style.left = (span.left - SHOWN_NOTE_GAP) + 'px';
    note.style.top = (span.top - 4) + 'px';
    note.style.maxWidth = Math.max(60, room - SHOWN_NOTE_GAP) + 'px';
    box.appendChild(note);
    return note;
  }

  /** Whether a note is on the page: a word wider than the margin can push it past the edge. */
  function noteOnPage(note, pageLeft) {
    return note.getBoundingClientRect().left >= pageLeft - 0.5;
  }

  /** Measure and draw the marks, A when asked; false when none of the words are on the page. */
  function drawShownWords(onlyA) {
    var box = el('shownWords');
    var shown = state.shownWords;
    box.innerHTML = '';
    if (!shown) return false;
    var origin = box.getBoundingClientRect();
    var places = shownWordsPlaces(shown, origin);
    if (!places.length) return false;
    var current = places.filter(function (p) { return p.id === shown.target; })[0] || places[0];
    var pageLeft = Math.max(0, el('pageContainer').getBoundingClientRect().left);
    var room = current.edge - pageLeft;
    var layout = onlyA ? 'A' : ShowWords.layout(room);
    box.setAttribute('data-layout', layout);
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'wo-shown-svg');
    box.appendChild(svg);
    var count = 0;
    places.forEach(function (p) {
      var rects = [].concat.apply([], p.found);
      count += p.found.length;
      rects.forEach(function (r) { svgRect(svg, r, 'wo-shown-fill'); });
      if (layout === 'A') return;
      rects.forEach(function (r, i) { svgPath(svg, MarginNotes.circle(r, i + 1), 'wo-shown-circle'); });
      var span = ShowWords.span(rects, Math.min(p.gutter, p.left) - 8);
      svgPath(svg, MarginNotes.rule(span, span.left, p.seed), 'wo-shown-bracket');
      p.span = span;
    });
    if (layout !== 'B') return true;
    // A note that can't fit in the margin isn't drawn off the page: the marks are A instead.
    var noteRoom = origin.left + current.span.left - pageLeft;
    return noteOnPage(shownWordsNote(box, ShowWords.note(shown.words, count), current.span, noteRoom), pageLeft) || drawShownWords(true);
  }

  /** The marks clear on typing and on a click, and are drawn again once the window settles at a new size. */
  function bindShownWords() {
    el('editorContainer').addEventListener('input', clearShownWords);
    document.addEventListener('pointerdown', function (ev) {
      if (state.shownWords && !(shownButton && shownButton.contains(ev.target))) clearShownWords();
    }, true);
    var queued = false;
    window.addEventListener('resize', function () {
      if (queued || !state.shownWords) return;
      queued = true;
      window.requestAnimationFrame(function () {
        queued = false;
        if (state.shownWords && !drawShownWords()) clearShownWords();
      });
    });
  }

  /** The plain paragraphs less the headings. */
  function bodyParagraphs(doc) {
    var headings = doc.blocks.filter(isHeading).map(function (b) { return b.id; });
    return plainParagraphs(doc).filter(function (p) { return headings.indexOf(p.id) === -1; });
  }

  /**
   * The jargon (src/jargon.js, issue #42 CM4) for the brief's reader, with the author's glossary,
   * asked of the paragraphs less the headings.
   */
  function jargonFound(doc) {
    var brief = Brief.forChecks(doc.meta);
    return Jargon.find(bodyParagraphs(doc), {
      audience: brief.audience, glossary: state.settings.jargonGlossary, unquote: Guides.withoutQuotes
    });
  }

  /** The figures with nothing to compare them with (src/marketing-checks.js, CM4), headings left out. */
  function comparisonsFound(doc) {
    return Marketing.comparisons(bodyParagraphs(doc), { unquote: Guides.withoutQuotes });
  }

  /** The shown, unghosted blocks with their type, as plain text: headings kept, rules left out. */
  function plainBlocks(doc) {
    return Core.resolveCleanBlocks(doc).filter(function (b) { return b.type !== 'hr'; }).map(function (b) {
      return { id: b.id, type: b.type, text: Core.stripMarkdownFormatting(b.text) };
    });
  }

  /**
   * Point first (src/skim.js, issue #42 CM5): the brief's one thing asked of the opening paragraph
   * and of each section's heading and first sentence, and a slow start asked for the point.
   */
  function pointFound(doc, oneThing) {
    return Skim.check(plainBlocks(doc), oneThing);
  }

  /** The vague words (src/marketing-checks.js, CM6), headings left out. */
  function vagueFound(doc) {
    return Marketing.vague(bodyParagraphs(doc), { unquote: Guides.withoutQuotes });
  }

  /**
   * Balance the sources (src/marketing-checks.js, issue #42 CM13), headings left out: GOV.UK's
   * buzzwords (never checking what the author said never to), a piece with nothing concrete to
   * stick, and a long first sentence.
   */
  function addSourcesLenses(lenses, doc, headings) {
    var skip = state.settings.phraseNeverCheck;
    lenses.buzzwords = craftLensReport('buzzwords ' + headings + ' ' + JSON.stringify(skip), doc, function () {
      return Marketing.buzzwords(bodyParagraphs(doc), { unquote: Guides.withoutQuotes, skip: WatchList.stored(skip) });
    });
    lenses.stick = craftLensReport('stick ' + headings, doc, function () { return Marketing.stick(bodyParagraphs(doc)); });
    lenses.opening = craftLensReport('opening ' + headings, doc, function () { return Marketing.opener(bodyParagraphs(doc)); });
  }

  /** The draft's kind of piece (src/piece-kinds.js, issue #147 TS1), '' for none. */
  function draftKind(doc) {
    return PieceKinds.kindOf(ensureDocMeta(doc));
  }

  /** The brief as the checks read it for the draft's kind (a strategy's has no call to action); null while the checks are off. */
  function draftBrief(doc) {
    return PieceKinds.briefFor(draftKind(doc), Brief.forChecks(ensureDocMeta(doc)));
  }

  /**
   * The lenses as the draft's kind wants them (#147 TS1): those it leaves out go (a strategy has no
   * "so what?"), and a strategy gets the bad-strategy lens (src/strategy.js, after Rumelt). A kind
   * that speaks for the business, with a positioning card kept, gets the positioning lens (TS3).
   */
  function kindLenses(lenses, doc, headings) {
    var kind = draftKind(doc);
    var out = PieceKinds.lenses(kind, lenses);
    if (PieceKinds.addsLens(kind, 'badStrategy')) {
      out.badStrategy = craftLensReport('badStrategy ' + headings, doc, function () { return Strategy.check(plainBlocks(doc)); });
    }
    var card = state.settings.positioning;
    if (PieceKinds.checksPositioning(kind) && !Positioning.isEmpty(card)) {
      out.positioning = craftLensReport('positioning ' + headings + ' ' + JSON.stringify(card), doc, function () {
        var paragraphs = bodyParagraphs(doc);
        // A word the card lists as a rival's (issue #166, ML2, after Ries & Trout's Exclusivity).
        return Positioning.check(paragraphs, card).concat(PositioningLaws.check(paragraphs, Positioning.card(card)));
      });
    }
    return out;
  }

  /** A strong end (src/skim.js, CM6): the last paragraph's weak phrases, and the brief's call to action. */
  function endingFound(doc, callToAction) {
    return Skim.ending(plainBlocks(doc), callToAction);
  }

  /** The headings' ids, part of the name of a lens report that leaves headings out. */
  function headingKey(doc) {
    return doc.blocks.filter(isHeading).map(function (b) { return b.id; }).join('|');
  }

  /**
   * The rhythm view (src/rhythm.js, writing help item 3) of the paragraphs less the headings, while
   * it is on: each sentence's length, the runs, the repeated openers, the longest and the average.
   */
  function rhythmReport(doc) {
    if (!state.craftCadence || !doc) return null;
    return craftLensReport('rhythm ' + headingKey(doc), doc, function () {
      return Rhythm.measure(bodyParagraphs(doc), { unquote: Guides.withoutQuotes });
    });
  }

  /** The rhythm view's line in the Lab: the sentences, their average and the longest, while it is on. */
  function renderRhythmSummary() {
    var doc = activeDoc();
    var report = rhythmReport(doc);
    el('rhythmView').classList.toggle('wo-hidden', !report);
    if (!report) return;
    el('rhythmSummary').textContent = Rhythm.summary(report, Preflight.numbered(doc.blocks));
    el('rhythmLongestBtn').classList.toggle('wo-hidden', !report.longest);
  }

  function showLongestSentence() {
    var report = rhythmReport(activeDoc());
    if (report && report.longest) focusAndPulseBlock(report.longest.blockId);
  }

  /** The draft's shown, unghosted paragraphs as plain text, rules left out. */
  function plainParagraphs(doc) {
    return Core.resolveCleanBlocks(doc).filter(function (b) { return b.type !== 'hr'; }).map(function (b) {
      return { id: b.id, text: Core.stripMarkdownFormatting(b.text) };
    });
  }

  /**
   * The findings worth a look in the open draft, ranked, without those set aside: the Lab's own,
   * the consistency check's clashes, the likely slips and the phrase lists (always on: they only ask), and
   * those of the style guides and the Abstraction Thermometer when they're on. Echo Radar,
   * on by default, keeps its repeats in its own list (one card a paragraph swamped the list);
   * writing help item 6 ("Used often") revisits repeats.
   */
  function labWorthALook() {
    var doc = activeDoc();
    if (!doc || !state.labReport) return [];
    var style = refreshStyleReport(doc);
    var lenses = {
      lab: state.labReport.findings,
      style: style ? style.findings : [],
      consistency: craftLensReport('consistency', doc, function () { return consistencyClashes(doc); }),
      slips: craftLensReport('slips', doc, function () { return likelySlips(doc); }),
      phrases: craftLensReport('phrases ' + WatchList.optionsKey(state.settings), doc, function () { return listedPhrases(doc); })
    };
    if (state.craftAbstract && Core.analyzeAbstraction) {
      lenses.abstract = craftLensReport('abstract', doc, function () { return Core.analyzeAbstraction(doc); });
    }
    var rhythm = rhythmReport(doc);
    if (rhythm) lenses.rhythm = rhythm.openers;
    if (state.craftRepeats) {
      lenses.repeats = craftLensReport('repeats ' + headingKey(doc) + ' ' + WatchList.optionsKey(state.settings), doc, function () {
        return usedOftenFound(doc);
      });
    }
    if (Brief.checksOn(doc.meta)) {
      var backedKey = Claims.backed(doc.meta.backedClaims).join('|');
      lenses.claims = craftLensReport('claims ' + backedKey, doc, function () { return claimsFound(doc); });
      var headings = headingKey(doc);
      lenses.benefits = craftLensReport('benefits ' + headings, doc, function () { return benefitsFound(doc); });
      var jargonKey = Brief.forChecks(doc.meta).audience + ' ' + Jargon.glossaryKey(state.settings.jargonGlossary);
      lenses.jargon = craftLensReport('jargon ' + headings + ' ' + jargonKey, doc, function () { return jargonFound(doc); });
      lenses.compare = craftLensReport('compare ' + headings, doc, function () { return comparisonsFound(doc); });
      var brief = draftBrief(doc);
      lenses.point = craftLensReport('point ' + headings + ' ' + brief.oneThing, doc, function () { return pointFound(doc, brief.oneThing); });
      lenses.vague = craftLensReport('vague ' + headings, doc, function () { return vagueFound(doc); });
      lenses.end = craftLensReport('end ' + headings + ' ' + brief.callToAction, doc, function () { return endingFound(doc, brief.callToAction); });
      addSourcesLenses(lenses, doc, headings);
      lenses = kindLenses(lenses, doc, headings);
    }
    if (state.keptStumbles[doc.id]) lenses.stumbles = stumblesFound(doc);
    var ids = doc.blocks.map(function (b) { return b.id; });
    return LabView.worthALook(LabView.collect(lenses), ids, state.labIgnored, Preflight.numbered(doc.blocks));
  }

  /** The Lab button's tooltip: how many findings it counts, and its shortcut from the registry. */
  function labButtonTitle(count) {
    var cmd = Commands.COMMANDS.filter(function (c) { return c.id === 'view.lab'; })[0];
    return LabView.buttonTitle(count) + ' (' + shortcutLabel(cmd.keys) + ')';
  }

  function labButton(label, className, onClick) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wo-btn wo-btn-xs ' + className;
    btn.textContent = label;
    btn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      onClick();
    });
    return btn;
  }

  /**
   * A Lab card's button, quiet (the owner's decisions of 13 December, U11c): words in the card's
   * size with no box, and by touch a 44 px target that isn't drawn.
   */
  function cardButton(label, onClick) {
    return labButton(label, 'wo-btn-ghost wo-btn-quiet', onClick);
  }

  /** Filler, or a phrase a style guide would cut: ghost each one the finding names, in one undo step. */
  function ghostLabFinding(f) {
    var blk = findBlock(activeDoc(), f.blockId);
    if (!blk) return;
    pushUndoSnapshot();
    f.matches.forEach(function (word) {
      var res = Core.applyTrimToVariant(blk.variants[blk.activeVariant], { phrase: word, replacement: '' });
      if (res.applied) blk.variants[blk.activeVariant] = res.text;
    });
    markSessionActivity(blk.id, 'ghosted');
    recordHistorySnapshot('Ghosted from the Lab');
    renderSingleBlock(blk.id);
    saveToStorage();
    refreshStatsAndLabIndicators();
  }

  /**
   * A long sentence, passive voice or an adverb: make the words an alternative of themselves and
   * open it, so the writer can write the other take. Where the words can't be found as plain
   * text (formatting inside them), open the paragraph's alternatives instead.
   */
  function alternativeForLabFinding(f) {
    var blk = findBlock(activeDoc(), f.blockId);
    if (!blk) return;
    var raw = blk.variants[blk.activeVariant];
    var tokens = LabView.withAlternative(Core.parseInlineTokens(raw), f.matches[0]);
    if (!tokens) {
      openBlockAltPopover(blk.id);
      // The writer asked for a take to write: the copy is made here, not by opening the tab (U11a).
      if (blk.variants.length < 2) writeAnotherVersion();
      return;
    }
    var priorAlts = Core.parseInlineTokens(raw.slice(0, raw.indexOf(f.matches[0]))).filter(function (t) {
      return t.kind === 'alt';
    }).length;
    pushUndoSnapshot();
    blk.variants[blk.activeVariant] = Core.serializeInlineTokens(tokens);
    renderSingleBlock(blk.id);
    saveToStorage();
    refreshStatsAndLabIndicators();
    var span = el('editorContainer').querySelectorAll('.wo-block[data-block-id="' + blk.id + '"] .wo-alt')[priorAlts];
    if (span) openInlineAltPopover(blk.id, span.getAttribute('data-alt-id'), span);
  }

  var LAB_REMEDIES = {
    ghost: ghostLabFinding,
    alternative: alternativeForLabFinding,
    suggestion: function (f) { applyStyleFindingAsAlt(f.blockId, f.matches[0], f.suggestion); },
    show: showLabFinding
  };

  function lensSwatch(lens) {
    var swatch = document.createElement('span');
    swatch.className = 'wo-lens-swatch ' + LabView.lensClass(lens);
    swatch.setAttribute('aria-hidden', 'true');
    return swatch;
  }

  /** The lenses whose cards offer "Never check" for their words (GOV.UK's buzzwords too, CM13). */
  var NEVER_CHECK_LENSES = ['phrases', 'repeats', 'buzzwords'];

  function labFindingCard(f) {
    var card = document.createElement('div');
    card.className = 'wo-card wo-finding-card';
    card.setAttribute('data-lens', f.lens);
    var placeEl = document.createElement('span');
    placeEl.className = 'wo-finding-place' + (f.severity === 'high' ? ' is-high' : '');
    placeEl.appendChild(lensSwatch(f.lens));
    placeEl.appendChild(document.createTextNode(f.paragraph ? '¶ ' + f.paragraph : '¶'));
    var msg = document.createElement('p');
    msg.className = 'wo-card-text';
    msg.textContent = f.description;
    var acts = document.createElement('div');
    acts.className = 'wo-card-actions';
    acts.appendChild(labRemedyButton(f));
    acts.appendChild(cardButton('Ignore', function () {
      state.labIgnored[f.key] = true;
      refreshStatsAndLabIndicators();
    }));
    if (NEVER_CHECK_LENSES.indexOf(f.lens) !== -1) appendNeverCheckButtons(acts, f.matches);
    if (f.lens === 'claims') appendBackedButtons(acts, f.matches);
    if (f.lens === 'jargon') appendGlossButtons(acts, f.matches);
    card.appendChild(placeEl);
    card.appendChild(msg);
    if (f.note) card.appendChild(cardNote(f.note));
    if (LabView.untickNote(f.lens)) card.appendChild(cardNote(LabView.untickNote(f.lens)));
    card.appendChild(acts);
    if (SHELF_OFFERS[f.lens]) card.appendChild(SHELF_OFFERS[f.lens](f));
    card.addEventListener('click', function () {
      focusAndPulseBlock(f.blockId);
    });
    return card;
  }

  /** A card's remedy: Show me reads Hide while its marks show (U11c). */
  function labRemedyButton(f) {
    if (f.remedy.id === 'show') return showMeButton('Show me', function () { showLabFinding(f); });
    return cardButton(f.remedy.label, function () { LAB_REMEDIES[f.remedy.id](f); });
  }

  function cardNote(text) {
    var note = document.createElement('p');
    note.className = 'wo-card-note';
    note.textContent = text;
    return note;
  }

  /** On a claim card, a tick for each claim to mark it as backed in this draft (issue #42, CM2). */
  function appendBackedButtons(acts, matches) {
    matches.forEach(function (words) {
      var btn = cardButton('✓ Backed: “' + words + '”', function () {
        setBackedClaims(activeDoc(), Claims.withBacked(activeDoc().meta.backedClaims, words));
      });
      btn.title = 'I can show the evidence: stop asking about this claim in this draft';
      acts.appendChild(btn);
    });
  }

  /** Keep the draft's backed claims in its own record, only those ticked, and ask the Lab again. */
  function setBackedClaims(doc, list) {
    var meta = ensureDocMeta(doc);
    var kept = Claims.backed(list);
    if (kept.length) meta.backedClaims = kept;
    else delete meta.backedClaims;
    scheduleSave();
    refreshStatsAndLabIndicators();
  }

  /** The Lab's list of the claims ticked as backed in this draft, each to untick, while the checks are on. */
  function renderBackedClaims(meta, on) {
    var list = on ? Claims.backed(meta.backedClaims) : [];
    var holder = el('labBackedClaimsList');
    holder.innerHTML = '';
    list.forEach(function (words) {
      var item = document.createElement('li');
      var btn = labButton('✓ ' + words, 'wo-btn-ghost wo-backed-claim', function () {
        setBackedClaims(activeDoc(), Claims.withoutBacked(activeDoc().meta.backedClaims, words));
      });
      btn.title = 'Untick: ask about this claim again';
      btn.setAttribute('aria-label', 'Untick “' + words + '”');
      item.appendChild(btn);
      holder.appendChild(item);
    });
    el('labBackedClaims').classList.toggle('wo-hidden', list.length === 0);
  }

  /**
   * The things to verify in the open draft (src/claims.js, writing help item 11): numbers, dates,
   * names, quotations and absolutes in its paragraphs less the headings, each ticked when the draft
   * keeps it with its backed claims. Found once per change of the draft; the ticks read each time.
   */
  function thingsToVerify(doc) {
    var items = craftLensReport('verify ' + headingKey(doc), doc, function () {
      return Claims.toVerify(bodyParagraphs(doc), {
        unquote: Guides.withoutQuotes, quotedRanges: Guides.quotedRanges, isWord: Spell.isKnownWord
      });
    });
    return Claims.verifyList(items, doc.meta.backedClaims);
  }

  /** Tick or untick a thing to verify: kept with the draft's backed claims, so its claim card goes too. */
  function setVerified(words, checked) {
    var doc = activeDoc();
    var list = doc.meta.backedClaims;
    setBackedClaims(doc, checked ? Claims.withBacked(list, words) : Claims.withoutBacked(list, words));
  }

  function verifyRow(thing) {
    var row = document.createElement('li');
    row.className = 'wo-verify-item' + (thing.checked ? ' is-checked' : '');
    row.setAttribute('data-verify-key', thing.key);
    var label = document.createElement('label');
    var box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = thing.checked;
    box.addEventListener('change', function () { setVerified(thing.words, box.checked); });
    var kind = document.createElement('span');
    kind.className = 'wo-verify-kind';
    kind.textContent = Claims.VERIFY_KINDS[thing.kind];
    var words = document.createElement('span');
    words.className = 'wo-verify-words';
    words.textContent = thing.words + (thing.count > 1 ? ' (×' + thing.count + ')' : '');
    label.appendChild(box);
    label.appendChild(kind);
    label.appendChild(words);
    var show = showMeButton('Show me ' + Claims.VERIFY_KINDS[thing.kind].toLowerCase() + ' “' + thing.words + '”', function () { showLabFinding(thing); });
    row.appendChild(label);
    row.appendChild(show);
    return row;
  }

  /** The Lab's list of things to verify, its count, and the tick that had focus kept focused. */
  function renderThingsToVerify() {
    var list = thingsToVerify(activeDoc());
    var holder = el('labVerifyList');
    var focused = document.activeElement && holder.contains(document.activeElement) &&
      document.activeElement.closest('[data-verify-key]');
    var focusKey = focused ? focused.getAttribute('data-verify-key') : null;
    holder.innerHTML = '';
    list.items.forEach(function (thing) { holder.appendChild(verifyRow(thing)); });
    el('labVerifyCount').textContent = String(list.total - list.checked);
    el('labVerifySummary').textContent = Claims.verifySummary(list);
    Array.prototype.forEach.call(holder.children, function (row) {
      if (row.getAttribute('data-verify-key') === focusKey) row.querySelector('input').focus();
    });
  }

  /* --------------------------------------------------------------------------
   * The reader's report (writing help item 12; logic in src/readers-report.js): the author's AI
   * provider says what the draft is saying and comments on up to five phrases it quotes. It is
   * sent only when asked, the active draft's shown words only, as AI trims are; the answer is
   * kept for this session only, never stored. Comments are found again in the draft each time
   * they're shown, so one whose words were edited away goes.
   * ------------------------------------------------------------------------*/

  function readerItem(c) {
    var row = document.createElement('li');
    row.className = 'wo-reader-item';
    row.setAttribute('data-reader-key', c.key);
    var quote = document.createElement('q');
    quote.className = 'wo-reader-quote';
    quote.textContent = c.quote;
    var said = document.createElement('p');
    said.className = 'wo-reader-comment';
    said.textContent = c.comment;
    var show = showMeButton('Show me “' + c.quote + '”', function () { showLabFinding(c); });
    row.appendChild(quote);
    row.appendChild(said);
    row.appendChild(show);
    return row;
  }

  function readerGoneNote(gone) {
    if (!gone) return '';
    return gone + (gone === 1 ? ' comment no longer matches' : ' comments no longer match') + ' the draft: its words have changed.';
  }

  /** The active draft's report, its comments found again in the draft as it is now. */
  function renderReadersReport() {
    var doc = activeDoc();
    var report = state.readerReport;
    var mine = Boolean(doc && report && report.docId === doc.id);
    el('readerReportBtn').disabled = state.readerAsking;
    el('readerReportBody').classList.toggle('wo-hidden', !mine);
    var list = el('readerReportList');
    list.innerHTML = '';
    if (!mine) return;
    var placed = ReadersReport.place(report.comments, plainParagraphs(doc));
    el('readerReportSaying').textContent = report.saying;
    placed.comments.forEach(function (c) { list.appendChild(readerItem(c)); });
    el('readerReportStatus').textContent = readerGoneNote(placed.gone);
  }

  function readerStatus(text) {
    el('readerReportStatus').textContent = text;
  }

  /*
   * A report's reply may hold the model's thinking before its answer (a current Claude model thinks
   * when the request leaves `thinking` out, and the thinking counts against the limit): 8,000 tokens
   * leaves room for both on a long draft (WH12c, the owner's decision of 14 December 2026; WH12b's
   * 4,000 could run short, and 1,500 cut reports off).
   */
  var REPORT_TOKENS = 8000;

  /**
   * The provider's report for `prompt`, read as a reader's report is: pinned, wording cut. As
   * { report, why }: no report, and why, when the reply can't be read (cut off, no text, not one).
   */
  async function fetchAiReport(prompt, paragraphs) {
    var reply = await Core.requestAiReply(aiParams(REPORT_TOKENS), prompt.system, prompt.user, aiTransport());
    var read = ReadersReport.read(reply);
    if (!read.body) return { report: null, why: read.why };
    var clean = FeedbackOnly.report(read.body);
    var report = ReadersReport.pin(clean, paragraphs);
    report.wordingCut += clean.dropped;
    return { report: report, why: '' };
  }

  /** The toast after asking for a report: why it failed, or `note` on the report that came. */
  function reportToast(got, note) {
    if (got.failed) return 'The AI didn’t answer (' + got.failed + '): the report is as it was';
    if (got.value.why) return got.value.why + ': the report is as it was. Try again';
    return note(got.value.report);
  }

  /** Ask the author's AI provider for a reader's report on the active draft. */
  async function askReadersReport() {
    var doc = activeDoc();
    if (!doc || state.readerAsking) return null;
    if (!aiReady()) {
      readerStatus('Choose an AI provider and its key in Settings, AI: the report comes from your provider.');
      return null;
    }
    state.readerAsking = true;
    renderReadersReport();
    readerStatus('Asking your AI provider…');
    var paragraphs = plainParagraphs(doc);
    var got = await aiAttempt(function () { return fetchAiReport(ReadersReport.prompts(paragraphs), paragraphs); });
    var report = got.value && got.value.report;
    state.readerAsking = false;
    if (report) state.readerReport = { docId: doc.id, saying: report.saying, comments: report.comments };
    readerStatus('');
    renderReadersReport();
    showToast(reportToast(got, ReadersReport.note));
    return report || null;
  }

  /* --------------------------------------------------------------------------
   * AI-key options (issue #42, CM11; src/ai-options.js): more headline takes, a sceptic's
   * objections and the brief's reader. Each is sent only when the author asks, only while the
   * draft has the checks on and an AI provider is set up; the draft's shown words and its brief
   * go, and the proof shelf and customer words only while Settings, AI says to send them. Answers
   * are kept for this session only, never stored; nothing joins the draft until the author adds it.
   * ------------------------------------------------------------------------*/

  var aiTakes = { blockId: null, takes: [], asking: false };
  var TAKES_FEEDBACK_ONLY = 'AI gives feedback only is on (Settings, AI), so the AI proposes no takes.';

  /** Azure OpenAI's resource and API version (W15), for every AI call: used only when Azure is the provider. */
  function aiAzure() {
    return { endpoint: state.settings.azureEndpoint, apiVersion: state.settings.azureApiVersion };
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
    var missing = azure ? Azure.problem(aiAzure(), state.settings.model) : '';
    el('aiAzureStatus').textContent = missing;
    el('aiAzureStatus').classList.toggle('wo-hidden', !missing);
  }

  function aiParams(maxTokens) {
    return {
      provider: state.settings.provider,
      apiKey: aiKeyParam(),
      model: state.settings.model,
      baseUrl: state.settings.baseUrl,
      azure: aiAzure(),
      maxTokens: maxTokens
    };
  }

  /** The brief as the AI options read it, or null while the draft has the checks off. */
  function aiBrief() {
    return draftBrief(activeDoc());
  }

  function aiTakeItem(text) {
    var li = document.createElement('li');
    li.className = 'wo-shelf-item';
    var span = document.createElement('span');
    span.textContent = text;
    var add = ideaButton('Add as a take', 'wo-btn-ghost wo-btn-xs', function () {
      addTake(text);
      aiTakes.takes = aiTakes.takes.filter(function (t) { return t !== text; });
      renderWorkshop();
    });
    add.setAttribute('aria-label', 'Add “' + text + '” as a take');
    li.appendChild(span);
    li.appendChild(add);
    return li;
  }

  /** The AI's takes for this heading, each to add; while feedback only is on, it says why there are none. */
  function renderAiTakes(blk) {
    var list = el('ideasAiTakesList');
    list.innerHTML = '';
    var off = FeedbackOnly.isOn(state.settings);
    el('ideasAiTakesBtn').disabled = off || aiTakes.asking;
    var status = el('ideasAiTakesStatus');
    if (off) {
      status.textContent = TAKES_FEEDBACK_ONLY;
      return;
    }
    if (status.textContent === TAKES_FEEDBACK_ONLY) status.textContent = '';
    if (aiTakes.blockId !== blk.id) return;
    aiTakes.takes.forEach(function (t) { list.appendChild(aiTakeItem(t)); });
  }

  /** Runs `ask`, as { value } or, when it throws, { failed: its message }. */
  async function aiAttempt(ask) {
    try {
      return { value: await ask(), failed: '' };
    } catch (err) {
      return { value: null, failed: (err && err.message) || 'error' };
    }
  }

  function aiTakesOpen(blk, brief) {
    return Boolean(blk && brief) && !aiTakes.asking && !FeedbackOnly.isOn(state.settings);
  }

  /** Ask the author's AI provider for more takes on the workshop's heading. */
  async function askAiTakes() {
    var blk = workshopBlock();
    var brief = aiBrief();
    if (!aiTakesOpen(blk, brief)) return null;
    if (!aiReady()) {
      el('ideasAiTakesStatus').textContent = 'Choose an AI provider and its key in Settings, AI: the takes come from your provider.';
      return null;
    }
    var existing = blk.variants.map(function (v) { return Core.resolveInlineClean(v); });
    var prompt = AiOptions.headlinePrompts({ takes: existing, brief: brief, paragraphs: plainParagraphs(activeDoc()) });
    aiTakes.asking = true;
    renderWorkshop();
    el('ideasAiTakesStatus').textContent = 'Asking your AI provider…';
    var got = await aiAttempt(async function () {
      return AiOptions.headlines(await Core.requestAiText(aiParams(600), prompt.system, prompt.user, aiTransport()),
        existing, FeedbackOnly.isOn(state.settings));
    });
    var res = got.value;
    var failed = got.failed;
    aiTakes.asking = false;
    if (res) Object.assign(aiTakes, { blockId: blk.id, takes: res.takes });
    el('ideasAiTakesStatus').textContent = '';
    renderWorkshop();
    showToast(failed ? 'The AI didn’t answer (' + failed + ')' : AiOptions.headlinesNote(res));
    return res;
  }

  var AI_READER_TITLES = { sceptic: 'A sceptic’s objections', persona: 'The brief’s reader: ' };

  /** The sceptic's or persona's report on the active draft, found again in the draft as it is now. */
  function renderAiReaders() {
    var doc = activeDoc();
    var r = state.aiReaders;
    var mine = Boolean(doc && r && r.docId === doc.id);
    var who = AiOptions.persona(aiBrief());
    el('aiPersonaBtn').textContent = who ? 'Read as: ' + who : 'The brief’s reader';
    el('aiScepticBtn').disabled = state.aiAsking;
    el('aiPersonaBtn').disabled = state.aiAsking;
    el('aiReadersBody').classList.toggle('wo-hidden', !mine);
    var list = el('aiReadersList');
    list.innerHTML = '';
    if (!mine) return;
    var placed = ReadersReport.place(r.comments, plainParagraphs(doc));
    el('aiReadersTitle').textContent = AI_READER_TITLES[r.kind] + (r.kind === 'persona' ? r.persona : '');
    el('aiReadersSaying').textContent = r.saying;
    placed.comments.forEach(function (c) { list.appendChild(readerItem(c)); });
  }

  function aiReaderPrompts(kind, brief, paragraphs) {
    var shelves = AiOptions.shelvesFor(state.settings);
    var ctx = { brief: brief, paragraphs: paragraphs, shelves: shelves, plan: PieceKinds.planName(draftKind(activeDoc())) };
    return kind === 'sceptic' ? AiOptions.scepticPrompts(ctx) : AiOptions.personaPrompts(ctx);
  }

  function aiReaderBlocked(kind, brief) {
    if (!aiReady()) return 'Choose an AI provider and its key in Settings, AI: the report comes from your provider.';
    if (kind === 'persona' && !AiOptions.persona(brief)) return 'Say who it’s for in the brief first: the reader reads as them.';
    return '';
  }

  /** Ask the author's AI provider to read the active draft as a sceptic or as the brief's reader. */
  async function askAiReader(kind, asReader) {
    var doc = activeDoc();
    var brief = readerBrief(asReader);
    if (!doc || !brief || state.aiAsking) return null;
    var blocked = aiReaderBlocked(kind, brief);
    el('aiReadersStatus').textContent = blocked;
    if (blocked) return null;
    var paragraphs = plainParagraphs(doc);
    var prompt = aiReaderPrompts(kind, brief, paragraphs);
    state.aiAsking = true;
    renderAiReaders();
    el('aiReadersStatus').textContent = 'Asking your AI provider…';
    var got = await aiAttempt(function () { return fetchAiReport(prompt, paragraphs); });
    var report = got.value && got.value.report;
    state.aiAsking = false;
    if (report) {
      state.aiReaders = { docId: doc.id, kind: kind, persona: AiOptions.persona(brief), saying: report.saying, comments: report.comments };
    }
    el('aiReadersStatus').textContent = '';
    renderAiReaders();
    showToast(reportToast(got, function (r) { return AiOptions.reportNote(kind, r); }));
    return report || null;
  }

  /** The brief as the AI readers take it: as it is, or reading as one of the draft's other readers (TS2). */
  function readerBrief(asReader) {
    var brief = aiBrief();
    return brief && asReader ? Readers.asBrief(brief, asReader) : brief;
  }

  function wireAiOptions() {
    el('ideasAiTakesBtn').addEventListener('click', askAiTakes);
    el('aiScepticBtn').addEventListener('click', function () { askAiReader('sceptic'); });
    el('aiPersonaBtn').addEventListener('click', function () { askAiReader('persona'); });
  }

  /** The palette's "Reader's report": the Lab opens at the fold, and the report is asked for. */
  function openReadersReport() {
    if (!state.labOpen) toggleLabDrawer(true);
    el('labReader').open = true;
    return askReadersReport();
  }

  /**
   * On a jargon card, a button for each term to edit its gloss (issue #42, CM4): the term and the
   * gloss shown are copied into the author's glossary, unless it has the term, and Settings opens
   * there.
   */
  function appendGlossButtons(acts, matches) {
    matches.forEach(function (words) {
      acts.appendChild(cardButton('Edit the gloss of “' + words + '”', function () {
        var entry = Jargon.entryFor(words, state.settings.jargonGlossary);
        changePhraseSetting('jargonGlossary', Jargon.withTerm(state.settings.jargonGlossary, entry.term, entry.gloss));
        openGlossarySetting();
      }));
    });
  }

  /** Settings, open at Checks with the glossary field focused. */
  function openGlossarySetting() {
    syncSettingsModalFields();
    openAccessibleModal('settingsModal', document.activeElement);
    showSettingsFor(el('settingJargonGlossary'));
    el('settingJargonGlossary').focus();
  }

  /** On a phrase card, a button for each phrase to add it to "never check" (writing help 4b). */
  function appendNeverCheckButtons(acts, matches) {
    matches.forEach(function (words) {
      acts.appendChild(cardButton('Never check “' + words + '”', function () {
        changePhraseSetting('phraseNeverCheck', WatchList.withPhrase(state.settings.phraseNeverCheck, words));
      }));
    });
  }

  /** A change to the phrase lists' settings: kept, shown in Settings as kept, and the Lab asks again. */
  function changePhraseSetting(name, value) {
    state.settings[name] = value;
    saveSettings();
    syncPhraseSettingsFields();
    refreshStatsAndLabIndicators();
  }

  function phraseListChecks() {
    return Array.prototype.slice.call(document.querySelectorAll('#settingPhraseListChecks [data-phrase-list]'));
  }

  /** Settings > Writing: a box for each phrase list, ticked while the Lab asks about it, drawn once. */
  function renderPhraseListChecks() {
    var holder = el('settingPhraseListChecks');
    if (holder.childNodes.length) return;
    PhraseLists.LISTS.forEach(function (list) {
      var label = document.createElement('label');
      label.className = 'wo-phrase-list-check';
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.setAttribute('data-phrase-list', list.id);
      var name = document.createElement('span');
      name.textContent = list.label;
      label.appendChild(box);
      label.appendChild(name);
      holder.appendChild(label);
    });
  }

  function syncPhraseSettingsFields() {
    renderPhraseListChecks();
    el('settingPhraseWatchList').value = WatchList.text(state.settings.phraseWatchList);
    el('settingPhraseNeverCheck').value = WatchList.text(state.settings.phraseNeverCheck);
    el('settingJargonGlossary').value = Jargon.text(state.settings.jargonGlossary);
    phraseListChecks().forEach(function (box) {
      box.checked = state.settings.phraseListsOff.indexOf(box.getAttribute('data-phrase-list')) === -1;
    });
  }

  function bindPhraseSettings() {
    renderPhraseListChecks();
    el('settingPhraseWatchList').addEventListener('change', function (e) {
      changePhraseSetting('phraseWatchList', WatchList.phrases(e.target.value));
    });
    el('settingPhraseNeverCheck').addEventListener('change', function (e) {
      changePhraseSetting('phraseNeverCheck', WatchList.phrases(e.target.value));
    });
    el('settingJargonGlossary').addEventListener('change', function (e) {
      changePhraseSetting('jargonGlossary', Jargon.glossary(e.target.value));
    });
    phraseListChecks().forEach(function (box) {
      box.addEventListener('change', function () {
        var off = phraseListChecks().filter(function (b) { return !b.checked; }).map(function (b) {
          return b.getAttribute('data-phrase-list');
        });
        changePhraseSetting('phraseListsOff', off);
      });
    });
  }

  /** A legend line, in its colour, for each lens with a finding in the list. */
  function renderLensLegend(findings) {
    var legendEl = el('labLensLegend');
    legendEl.innerHTML = '';
    LabView.legend(findings.map(function (f) { return f.lens; })).forEach(function (line) {
      var item = document.createElement('li');
      item.className = 'wo-lens-legend-line';
      item.setAttribute('data-lens', line.id);
      item.appendChild(lensSwatch(line.id));
      item.appendChild(document.createTextNode(line.text));
      legendEl.appendChild(item);
    });
  }

  /** The phrase lists' licence notes: each source with its version, licence and notice, drawn once. */
  function renderPhraseSources() {
    var listEl = el('labPhraseSourcesList');
    if (!listEl || listEl.childNodes.length) return;
    PhraseLists.SOURCES.forEach(function (source) {
      var item = document.createElement('li');
      item.setAttribute('data-source', source.id);
      var head = document.createElement('div');
      head.className = 'wo-lab-source-name';
      head.textContent = source.name + ' ' + source.version + ' · ' + source.licence + ' · ' + source.url;
      var notice = document.createElement('pre');
      notice.className = 'wo-lab-source-notice';
      notice.textContent = source.notice;
      item.appendChild(head);
      item.appendChild(notice);
      listEl.appendChild(item);
    });
  }

  /* --------------------------------------------------------------------------
   * The brief and the draft's clear writing and marketing checks (issue #42, CM1; src/brief.js)
   * ------------------------------------------------------------------------*/

  /** Keep the brief and the switch in the draft's own record, only what says something. */
  function setDraftBrief(doc, brief, checksOn) {
    var meta = ensureDocMeta(doc);
    var kept = Brief.stored({ brief: brief, clearWriting: checksOn });
    delete meta.brief;
    delete meta.clearWriting;
    Object.assign(meta, kept);
    scheduleSave();
  }

  /** The Lab's switch, and the brief's summary only while the draft has the checks on. */
  function renderLabClearWriting() {
    var meta = ensureDocMeta(activeDoc());
    var on = Brief.checksOn(meta);
    el('labClearWritingToggle').checked = on;
    var rows = on ? briefRows(meta) : [];
    var list = el('labBriefSummary');
    list.innerHTML = '';
    rows.forEach(function (row) {
      var dt = document.createElement('dt');
      dt.textContent = row.label;
      var dd = document.createElement('dd');
      dd.textContent = row.text;
      list.appendChild(dt);
      list.appendChild(dd);
    });
    list.classList.toggle('wo-hidden', rows.length === 0);
    renderBackedClaims(meta, on);
    renderYouWeMeter(on);
    if (on) renderAiReaders();
    el('labIdeasBtn').classList.toggle('wo-hidden', !on);
    renderLabLawWeek(on);
  }

  /** The brief's summary rows, its kind first, without the fields the kind doesn't ask for (#147 TS1). */
  function briefRows(meta) {
    var kind = PieceKinds.kindOf(meta);
    var rows = Brief.summary(PieceKinds.briefFor(kind, Brief.normalize(meta.brief)));
    return kind ? [{ label: 'Kind', text: PieceKinds.describe(kind).label }].concat(rows) : rows;
  }

  /** The Marketing meter (issue #42, CM3): "you/your" against "we/our/us" in this draft, while the checks are on. */
  function renderYouWeMeter(on) {
    el('labMarketing').classList.toggle('wo-hidden', !on);
    if (!on) return;
    var counts = Marketing.youAndWe(plainParagraphs(activeDoc()), { unquote: Guides.withoutQuotes });
    var reading = Marketing.meter(counts);
    var meter = el('labYouWe');
    var percent = Math.round(reading.youShare * 100);
    meter.setAttribute('aria-valuenow', String(percent));
    meter.setAttribute('aria-valuetext', reading.you + ' “you”, ' + reading.we + ' “we”');
    el('labYouWeFill').style.width = percent + '%';
    el('labYouWeCounts').textContent = 'you ' + reading.you + ' · we ' + reading.we;
    el('labYouWeText').textContent = reading.text;
  }

  function briefFields() {
    return Array.prototype.slice.call(el('briefForm').querySelectorAll('[data-brief]'));
  }

  function readBriefForm() {
    var brief = {};
    briefFields().forEach(function (f) { brief[f.getAttribute('data-brief')] = f.value; });
    return brief;
  }

  function syncBriefAudienceOwn() {
    el('briefAudienceOwn').classList.toggle('wo-hidden', el('briefAudience').value !== 'own');
  }

  function openBrief(trigger) {
    var meta = ensureDocMeta(activeDoc());
    var brief = Brief.normalize(meta.brief);
    briefFields().forEach(function (f) { f.value = brief[f.getAttribute('data-brief')]; });
    el('briefChecksToggle').checked = Brief.checksOn(meta);
    el('briefKind').value = PieceKinds.kindOf(meta);
    el('briefFromCardBtn').classList.toggle('wo-hidden', Positioning.isEmpty(state.settings.positioning));
    renderBriefReaders();
    syncBriefAudienceOwn();
    syncBriefKind();
    openAccessibleModal('briefModal', trigger);
  }

  /**
   * The brief's form for its kind of piece (#147 TS1): its note, the fields it asks for under its
   * own names, the rest hidden (and kept: they show again if the kind changes back).
   */
  function syncBriefKind() {
    var kind = el('briefKind').value;
    el('briefKindNote').textContent = PieceKinds.describe(kind).note;
    Array.prototype.forEach.call(el('briefForm').querySelectorAll('.wo-setting-stack'), function (stack) {
      var field = stack.querySelector('[data-brief], [data-brief-field]');
      if (!field) return;
      var name = field.getAttribute('data-brief') || field.getAttribute('data-brief-field');
      var label = stack.querySelector('label');
      if (!label.hasAttribute('data-plain')) label.setAttribute('data-plain', label.textContent);
      label.textContent = PieceKinds.fieldLabel(kind, name) || label.getAttribute('data-plain');
      stack.classList.toggle('wo-hidden', !PieceKinds.showsField(kind, name));
    });
  }

  /** Keep the draft's kind of piece in its own record, beside the brief, only when it has one. */
  function setDraftKind(doc, kind) {
    var meta = ensureDocMeta(doc);
    delete meta.pieceKind;
    Object.assign(meta, PieceKinds.stored({ pieceKind: kind }));
  }

  function onBriefEdited() {
    syncBriefAudienceOwn();
    syncBriefKind();
    setDraftKind(activeDoc(), el('briefKind').value);
    setDraftBrief(activeDoc(), readBriefForm(), el('briefChecksToggle').checked);
    refreshStatsAndLabIndicators();
    refreshChannelPreviewsIfOpen();
    refreshSkimIfShown();
  }

  function onChecksSwitched(checked) {
    var doc = activeDoc();
    setDraftBrief(doc, doc.meta.brief, checked);
    refreshStatsAndLabIndicators();
    refreshChannelPreviewsIfOpen();
    refreshSkimIfShown();
  }

  /** Start the brief from the positioning card (#147 TS3): only its blank fields are filled. */
  function briefFromCard() {
    var brief = Positioning.briefFrom(state.settings.positioning, readBriefForm());
    briefFields().forEach(function (f) { f.value = brief[f.getAttribute('data-brief')]; });
    onBriefEdited();
    showToast('Blank fields filled from your positioning card');
  }

  function fillBriefChoices(select, list) {
    [{ id: '', label: 'Not set' }].concat(list).forEach(function (item) {
      var opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = item.label;
      select.appendChild(opt);
    });
  }

  function wireBrief() {
    fillBriefChoices(el('briefAudience'), Brief.AUDIENCES);
    fillBriefChoices(el('briefAwareness'), Brief.AWARENESS);
    fillBriefChoices(el('briefKind'), PieceKinds.KINDS);
    el('labBriefBtn').addEventListener('click', function () { openBrief(el('labBriefBtn')); });
    el('publishBriefBtn').addEventListener('click', function () { openBrief(el('publishBriefBtn')); });
    el('closeBriefBtn').addEventListener('click', function () { closeAccessibleModal('briefModal'); });
    el('briefForm').addEventListener('input', onBriefEdited);
    el('briefForm').addEventListener('change', onBriefEdited);
    el('briefForm').addEventListener('submit', function (ev) { ev.preventDefault(); });
    el('briefFromCardBtn').addEventListener('click', briefFromCard);
    el('labClearWritingToggle').addEventListener('change', function () {
      onChecksSwitched(el('labClearWritingToggle').checked);
    });
    ['ghostTitleInput', 'ghostExcerptInput'].forEach(function (id) {
      el(id).addEventListener('input', renderChannelPreviews);
    });
    wireIdeas();
  }

  /* --------------------------------------------------------------------------
   * Idea tools (issue #42, CM9; src/prompt-cards.js): prompt cards, scaffolds, the headline
   * workshop and the shrink ladder. They open only when the author asks, and only while the
   * draft has the checks on. Nothing new is stored: takes are the heading's own, a card or a rung
   * goes to Overflow when the author keeps it, and the rungs otherwise last while the app is open.
   * ------------------------------------------------------------------------*/

  var ideas = { tab: 'cards', deck: 'clarity', index: 0, rungs: {}, kind: '' };

  /** When the draft's kind of piece differs from the last one opened, the cards start at its group (#147 TS1). */
  function ideasFollowKind() {
    var kind = draftKind(activeDoc());
    if (kind === ideas.kind) return;
    Object.assign(ideas, { kind: kind, deck: PieceKinds.deck(kind), index: 0 });
  }

  /** The scaffolds the draft's kind offers; with no kind, all of them. */
  function renderScaffolds() {
    var kind = draftKind(activeDoc());
    Array.prototype.forEach.call(el('ideasFrameworks').children, function (box) {
      box.classList.toggle('wo-hidden', !PieceKinds.offersFramework(kind, box.getAttribute('data-framework')));
    });
  }

  function openIdeas(trigger, tab) {
    if (!Brief.checksOn(ensureDocMeta(activeDoc()))) return;
    if (tab) ideas.tab = tab;
    ideasFollowKind();
    renderIdeas();
    openAccessibleModal('ideasModal', trigger);
  }

  function renderIdeas() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-ideas-tab]'), function (btn) {
      var on = btn.getAttribute('data-ideas-tab') === ideas.tab;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', String(on));
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-ideas-panel]'), function (panel) {
      panel.classList.toggle('wo-hidden', panel.getAttribute('data-ideas-panel') !== ideas.tab);
    });
    var render = {
      cards: renderIdeaCard, scaffolds: renderScaffolds, headlines: renderWorkshop, ladder: renderLadder,
      proof: renderShelf, words: renderWords, swipe: renderShelf, problems: renderProblems, positioning: renderPositioning
    };
    render[ideas.tab]();
  }

  function renderIdeaCard() {
    Array.prototype.forEach.call(el('ideasDecks').children, function (btn) {
      btn.setAttribute('aria-pressed', String(btn.getAttribute('data-deck') === ideas.deck));
    });
    var c = PromptCards.card(ideas.deck, ideas.index);
    el('ideasCardTitle').textContent = c.title;
    el('ideasCardTitle').classList.toggle('wo-hidden', !c.title);
    el('ideasCardText').textContent = c.text;
    var questions = el('ideasCardQuestions');
    questions.innerHTML = '';
    c.questions.forEach(function (q) {
      var li = document.createElement('li');
      li.textContent = q;
      questions.appendChild(li);
    });
    questions.classList.toggle('wo-hidden', !c.questions.length);
    el('ideasCardLine').textContent = c.line;
  }

  function stepIdeaCard(delta) {
    ideas.index = PromptCards.card(ideas.deck, ideas.index + delta).index;
    renderIdeaCard();
  }

  function keepInOverflow(text, message) {
    activeDoc().overflow.unshift({ id: Core.nextId('ov'), text: text, createdAt: Date.now() });
    refreshStatsAndLabIndicators();
    saveToStorage();
    showToast(message);
  }

  function ideaButton(label, cls, onClick) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wo-btn ' + cls;
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  }

  function frameworkNode(f) {
    var box = document.createElement('div');
    box.className = 'wo-ideas-framework';
    box.setAttribute('data-framework', f.id);
    var heading = document.createElement('h3');
    heading.textContent = f.label;
    var list = document.createElement('ul');
    f.parts.forEach(function (p) {
      var li = document.createElement('li');
      var b = document.createElement('strong');
      b.textContent = p.heading + ': ';
      li.appendChild(b);
      li.appendChild(document.createTextNode(p.prompt));
      list.appendChild(li);
    });
    var insert = ideaButton('Insert', 'wo-btn-outline wo-btn-sm', function () { insertScaffold(f.id); });
    insert.setAttribute('aria-label', 'Insert ' + f.label);
    [heading, list, insert].forEach(function (n) { box.appendChild(n); });
    return box;
  }

  /** The framework's headed blocks after the caret's paragraph (else at the end), as one undo step. */
  function insertScaffold(id) {
    var doc = activeDoc();
    var at = state.activeBlockId ? findBlockIndex(doc, state.activeBlockId) : -1;
    var pos = at === -1 ? doc.blocks.length : at + 1;
    var before = doc.blocks[pos - 1];
    var made = PromptCards.scaffold(id, PromptCards.headingAbove(doc.blocks, before ? before.id : null))
      .map(function (b) { return Core.createBlock(b.type, [b.text]); });
    pushUndoSnapshot();
    Array.prototype.splice.apply(doc.blocks, [pos, 0].concat(made));
    recordHistorySnapshot('Inserted a scaffold');
    closeAccessibleModal('ideasModal');
    renderPageBlocks();
    focusBlock(made[1].id, true);
    saveToStorage();
    showToast('Scaffold inserted: write under each heading');
  }

  function workshopBlock() {
    var doc = activeDoc();
    var id = PromptCards.workshopTarget(doc.blocks, state.activeBlockId);
    return id ? findBlock(doc, id) : null;
  }

  function takeHasClaim(text) {
    return Claims.find([{ id: 'take', text: text }]).some(function (c) { return c.kind !== 'figure'; });
  }

  function ideaCell(tr, text, rating) {
    var td = document.createElement('td');
    td.textContent = text;
    if (rating) td.setAttribute('data-rating', rating);
    tr.appendChild(td);
    return td;
  }

  function takeRow(r, i) {
    var tr = document.createElement('tr');
    tr.classList.toggle('is-showing', r.showing);
    ideaCell(tr, r.text);
    ideaCell(tr, String(r.chars), r.long ? 'long' : '').title = r.long ? 'Over 60: a search result cuts it' : '';
    ideaCell(tr, PromptCards.ratingLabel(r.benefit), r.benefit);
    ideaCell(tr, PromptCards.ratingLabel(r.specific), r.specific);
    var use = ideaCell(tr, r.showing ? 'Showing' : '');
    if (!r.showing) {
      var btn = ideaButton('Use', 'wo-btn-ghost wo-btn-xs', function () { useTake(i); });
      btn.setAttribute('aria-label', 'Use take ' + (i + 1) + ' as the heading');
      use.appendChild(btn);
    }
    return tr;
  }

  function renderWorkshop() {
    var blk = workshopBlock();
    var body = el('ideasTakesBody');
    body.innerHTML = '';
    el('ideasTakesWrap').classList.toggle('wo-hidden', !blk);
    el('ideasTakeForm').classList.toggle('wo-hidden', !blk);
    el('ideasAiTakes').classList.toggle('wo-hidden', !blk);
    if (!blk) {
      el('ideasWorkshopNote').textContent = 'Add a heading to the draft first: the workshop works on its takes.';
      return;
    }
    var clean = blk.variants.map(function (v) { return Core.resolveInlineClean(v); });
    var rows = PromptCards.takes(clean, blk.activeVariant, { claims: takeHasClaim });
    el('ideasWorkshopNote').textContent = PromptCards.workshopNote(rows.length);
    rows.forEach(function (r, i) { body.appendChild(takeRow(r, i)); });
    renderAiTakes(blk);
  }

  function headingChanged(blk) {
    renderSingleBlock(blk.id);
    scheduleSave();
    renderWorkshop();
  }

  function useTake(i) {
    var blk = workshopBlock();
    if (!blk) return;
    pushUndoSnapshot();
    blk.activeVariant = i;
    headingChanged(blk);
  }

  /** A take of the author's on the heading, kept as one of its takes; false when empty or already there. */
  function addTake(text) {
    var blk = workshopBlock();
    var t = String(text).trim();
    var key = t.toLowerCase();
    var there = blk.variants.some(function (v) { return Core.resolveInlineClean(v).trim().toLowerCase() === key; });
    if (!t || there) return false;
    pushUndoSnapshot();
    blk.variants.push(t);
    headingChanged(blk);
    return true;
  }

  function ladderTexts() {
    var id = activeDoc().id;
    if (!ideas.rungs[id]) ideas.rungs[id] = PromptCards.RUNGS.map(function () { return ''; });
    return ideas.rungs[id];
  }

  function rungNode(limit, i, texts) {
    var wrap = document.createElement('div');
    wrap.className = 'wo-ideas-rung';
    wrap.setAttribute('data-rung', String(limit));
    var label = document.createElement('label');
    label.setAttribute('for', 'ideasRung' + limit);
    label.textContent = limit + ' words';
    var ta = document.createElement('textarea');
    ta.id = 'ideasRung' + limit;
    ta.className = 'wo-setting-textarea';
    ta.rows = limit > 25 ? 3 : 2;
    ta.value = texts[i];
    var count = document.createElement('span');
    count.id = 'ideasRungCount' + limit;
    count.className = 'wo-ideas-rung-count';
    function update() {
      var r = PromptCards.rung(limit, ta.value);
      count.textContent = r.note;
      wrap.setAttribute('data-over', String(r.over));
    }
    ta.addEventListener('input', function () {
      texts[i] = ta.value;
      update();
    });
    var keep = ideaButton('Keep in Overflow', 'wo-btn-ghost wo-btn-xs', function () {
      if (ta.value.trim()) keepInOverflow(ta.value.trim(), 'Kept the ' + limit + '-word version in Overflow');
    });
    update();
    [label, ta, count, keep].forEach(function (n) { wrap.appendChild(n); });
    return wrap;
  }

  function renderLadder() {
    el('ideasLadderNote').textContent = PromptCards.ladderNote(Core.computeDocumentStats(activeDoc()).activeWords);
    var box = el('ideasRungs');
    box.innerHTML = '';
    var texts = ladderTexts();
    PromptCards.RUNGS.forEach(function (limit, i) { box.appendChild(rungNode(limit, i, texts)); });
  }

  /* --------------------------------------------------------------------------
   * The shelves (issue #42, CM10; src/shelves.js): the proof shelf, the reader's own words and the
   * swipe file, three tabs in the idea tools. Each is kept on this device as a setting, for every
   * draft (the owner's "Storage" decision); signed in on the hosted app, they also sync with the
   * author's account (CM12, ADR 0015), and are sent nowhere else. A claim's card offers the
   * proof, a feature's card the reader's words; pasted notes are read for recurring phrases and
   * not kept. The panels' ids start with the shelf's name: proofForm, proofList, proofEmpty...
   * ------------------------------------------------------------------------*/

  function proofLine(e) {
    return [Shelves.kindLabel(e.kind), e.source].filter(Boolean).join(' · ');
  }

  var SHELVES = {
    proof: {
      setting: 'proofShelf', kept: Shelves.proofShelf, add: 'Add to the shelf', first: 'proofText',
      blank: { kind: 'result', text: '', source: '' },
      read: function () { return { kind: el('proofKind').value, text: el('proofText').value, source: el('proofSource').value }; },
      fill: function (e) { el('proofKind').value = e.kind; el('proofText').value = e.text; el('proofSource').value = e.source; },
      text: function (e) { return e.text; },
      line: proofLine
    },
    words: {
      setting: 'customerWords', kept: Shelves.customerWords, add: 'Keep', first: 'wordsText', blank: '',
      read: function () { return el('wordsText').value; },
      fill: function (e) { el('wordsText').value = e; },
      text: function (e) { return e; },
      line: function () { return ''; }
    },
    swipe: {
      setting: 'swipeFile', kept: Shelves.swipeFile, add: 'Add to the file', first: 'swipeText',
      blank: { text: '', note: '' },
      read: function () { return { text: el('swipeText').value, note: el('swipeNote').value }; },
      fill: function (e) { el('swipeText').value = e.text; el('swipeNote').value = e.note; },
      text: function (e) { return e.text; },
      line: function (e) { return e.note; },
      more: function (e) {
        return ideaButton('Keep in Overflow', 'wo-btn-ghost wo-btn-xs', function () { keepInOverflow(e.text, 'Line kept in Overflow'); });
      }
    },
    // The problem log (issue #147, TS3, P1; src/problem-log.js): shown ranked, how often × how painful × fit.
    problems: {
      setting: 'problemLog', kept: ProblemLog.list, add: 'Log it', first: 'problemsText',
      blank: { text: '', who: '', heard: 1, pain: 'costly', now: '', fit: 'fits' },
      read: function () {
        var out = {};
        PROBLEM_FIELDS.forEach(function (f) { out[f] = el(problemFieldId(f)).value; });
        return out;
      },
      fill: function (e) {
        PROBLEM_FIELDS.forEach(function (f) { el(problemFieldId(f)).value = String(e[f]); });
      },
      text: function (e) { return e.text; },
      line: ProblemLog.line,
      order: function (list) { return ProblemLog.ranked(list); },
      more: function (e, index) {
        var btn = ideaButton('Heard again', 'wo-btn-ghost wo-btn-xs', function () {
          setShelf('problems', ProblemLog.heardAgain(state.settings.problemLog, index));
        });
        btn.setAttribute('aria-label', 'Heard “' + e.text + '” again');
        return btn;
      }
    }
  };

  var PROBLEM_FIELDS = ['text', 'who', 'heard', 'pain', 'now', 'fit'];

  function problemFieldId(field) {
    return 'problems' + field.charAt(0).toUpperCase() + field.slice(1);
  }

  // The entry each shelf's form is editing, by its index; -1 while it adds a new one.
  var shelfEditing = { proof: -1, words: -1, swipe: -1, problems: -1 };

  /** Keep the shelf, normalised, as a setting; then redraw its tab and the Lab's cards that offer it. Signed in, it syncs (CM12). */
  function setShelf(name, list) {
    state.settings[SHELVES[name].setting] = SHELVES[name].kept(list);
    saveSettings();
    refreshStatsAndLabIndicators();
    renderIdeas();
    syncSoon();
  }

  function shelfForm(name, index) {
    var shelf = SHELVES[name];
    shelfEditing[name] = index;
    shelf.fill(index >= 0 ? state.settings[shelf.setting][index] : shelf.blank);
    el(name + 'SaveBtn').textContent = index >= 0 ? 'Save' : shelf.add;
    el(name + 'CancelBtn').classList.toggle('wo-hidden', index < 0);
  }

  function saveShelfForm(name) {
    var shelf = SHELVES[name];
    var entry = shelf.kept([shelf.read()])[0];
    if (!entry) return;
    var list = Shelves.withEntry(state.settings[shelf.setting], shelfEditing[name], entry);
    shelfForm(name, -1);
    setShelf(name, list);
  }

  function shelfItem(name, entry, index) {
    var shelf = SHELVES[name];
    var li = document.createElement('li');
    li.className = 'wo-shelf-item';
    li.appendChild(handText('p', 'wo-shelf-text', shelf.text(entry)));
    if (shelf.line(entry)) li.appendChild(handText('p', 'wo-shelf-line', shelf.line(entry)));
    var acts = document.createElement('div');
    acts.className = 'wo-shelf-actions';
    var edit = ideaButton('Edit', 'wo-btn-ghost wo-btn-xs', function () {
      shelfForm(name, index);
      el(shelf.first).focus();
    });
    edit.setAttribute('aria-label', 'Edit “' + shelf.text(entry) + '”');
    var del = ideaButton('Delete', 'wo-btn-ghost wo-btn-xs', function () {
      shelfForm(name, -1);
      setShelf(name, Shelves.withoutEntry(state.settings[shelf.setting], index));
    });
    del.setAttribute('aria-label', 'Delete “' + shelf.text(entry) + '”');
    [edit, del].concat(shelf.more ? [shelf.more(entry, index)] : []).forEach(function (b) { acts.appendChild(b); });
    li.appendChild(acts);
    return li;
  }

  /** A shelf's entries in its order (the problem log ranked), each with its place in the stored list. */
  function shelfRows(name, list) {
    if (SHELVES[name].order) return SHELVES[name].order(list);
    return list.map(function (entry, index) { return { entry: entry, index: index }; });
  }

  function renderShelfList(name) {
    var list = state.settings[SHELVES[name].setting];
    var holder = el(name + 'List');
    holder.innerHTML = '';
    shelfRows(name, list).forEach(function (r) { holder.appendChild(shelfItem(name, r.entry, r.index)); });
    el(name + 'Empty').classList.toggle('wo-hidden', list.length > 0);
  }

  function renderShelf() {
    renderShelfList(ideas.tab);
  }

  function briefProblem() {
    return (Brief.forChecks(ensureDocMeta(activeDoc())) || {}).problem || '';
  }

  function renderWords() {
    var problem = briefProblem();
    el('wordsProblem').textContent = problem
      ? 'Their problem, in the brief: “' + problem + '”. A feature’s card offers it first.'
      : 'Put the reader’s problem in the brief, in their words, and a feature’s card offers it first.';
    renderRecurring();
    renderShelfList('words');
  }

  /** The phrases recurring in the pasted notes, less those kept, each with how often and Keep. */
  function renderRecurring() {
    var holder = el('wordsRecurring');
    holder.innerHTML = '';
    var kept = state.settings.customerWords.map(function (w) { return w.toLowerCase(); });
    Shelves.recurring(el('wordsNotes').value).filter(function (p) { return kept.indexOf(p.phrase) === -1; }).forEach(function (p) {
      var li = document.createElement('li');
      li.className = 'wo-shelf-item wo-shelf-found';
      li.appendChild(handText('span', 'wo-shelf-phrase', p.phrase + ' ×' + p.count));
      li.appendChild(ideaButton('Keep “' + p.phrase + '”', 'wo-btn-outline wo-btn-xs', function () {
        setShelf('words', Shelves.withEntry(state.settings.customerWords, -1, p.phrase));
      }));
      holder.appendChild(li);
    });
  }

  /* --------------------------------------------------------------------------
   * The problem log and the positioning card (issue #147, TS3; src/problem-log.js,
   * src/positioning.js; ADR 0021): two more tabs in the idea tools, for every draft, kept on this
   * device as settings and, signed in on the hosted app, synced with the author's account with the
   * shelves. The log is fed from customer words and from phrases recurring in pasted notes, only
   * when the author logs one (the notes aren't kept); a new brief can start from the card; a draft
   * with the checks on gets the positioning lens.
   * ------------------------------------------------------------------------*/

  var MAX_PROBLEM_OFFERS = 12;

  function renderProblems() {
    renderProblemOffers();
    renderShelfList('problems');
  }

  /** Customer words, and phrases recurring in the pasted notes, not yet in the log: each with "Log it". */
  function renderProblemOffers() {
    var holder = el('problemsOffered');
    holder.innerHTML = '';
    var recurring = Shelves.recurring(el('problemsNotes').value).map(function (p) { return p.phrase; });
    var phrases = ProblemLog.notLogged(state.settings.problemLog, recurring.concat(state.settings.customerWords));
    phrases.slice(0, MAX_PROBLEM_OFFERS).forEach(function (phrase) {
      var li = document.createElement('li');
      li.className = 'wo-shelf-item wo-shelf-found';
      li.appendChild(handText('span', 'wo-shelf-phrase', phrase));
      li.appendChild(ideaButton('Log “' + phrase + '”', 'wo-btn-outline wo-btn-xs', function () { logProblem(phrase); }));
      holder.appendChild(li);
    });
    el('problemsOfferedNone').classList.toggle('wo-hidden', phrases.length > 0);
  }

  /** Log a phrase as a problem, then open it in the form to say who has it, how often and how painful. */
  function logProblem(phrase) {
    setShelf('problems', Shelves.withEntry(state.settings.problemLog, -1, ProblemLog.entry({ text: phrase })));
    shelfForm('problems', 0);
    el('problemsWho').focus();
  }

  // The card's form keeps what is typed until it is kept, even if a sync redraws the tab meanwhile.
  var positioningEdited = false;

  var POSITIONING_FIELDS = {
    who: 'positioningWho', problem: 'positioningProblem', different: 'positioningDifferent',
    // Read through the laws (issue #166, ML2, option L4).
    word: 'positioningWord', firstIn: 'positioningFirstIn', rung: 'positioningRung', givenUp: 'positioningGivenUp'
  };
  var POSITIONING_PROOFS = ['positioningProof1', 'positioningProof2', 'positioningProof3'];

  function renderPositioning() {
    var empty = Positioning.isEmpty(state.settings.positioning);
    el('positioningEmpty').classList.toggle('wo-hidden', !empty);
    renderLawAsks();
    renderWordSuggest();
    renderLadders();
    if (positioningEdited) return;
    var card = Positioning.card(state.settings.positioning);
    Object.keys(POSITIONING_FIELDS).forEach(function (f) { el(POSITIONING_FIELDS[f]).value = card[f]; });
    POSITIONING_PROOFS.forEach(function (id, i) { el(id).value = card.proofs[i] || ''; });
    el('positioningUse').value = card.use.join(', ');
    el('positioningAvoid').value = card.avoid.join(', ');
    el('positioningRivalWords').value = card.rivalWords.join(', ');
  }

  function readPositioningForm() {
    var card = {
      proofs: POSITIONING_PROOFS.map(function (id) { return el(id).value; }),
      use: Positioning.words(el('positioningUse').value),
      avoid: Positioning.words(el('positioningAvoid').value),
      rivalWords: Positioning.words(el('positioningRivalWords').value),
      ladders: Positioning.card(state.settings.positioning).ladders
    };
    Object.keys(POSITIONING_FIELDS).forEach(function (f) { card[f] = el(POSITIONING_FIELDS[f]).value; });
    return Positioning.fromCard(card);
  }

  /* The card and the reader's ladder read through the laws (issue #166, ML2, options L4 and L7;
   * src/positioning-laws.js, src/ladder.js): the card's questions and the ladders in the margin
   * notes' hand and pen, each tagged with its law, credited to Ries & Trout. Questions only. */

  function inPen(node) {
    MarginNotes.PENS.forEach(function (p) { node.classList.remove('wo-pen-' + p.id); });
    node.classList.add('wo-pen-' + state.settings.reviewPen);
  }

  function lawAsk(a) {
    var li = document.createElement('li');
    li.appendChild(handText('span', 'wo-law-question', a.question));
    li.appendChild(handText('span', 'wo-law-source', a.credit));
    return li;
  }

  /** The card's own questions, once it holds something. */
  function renderLawAsks() {
    var holder = el('positioningAsks');
    holder.innerHTML = '';
    inPen(holder);
    if (Positioning.isEmpty(state.settings.positioning)) return;
    PositioningLaws.asks(Positioning.card(state.settings.positioning)).forEach(function (a) { holder.appendChild(lawAsk(a)); });
  }

  /** Words for the card from the problem log, what clients say most: one goes into the field, kept with the card. */
  function renderWordSuggest() {
    var holder = el('positioningWordSuggest');
    var words = PositioningLaws.suggest(state.settings.problemLog, Positioning.card(state.settings.positioning));
    holder.innerHTML = '';
    holder.classList.toggle('wo-hidden', !words.length);
    if (!words.length) return;
    holder.appendChild(handText('span', 'wo-ideas-small', 'From your problem log:'));
    words.forEach(function (w) {
      holder.appendChild(ideaButton('Use “' + w + '”', 'wo-btn-outline wo-btn-xs', function () {
        el('positioningWord').value = w;
        positioningEdited = true;
        el('positioningWord').focus();
      }));
    });
  }

  function ladders() {
    return Positioning.card(state.settings.positioning).ladders;
  }

  /** Keep the ladders on the card (synced with it); then redraw them, focusing `focus` (a selector) if given. */
  function keepLadders(next, focus) {
    state.settings.positioning = Positioning.withLadders(state.settings.positioning, next);
    saveSettings();
    syncSoon();
    renderPositioning();
    var node = focus && el('ladderList').querySelector(focus);
    if (node) node.focus();
  }

  function changeLadder(i, ladder, focus) {
    var next = ladders();
    next[i] = ladder;
    keepLadders(next, focus);
  }

  function moveRung(i, from, to) {
    changeLadder(i, Ladder.move(ladders()[i], from, to), '[data-ladder="' + i + '"] [data-rung="' + Math.max(0, Math.min(to, ladders()[i].rivals.length)) + '"] .wo-ladder-name');
  }

  function svgNode(name, attrs) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', name);
    Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }

  function ladderSvg(count, seed) {
    var d = Ladder.drawing(count, seed);
    var svg = svgNode('svg', { viewBox: '0 0 ' + d.width + ' ' + d.height, preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' });
    d.rails.concat(d.rungs).forEach(function (path) { svg.appendChild(svgNode('path', { d: path })); });
    return svg;
  }

  function rungButton(label, aria, onClick) {
    var btn = ideaButton(label, 'wo-btn-ghost wo-btn-xs', onClick);
    btn.setAttribute('aria-label', aria);
    return btn;
  }

  function ladderRungNode(i, r, j, count) {
    var li = document.createElement('li');
    li.className = 'wo-ladder-rung' + (r.you ? ' is-you' : '');
    li.setAttribute('data-rung', String(j));
    var name = rungButton(r.name, r.name + ', rung ' + (j + 1) + ' of ' + count + '. Drag, or use the arrow keys, to move it', function () {});
    name.className = 'wo-ladder-name';
    name.addEventListener('keydown', function (ev) {
      var by = { ArrowUp: -1, ArrowDown: 1 }[ev.key];
      if (!by) return;
      ev.preventDefault();
      moveRung(i, j, j + by);
    });
    li.appendChild(name);
    li.appendChild(rungButton('↑', 'Move ' + r.name + ' up', function () { moveRung(i, j, j - 1); }));
    li.appendChild(rungButton('↓', 'Move ' + r.name + ' down', function () { moveRung(i, j, j + 1); }));
    if (!r.you) li.appendChild(rungButton('×', 'Take ' + r.name + ' off the ladder', function () { changeLadder(i, Ladder.removeRung(ladders()[i], j)); }));
    return li;
  }

  function rivalForm(i, l) {
    var form = document.createElement('form');
    form.className = 'wo-ladder-add';
    var input = document.createElement('input');
    input.className = 'wo-setting-textarea';
    input.type = 'text';
    input.maxLength = 60;
    input.setAttribute('aria-label', 'A rival in ' + l.field);
    form.appendChild(input);
    form.appendChild(ideaButton('Add a rival', 'wo-btn-outline wo-btn-xs', function () {}));
    form.lastChild.type = 'submit';
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      changeLadder(i, Ladder.addRival(ladders()[i], input.value), '[data-ladder="' + i + '"] .wo-ladder-add input');
    });
    return form;
  }

  /** Offer an empty ladder for a narrower field, where you would be on the top rung (Category). */
  function offerNarrower(l) {
    var field = el('ladderField');
    field.value = '';
    field.placeholder = 'A narrower field than “' + l.field + '”';
    field.focus();
  }

  function ladderAsksNode(l) {
    var ul = document.createElement('ul');
    ul.className = 'wo-ladder-asks';
    ul.setAttribute('aria-label', 'Questions for this ladder, after Ries & Trout');
    PositioningLaws.ladderAsks(l).forEach(function (a) {
      var li = lawAsk(a);
      if (a.narrower) li.appendChild(ideaButton('Sketch an empty ladder for a narrower field', 'wo-btn-outline wo-btn-xs', function () { offerNarrower(l); }));
      ul.appendChild(li);
    });
    return ul;
  }

  function ladderNode(l, i) {
    var box = document.createElement('div');
    box.className = 'wo-ladder';
    box.setAttribute('data-ladder', String(i));
    var head = document.createElement('div');
    head.className = 'wo-ladder-head';
    head.appendChild(handText('p', 'wo-ladder-field', l.field));
    head.appendChild(rungButton('Remove', 'Remove the ladder for ' + l.field, function () {
      keepLadders(ladders().filter(function (x, k) { return k !== i; }));
    }));
    box.appendChild(head);
    var rungs = Ladder.rungs(l);
    var drawing = document.createElement('div');
    drawing.className = 'wo-ladder-drawing';
    drawing.appendChild(ladderSvg(rungs.length, i + l.field.length));
    var ol = document.createElement('ol');
    ol.className = 'wo-ladder-rungs';
    ol.setAttribute('aria-label', l.field + ', the top rung first');
    rungs.forEach(function (r, j) { ol.appendChild(ladderRungNode(i, r, j, rungs.length)); });
    drawing.appendChild(ol);
    box.appendChild(drawing);
    if (!Ladder.full(l)) box.appendChild(rivalForm(i, l));
    box.appendChild(ladderAsksNode(l));
    return box;
  }

  function renderLadders() {
    var holder = el('ladderList');
    holder.innerHTML = '';
    inPen(el('positioningLadders'));
    ladders().forEach(function (l, i) { holder.appendChild(ladderNode(l, i)); });
    el('ladderForm').classList.toggle('wo-hidden', ladders().length >= Positioning.MAX_LADDERS);
  }

  function addLadder() {
    var ladder = Ladder.create(el('ladderField').value);
    if (!ladder) return;
    var known = ladders().some(function (l) { return l.field.toLowerCase() === ladder.field.toLowerCase(); });
    if (known) {
      showToast('There’s a ladder for that field already');
      return;
    }
    el('ladderField').value = '';
    el('ladderField').placeholder = 'Passivhaus consultants in Wales';
    keepLadders(ladders().concat([ladder]));
    showToast('Ladder drawn: you on the top rung');
  }

  // Dragging a name to another rung of its ladder (pointer, touch or pen); the arrows do the same.
  var ladderDrag = null;

  function rungFrom(node) {
    var li = node && node.closest ? node.closest('.wo-ladder-rung') : null;
    var box = li && li.closest('.wo-ladder');
    return li ? { ladder: Number(box.getAttribute('data-ladder')), rung: Number(li.getAttribute('data-rung')), li: li } : null;
  }

  function wireLadders() {
    Object.keys(PositioningLaws.FIELDS).forEach(function (f) {
      var law = PositioningLaws.FIELDS[f];
      document.querySelector('[data-law-field="' + f + '"]').textContent = PositioningLaws.LAWS[law.law].title + ' · ' + law.question;
    });
    el('ladderForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      addLadder();
    });
    el('ladderList').addEventListener('pointerdown', function (ev) {
      if (!ev.target.classList.contains('wo-ladder-name')) return;
      ladderDrag = rungFrom(ev.target);
      ladderDrag.li.classList.add('is-dragging');
    });
    document.addEventListener('pointerup', function (ev) {
      if (!ladderDrag) return;
      var from = ladderDrag;
      ladderDrag = null;
      from.li.classList.remove('is-dragging');
      var over = (document.elementFromPoint && document.elementFromPoint(ev.clientX, ev.clientY)) || ev.target;
      var to = rungFrom(over);
      if (to && to.ladder === from.ladder && to.rung !== from.rung) moveRung(from.ladder, from.rung, to.rung);
    });
  }

  /** Keep the card as a setting, for every draft; redraw the Lab, whose positioning lens reads it. Signed in, it syncs. */
  function savePositioning() {
    state.settings.positioning = readPositioningForm();
    positioningEdited = false;
    saveSettings();
    refreshStatsAndLabIndicators();
    renderIdeas();
    syncSoon();
    showToast('Positioning card kept');
  }

  function wireProblemsAndPositioning() {
    [['problemsPain', ProblemLog.PAINS], ['problemsFit', ProblemLog.FITS]].forEach(function (pair) {
      pair[1].forEach(function (c) {
        var opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = c.label;
        el(pair[0]).appendChild(opt);
      });
    });
    shelfForm('problems', -1);
    el('problemsNotes').addEventListener('input', renderProblemOffers);
    el('positioningForm').addEventListener('input', function () { positioningEdited = true; });
    el('positioningForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      savePositioning();
    });
    wireLadders();
  }

  function wireShelves() {
    Shelves.PROOF_KINDS.forEach(function (k) {
      var opt = document.createElement('option');
      opt.value = k.id;
      opt.textContent = k.label;
      el('proofKind').appendChild(opt);
    });
    wireProblemsAndPositioning();
    Object.keys(SHELVES).forEach(function (name) {
      el(name + 'Form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        saveShelfForm(name);
      });
      el(name + 'CancelBtn').addEventListener('click', function () { shelfForm(name, -1); });
    });
    el('wordsNotes').addEventListener('input', renderRecurring);
  }

  /** The offer on a Lab card: a title, the entries offered, and the button that opens the shelf. */
  function shelfOffer(title, entries, tab, label) {
    var box = document.createElement('div');
    box.className = 'wo-shelf-offer';
    box.appendChild(handText('p', 'wo-shelf-offer-title', title));
    entries.forEach(function (node) { box.appendChild(node); });
    box.appendChild(cardButton(label, function () { openIdeas(null, tab); }));
    return box;
  }

  function offeredEntry(text, line) {
    var item = document.createElement('div');
    item.className = 'wo-shelf-offered';
    item.appendChild(handText('p', 'wo-shelf-text', text));
    if (line) item.appendChild(handText('p', 'wo-shelf-line', line));
    return item;
  }

  /** The finding's paragraph as plain text, to match the shelves' entries against. */
  function findingParagraph(f) {
    var para = plainParagraphs(activeDoc()).filter(function (p) { return p.id === f.blockId; })[0];
    return para ? para.text : '';
  }

  /** A claim that names no customer, result or certification asks who else says so (CM13, Cialdini). */
  var SOCIAL_PROOF = 'Who else says so? Name a client, a measured result or a certificate: readers believe ' +
    'people like them more than they believe you (Cialdini, social proof).';

  /** On a claim's card: the proof that shares its paragraph's words, each to add after that paragraph. */
  function proofOffer(f) {
    var offered = Shelves.proofFor(state.settings.proofShelf, findingParagraph(f));
    var nodes = offered.map(function (e) {
      var item = offeredEntry(e.text, proofLine(e));
      var add = cardButton('Add after ¶' + f.paragraph, function () { addProofAfter(f.blockId, e.text); });
      add.setAttribute('aria-label', 'Add “' + e.text + '” after the claim');
      item.appendChild(add);
      return item;
    });
    var title = offered.length ? 'From your proof shelf:' : 'Your proof shelf is empty: what can you show for this?';
    if (!Claims.namesProof(findingParagraph(f))) nodes.unshift(handText('p', 'wo-shelf-line wo-social-proof', SOCIAL_PROOF));
    return shelfOffer(title, nodes, 'proof', 'Proof shelf…');
  }

  /** On a feature's card: the reader's own words, the brief's problem first. */
  function wordsOffer(f) {
    var offered = Shelves.wordsFor(state.settings.customerWords, findingParagraph(f), briefProblem());
    var nodes = offered.map(function (w) { return offeredEntry(w, ''); });
    var title = offered.length ? 'In the reader’s words, what does it do for them?' : 'What would the reader say? Keep their words.';
    return shelfOffer(title, nodes, 'words', 'Customer words…');
  }

  var SHELF_OFFERS = { claims: proofOffer, benefits: wordsOffer };

  /** The proof as a paragraph of its own after the claim's, as one undo step. */
  function addProofAfter(blockId, text) {
    var doc = activeDoc();
    var at = findBlockIndex(doc, blockId);
    var made = Core.createBlock('p', [text]);
    pushUndoSnapshot();
    doc.blocks.splice(at === -1 ? doc.blocks.length : at + 1, 0, made);
    recordHistorySnapshot('Added proof from the shelf');
    renderPageBlocks();
    saveToStorage();
    refreshStatsAndLabIndicators();
    showToast('Proof added after the claim');
  }

  function wireIdeas() {
    PromptCards.DECKS.forEach(function (d) {
      var btn = ideaButton(d.label, 'wo-btn-outline wo-btn-xs wo-ideas-deck', function () {
        ideas.deck = d.id;
        ideas.index = 0;
        renderIdeaCard();
      });
      btn.setAttribute('data-deck', d.id);
      el('ideasDecks').appendChild(btn);
    });
    PromptCards.FRAMEWORKS.forEach(function (f) { el('ideasFrameworks').appendChild(frameworkNode(f)); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-ideas-tab]'), function (btn) {
      btn.addEventListener('click', function () {
        ideas.tab = btn.getAttribute('data-ideas-tab');
        renderIdeas();
      });
    });
    el('labIdeasBtn').addEventListener('click', function () { openIdeas(el('labIdeasBtn')); });
    el('closeIdeasBtn').addEventListener('click', function () { closeAccessibleModal('ideasModal'); });
    el('ideasPrevBtn').addEventListener('click', function () { stepIdeaCard(-1); });
    el('ideasNextBtn').addEventListener('click', function () { stepIdeaCard(1); });
    el('ideasCardOverflowBtn').addEventListener('click', function () {
      keepInOverflow(PromptCards.answerText(PromptCards.card(ideas.deck, ideas.index)), 'Card kept in Overflow: answer it there');
    });
    el('ideasRandomLawBtn').addEventListener('click', function () {
      ideas.deck = 'laws';
      ideas.index = PromptCards.randomIndex('laws', Math.random);
      renderIdeaCard();
    });
    el('ideasTakeForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (addTake(el('ideasTakeInput').value)) el('ideasTakeInput').value = '';
    });
    wireAiOptions();
    wireShelves();
  }

  function renderLabDrawer() {
    renderPhraseSources();
    renderLabClearWriting();
    renderPlan();
    renderChannels();
    if (!state.labReport) state.labReport = Core.analyzeLab(activeDoc());
    var scoresEl = el('labScores');
    var listEl = el('labFindingsList');
    scoresEl.innerHTML = '';
    listEl.innerHTML = '';

    var sentences = Core.computeDocumentStats(activeDoc()).sentences;
    LabView.scores(state.labReport.counts, sentences).forEach(function (sc) {
      var item = document.createElement('div');
      item.className = 'wo-lab-score';
      item.setAttribute('role', 'listitem');
      var value = document.createElement('span');
      value.className = 'wo-lab-score-value';
      value.textContent = sc.value;
      var label = document.createElement('span');
      label.className = 'wo-lab-score-label';
      label.textContent = sc.label;
      item.appendChild(value);
      item.appendChild(label);
      scoresEl.appendChild(item);
    });

    var findings = labWorthALook();
    if (findings.length === 0) {
      var cleanState = document.createElement('div');
      cleanState.className = 'wo-empty-state';
      cleanState.textContent = 'Nothing worth a look: no long sentences, filler or passive voice.';
      listEl.appendChild(cleanState);
    }
    findings.forEach(function (f) {
      listEl.appendChild(labFindingCard(f));
    });
    renderLensLegend(findings);

    renderTrimProposals();
    renderStyleGuidesSection();
    renderEchoRadarList();
    renderRhythmSummary();
    renderThingsToVerify();
    renderReadersReport();
  }

  function renderTrimProposals() {
    var container = el('labTrimResults');
    if (el('startWalkthroughBtn')) {
      el('startWalkthroughBtn').classList.toggle('wo-hidden', !state.trimProposals || state.trimProposals.length === 0);
    }
    container.innerHTML = '';
    if (!state.trimProposals || state.trimProposals.length === 0) return;

    var headerRow = document.createElement('div');
    headerRow.className = 'wo-card-actions';
    var acceptAllBtn = document.createElement('button');
    acceptAllBtn.type = 'button';
    acceptAllBtn.className = 'wo-btn wo-btn-accent wo-btn-xs';
    acceptAllBtn.textContent = 'Accept All as Ghosted (' + state.trimProposals.length + ')';
    acceptAllBtn.addEventListener('click', function () {
      pushUndoSnapshot();
      var list = state.trimProposals.slice();
      list.forEach(function (p) {
        acceptTrimProposal(p.id, true);
      });
      state.trimProposals = [];
      recordHistorySnapshot('Applied trim cuts');
      renderPageBlocks();
      saveToStorage();
      showToast('Applied trim cuts as ghosted spans');
    });
    var clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'wo-btn wo-btn-ghost wo-btn-xs';
    clearBtn.textContent = 'Clear';
    clearBtn.addEventListener('click', function () {
      state.trimProposals = [];
      renderTrimProposals();
    });
    headerRow.appendChild(acceptAllBtn);
    headerRow.appendChild(clearBtn);
    container.appendChild(headerRow);

    state.trimProposals.forEach(function (p) {
      var card = document.createElement('div');
      card.className = 'wo-trim-card';
      card.setAttribute('data-trim-id', p.id);

      var diff = document.createElement('div');
      var strike = document.createElement('span');
      strike.className = 'wo-trim-strike';
      strike.textContent = p.phrase;
      diff.appendChild(strike);

      if (p.replacement) {
        var arrow = document.createTextNode(' → ');
        var rep = document.createElement('span');
        rep.className = 'wo-trim-replace';
        rep.textContent = p.replacement;
        diff.appendChild(arrow);
        diff.appendChild(rep);
      }

      var meta = document.createElement('div');
      meta.className = 'wo-trim-meta';
      meta.textContent = p.reason + ' · saves ~' + p.wordsSaved + 'w';

      var acts = document.createElement('div');
      acts.className = 'wo-card-actions';
      var acc = document.createElement('button');
      acc.type = 'button';
      acc.className = 'wo-btn wo-btn-outline wo-btn-xs';
      acc.textContent = 'Accept as Ghost';
      acc.addEventListener('click', function () {
        acceptTrimProposal(p.id, false);
      });

      var dis = document.createElement('button');
      dis.type = 'button';
      dis.className = 'wo-btn wo-btn-ghost wo-btn-xs';
      dis.textContent = 'Dismiss';
      dis.addEventListener('click', function () {
        state.trimProposals = state.trimProposals.filter(function (x) {
          return x.id !== p.id;
        });
        renderTrimProposals();
      });

      acts.appendChild(acc);
      acts.appendChild(dis);
      card.appendChild(diff);
      card.appendChild(meta);
      card.appendChild(acts);
      container.appendChild(card);
    });
  }

  async function runLabTrim(pct, openWalkthrough) {
    var doc = activeDoc();
    if (!doc) return [];
    if (pct === 0) {
      stopTrimWalkthrough();
      state.trimProposals = [];
      renderTrimProposals();
      showToast('Original draft unchanged');
      return [];
    }
    try {
      var res = FeedbackOnly.trims(await Core.requestAiTrims({
        provider: state.settings.provider,
        apiKey: aiKeyParam(),
        model: state.settings.model,
        baseUrl: state.settings.baseUrl,
        azure: aiAzure(),
        blocks: doc.blocks,
        targetPercent: pct
      }, aiTransport()), state.settings);
      state.trimProposals = res.proposals || [];
      renderTrimProposals();
      if (state.trimProposals.length === 0) {
        showToast('No trim candidates found for ' + pct + '% target');
      } else {
        showToast(['Prepared ' + state.trimProposals.length + ' trim cuts (' + res.source + ')', FeedbackOnly.droppedNote(res.dropped)].filter(Boolean).join('. '));
        if (openWalkthrough && startTrimWalkthrough(state.trimProposals, 'Trim ~' + pct + '%')) markGuideTrim(pct);
      }
      return state.trimProposals;
    } catch (err) {
      state.trimProposals = Core.proposeOfflineTrims(doc, pct);
      renderTrimProposals();
      showToast('Using offline trim rules (' + (err.message || 'error') + ')');
      if (openWalkthrough && state.trimProposals.length > 0 && startTrimWalkthrough(state.trimProposals, 'Trim ~' + pct + '%')) {
        markGuideTrim(pct);
      }
      return state.trimProposals;
    }
  }

  function acceptTrimProposal(trimId, batch) {
    var prop = null;
    for (var i = 0; i < state.trimProposals.length; i += 1) {
      if (state.trimProposals[i].id === trimId) {
        prop = state.trimProposals[i];
        break;
      }
    }
    if (!prop) return false;
    var doc = activeDoc();
    var blk = findBlock(doc, prop.blockId);
    if (!blk) return false;
    if (!batch) pushUndoSnapshot();

    var res = Core.applyTrimToVariant(blk.variants[blk.activeVariant], prop);
    if (res.applied) {
      blk.variants[blk.activeVariant] = res.text;
      markSessionActivity(blk.id, 'ghosted');
    }
    if (!batch) {
      state.trimProposals = state.trimProposals.filter(function (x) {
        return x.id !== trimId;
      });
      renderSingleBlock(blk.id);
      renderTrimProposals();
      saveToStorage();
      if (Audio) Audio.playSweep();
    }
    return res.applied;
  }

  /* --------------------------------------------------------------------------
   * Floating Lab Guide (6 Inline Lenses) & Cut-by-Cut Trim Walkthrough
   * ------------------------------------------------------------------------*/

  function updateLabGuideLensBadges() {
    var doc = activeDoc();
    if (!doc || !Core.analyzeLabGuideLenses) return;
    var allIds = (Core.LAB_GUIDE_LENSES || []).map(function (l) {
      return l.id;
    });
    var allCounts = Core.analyzeLabGuideLenses(doc, allIds);
    allIds.forEach(function (id) {
      var badge = el('lensBadge-' + id);
      if (badge) badge.textContent = String((allCounts.countsByLens && allCounts.countsByLens[id]) || 0);
    });
    var checkboxes = document.querySelectorAll('.js-lab-lens');
    for (var i = 0; i < checkboxes.length; i += 1) {
      checkboxes[i].checked = state.activeLabLenses.indexOf(checkboxes[i].value) !== -1;
    }
  }

  function openLabGuideOverlay(force) {
    var overlay = el('labGuideOverlay');
    if (!overlay) return false;
    var willOpen = typeof force === 'boolean' ? force : overlay.classList.contains('wo-hidden');
    if (willOpen) {
      viewModeForLab();
      updateLabGuideLensBadges();
      updateBudgetAndSessionUi(activeDoc(), Core.computeDocumentStats(activeDoc()));
    }
    overlay.classList.toggle('wo-hidden', !willOpen);
    el('minLabBtn').setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    return willOpen;
  }

  /** In Midnight blue, LAB opens the Lab as a menu above it, as the reference does (slice 15e). */
  function labOpensAsMenu() {
    return document.documentElement.getAttribute('data-theme') === 'jason-midnight';
  }

  /** Mark the trim whose cuts are on the page as the take showing; 0 is the original. */
  function markGuideTrim(pct) {
    Array.prototype.forEach.call(document.querySelectorAll('.js-guide-trim'), function (btn) {
      btn.setAttribute('aria-pressed', Number(btn.getAttribute('data-pct')) === pct ? 'true' : 'false');
    });
  }

  function toggleLabLens(lensId, checked) {
    var idx = state.activeLabLenses.indexOf(lensId);
    var enable = typeof checked === 'boolean' ? checked : idx === -1;
    if (enable && idx === -1) state.activeLabLenses.push(lensId);
    else if (!enable && idx !== -1) state.activeLabLenses.splice(idx, 1);

    if (Core.analyzeLabGuideLenses) {
      state.labLensReport = state.activeLabLenses.length
        ? Core.analyzeLabGuideLenses(activeDoc(), state.activeLabLenses)
        : null;
    }
    updateLabGuideLensBadges();
    renderPageBlocks();
    return state.activeLabLenses;
  }

  function updateWalkthroughBar() {
    var bar = el('trimWalkthroughBar');
    if (!bar) return;
    if (!state.walkthroughActive || !state.trimProposals || state.trimProposals.length === 0) {
      bar.classList.add('wo-hidden');
      state.walkthroughActive = false;
      return;
    }
    state.walkthroughIndex = Math.max(0, Math.min(state.walkthroughIndex, state.trimProposals.length - 1));
    var cur = state.trimProposals[state.walkthroughIndex];
    bar.classList.remove('wo-hidden');
    if (el('trimWalkSummary')) {
      el('trimWalkSummary').textContent =
        (state.walkthroughLabel || 'Trim preview') +
        ' · ' +
        (state.walkthroughIndex + 1) +
        ' of ' +
        state.trimProposals.length +
        ' cuts';
    }
    if (el('trimWalkPhrase')) {
      el('trimWalkPhrase').textContent =
        '"' + cur.phrase + '"' + (cur.replacement ? ' → "' + cur.replacement + '"' : '') + ' (' + cur.reason + ')';
    }
    focusAndPulseBlock(cur.blockId);
  }

  function startTrimWalkthrough(proposals, label) {
    state.trimProposals = Array.isArray(proposals) ? proposals.slice() : [];
    if (state.trimProposals.length === 0) {
      stopTrimWalkthrough();
      showToast('No trim candidates to walk through');
      return false;
    }
    state.walkthroughActive = true;
    state.walkthroughIndex = 0;
    state.walkthroughLabel = label || 'Trim preview';
    if (el('labGuideOverlay')) el('labGuideOverlay').classList.add('wo-hidden');
    updateWalkthroughBar();
    renderPageBlocks();
    return true;
  }

  function walkthroughStep(delta) {
    if (!state.walkthroughActive || !state.trimProposals.length) return;
    state.walkthroughIndex =
      (state.walkthroughIndex + delta + state.trimProposals.length) % state.trimProposals.length;
    updateWalkthroughBar();
    renderPageBlocks();
  }

  function keepCurrentWalkthroughCut() {
    if (!state.walkthroughActive || !state.trimProposals.length) return false;
    state.trimProposals.splice(state.walkthroughIndex, 1);
    renderTrimProposals();
    if (state.trimProposals.length === 0) {
      stopTrimWalkthrough();
    } else {
      updateWalkthroughBar();
      renderPageBlocks();
    }
    return true;
  }

  function ghostCurrentWalkthroughCut() {
    if (!state.walkthroughActive || !state.trimProposals.length) return false;
    var cur = state.trimProposals[state.walkthroughIndex];
    acceptTrimProposal(cur.id, false);
    if (state.trimProposals.length === 0) {
      stopTrimWalkthrough();
      recordHistorySnapshot('Completed trim walkthrough');
    } else {
      updateWalkthroughBar();
      renderPageBlocks();
    }
    return true;
  }

  function makeAllWalkthroughCuts() {
    if (!state.trimProposals || !state.trimProposals.length) return false;
    pushUndoSnapshot();
    var list = state.trimProposals.slice();
    list.forEach(function (p) {
      acceptTrimProposal(p.id, true);
    });
    state.trimProposals = [];
    recordHistorySnapshot('Made all walkthrough cuts');
    stopTrimWalkthrough();
    renderTrimProposals();
    renderPageBlocks();
    saveToStorage();
    if (Audio) Audio.playSweep();
    showToast('Ghosted ' + list.length + ' cuts safely in draft');
    return true;
  }

  function stopTrimWalkthrough() {
    state.walkthroughActive = false;
    markGuideTrim(0);
    if (el('trimWalkthroughBar')) el('trimWalkthroughBar').classList.add('wo-hidden');
    renderPageBlocks();
  }

  /* --------------------------------------------------------------------------
   * Target Budget, Minimal Chrome, Plain Mode, Spine View, Today's Ink,
   * Spoken-Ear Pass & Time-Lapse Scrubber
   * ------------------------------------------------------------------------*/

  function setTargetWordBudget(words) {
    var doc = activeDoc();
    if (!doc) return 0;
    var meta = ensureDocMeta(doc);
    meta.targetWords = Math.max(0, parseInt(words, 10) || 0);
    refreshStatsAndLabIndicators();
    scheduleSave();
    return meta.targetWords;
  }

  function runBudgetTrim() {
    var doc = activeDoc();
    if (!doc || !Core.proposeBudgetTrims) return [];
    var meta = ensureDocMeta(doc);
    if (!meta.targetWords || meta.targetWords <= 0) {
      showToast('Set a positive Target budget word count first');
      return [];
    }
    var cuts = Core.proposeBudgetTrims(doc, meta.targetWords);
    if (!cuts.length) {
      showToast('Draft is already within ' + meta.targetWords + '-word budget');
      return [];
    }
    startTrimWalkthrough(cuts, 'Cut to ' + meta.targetWords + 'w budget');
    return cuts;
  }

  var reparentedMenus = {};
  // The toolbar button that opens each menu or popover, whose aria-expanded follows it.
  var MENU_CONTROLLERS = { fileMenu: 'fileMenuBtn', toolsMenu: 'toolsMenuBtn', statsPopover: 'statsPillBtn', labGuideOverlay: 'minLabBtn' };
  // The toolbar menus that may float outside the toolbar (minimal chrome, narrow widths).
  var TOPBAR_MENUS = { fileMenu: true, toolsMenu: true };

  function openMenuInActiveChrome(menuId, anchorEl) {
    var menu = el(menuId);
    if (!menu) return;
    var vw = window.innerWidth || 1024;
    if (state.settings.chrome === 'minimal' || vw <= 960) {
      if (!reparentedMenus[menuId]) {
        reparentedMenus[menuId] = { parent: menu.parentNode, nextSibling: menu.nextSibling };
      }
      el('appRoot').appendChild(menu);
      var rect = anchorEl && typeof anchorEl.getBoundingClientRect === 'function'
        ? anchorEl.getBoundingClientRect()
        : { left: 16, top: 0, bottom: 52, right: 200 };
      menu.style.position = 'fixed';
      var menuW = Math.min(295, vw - 24);
      var leftPos = menu.classList.contains('wo-menu-right') || menu.classList.contains('wo-stats-popover')
        ? Math.max(12, Math.min((rect.right || 260) - menuW, vw - menuW - 12))
        : Math.max(12, Math.min(rect.left || 16, vw - menuW - 12));
      menu.style.left = Math.round(leftPos) + 'px';
      menu.style.right = 'auto';
      if (state.settings.chrome === 'minimal') {
        menu.style.bottom = '46px';
        menu.style.top = 'auto';
      } else {
        menu.style.top = Math.round((rect.bottom || 52) + 6) + 'px';
        menu.style.bottom = 'auto';
      }
    }
    menu.classList.remove('wo-hidden');
    var controller = el(MENU_CONTROLLERS[menuId]);
    if (controller) controller.setAttribute('aria-expanded', 'true');
  }

  function restoreFloatingMenusToTopbar() {
    Object.keys(reparentedMenus).forEach(function (menuId) {
      var info = reparentedMenus[menuId];
      var menu = el(menuId);
      if (menu && info && info.parent) {
        if (info.nextSibling && info.nextSibling.parentNode === info.parent) {
          info.parent.insertBefore(menu, info.nextSibling);
        } else {
          info.parent.appendChild(menu);
        }
        menu.style.position = '';
        menu.style.left = '';
        menu.style.bottom = '';
        menu.style.top = '';
        menu.style.right = '';
      }
      delete reparentedMenus[menuId];
    });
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
    if (typeof dark === 'boolean') state.systemDark = dark;
    applySettingsToDom();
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
    if (window.electronAPI && typeof window.electronAPI.windowAction === 'function') {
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
    if (!nextMinimal) restoreFloatingMenusToTopbar();
    if (el('settingMinimalChrome')) el('settingMinimalChrome').checked = nextMinimal;
    saveSettings();
    refreshStatsAndLabIndicators();
    showToast(nextMinimal ? FocusView.enterToast(touchMode(), midnightPhone()) : 'Toolbar back');
    return state.settings.chrome;
  }

  async function toggleFramelessWindow(force) {
    var nextFrameless = typeof force === 'boolean' ? force : !state.settings.frameless;
    state.settings.frameless = nextFrameless;
    if (el('settingFramelessWindow')) el('settingFramelessWindow').checked = nextFrameless;
    saveSettings();
    if (window.electronAPI && typeof window.electronAPI.windowAction === 'function') {
      applySettingsToDom();
      // The window is rebuilt with or without its frame, so this window may close before it answers.
      await window.electronAPI.windowAction('setFramelessWindow', { frameless: nextFrameless });
    }
    return state.settings.frameless;
  }

  /** The view mode in use (slice 16): the stored one, else the theme's first-run mode. */
  function currentViewMode() {
    return ViewMode.resolve(state.settings.viewMode, state.settings.theme, state.settings.skimView);
  }

  /** The view modes' switches: the top bar's, and the More sheet's row (slice 15f). */
  var VIEW_MODE_RADIOS = '#viewModeSwitch [data-mode], #mobileViewModeSwitch [data-mode]';

  /** One mode class on the page's root; both switches, the three dots and the count line follow. */
  function renderViewMode(mode) {
    placeSkimButtons(state.settings.skimView, mode);
    var html = document.documentElement;
    ViewMode.ROOT_CLASSES.forEach(function (c) { html.classList.remove(c); });
    html.classList.add(ViewMode.rootClass(mode));
    Array.prototype.forEach.call(document.querySelectorAll(VIEW_MODE_RADIOS), function (btn) {
      btn.setAttribute('aria-checked', btn.getAttribute('data-mode') === mode ? 'true' : 'false');
    });
    if (mode === ViewMode.SKIM) renderSkimView();
    renderHandInk();
    var title = ViewMode.switchTitle(mode, state.settings.skimView);
    var dots = el('minMarksBtn');
    renderModeDots(dots, state.settings.skimView);
    dots.setAttribute('data-mode', mode);
    dots.setAttribute('aria-label', title);
    dots.title = title + ' (' + shortcutLabel('Mod+.') + ')';
    el('minCountText').setAttribute('data-view-title', title);
    syncFocusCountTitle();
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
    var next = ViewMode.normalize(mode, state.settings.skimView);
    if (!next) return currentViewMode();
    var prev = currentViewMode();
    if (next === ViewMode.SKIM && prev !== ViewMode.SKIM) state.skimFrom = prev;
    state.settings.viewMode = next;
    if (!ViewMode.shows(next, 'lab')) {
      openLabGuideOverlay(false);
      if (state.labOpen) toggleLabDrawer(false);
    }
    saveSettings();
    if (ViewMode.recomputes(prev, next)) {
      state.styleReport = null;
      renderPageBlocks();
      refreshStatsAndLabIndicators();
    }
    if (prev !== next && !quiet) showToast('View: ' + ViewMode.label(next));
    renderViewMode(next);
    return next;
  }

  /* --------------------------------------------------------------------------
   * Skim view (issue #42, CM5; src/skim.js): what a skimmer sees, in place of the page
   * ------------------------------------------------------------------------*/

  /** Skim's button in both switches while Skim view is on in Settings; none while it is off. */
  function placeSkimButtons(on, mode) {
    ['viewModeSwitch', 'mobileViewModeSwitch'].forEach(function (id) {
      var group = el(id);
      var btn = group.querySelector('[data-mode="' + ViewMode.SKIM + '"]');
      if (!on && btn) group.removeChild(btn);
      if (!on || btn) return;
      btn = document.createElement('button');
      btn.className = 'wo-mode-btn';
      btn.type = 'button';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('data-mode', ViewMode.SKIM);
      btn.setAttribute('aria-checked', String(mode === ViewMode.SKIM));
      btn.title = 'Skim: the title, headings, first sentences, bold text and the last line';
      btn.textContent = ViewMode.label(ViewMode.SKIM);
      btn.addEventListener('click', function () { setViewMode(ViewMode.SKIM); });
      group.appendChild(btn);
    });
  }

  /** Leave Skim view for the mode it was entered from, at a paragraph. */
  function skimTo(blockId) {
    setViewMode(state.skimFrom || 'write');
    focusAndPulseBlock(blockId);
  }

  function skimLine(tag, className, text) {
    var node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  }

  var SKIM_LABELS = { bold: 'Bold', last: 'Last line' };

  /** The questions under a line of the skim: point first under a first sentence, the ending under the last line. */
  function skimAsked(item, point) {
    if (item.kind === 'first' && point.asked[item.blockId]) return point.asked[item.blockId];
    var isLast = item.kind === 'last' || item.last;
    return isLast ? point.ended[item.blockId] : null;
  }

  /** One line of the skim: a button that goes to its paragraph, with its questions under it. */
  function skimItem(item, asked) {
    var li = document.createElement('li');
    li.className = 'wo-skim-item wo-skim-' + item.kind + (item.level ? ' wo-skim-level-' + item.level : '');
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wo-skim-go';
    btn.setAttribute('data-block-id', item.blockId);
    var label = SKIM_LABELS[item.kind] || (item.last ? SKIM_LABELS.last : '');
    if (label) btn.appendChild(skimLine('span', 'wo-skim-label', label));
    btn.appendChild(document.createTextNode(item.text));
    btn.addEventListener('click', function () { skimTo(item.blockId); });
    li.appendChild(btn);
    if (asked) {
      li.classList.add('is-asked');
      asked.questions.forEach(function (q) { li.appendChild(skimLine('p', 'wo-skim-ask', q)); });
    }
    return li;
  }

  /** The one thing, and the questions keyed by paragraph, only while the draft has the checks on. */
  function skimPoint(doc) {
    var brief = draftBrief(doc);
    if (!brief) return { asked: {}, ended: {}, oneThing: '' };
    var asked = {};
    pointFound(doc, brief.oneThing).forEach(function (f) { asked[f.blockId] = f; });
    var ended = {};
    endingFound(doc, brief.callToAction).forEach(function (f) { ended[f.blockId] = f; });
    return { asked: asked, ended: ended, oneThing: brief.oneThing };
  }

  /** Draw Skim view from the open draft: the title, the one thing (checks on), then the skim. */
  function renderSkimView() {
    var doc = activeDoc();
    var box = el('skimView');
    if (!doc || !box) return;
    var skim = Skim.view(Core.resolveCleanBlocks(doc), { title: doc.title, plain: Core.stripMarkdownFormatting });
    var point = skimPoint(doc);
    box.innerHTML = '';
    // The title once (U15): the page's heading when it says the title, else Skim's own line.
    if (!Skim.titleInItems(skim)) box.appendChild(skimLine('h2', 'wo-skim-title', skim.title || 'Untitled'));
    if (point.oneThing) {
      box.appendChild(skimLine('p', 'wo-skim-one', 'Your one thing: ' + point.oneThing));
      var note = Skim.oneSentence(point.oneThing);
      if (note) box.appendChild(skimLine('p', 'wo-skim-ask', note));
    }
    var list = document.createElement('ol');
    list.className = 'wo-skim-list';
    skim.items.forEach(function (item) { list.appendChild(skimItem(item, skimAsked(item, point))); });
    box.appendChild(list);
    if (!skim.items.length) box.appendChild(skimLine('p', 'wo-skim-empty', 'Nothing to skim yet: write a paragraph.'));
  }

  /** Redraw Skim view while it is shown, after the draft or its brief changed. */
  function refreshSkimIfShown() {
    if (currentViewMode() === ViewMode.SKIM) renderSkimView();
  }

  /** Settings' switch for Skim view: off takes Skim out of the switch, and leaves it if it is on. */
  function setSkimView(on) {
    if (!on && currentViewMode() === ViewMode.SKIM) setViewMode(state.skimFrom || 'review');
    state.settings.skimView = on;
    saveSettings();
    renderViewMode(currentViewMode());
  }

  /* --------------------------------------------------------------------------
   * Margin notes, by hand (issue #42, CM7; src/margin-notes.js): the Lab's findings as ink on
   * the page in Review, for a draft with its checks on, once Settings chooses By hand
   * ------------------------------------------------------------------------*/

  var SVG_NS = 'http://www.w3.org/2000/svg';

  /** Whether the ink would show for the open draft, Esc aside. */
  function handInkWanted(doc) {
    return MarginNotes.shows({
      review: ViewMode.shows(currentViewMode(), 'lab'), style: state.settings.reviewNotes,
      checksOn: Boolean(doc && Brief.checksOn(doc.meta)), hidden: false
    });
  }

  function handText(tag, className, text) {
    var node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  }

  /** A note's number, its figures and the oval round them, drawn once they are measured (ringNumbers). */
  function handNumber(n) {
    var span = handText('span', 'wo-hand-n', '');
    span.appendChild(handText('span', 'wo-hand-figures', String(n)));
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    span.appendChild(svg);
    return span;
  }

  /** Size each number's oval to its figures as they stand on the page (CM7b, 5A): clear of them by 3 px. */
  function ringNumbers(list) {
    Array.prototype.forEach.call(list.querySelectorAll('.wo-hand-n'), function (span, i) {
      var figures = span.firstChild;
      var size = parseFloat(window.getComputedStyle(figures).fontSize) || 0;
      var oval = MarginNotes.oval({ width: figures.getBoundingClientRect().width, height: size * MarginNotes.FIGURE_HEIGHT }, i + 1);
      var svg = span.lastChild;
      svg.setAttribute('width', String(oval.width));
      svg.setAttribute('height', String(oval.height));
      svg.innerHTML = '';
      svgPath(svg, oval.d, 'wo-hand-oval');
      span.style.width = oval.width + 'px';
    });
  }

  /** One note: a button with its number, its question and its source's tag; it opens its tidy card. */
  function handNoteItem(note) {
    var li = document.createElement('li');
    li.className = 'wo-hand-item';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wo-hand-note';
    btn.setAttribute('data-key', note.key);
    var open = state.handCard === note.key;
    btn.setAttribute('aria-expanded', String(open));
    btn.appendChild(handNumber(note.n));
    btn.appendChild(handText('span', 'wo-hand-q', note.question));
    btn.appendChild(handText('span', 'wo-hand-tag', note.source));
    btn.addEventListener('click', function () {
      state.handCard = state.handCard === note.key ? null : note.key;
      renderHandInk();
    });
    li.appendChild(btn);
    if (open) {
      var card = document.createElement('div');
      card.className = 'wo-hand-card';
      card.appendChild(labFindingCard(note.finding));
      li.appendChild(card);
    }
    return li;
  }

  /** Draw the ink for the open draft, or clear it: the notes, the tally line, then the marks. */
  function renderHandInk() {
    var box = el('handInk');
    var doc = activeDoc();
    var wanted = Boolean(doc) && handInkWanted(doc);
    box.innerHTML = '';
    box.className = 'wo-hand-ink wo-pen-' + state.settings.reviewPen;
    if (!wanted || state.handInkHidden) {
      if (wanted) box.appendChild(labButton('Show the margin notes (hidden with Esc)', 'wo-btn-ghost wo-hand-show', showHandInk));
      box.classList.toggle('wo-hidden', !wanted);
      return;
    }
    var findings = labWorthALook();
    var notes = MarginNotes.notes(findings);
    if (!notes.some(function (n) { return n.key === state.handCard; })) state.handCard = null;
    var list = document.createElement('ol');
    list.className = 'wo-hand-notes';
    notes.forEach(function (note) { list.appendChild(handNoteItem(note)); });
    box.appendChild(list);
    ringNumbers(list);
    var tally = document.createElement('p');
    tally.className = 'wo-hand-tally';
    var counts = Marketing.youAndWe(bodyParagraphs(doc), { unquote: Guides.withoutQuotes });
    MarginNotes.tally(findings, counts).forEach(function (t) { tally.appendChild(handText('span', '', t)); });
    box.appendChild(tally);
    drawHandInk(box, list, notes);
  }

  function showHandInk() {
    state.handInkHidden = false;
    renderHandInk();
  }

  /** Settings' choice of notes and pen: stored, and the ink drawn again, shown afresh. */
  function setReviewNotes(style, pen) {
    state.settings.reviewNotes = style;
    state.settings.reviewPen = pen;
    state.handInkHidden = false;
    saveSettings();
    renderHandInk();
  }

  function anyPopoverOpen() {
    return POPOVER_IDS.some(function (id) { return el(id) && !el(id).classList.contains('wo-hidden'); }) ||
      !el('selectionToolbar').classList.contains('wo-hidden');
  }

  /** Esc: an open card closes first; then, with nothing else open, the ink hides. False when Esc is for something else. */
  function escapeHandInk() {
    if (state.handCard) {
      state.handCard = null;
      renderHandInk();
      return true;
    }
    if (state.handInkHidden || anyPopoverOpen() || !handInkWanted(activeDoc())) return false;
    state.handInkHidden = true;
    renderHandInk();
    return true;
  }

  /** A paragraph's text nodes, in order. */
  function textNodesOf(node) {
    var walker = document.createTreeWalker(node, 4);
    var out = [];
    while (walker.nextNode()) out.push(walker.currentNode);
    return out;
  }

  function relRect(r, origin) {
    return { left: r.left - origin.left, top: r.top - origin.top, right: r.right - origin.left, bottom: r.bottom - origin.top };
  }

  /** Where a phrase sits in a paragraph, a rect a line, relative to origin; none when it isn't there as typed. */
  function phraseRects(editable, phrase, origin) {
    var nodes = textNodesOf(editable);
    var at = MarginNotes.locate(nodes.map(function (t) { return t.nodeValue; }), phrase);
    var range = document.createRange();
    if (!at || !range.getClientRects) return [];
    range.setStart(nodes[at.start.node], at.start.offset);
    range.setEnd(nodes[at.end.node], at.end.offset);
    return Array.prototype.filter.call(range.getClientRects(), function (r) { return r.width > 0; }).map(function (r) {
      return relRect(r, origin);
    });
  }

  /**
   * The left of whatever stands left of a paragraph's text (CM7b, 4A): its handle or takes counter
   * in the gutter, its list bullet or number, else the text itself; relative to origin.
   */
  function gutterLeft(editable, origin) {
    var parts = editable.parentNode.querySelectorAll('.wo-block-gutter > *, .wo-list-marker');
    return Array.prototype.reduce.call(parts, function (left, part) {
      var r = part.getBoundingClientRect();
      return r.width > 0 ? Math.min(left, r.left - origin.left) : left;
    }, editable.getBoundingClientRect().left - origin.left);
  }

  /** A note's marks, as SVG paths, and the point its arrow goes to; null when its paragraph isn't on the page. */
  function handMarks(note, origin) {
    var editable = el('editorContainer').querySelector('.wo-block[data-block-id="' + note.blockId + '"] .wo-editable');
    if (!editable) return null;
    var rects = [];
    if (note.mark !== 'bracket') {
      note.phrases.forEach(function (p) { rects = rects.concat(phraseRects(editable, p, origin)); });
    }
    if (!rects.length) {
      var block = relRect(editable.getBoundingClientRect(), origin);
      var x = gutterLeft(editable, origin) - 8;
      return { paths: [MarginNotes.rule(block, x, note.n)], to: { x: x, y: block.top + 12 } };
    }
    var draw = MarginNotes[note.mark];
    return {
      paths: rects.map(function (r, i) { return draw(r, note.n + i); }),
      to: { x: rects[0].right + 4, y: rects[0].top + (rects[0].bottom - rects[0].top) / 2 }
    };
  }

  function svgPath(svg, d, className) {
    var path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('class', className);
    svg.appendChild(path);
  }

  function svgNumber(svg, n, at) {
    var text = document.createElementNS(SVG_NS, 'text');
    text.setAttribute('x', String(at.x + 2));
    text.setAttribute('y', String(at.y - 6));
    text.setAttribute('class', 'wo-hand-num');
    text.textContent = String(n);
    svg.appendChild(text);
  }

  /** The author's own margin notes, as obstacles down the margin, relative to origin. */
  function authorNotesInMargin(origin, pageRight) {
    var bodies = el('editorContainer').querySelectorAll('.wo-note-body');
    return Array.prototype.map.call(bodies, function (b) { return relRect(b.getBoundingClientRect(), origin); })
      .filter(function (r) { return r.right > pageRight - origin.left; });
  }

  /** The room beside the page, up to the window's edge or an open panel's (slice U9). */
  function inkRoom(page) {
    var panels = Array.prototype.map.call(document.querySelectorAll('.wo-drawer:not(.wo-hidden)'), function (d) {
      return d.getBoundingClientRect();
    });
    return MarginNotes.room(page.right, document.documentElement.clientWidth, panels);
  }

  /**
   * Measure the page and draw: the marks on the words, then, where there is room beside the page,
   * the notes stacked down the margin with arrows to their marked lines, ending in the gutter so
   * they never cross the text; else the notes at the page's
   * foot, and a number by each mark.
   */
  function drawHandInk(box, list, notes) {
    var origin = box.getBoundingClientRect();
    var page = el('pageView').getBoundingClientRect();
    var room = inkRoom(page);
    var inMargin = MarginNotes.placement(room) === 'margin';
    box.classList.toggle('is-margin', inMargin);
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'wo-hand-svg');
    svg.setAttribute('aria-hidden', 'true');
    box.insertBefore(svg, box.firstChild);
    var items = list.children;
    var placed = [];
    notes.forEach(function (note, i) {
      var marks = handMarks(note, origin);
      if (!marks) return;
      marks.paths.forEach(function (d) { svgPath(svg, d, 'wo-hand-mark'); });
      if (!inMargin) svgNumber(svg, note.n, marks.to);
      placed.push({ item: items[i], to: marks.to });
    });
    if (!inMargin) return;
    placed.sort(function (a, b) { return a.to.y - b.to.y; });
    var left = page.right - origin.left + 28;
    var gutter = el('editorContainer').getBoundingClientRect().right - origin.left + 8;
    box.style.setProperty('--wo-hand-left', left + 'px');
    box.style.setProperty('--wo-hand-width', Math.min(260, room - 48) + 'px');
    var tops = MarginNotes.stack(placed.map(function (p) {
      return { top: p.to.y - 14, height: p.item.offsetHeight };
    }), authorNotesInMargin(origin, page.right), 10);
    placed.forEach(function (p, i) {
      p.item.style.top = tops[i] + 'px';
      svgPath(svg, MarginNotes.arrow({ x: left - 6, y: tops[i] + 14 }, { x: Math.max(gutter, p.to.x), y: p.to.y }), 'wo-hand-arrow');
    });
  }

  /** Draw the ink again once the window settles at a new size. */
  function bindHandInk() {
    var queued = false;
    window.addEventListener('resize', function () {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(function () {
        queued = false;
        renderHandInk();
      });
    });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(renderHandInk);
  }

  /** The Lab's findings show only in Review: opening it elsewhere moves there first. */
  function viewModeForLab() {
    var mode = currentViewMode();
    if (ViewMode.forLab(mode) !== mode) setViewMode(ViewMode.forLab(mode));
  }

  function toggleSpineView(force) {
    state.spineView = typeof force === 'boolean' ? force : !state.spineView;
    closeAllPopoversExcept(null);
    applySettingsToDom();
    if (el('craftSpineToggle')) el('craftSpineToggle').checked = state.spineView;
    renderPageBlocks();
    showToast(state.spineView ? 'Outline & reorder on — opening sentences & reorder controls' : 'Outline & reorder off');
    return state.spineView;
  }

  function toggleTodaysInk(force) {
    state.todaysInk = typeof force === 'boolean' ? force : !state.todaysInk;
    applySettingsToDom();
    if (el('craftTodaysInkToggle')) el('craftTodaysInkToggle').checked = state.todaysInk;
    renderPageBlocks();
    showToast(state.todaysInk ? "Today's Ink highlights ON" : "Today's Ink highlights OFF");
    return state.todaysInk;
  }

  function clearEarTimerAndSpeech() {
    if (state.earState.timerId) {
      clearTimeout(state.earState.timerId);
      state.earState.timerId = null;
    }
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis && typeof window.speechSynthesis.cancel === 'function') {
        window.speechSynthesis.cancel();
      }
    } catch (_) {
      // ignore
    }
  }

  function updateEarPassUi() {
    var bar = el('earPassBar');
    if (!bar) return;
    bar.classList.toggle('wo-hidden', !state.earState.active);
    if (!state.earState.active) return;
    if (el('earPassStatus')) {
      el('earPassStatus').textContent = ReadAloud.status(state.earState.playing, state.earState.currentIndex, state.earState.cues.length);
    }
    if (el('earPlayPauseBtn')) {
      el('earPlayPauseBtn').textContent = state.earState.playing ? 'Pause' : 'Resume';
    }
    if (el('earStumbleCount')) el('earStumbleCount').textContent = ReadAloud.stumbleCount(state.earState.stumbles.length);
  }

  function scheduleEarCueStep() {
    clearEarTimerAndSpeech();
    if (!state.earState.active || !state.earState.playing) return;
    if (state.earState.currentIndex >= state.earState.cues.length) {
      stopEarPass(true);
      return;
    }
    var cue = state.earState.cues[state.earState.currentIndex];
    updateEarPassUi();
    renderPageBlocks();
    focusAndPulseBlock(cue.blockId);

    var estMs = Math.max(900, Math.round(((cue.wordCount || 6) * 340) / (state.earState.speed || 1.0)));
    var usedSpeech = false;
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function') {
        var utter = new window.SpeechSynthesisUtterance(cue.text);
        utter.rate = state.earState.speed || 1.0;
        var voice = ReadAloud.pickVoice(speechVoices(), state.settings.readAloudVoice);
        if (voice) utter.voice = voice;
        utter.onend = function () {
          if (state.earState.active && state.earState.playing) {
            state.earState.currentIndex += 1;
            scheduleEarCueStep();
          }
        };
        window.speechSynthesis.speak(utter);
        usedSpeech = true;
      }
    } catch (_) {
      usedSpeech = false;
    }

    state.earState.timerId = setTimeout(function () {
      if (state.earState.active && state.earState.playing) {
        state.earState.currentIndex += 1;
        scheduleEarCueStep();
      }
    }, usedSpeech ? estMs + 2200 : estMs);
  }

  /** Read aloud from the paragraph the caret is in (writing help item 7). */
  function readFromHere() {
    return startEarPass(undefined, state.activeBlockId);
  }

  function startEarPass(speed, fromBlockId) {
    var doc = activeDoc();
    if (!doc || !Core.buildEarScript) return false;
    var cues = Core.buildEarScript(doc);
    var startIndex = fromBlockId ? ReadAloud.startAt(cues, doc.blocks.map(function (b) { return b.id; }), fromBlockId) : 0;
    if (!cues.length || startIndex === -1) {
      showToast(cues.length ? 'Nothing to read aloud from here' : 'Nothing active to read aloud');
      return false;
    }
    clearEarTimerAndSpeech();
    var nextSpeed = Number(speed) || (el('earSpeedSelect') ? Number(el('earSpeedSelect').value) : 1.0) || 1.0;
    state.earState = {
      active: true,
      playing: true,
      speed: nextSpeed,
      cues: cues,
      currentIndex: startIndex,
      stumbles: [],
      timerId: null
    };
    applySettingsToDom();
    fillVoiceSelects();
    updateEarPassUi();
    scheduleEarCueStep();
    return true;
  }

  function toggleEarPlayPause() {
    if (!state.earState.active) return false;
    state.earState.playing = !state.earState.playing;
    if (state.earState.playing) {
      scheduleEarCueStep();
    } else {
      clearEarTimerAndSpeech();
      updateEarPassUi();
    }
    return state.earState.playing;
  }

  function dropEarStumble() {
    if (!state.earState.active) return false;
    var cue = state.earState.cues[state.earState.currentIndex] || state.earState.cues[0];
    if (!cue) return false;
    var exists = state.earState.stumbles.some(function (s) {
      return s.blockId === cue.blockId && s.sentenceIndex === cue.sentenceIndex;
    });
    if (!exists) {
      state.earState.stumbles.push({
        blockId: cue.blockId,
        sentenceIndex: cue.sentenceIndex,
        text: cue.text
      });
    }
    var doc = activeDoc();
    state.keptStumbles[doc.id] = ReadAloud.withStumble(state.keptStumbles[doc.id], cue);
    if (Audio) Audio.playTick(2);
    updateEarPassUi();
    renderSingleBlock(cue.blockId);
    refreshStatsAndLabIndicators();
    showToast('Dropped stumble tick — click Ear! badge later to open takes');
    return true;
  }

  function stopEarPass(finishedNaturally) {
    clearEarTimerAndSpeech();
    state.earState.active = false;
    state.earState.playing = false;
    if (el('earPassBar')) el('earPassBar').classList.add('wo-hidden');
    applySettingsToDom();
    renderPageBlocks();
    if (finishedNaturally) {
      showToast(
        state.earState.stumbles.length
          ? 'Ear Pass complete (' + state.earState.stumbles.length + ' stumble ticks marked)'
          : 'Ear Pass complete'
      );
    }
    return true;
  }

  /** The browser's voices, or none where it can't speak. */
  function speechVoices() {
    var synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    return synth && typeof synth.getVoices === 'function' ? synth.getVoices() : [];
  }

  /**
   * The voice pickers, in Settings and the Ear Pass bar: automatic, then the device's own voices
   * only (owner decision, writing help item 7), the kept choice selected.
   */
  function fillVoiceSelects() {
    var voices = ReadAloud.onDeviceVoices(speechVoices());
    ['settingReadAloudVoice', 'earVoiceSelect'].forEach(function (id) {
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
    saveSettings();
    fillVoiceSelects();
    if (state.earState.active && state.earState.playing) scheduleEarCueStep();
  }

  /** The sentences stumbled on in this draft while listening, while each is still as it was heard. */
  function stumblesFound(doc) {
    var paragraphs = {};
    Core.buildEarScript(doc).forEach(function (cue) {
      paragraphs[cue.blockId] = (paragraphs[cue.blockId] ? paragraphs[cue.blockId] + ' ' : '') + cue.text;
    });
    return ReadAloud.stillThere(state.keptStumbles[doc.id], Object.keys(paragraphs).map(function (id) {
      return { id: id, text: paragraphs[id] };
    }));
  }

  function openTimelapse() {
    var doc = activeDoc();
    if (!doc) return false;
    recordHistorySnapshot('Current milestone');
    state.timelapse = { docId: doc.id, shown: null, index: -1 };
    state.timelapseSnapshots = allSnapshotsOf(doc, []);
    el('timelapseBar').classList.remove('wo-hidden');
    showTimelapseSnapshots(null);
    state.timelapseReady = loadSnapshotArchive(doc.id).then(function (archived) {
      if (!timelapseOn(doc)) return false;
      var shown = state.timelapseSnapshots[Number(el('timelapseRange').value)];
      state.timelapseSnapshots = allSnapshotsOf(doc, archived);
      showTimelapseSnapshots(shown);
      return true;
    }, function () { return false; });
    return true;
  }

  /** The scrubber over every snapshot, on `shown` (or the newest). */
  function showTimelapseSnapshots(shown) {
    var snaps = state.timelapseSnapshots;
    var at = shown ? snaps.indexOf(shown) : -1;
    var index = at === -1 ? snaps.length - 1 : at;
    var range = el('timelapseRange');
    range.min = '0';
    range.max = String(Math.max(0, snaps.length - 1));
    range.value = String(Math.max(0, index));
    previewTimelapseAt(index);
  }

  /** Whether the Time-Lapse bar is open on `doc`, the draft on the page. */
  function timelapseOn(doc) {
    return Boolean(doc && state.timelapse && state.timelapse.docId === doc.id && activeDoc() === doc);
  }

  function previewTimelapseAt(index) {
    var doc = activeDoc();
    if (!timelapseOn(doc)) return false;
    var snaps = state.timelapseSnapshots;
    if (!snaps.length) return false;
    var idx = Math.max(0, Math.min(Number(index) || 0, snaps.length - 1));
    var snap = snaps[idx];
    var shown = Snapshots.blocksOf(snap);
    if (!shown) return false;
    state.timelapse = { docId: doc.id, shown: shown, index: idx };
    el('timelapseRange').value = String(idx);
    el('timelapseLabel').textContent = Snapshots.caption(snap, idx, snaps.length, Date.now());
    renderPageBlocks();
    if (state.timelapseCompare) renderTimelapseCompare();
    return true;
  }

  /** The measures the then-and-now table shows, of the draft with `blocks`. */
  function draftMeasures(doc, blocks) {
    var draft = { id: doc.id, blocks: blocks, meta: doc.meta, overflow: [] };
    var stats = Core.computeDocumentStats(draft);
    var reading = Readability.measure(bodyParagraphs(draft));
    return {
      words: stats.activeWords,
      sentences: reading.sentences,
      average: reading.average,
      ease: reading.sentences ? reading.ease : null,
      findings: Core.analyzeLab(draft).findings.length
    };
  }

  /** A paragraph's text as it reads: its shown take, alternatives settled, ghosts and notes left out. */
  function compareText(block) {
    return Core.stripMarkdownFormatting(Core.resolveInlineClean(Snapshots.shownText(block)));
  }

  /**
   * Compare (writing help item 8): the snapshot shown against the draft now, a then-and-now table
   * and each paragraph word by word, words taken out struck through and words put in marked.
   */
  function renderTimelapseCompare() {
    var doc = activeDoc();
    var then = state.timelapse.shown;
    var now = doc.blocks;
    var rows = Snapshots.compareBlocks(then, now, compareText);
    el('timelapseCompareSummary').textContent = Snapshots.summary(rows);
    var body = el('timelapseCompareTable');
    body.innerHTML = '';
    Snapshots.thenAndNow(draftMeasures(doc, then), draftMeasures(doc, now)).forEach(function (r) {
      var tr = document.createElement('tr');
      var th = document.createElement('th');
      th.scope = 'row';
      th.textContent = r.label;
      tr.appendChild(th);
      [r.then, r.now, r.change].forEach(function (text) {
        var td = document.createElement('td');
        td.textContent = text;
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    var list = el('timelapseCompareText');
    list.innerHTML = '';
    var tags = { same: 'span', del: 'del', add: 'ins' };
    rows.filter(function (r) { return r.status !== 'same'; }).forEach(function (r) {
      var p = document.createElement('p');
      p.className = 'wo-compare-' + r.status;
      r.parts.forEach(function (part, i) {
        if (i) p.appendChild(document.createTextNode(' '));
        var node = document.createElement(tags[part.type]);
        node.textContent = part.text;
        p.appendChild(node);
      });
      list.appendChild(p);
    });
  }

  function setTimelapseCompare(on) {
    state.timelapseCompare = Boolean(on);
    el('timelapseCompareBtn').setAttribute('aria-pressed', String(state.timelapseCompare));
    el('timelapseCompare').classList.toggle('wo-hidden', !state.timelapseCompare);
    if (state.timelapseCompare && state.timelapse && state.timelapse.shown) renderTimelapseCompare();
  }

  /** A revision pass starts with a named snapshot of the draft as it is now (writing help item 8). */
  function openRevisionPass() {
    if (!state.timelapse && !openTimelapse()) return false;
    el('timelapseNameForm').classList.remove('wo-hidden');
    el('timelapseNameInput').value = '';
    el('timelapseNameInput').focus();
    return true;
  }

  function startRevisionPass(name) {
    var doc = activeDoc();
    if (!doc) return false;
    recordHistorySnapshot(Snapshots.revisionLabel(name), true);
    el('timelapseNameForm').classList.add('wo-hidden');
    saveToStorage();
    if (state.timelapse) {
      var shown = state.timelapseSnapshots[Number(el('timelapseRange').value)];
      state.timelapseSnapshots = allSnapshotsOf(doc, state.timelapseSnapshots);
      showTimelapseSnapshots(shown);
    }
    showToast('Snapshot kept: ' + Snapshots.revisionLabel(name));
    return true;
  }

  /** The snapshot on show becomes the draft (a fresh copy of it); with none on show, nothing changes. */
  function restoreTimelapseState() {
    var doc = activeDoc();
    if (!doc) return false;
    if (timelapseOn(doc) && state.timelapse.shown) doc.blocks = Snapshots.blocksOf(state.timelapseSnapshots[state.timelapse.index]);
    state.timelapse = null;
    hideTimelapseBar();
    recordHistorySnapshot('Restored snapshot');
    renderPageBlocks();
    saveToStorage();
    showToast('Restored draft snapshot');
    return true;
  }

  function hideTimelapseBar() {
    el('timelapseBar').classList.add('wo-hidden');
    el('timelapseNameForm').classList.add('wo-hidden');
  }

  /** Closing just stops showing the snapshot: the draft was never touched. */
  function closeTimelapse() {
    state.timelapse = null;
    hideTimelapseBar();
    renderPageBlocks();
  }

  /* --------------------------------------------------------------------------
   * Raw Source View & Multi-Draft Management
   * ------------------------------------------------------------------------*/

  function toggleSourceMode() {
    var doc = activeDoc();
    if (!doc) return;
    state.sourceMode = !state.sourceMode;
    closeAllPopoversExcept(null);

    if (state.sourceMode) {
      el('sourceTextarea').value = Core.serializeWorkingMarkdown(doc, { omitImagePayloads: true });
      el('pageView').classList.add('wo-hidden');
      el('sourceView').classList.remove('wo-hidden');
      el('sourceToggleBtn').classList.add('is-active');
      el('sourceTextarea').focus();
    } else {
      var rawMd = el('sourceTextarea').value;
      var parsed = Core.parseWorkingMarkdown(rawMd, {
        id: doc.id,
        filePath: doc.filePath
      });
      if (doc.meta) {
        parsed.meta = parsed.meta || {};
        parsed.meta.images = Object.assign({}, doc.meta.images || {}, parsed.meta.images || {});
        if (doc.meta.ghostPost && !parsed.meta.ghostPost) parsed.meta.ghostPost = doc.meta.ghostPost;
        if (doc.meta.featureImageRef && !parsed.meta.featureImageRef) parsed.meta.featureImageRef = doc.meta.featureImageRef;
        if (doc.meta.wordBudget != null && parsed.meta.wordBudget == null) parsed.meta.wordBudget = doc.meta.wordBudget;
        Object.assign(parsed.meta, Brief.stored(doc.meta), PieceKinds.stored(doc.meta));
        if (doc.meta.paragraphNotes) parsed.meta.paragraphNotes = doc.meta.paragraphNotes;
        Object.assign(parsed.meta, Shelf.stored(doc.meta), Folders.metaFields(doc.meta), Tags.metaFields(doc.meta));
        Object.assign(parsed.meta, Experiments.stored(doc.meta), Readers.stored(doc.meta), Channels.stored(doc.meta));
      }
      var idx = state.docs.indexOf(doc);
      if (idx !== -1) state.docs[idx] = parsed;
      el('sourceView').classList.add('wo-hidden');
      el('pageView').classList.remove('wo-hidden');
      el('sourceToggleBtn').classList.remove('is-active');
      renderPageBlocks();
      saveToStorage();
    }
  }

  function createNewDraft() {
    if (state.sourceMode) toggleSourceMode();
    // No title yet: "Untitled draft" is the title line's placeholder (WH17).
    var newDoc = Core.createDocument({
      title: '',
      blocks: [Core.createBlock('h1', ['']), Core.createBlock('p', [''])]
    });
    newDoc.title = '';
    state.draftsShelf = 'drafts';
    newDoc.createdAt = Date.now(); // Today's Ink: a draft created today is all today's ink
    state.docs.unshift(newDoc);
    state.activeDocId = newDoc.id;
    state.trimProposals = [];
    state.activeBlockId = newDoc.blocks[1].id;
    renderPageBlocks();
    focusBlock(newDoc.blocks[1].id, false);
    saveToStorage();
  }

  function switchDraft(docId) {
    closeTimelapse(); // Time-Lapse is of one draft
    if (state.sourceMode) toggleSourceMode();
    state.activeDocId = docId;
    state.trimProposals = [];
    closeAllPopoversExcept(null);
    renderPageBlocks();
    saveToStorage();
    openWhereLeftOff();
  }

  function draftById(docId) {
    return state.docs.filter(function (d) { return d.id === docId; })[0] || null;
  }

  /** Show another draft in place of one that left the page's lists. */
  function showDraftInstead(docId) {
    if (state.sourceMode) toggleSourceMode();
    state.activeDocId = docId;
    state.trimProposals = [];
  }

  function afterShelfChange() {
    renderPageBlocks();
    saveToStorage();
  }

  /** The × (WH17): to Recently deleted at once, with "Draft deleted · Undo"; the last draft not deleted stays. */
  function removeDraft(docId) {
    var doc = draftById(docId);
    if (!doc || !Shelf.canDelete(state.docs, docId)) return;
    var wasShown = state.activeDocId === docId;
    Shelf.markDeleted(doc, Date.now());
    if (wasShown) showDraftInstead(Shelf.fallback(state.docs, docId));
    afterShelfChange();
    showToast('Draft deleted', { label: 'Undo', run: function () { restoreDraft(docId, wasShown); } });
  }

  /** Undo or Restore: back to the list it left, whole; `show` opens it again. */
  function restoreDraft(docId, show) {
    var doc = draftById(docId);
    if (!doc) return;
    Shelf.restore(doc);
    if (show) showDraftInstead(docId);
    afterShelfChange();
  }

  function markDraftFinished(docId) {
    var doc = draftById(docId);
    if (!doc) return;
    Shelf.markFinished(doc);
    afterShelfChange();
  }

  function moveDraftBack(docId) {
    var doc = draftById(docId);
    if (!doc) return;
    Shelf.moveBack(doc);
    afterShelfChange();
  }

  /** After a successful post: offer to mark the draft finished, never doing it by itself (WH17). */
  function offerFinished(docId) {
    var doc = draftById(docId);
    if (!doc || Shelf.shelfOf(doc) !== 'drafts') return;
    showToast('Mark as finished?', { label: 'Mark as finished', run: function () { markDraftFinished(docId); } });
  }

  /** Gone for good: its snapshots, its place and, signed in, the account's copy go with it. */
  function forgetDraftForGood(docId) {
    forgetSyncedDraft(docId);
    forgetPlace(docId);
    forgetSnapshotArchive(docId);
  }

  /** Always a draft to show: one not deleted, made afresh if every draft was deleted elsewhere. */
  function keepADraftShown() {
    if (!Shelf.live(state.docs).length) {
      var fresh = Core.createDocument({ blocks: [Core.createBlock('h1', ['']), Core.createBlock('p', [''])] });
      fresh.title = '';
      state.docs.unshift(fresh);
    }
    state.activeDocId = Shelf.fallback(state.docs, state.activeDocId);
  }

  /** Drafts deleted 30 days ago or more go for good. True if any went. */
  function purgeDeletedDrafts() {
    var out = Shelf.purge(state.docs, Date.now());
    if (!out.gone.length) return false;
    out.gone.forEach(forgetDraftForGood);
    state.docs = out.docs;
    keepADraftShown();
    return true;
  }

  /** At boot: the old "Untitled Draft" titles become placeholders, expired drafts go, and a draft not deleted is shown. */
  function tidyShelves() {
    state.docs.forEach(Shelf.untitle);
    purgeDeletedDrafts();
    keepADraftShown();
  }

  /** Delete now, or 30 days on (WH17): gone for good. A draft not deleted yet goes only if another stays. */
  function deleteDraft(docId) {
    var doc = draftById(docId);
    if (!doc) return;
    if (Shelf.shelfOf(doc) !== 'deleted' && !Shelf.canDelete(state.docs, docId)) return;
    forgetDraftForGood(docId);
    state.docs = state.docs.filter(function (d) {
      return d.id !== docId;
    });
    keepADraftShown();
    renderPageBlocks();
    saveToStorage();
  }

  /* --------------------------------------------------------------------------
   * File I/O & Exports (Working .md, Clean .md, Word .docx, LaTeX .tex)
   * ------------------------------------------------------------------------*/

  function triggerBrowserDownload(filename, dataOrBlob, mimeType) {
    var blob = dataOrBlob instanceof Blob ? dataOrBlob : new Blob([dataOrBlob], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 500);
  }

  function isStandaloneWebApp() {
    return Boolean(typeof navigator !== 'undefined' && navigator.standalone === true);
  }

  async function shareFileOrDownload(filename, dataOrBlob, mimeType, forceShare) {
    var blob = dataOrBlob instanceof Blob ? dataOrBlob : new Blob([dataOrBlob], { type: mimeType });
    var shouldShare = Boolean(forceShare || isStandaloneWebApp());
    if (
      shouldShare &&
      typeof File === 'function' &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      try {
        var file = new File([blob], filename, { type: mimeType });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: filename });
          showToast('Shared ' + filename);
          return true;
        }
      } catch (err) {
        if (err && err.name === 'AbortError') {
          showToast('Share canceled');
          return false;
        }
        if (forceShare) {
          triggerBrowserDownload(filename, blob, mimeType);
          showToast('Downloaded ' + filename);
          return true;
        }
      }
    }
    triggerBrowserDownload(filename, blob, mimeType);
    return true;
  }

  async function openWorkingMarkdown() {
    closeAllPopoversExcept(null);
    if (window.electronAPI && typeof window.electronAPI.openFile === 'function') {
      var res = await window.electronAPI.openFile();
      if (!res || res.canceled) return;
      loadOpenedMarkdown(res.content, res.filePath);
      return;
    }
    el('browserFileInput').click();
  }

  function loadOpenedMarkdown(content, filePath) {
    if (state.sourceMode) {
      state.sourceMode = false;
      el('sourceView').classList.add('wo-hidden');
      el('pageView').classList.remove('wo-hidden');
      el('sourceToggleBtn').classList.remove('is-active');
    }
    var front = Tags.readFrontMatter(content);
    var doc = Core.parseWorkingMarkdown(front.text, { filePath: filePath || null });
    Tags.addTo(doc, front.tags.join(','));
    state.docs.unshift(doc);
    state.activeDocId = doc.id;
    state.trimProposals = [];
    renderPageBlocks();
    saveToStorage();
    showToast('Opened ' + (filePath ? baseName(filePath) : doc.title));
  }

  async function saveWorkingMarkdown(saveAs) {
    closeAllPopoversExcept(null);
    if (state.sourceMode) toggleSourceMode();
    var doc = activeDoc();
    if (!doc) return null;
    var content = Core.serializeWorkingMarkdown(doc);
    var defaultName = safeFilename(doc.title, 'md');
    state.lastExport = { kind: 'working-md', filename: defaultName, data: content };

    if (window.electronAPI && typeof window.electronAPI.saveFile === 'function') {
      var res = await window.electronAPI.saveFile({
        filePath: saveAs ? null : doc.filePath,
        defaultName: defaultName,
        content: content
      });
      if (res && !res.canceled && res.filePath) {
        doc.filePath = res.filePath;
        saveToStorage();
        showToast('Saved ' + baseName(res.filePath));
      }
      return content;
    }

    if (isStandaloneWebApp()) {
      await shareFileOrDownload(defaultName, content, 'text/markdown;charset=utf-8', false);
    } else {
      triggerBrowserDownload(defaultName, content, 'text/markdown;charset=utf-8');
      showToast('Downloaded working file ' + defaultName);
    }
    saveToStorage();
    return content;
  }

  /**
   * The check before export or publish (writing help, item 9): what is still open in the draft,
   * each with its paragraph. It lists and asks; it never changes the draft or stops an export.
   */
  function preflightItems(doc) {
    if (!doc) return [];
    var clean = plainParagraphs(doc);
    return Preflight.find({ blocks: doc.blocks, tokens: Core.parseInlineTokens, clean: clean, slips: Slips.slips(clean, Guides.withoutQuotes) });
  }

  /** The items as lines, each with Show me: it closes the dialog the list is in and goes to the paragraph. */
  function renderPreflightList(listId, items, modalId) {
    var list = el(listId);
    var ids = Preflight.numbered(activeDoc().blocks); // ¶ numbers as the Lab's (DR4)
    list.innerHTML = '';
    items.forEach(function (item) {
      var li = document.createElement('li');
      li.className = 'wo-preflight-item';
      var text = document.createElement('span');
      text.className = 'wo-preflight-text';
      text.textContent = Preflight.describe(item, ids);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-btn wo-btn-ghost wo-btn-xs';
      btn.textContent = 'Show me';
      btn.addEventListener('click', function () {
        closeAccessibleModal(modalId);
        focusAndPulseBlock(item.blockId);
      });
      li.appendChild(text);
      li.appendChild(btn);
      list.appendChild(li);
    });
  }

  var pendingExport = null;

  /** An export that lists what is still open first, if anything is; "Export anyway" goes on. */
  function exportAfterCheck(run) {
    return function () {
      if (state.sourceMode) toggleSourceMode();
      var items = preflightItems(activeDoc());
      if (!items.length) return run();
      closeAllPopoversExcept(null);
      pendingExport = run;
      el('preflightSummary').textContent = Preflight.summary(items);
      renderPreflightList('preflightList', items, 'preflightModal');
      openAccessibleModal('preflightModal', document.activeElement);
      return null;
    };
  }

  function exportAnyway() {
    var run = pendingExport;
    pendingExport = null;
    closeAccessibleModal('preflightModal');
    if (run) run();
  }

  /**
   * Publish Studio's channel previews (issue #42, CM8; src/channel-preview.js): where the title,
   * excerpt, post and opening get cut off, with counts, while the draft has the checks on.
   */
  function renderChannelPreviews() {
    var doc = activeDoc();
    var on = Brief.checksOn(doc.meta);
    el('publishPreviews').classList.toggle('wo-hidden', !on);
    var list = el('publishPreviewsList');
    list.innerHTML = '';
    if (!on) return;
    var result = ChannelPreview.previews({
      title: el('ghostTitleInput').value.trim() || doc.title,
      excerpt: el('ghostExcerptInput').value,
      linkedin: el('liCommentaryTextarea').value,
      opening: ChannelPreview.opening(bodyParagraphs(doc)),
      brief: Brief.forChecks(doc.meta)
    });
    var oneThing = el('publishPreviewsOneThing');
    oneThing.textContent = result.oneThing ? 'Your one thing: ' + result.oneThing : '';
    oneThing.classList.toggle('wo-hidden', !result.oneThing);
    result.channels.forEach(function (channel) { list.appendChild(channelPreviewNode(channel)); });
  }

  function channelPreviewNode(channel) {
    var section = document.createElement('section');
    section.className = 'wo-preview-channel';
    section.setAttribute('data-channel', channel.id);
    var heading = document.createElement('h4');
    heading.textContent = channel.label;
    section.appendChild(heading);
    channel.parts.forEach(function (p) {
      var row = document.createElement('div');
      row.className = 'wo-preview-part';
      row.setAttribute('data-part', p.id);
      row.setAttribute('data-cut', String(p.cut));
      row.setAttribute('data-over', String(Boolean(p.over)));
      [['wo-preview-label', p.label], ['wo-preview-text', p.shown], ['wo-preview-count', ChannelPreview.note(p)]]
        .forEach(function (bit) {
          var span = document.createElement('span');
          span.className = bit[0];
          span.textContent = bit[1];
          row.appendChild(span);
        });
      section.appendChild(row);
    });
    return section;
  }

  /** The previews again after the brief changes, while Publish Studio is open beneath it. */
  function refreshChannelPreviewsIfOpen() {
    if (!el('publishModal').classList.contains('wo-hidden')) renderChannelPreviews();
  }

  /** Publish Studio's line of what is still open, above Send, while anything is (DR5); Review unfolds the list. */
  function renderPublishPreflight(doc) {
    var items = preflightItems(doc);
    el('publishPreflight').classList.toggle('wo-hidden', !items.length);
    el('publishPreflightSummary').textContent = Preflight.line(items);
    renderPreflightList('publishPreflightList', items, 'publishModal');
    foldPublishPreflight(true);
  }

  /** Fold or unfold the list under the line above Send. */
  function foldPublishPreflight(folded) {
    el('publishPreflightMore').classList.toggle('wo-hidden', folded);
    el('publishPreflightReviewBtn').setAttribute('aria-expanded', String(!folded));
  }

  async function exportCleanMarkdown() {
    closeAllPopoversExcept(null);
    if (state.sourceMode) toggleSourceMode();
    var doc = activeDoc();
    if (!doc) return '';
    var clean = Tags.frontMatter(Tags.tagsOf(doc)) + Core.serializeCleanMarkdown(doc);
    var filename = safeFilename(doc.title, 'clean.md');
    state.lastExport = { kind: 'clean-md', filename: filename, data: clean };

    if (window.electronAPI && typeof window.electronAPI.exportFile === 'function') {
      var res = await window.electronAPI.exportFile({
        format: 'md',
        defaultName: filename,
        content: clean
      });
      if (res && !res.canceled) showToast('Exported Clean Markdown');
      return clean;
    }

    if (isStandaloneWebApp()) {
      await shareFileOrDownload(filename, clean, 'text/markdown;charset=utf-8', false);
    } else {
      triggerBrowserDownload(filename, clean, 'text/markdown;charset=utf-8');
      showToast('Exported Clean Markdown (' + filename + ')');
    }
    return clean;
  }

  async function exportDocxFile() {
    closeAllPopoversExcept(null);
    if (state.sourceMode) toggleSourceMode();
    var doc = activeDoc();
    if (!doc) return null;
    var bytes = Core.exportDocxBytes(doc);
    var filename = safeFilename(doc.title, 'docx');
    state.lastExport = { kind: 'docx', filename: filename, data: bytes };

    if (window.electronAPI && typeof window.electronAPI.exportFile === 'function') {
      var res = await window.electronAPI.exportFile({
        format: 'docx',
        defaultName: filename,
        bytes: Array.from(bytes)
      });
      if (res && !res.canceled) showToast('Exported Microsoft Word (.docx)');
      return bytes;
    }

    if (isStandaloneWebApp()) {
      await shareFileOrDownload(
        filename,
        bytes,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        false
      );
    } else {
      triggerBrowserDownload(
        filename,
        bytes,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      showToast('Exported Microsoft Word (' + filename + ')');
    }
    return bytes;
  }

  /**
   * One LaTeX target (article, book or handout) with the draft's images (writing help 14d):
   * { tex, texName, zip }, where zip, the .tex and images/, is there only when the draft shows images.
   */
  function latexMade(doc, kind) {
    var found = LatexBundle.collect(doc, Core);
    var opts = { images: found.paths };
    var made = { tex: kind === 'article' ? Core.exportLatex(doc, opts) : Notes.tufteLatex(doc, Core, kind, opts), texName: safeFilename(doc.title, 'tex') };
    if (found.files.length) made.zip = Core.buildStoredZip(LatexBundle.entries(made.texName, made.tex, found.files));
    return made;
  }

  function exportLatexZip(kind, label, doc, made) {
    return exportTextFile({
      kind: kind, filename: safeFilename(doc.title, 'zip'), format: 'zip', mime: 'application/zip', label: label + ' with images', data: made.zip
    });
  }

  async function exportLatexFile() {
    closeAllPopoversExcept(null);
    if (state.sourceMode) toggleSourceMode();
    var doc = activeDoc();
    if (!doc) return '';
    var made = latexMade(doc, 'article');
    if (made.zip) return exportLatexZip('tex', 'LaTeX', doc, made);
    var tex = made.tex;
    var filename = made.texName;
    state.lastExport = { kind: 'tex', filename: filename, data: tex };

    if (window.electronAPI && typeof window.electronAPI.exportFile === 'function') {
      var res = await window.electronAPI.exportFile({
        format: 'tex',
        defaultName: filename,
        content: tex
      });
      if (res && !res.canceled) showToast('Exported LaTeX (.tex)');
      return tex;
    }

    if (isStandaloneWebApp()) {
      await shareFileOrDownload(filename, tex, 'application/x-tex;charset=utf-8', false);
    } else {
      triggerBrowserDownload(filename, tex, 'application/x-tex;charset=utf-8');
      showToast('Exported LaTeX (' + filename + ')');
    }
    return tex;
  }

  /** Writes text or bytes out as a file: Electron's save dialog, the share sheet in the installed app, or a download. */
  async function exportTextFile(file) {
    state.lastExport = { kind: file.kind, filename: file.filename, data: file.data };
    if (window.electronAPI && typeof window.electronAPI.exportFile === 'function') {
      var payload = { format: file.format, defaultName: file.filename };
      if (typeof file.data === 'string') payload.content = file.data;
      else payload.bytes = Array.from(file.data);
      var res = await window.electronAPI.exportFile(payload);
      if (res && !res.canceled) showToast('Exported ' + file.label);
    } else if (isStandaloneWebApp()) {
      await shareFileOrDownload(file.filename, file.data, file.mime, false);
    } else {
      triggerBrowserDownload(file.filename, file.data, file.mime);
      showToast('Exported ' + file.label + ' (' + file.filename + ')');
    }
    return file.data;
  }

  /** LaTeX for the Tufte book or handout class (writing help 14), beside the article. */
  async function exportTufteLatexFile(kind) {
    closeAllPopoversExcept(null);
    var doc = activeDoc();
    if (!doc) return '';
    var made = latexMade(doc, kind);
    if (made.zip) return exportLatexZip('tex-tufte-' + kind, 'LaTeX, Tufte ' + kind, doc, made);
    return exportTextFile({
      kind: 'tex-tufte-' + kind, filename: made.texName, format: 'tex', mime: 'application/x-tex;charset=utf-8',
      label: 'LaTeX, Tufte ' + kind, data: made.tex
    });
  }

  /*
   * PDF on the hosted app (writing help 14d; docs/adr/0006, "PDF from LaTeX"): signed in, and only
   * while GET /api/pdf says a compile worker answers, File offers PDF beside the LaTeX exports. The
   * page sends the same export (the .tex, or the zip with images/) and saves the PDF it gets back.
   * Opened as a file, signed out, or as the desktop or iPad build, none of it shows or is asked.
   */
  var pdfOffer = { userId: null, available: false };

  function showPdfOffer() {
    el('filePdfSection').classList.toggle('wo-hidden', !(pdfOffer.available && account.user));
  }

  function renderPdfForAccount() {
    var userId = account.user ? account.user.id : null;
    if (userId === pdfOffer.userId) return showPdfOffer();
    pdfOffer.userId = userId;
    pdfOffer.available = false;
    showPdfOffer();
    if (!userId) return null;
    state.pdfReady = LatexBundle.pdfAvailable(account.api).then(function (yes) {
      pdfOffer.available = yes;
      showPdfOffer();
    });
    return state.pdfReady;
  }

  async function exportPdfFile(kind) {
    closeAllPopoversExcept(null);
    var doc = activeDoc();
    if (!doc) return null;
    var made = latexMade(doc, kind);
    showToast('Making the PDF…');
    var got = await LatexBundle.requestPdf(fetch.bind(window), LatexBundle.pdfBody(made));
    if (!got.ok) {
      if (got.status === 401) serverSignedOut();
      showToast(got.message);
      return null;
    }
    return exportTextFile({
      kind: 'pdf', filename: LatexBundle.pdfName(made.texName, kind), format: 'pdf', mime: 'application/pdf', label: 'PDF', data: got.pdf
    });
  }

  /** One HTML page with the notes in its margin (writing help 14). */
  async function exportHtmlFile() {
    closeAllPopoversExcept(null);
    var doc = activeDoc();
    if (!doc) return '';
    return exportTextFile({
      kind: 'html', filename: safeFilename(doc.title, 'html'), format: 'html', mime: 'text/html;charset=utf-8',
      label: 'HTML', data: Notes.html(doc, Core, globalThis.WriteOnPublish.renderHtmlRuns)
    });
  }

  /**
   * The draft with what is still open in it as CriticMarkup (writing help WH14c): alternatives,
   * ghosted words, and side, margin and paragraph notes, for review in a tool that reads it.
   */
  async function exportCriticFile() {
    closeAllPopoversExcept(null);
    var doc = activeDoc();
    if (!doc) return '';
    return exportTextFile({
      kind: 'critic-md', filename: safeFilename(doc.title, 'critic.md'), format: 'md', mime: 'text/markdown;charset=utf-8',
      label: 'CriticMarkup', data: Critic.markdown(doc, Core, { paragraphNotes: draftOutline(doc).notes })
    });
  }

  var noteExports = {
    'export-tufte-book': function () { return exportTufteLatexFile('book'); },
    'export-tufte-handout': function () { return exportTufteLatexFile('handout'); },
    'export-html': exportHtmlFile,
    'export-critic-md': exportCriticFile
  };

  /* Side and margin notes (writing help 14) ------------------------------------------------- */

  function isNoteToken(t) {
    return t.kind === 'note';
  }

  /** The notes in a block's showing take, in order, each with where it sits in the raw text. */
  function noteTokensOf(blk) {
    return Core.parseInlineTokens(blk.variants[blk.activeVariant] || '').filter(isNoteToken);
  }

  function noteSpansOf(blockId) {
    return el('editorContainer').querySelectorAll('.wo-block[data-block-id="' + blockId + '"] .wo-editable .wo-note');
  }

  function openNotePopover(blockId, index) {
    var blk = findBlock(activeDoc(), blockId);
    var tok = blk ? noteTokensOf(blk)[index] : null;
    if (!tok) return;
    closeAllPopoversExcept('notePopover');
    state.noteTarget = { blockId: blockId, index: index };
    el('noteInput').value = tok.text;
    el('noteMarginCheck').checked = tok.style === 'margin';
    el('notePopover').classList.remove('wo-hidden');
    var span = noteSpansOf(blockId)[index];
    if (span) positionFloatingElement(el('notePopover'), span.getBoundingClientRect(), false);
    el('noteInput').focus();
  }

  /** The note editor's words and kind written back into the draft, or the note taken out (remove). */
  function applyNotePopover(remove) {
    var target = state.noteTarget;
    var blk = target ? findBlock(activeDoc(), target.blockId) : null;
    var tok = blk ? noteTokensOf(blk)[target.index] : null;
    if (!tok) return false;
    var raw = blk.variants[blk.activeVariant] || '';
    var note = remove ? '' : Notes.markup(el('noteMarginCheck').checked ? 'margin' : 'side', Notes.clean(el('noteInput').value));
    pushUndoSnapshot();
    blk.variants[blk.activeVariant] = raw.slice(0, tok.start) + note + raw.slice(tok.end);
    closeAllPopoversExcept(null);
    renderSingleBlock(blk.id);
    saveToStorage();
    return true;
  }

  /** The block, the words before and after, and the words selected, where a note goes. */
  function notePlace(blk, range) {
    var editable = el('editorContainer').querySelector('.wo-block[data-block-id="' + blk.id + '"] .wo-editable');
    if (editable && range && editable.contains(range.startContainer)) return splitEditableSelectionMarkdown(editable, range);
    return { beforeMd: blk.variants[blk.activeVariant] || '', selectedMd: '', afterMd: '' };
  }

  /**
   * A side or margin note around the selected words, or an empty one at the caret (else at the
   * paragraph's end), straight after the word before it; its editor opens.
   */
  function addNote(style, blockId, range) {
    var blk = findBlock(activeDoc(), blockId || state.activeBlockId);
    if (!blk || blk.type === 'hr') return null;
    var parts = notePlace(blk, range);
    var lead = parts.beforeMd.replace(/\s+$/, '');
    var gap = lead !== parts.beforeMd && /^[\p{L}\p{N}]/u.test(parts.afterMd) ? ' ' : '';
    pushUndoSnapshot();
    blk.variants[blk.activeVariant] = lead + Notes.markup(style, Notes.clean(parts.selectedMd)) + gap + parts.afterMd;
    el('selectionToolbar').classList.add('wo-hidden');
    state.selectionState = null;
    clearBrowserSelection();
    renderSingleBlock(blk.id);
    saveToStorage();
    openNotePopover(blk.id, Core.parseInlineTokens(lead).filter(isNoteToken).length);
    return blk.id;
  }

  function liveRange() {
    var sel = window.getSelection();
    return sel && sel.rangeCount ? sel.getRangeAt(0) : null;
  }

  function addNoteFromContext(style) {
    var t = state.contextTarget || {};
    var range = t.selectionInfo && !t.selectionInfo.multiBlock ? t.selectionInfo.range : t.caretRange;
    closeAllPopoversExcept(null);
    addNote(style, t.blockId, range);
  }

  /** A block set full width (the Tufte layouts' wide block) or back. */
  function toggleFullWidth(blockId) {
    var blk = findBlock(activeDoc(), blockId);
    if (!blk) return;
    pushUndoSnapshot();
    if (blk.fullwidth) delete blk.fullwidth;
    else blk.fullwidth = true;
    renderSingleBlock(blk.id);
    saveToStorage();
  }

  async function shareCleanMarkdown() {
    closeAllPopoversExcept(null);
    if (state.sourceMode) toggleSourceMode();
    var doc = activeDoc();
    if (!doc) return '';
    var clean = Tags.frontMatter(Tags.tagsOf(doc)) + Core.serializeCleanMarkdown(doc);
    var filename = safeFilename(doc.title, 'clean.md');
    state.lastExport = { kind: 'share-clean-md', filename: filename, data: clean };
    await shareFileOrDownload(filename, clean, 'text/markdown;charset=utf-8', true);
    return clean;
  }

  async function shareDocxFile() {
    closeAllPopoversExcept(null);
    if (state.sourceMode) toggleSourceMode();
    var doc = activeDoc();
    if (!doc) return null;
    var bytes = Core.exportDocxBytes(doc);
    var filename = safeFilename(doc.title, 'docx');
    state.lastExport = { kind: 'share-docx', filename: filename, data: bytes };
    await shareFileOrDownload(
      filename,
      bytes,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      true
    );
    return bytes;
  }

  async function copyToClipboard(text, toastMsg) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      }
      showToast(toastMsg || 'Copied to clipboard');
    } catch (_) {
      showToast(toastMsg || 'Ready');
    }
  }

  /* --------------------------------------------------------------------------
   * Drawers, Menus, Modals & Global Event Wiring
   * ------------------------------------------------------------------------*/

  var activeModalContext = null;

  function openAccessibleModal(modalId, triggerEl) {
    var modal = el(modalId);
    if (!modal) return;
    var app = el('appRoot');
    var inerted = [];
    if (app) {
      Array.prototype.forEach.call(app.children, function (child) {
        if (child !== modal && !child.hasAttribute('inert')) {
          child.setAttribute('inert', '');
          inerted.push(child);
        }
      });
    }
    // A dialog opened over another (the account over Settings, slice U10) was made inert with the
    // rest of the page when that one opened: it is lifted while this one is open.
    var wasInert = modal.hasAttribute('inert');
    modal.removeAttribute('inert');
    // A dialog opened from another (the brief from Publish Studio) hands back to it when it closes.
    activeModalContext = { id: modalId, trigger: triggerEl || document.activeElement, inerted: inerted, under: activeModalContext, wasInert: wasInert };
    modal.classList.remove('wo-hidden');
    if (modalId === 'settingsModal') showSelectedSettingsTab();
    var heading = modal.querySelector('h2');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus();
    } else {
      var first = modal.querySelector('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
      if (first) first.focus();
    }
  }

  function closeAccessibleModal(modalId) {
    var modal = el(modalId);
    if (modal) modal.classList.add('wo-hidden');
    var ctx = activeModalContext;
    if (ctx && ctx.id === modalId) {
      (ctx.inerted || []).forEach(function (node) { node.removeAttribute('inert'); });
      if (ctx.wasInert) modal.setAttribute('inert', '');
      activeModalContext = ctx.under || null;
      if (ctx.trigger && document.contains(ctx.trigger) && typeof ctx.trigger.focus === 'function') ctx.trigger.focus();
    }
  }

  // Command palette (Ctrl+K / Cmd+K): the registry in src/commands.js, grouped and fuzzy-matched.
  var palette = { results: [], index: -1 };

  function inFormField() {
    var ae = document.activeElement;
    return Boolean(ae) && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA');
  }

  /** A form field other than the source view's text area. */
  function inOtherFormField(ae) {
    var tag = ae ? ae.tagName : '';
    return tag === 'INPUT' || tag === 'SELECT' || (tag === 'TEXTAREA' && !state.sourceMode);
  }

  /** The focus or the selection is in one of the page's paragraphs. */
  function inPageText(ae) {
    if (ae && ae.classList && ae.classList.contains('wo-editable')) return true;
    return Boolean(state.selectionState && state.selectionState.editable);
  }

  /** Bold and Italic: in the page (or the source), never in another form field. */
  function canFormat() {
    var ae = document.activeElement;
    if (inOtherFormField(ae) || (ae && ae.classList && ae.classList.contains('wo-code'))) return false;
    return Boolean(state.sourceMode || state.multiBlockSelection || inPageText(ae));
  }

  /**
   * The blocks Quote acts on: those selected, else those `where` spans ({ blockId } or a
   * selection's { multiBlock, startBlockId, endBlockId }), else the caret's.
   */
  function quoteTargets(where) {
    var doc = activeDoc();
    var mb = getMultiSelectedBlockRange();
    if (mb && mb.blocks.length >= 2) return mb.blocks;
    var s = where || state.selectionState || { blockId: state.activeBlockId };
    var lo = findBlockIndex(doc, s.multiBlock ? s.startBlockId : s.blockId);
    var hi = s.multiBlock ? findBlockIndex(doc, s.endBlockId) : lo;
    if (lo === -1 || hi === -1) return [];
    return doc.blocks.slice(Math.min(lo, hi), Math.max(lo, hi) + 1);
  }

  /**
   * Quote (U5): the paragraphs under the caret or selection become quotes, or, when all already
   * are, paragraphs again. One undo step; the caret keeps its place in a single paragraph.
   */
  function toggleQuote(where) {
    toggleBlockType('quote', where);
  }

  /** Quote, Bulleted list and Numbered list: the paragraphs under the caret or selection become `kind`, or paragraphs when all already are. */
  function toggleBlockType(kind, where) {
    var blocks = quoteTargets(where);
    var next = Toolbar.blockToggle(blocks.map(function (b) { return b.type; }), kind);
    if (!next) return;
    var editable = blocks.length === 1 ? blockEditable(blocks[0].id) : null;
    var offset = editable ? caretOffsetIn(editable) : -1;
    pushUndoSnapshot();
    blocks.forEach(function (b) { if (b.type !== 'hr') Formats.retype(b, next); });
    Formats.settleStarts(activeDoc().blocks);
    if (state.multiBlockSelection) clearMultiBlockSelection();
    renderPageBlocks();
    if (offset !== -1) placeCaretAt(blockEditable(blocks[0].id), offset);
    else focusBlock(blocks[0].id, true);
    saveToStorage();
  }

  function blockEditable(blockId) {
    return el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"] .wo-editable');
  }

  // The `when` of each registered editing command (src/commands.js), as the app answers it.
  var commandConditions = {
    canUndo: function () { return !inFormField() && state.undoStack.length > 0; },
    canRedo: function () { return !inFormField() && state.redoStack.length > 0; },
    canFormat: canFormat,
    canQuote: function () { return !state.sourceMode && canFormat(); },
    altOpen: function () { return Boolean(state.altTarget); }
  };

  function commandHolds(name) {
    return Boolean(commandConditions[name] && commandConditions[name]());
  }

  /** Alt+[ / Alt+]: the open alternative, else the hovered one, else the caret's paragraph. */
  function flipTake(delta) {
    var target = state.altTarget;
    if (target) {
      if (target.mode === 'inline') cycleInlineAlt(target.blockId, target.altId, delta);
      else cycleBlockAlt(target.blockId, delta);
    } else if (state.hoveredAlt) {
      cycleInlineAlt(state.hoveredAlt.blockId, state.hoveredAlt.altId, delta);
    } else if (state.activeBlockId) {
      flipTakeInBlock(state.activeBlockId, delta);
    }
  }

  /** A paragraph's own takes if it has some, else its first inline alternative. */
  function flipTakeInBlock(blockId, delta) {
    var blk = findBlock(activeDoc(), blockId);
    if (blk && blk.variants.length > 1) {
      cycleBlockAlt(blk.id, delta);
      return;
    }
    var blockEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"]');
    var firstAlt = blockEl ? blockEl.querySelector('.wo-alt') : null;
    if (firstAlt) cycleInlineAlt(blockId, firstAlt.getAttribute('data-alt-id'), delta);
  }

  // The action each registered editing command runs (`run` in src/commands.js).
  var commandActions = {
    account: function () { openAccount(); },
    draftTags: openPageTags,
    undo: performUndo,
    redo: performRedo,
    inlineAlt: function () {
      var selInfo = state.selectionState || expandCaretToWordIfCollapsed();
      if (selInfo) makeInlineAltFromSelection(selInfo);
      else if (state.activeBlockId) openBlockAltPopover(state.activeBlockId);
    },
    paragraphAlt: function () {
      if (state.activeBlockId) openBlockAltPopover(state.activeBlockId);
    },
    ghost: ghostSelectionOrActiveBlock,
    sweep: function () { sweepSelectionOrBlockToOverflow(); },
    bold: function () { toggleFormatOnSelection('**'); },
    italic: function () { toggleFormatOnSelection('*'); },
    quote: function () { toggleQuote(); },
    link: function () { startLink(); },
    settle: function () { settleActiveAlt(false); },
    flipPrevious: function () { flipTake(-1); },
    flipNext: function () { flipTake(1); },
    viewModeNext: function () { setViewMode(ViewMode.next(currentViewMode(), state.settings.skimView)); },
    ideaTools: function () { openIdeas(); },
    viewModeWrite: function () { setViewMode('write'); },
    viewModeEdits: function () { setViewMode('edits'); },
    viewModeReview: function () { setViewMode('review'); },
    labGuide: function () { openLabGuideOverlay(true); },
    overflowExtras: function () { openOverflowExtras(true); },
    sideNote: function () { addNote('side', state.activeBlockId, liveRange()); },
    marginNote: function () { addNote('margin', state.activeBlockId, liveRange()); },
    fullWidth: function () { if (state.activeBlockId) toggleFullWidth(state.activeBlockId); },
    revisionPass: openRevisionPass,
    readersReport: openReadersReport,
    tour: replayTour,
    tutorial: openTutorialDraft
  };

  /**
   * Esc leaves focus mode when there is nothing else for it to close: no dialog, menu, popover,
   * selection toolbar or blocks selected.
   */
  function escapeLeavesFocus() {
    if (state.settings.chrome !== 'minimal' || activeModalContext || state.multiBlockSelection) return false;
    var open = ['fileMenu', 'toolsMenu', 'statsPopover', 'altPopover', 'ghostPopover', 'imagePopover', 'mathPopover', 'linkPopover', 'notePopover', 'blockMenu', 'contextMenu', 'labGuideOverlay', 'selectionToolbar', 'settingsModal', 'publishModal', 'blindSettleModal'].filter(function (id) {
      return el(id) && !el(id).classList.contains('wo-hidden');
    });
    return open.length === 0;
  }

  /** Run a command: open its draft, run its action, or click each of its controls in turn. */
  function runCommand(cmd) {
    if (cmd.draftId) {
      switchDraft(cmd.draftId);
      return;
    }
    if (cmd.run) {
      commandActions[cmd.run]();
      return;
    }
    cmd.controls.forEach(function (id) {
      if (el(id)) el(id).click();
    });
  }

  /**
   * Buttons that name a command (`data-command`, Midnight blue's focus icons, slice 15c) run it
   * from the registry, and take their label and tooltip from it.
   */
  function bindCommandButtons() {
    // His count line turns the marks on, as the three dots do (slice 15d): since slice 16 both
    // step through the view modes. It keeps its own text. On a phone in Midnight blue a tap shows
    // the full count instead (U19).
    el('minCountText').addEventListener('click', onFocusCountTap);
    if (typeof window.matchMedia === 'function') {
      var countMq = window.matchMedia(FOCUS_PHONE_QUERY);
      if (typeof countMq.addEventListener === 'function') countMq.addEventListener('change', syncFocusCountTitle);
    }
    Array.prototype.forEach.call(document.querySelectorAll(VIEW_MODE_RADIOS), function (btn) {
      btn.addEventListener('click', function () { setViewMode(btn.getAttribute('data-mode')); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-command]'), function (btn) {
      var cmd = Commands.COMMANDS.filter(function (c) { return c.id === btn.getAttribute('data-command'); })[0];
      if (!btn.hasAttribute('aria-label')) btn.setAttribute('aria-label', cmd.label);
      btn.title = cmd.keys ? cmd.label + ' (' + shortcutLabel(cmd.keys) + ')' : cmd.label;
      btn.addEventListener('click', function () { runCommand(cmd); });
    });
    renderViewMode(currentViewMode());
  }

  /** A shortcut's label on this platform: Ctrl+… or the macOS symbols. */
  function shortcutLabel(keys) {
    return Commands.keyLabel(keys, Commands.isMac(navigator.platform));
  }

  /**
   * Write each shortcut beside the controls that run or show it, from the registry (the browser's
   * own keys included): into a menu item's <kbd>, or at the end of a button's tooltip.
   */
  function labelShortcuts() {
    Commands.keyLabels(Commands.COMMANDS).forEach(function (entry) {
      var node = el(entry.control);
      if (!node) return;
      var label = shortcutLabel(entry.keys);
      var kbd = node.querySelector('kbd');
      if (kbd) kbd.textContent = label;
      else if (node.title && node.title.indexOf('(' + label + ')') === -1) {
        node.title = node.title + ' (' + label + ')';
      }
    });
  }

  /** Show one section of Settings and mark its place in the section list. */
  function showSettingsSection(tab) {
    var tabs = el('settingsSections').querySelectorAll('[role="tab"]');
    for (var i = 0; i < tabs.length; i += 1) {
      var on = tabs[i] === tab;
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
      tabs[i].tabIndex = on ? 0 : -1;
      el(tabs[i].getAttribute('aria-controls')).classList.toggle('wo-hidden', !on);
    }
    if (tab.id === 'settingsTab-account') refreshAccountTab();
    showSelectedSettingsTab();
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

  /** "Skip to the page": the caret at the start of the first paragraph, or of the first block if none is one. */
  function skipToPage() {
    var blocks = activeDoc().blocks;
    var first = blocks.filter(function (b) { return b.type === 'p'; })[0] || blocks[0];
    focusBlock(first.id, false);
  }

  function bindSettingsSections() {
    var list = el('settingsSections');
    list.addEventListener('click', function (ev) {
      var tab = ev.target.closest('[role="tab"]');
      if (tab) showSettingsSection(tab);
    });
    list.addEventListener('keydown', function (ev) {
      var tabs = Array.prototype.slice.call(list.querySelectorAll('[role="tab"]:not(.wo-hidden)'));
      var next = SettingsView.tabAfter(tabs.indexOf(ev.target), tabs.length, ev.key);
      if (next === -1) return;
      ev.preventDefault();
      showSettingsSection(tabs[next]);
      tabs[next].focus();
    });
    el('settingsPublishBtn').addEventListener('click', function () {
      closeAccessibleModal('settingsModal');
      el('publishModalBtn').click();
    });
    el('settingsBackupBtn').addEventListener('click', backupAllDrafts);
  }

  /** The Shortcuts list in Settings: every registered shortcut, each key once. */
  function renderShortcutsList() {
    var list = el('shortcutsList');
    if (!list) return;
    list.textContent = '';
    Commands.shortcuts(Commands.COMMANDS).forEach(function (item) {
      var row = document.createElement('li');
      row.className = 'wo-shortcut-row';
      var label = document.createElement('span');
      label.textContent = item.label;
      row.appendChild(label);
      var keys = document.createElement('span');
      keys.className = 'wo-shortcut-keys';
      item.keys.forEach(function (k) {
        var kbd = document.createElement('kbd');
        kbd.textContent = shortcutLabel(k);
        keys.appendChild(kbd);
      });
      row.appendChild(keys);
      list.appendChild(row);
    });
  }

  function paletteOption(cmd, n, mac) {
    var opt = document.createElement('div');
    opt.id = 'paletteOpt' + n;
    opt.className = 'wo-palette-item';
    opt.setAttribute('role', 'option');
    var label = document.createElement('span');
    label.className = 'wo-palette-label';
    label.textContent = cmd.label;
    opt.appendChild(label);
    if (cmd.hint) {
      var hint = document.createElement('small');
      hint.className = 'wo-palette-hint';
      hint.textContent = cmd.hint;
      opt.appendChild(hint);
    }
    if (cmd.keys) {
      var kbd = document.createElement('kbd');
      kbd.textContent = Commands.keyLabel(cmd.keys, mac);
      opt.appendChild(kbd);
    }
    opt.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
    opt.addEventListener('click', function () { runPaletteItem(n); });
    return opt;
  }

  function renderPalette() {
    var holds = Object.assign({}, state.settings, { clearWriting: Brief.checksOn(ensureDocMeta(activeDoc())), hosted: account.hosted });
    var listed = Commands.paletteCommands(Commands.COMMANDS, holds).concat(Commands.draftCommands(Shelf.live(state.docs).map(function (d) {
      return { id: d.id, title: Shelf.title(d.title) };
    }), state.activeDocId));
    var groups = Commands.search(listed, el('paletteInput').value);
    var mac = Commands.isMac(navigator.platform);
    var list = el('paletteList');
    var n = 0;
    list.textContent = '';
    palette.results = Commands.flatten(groups);
    palette.index = palette.results.length ? 0 : -1;
    groups.forEach(function (g) {
      var box = document.createElement('div');
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', g.group);
      var head = document.createElement('div');
      head.className = 'wo-palette-group-label';
      head.setAttribute('aria-hidden', 'true');
      head.textContent = g.group;
      box.appendChild(head);
      g.items.forEach(function (cmd) {
        box.appendChild(paletteOption(cmd, n, mac));
        n += 1;
      });
      list.appendChild(box);
    });
    if (!n) {
      var empty = document.createElement('div');
      empty.className = 'wo-palette-empty';
      empty.textContent = 'No matching commands';
      list.appendChild(empty);
    }
    markPaletteChoice();
  }

  function markPaletteChoice() {
    var chosen = null;
    Array.prototype.forEach.call(el('paletteList').querySelectorAll('[role="option"]'), function (opt, i) {
      var on = i === palette.index;
      opt.setAttribute('aria-selected', on ? 'true' : 'false');
      opt.classList.toggle('is-selected', on);
      if (on) chosen = opt;
    });
    if (chosen) {
      el('paletteInput').setAttribute('aria-activedescendant', chosen.id);
      if (typeof chosen.scrollIntoView === 'function') chosen.scrollIntoView({ block: 'nearest' });
    } else {
      el('paletteInput').removeAttribute('aria-activedescendant');
    }
  }

  function togglePalette() {
    var isOpen = activeModalContext && activeModalContext.id === 'commandPalette';
    if (isOpen) {
      closeAccessibleModal('commandPalette');
      return;
    }
    if (activeModalContext) return;
    closeAllPopoversExcept(null);
    el('paletteInput').value = '';
    renderPalette();
    openAccessibleModal('commandPalette', document.activeElement);
    el('paletteInput').focus();
  }

  function runPaletteItem(index) {
    var cmd = palette.results[index];
    if (!cmd) return;
    closeAccessibleModal('commandPalette');
    runCommand(cmd);
  }

  function onPaletteKeydown(ev) {
    var delta = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
    if (delta) {
      ev.preventDefault();
      palette.index = Commands.step(palette.index, delta, palette.results.length);
      markPaletteChoice();
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      runPaletteItem(palette.index);
    }
  }

  // Find and replace (Ctrl+F / Ctrl+H): the matching runs on the working Markdown in src/find.js.
  var finder = { matches: [], index: -1 };

  function findOptions() {
    return {
      caseSensitive: el('findCase').checked,
      wholeWord: el('findWord').checked,
      alternatives: el('findAlts').checked,
      ghosts: el('findGhosts').checked
    };
  }

  /** The text nodes of an element's shown words, leaving out equations, images and the zero-width spaces round markup. */
  function shownTextNodes(node, out) {
    if (!node) return out;
    if (node.nodeType === 3) {
      if (node.nodeValue !== '\u200B') out.push(node);
    } else if (node.nodeType === 1 && !node.matches('.wo-math, .wo-inline-image, .wo-note')) {
      Array.prototype.forEach.call(node.childNodes, function (c) { shownTextNodes(c, out); });
    }
    return out;
  }

  /** The text nodes of a run of words (Find.pagePlace): after the n-th alternative or ghost, or in its shown take. */
  function runTextNodes(editable, place) {
    var n = 0;
    var out = [];
    Array.prototype.forEach.call(editable.childNodes, function (child) {
      var isMarkup = child.nodeType === 1 && child.matches('.wo-alt, .wo-ghost');
      if (isMarkup && place.inMarkup && n === place.markup) shownTextNodes(child.querySelector('.wo-alt-label'), out);
      if (!isMarkup && !place.inMarkup && n === place.markup) shownTextNodes(child, out);
      if (isMarkup) n += 1;
    });
    return out;
  }

  /** The node and offset at the given count of shown characters into a run; an end may sit at a node's end. */
  function pointIn(nodes, offset, isEnd) {
    var left = offset;
    for (var i = 0; i < nodes.length; i += 1) {
      var len = nodes[i].nodeValue.length;
      if (left < len || (isEnd && left === len)) return { node: nodes[i], offset: left };
      left -= len;
    }
    return null;
  }

  /** The match's words on the page as a Range, or null when the page doesn't show them as such. */
  function findMatchRange(m) {
    var doc = activeDoc();
    var b = doc && doc.blocks[m.blockIndex];
    var place = b ? Find.pagePlace(b.variants[m.variant], m) : null;
    var editable = place && el('editorContainer').querySelector('.wo-editable[data-block-id="' + m.blockId + '"]');
    if (!editable) return null;
    var nodes = runTextNodes(editable, place);
    var start = pointIn(nodes, place.start, false);
    var end = pointIn(nodes, place.end, true);
    if (!start || !end) return null;
    var range = document.createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
    return range;
  }

  function highlightOf(ranges) {
    var h = new window.Highlight();
    ranges.forEach(function (r) { h.add(r); });
    return h;
  }

  /**
   * Mark the current match's words, and the others more quietly, with the CSS Custom Highlight
   * API; without it, select the current match's words (unless `stay`: the author is typing).
   */
  function paintFindMatches(stay) {
    var registry = window.CSS && window.CSS.highlights;
    var current = [];
    var others = [];
    finder.matches.forEach(function (m, i) {
      var range = findMatchRange(m);
      if (range) (i === finder.index ? current : others).push(range);
    });
    if (registry && typeof window.Highlight === 'function') {
      registry.delete('wo-find-current');
      registry.delete('wo-find-match');
      if (!finder.matches.length) return;
      registry.set('wo-find-current', highlightOf(current));
      registry.set('wo-find-match', highlightOf(others));
    } else if (current.length && !stay) {
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(current[0]);
    }
  }

  /** Mark the current match and its block, bring it into view (unless `stay`), and say which one it is. */
  function showFindMatch(stay) {
    Array.prototype.forEach.call(document.querySelectorAll('.wo-find-current'), function (n) {
      n.classList.remove('wo-find-current');
    });
    el('findCount').textContent = Find.countLabel(el('findInput').value, finder.matches, finder.index);
    paintFindMatches(stay);
    var m = finder.matches[finder.index];
    var node = m ? el('editorContainer').querySelector('.wo-block[data-block-id="' + m.blockId + '"]') : null;
    if (!node) return;
    node.classList.add('wo-find-current');
    if (!stay && typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'center' });
  }

  var FIND_REFRESH_MS = 250;

  /** With the find bar open, search again once the author pauses: the count and highlights follow the page. */
  function scheduleFindRefresh() {
    if (el('findBar').classList.contains('wo-hidden')) return;
    clearTimeout(finder.refreshTimer);
    finder.refreshTimer = setTimeout(refreshFind, FIND_REFRESH_MS);
  }

  /** Search the changed page again, keeping the current match, without moving the page or the caret. */
  function refreshFind() {
    var doc = activeDoc();
    if (!doc || el('findBar').classList.contains('wo-hidden')) return;
    var previous = finder.matches[finder.index];
    finder.matches = Find.find(doc.blocks, el('findInput').value, findOptions());
    finder.index = Find.keep(finder.matches, previous);
    showFindMatch(true);
  }

  /** Search the draft again; the current match is the first one in startBlockId, if given. */
  function runFind(startBlockId) {
    var doc = activeDoc();
    finder.matches = doc ? Find.find(doc.blocks, el('findInput').value, findOptions()) : [];
    var at = finder.matches.findIndex(function (m) { return m.blockId === startBlockId; });
    finder.index = finder.matches.length ? Math.max(0, at) : -1;
    showFindMatch();
  }

  function stepFind(delta) {
    finder.index = Find.step(finder.index, delta, finder.matches.length);
    showFindMatch();
  }

  /** The words selected in a paragraph, and that paragraph, or null. */
  function selectedWords() {
    var sel = window.getSelection && window.getSelection();
    var text = sel && sel.rangeCount ? sel.toString() : '';
    if (!text.trim() || /\n/.test(text)) return null;
    var node = sel.getRangeAt(0).startContainer;
    var editable = (node.nodeType === 1 ? node : node.parentElement).closest('.wo-editable');
    return editable ? { text: text, blockId: editable.getAttribute('data-block-id') } : null;
  }

  function openFindBar(withReplace) {
    if (state.sourceMode) toggleSourceMode();
    closeAllPopoversExcept(null);
    var picked = selectedWords();
    if (picked) el('findInput').value = picked.text;
    el('findBar').classList.remove('wo-hidden');
    el('findReplaceRow').classList.toggle('wo-hidden', !withReplace);
    runFind(picked ? picked.blockId : null);
    el('findInput').focus();
    el('findInput').select();
  }

  function closeFindBar() {
    var m = finder.matches[finder.index];
    el('findBar').classList.add('wo-hidden');
    finder.matches = [];
    finder.index = -1;
    showFindMatch();
    if (m) focusBlock(m.blockId, false);
  }

  /** Replace matches in one step of the app's undo. */
  function applyReplace(matches) {
    var doc = activeDoc();
    if (!doc || !matches.length) return;
    pushUndoSnapshot();
    doc.blocks = Find.replace(doc.blocks, matches, el('replaceInput').value);
    renderPageBlocks();
    saveToStorage();
  }

  function replaceCurrent() {
    var m = finder.matches[finder.index];
    if (!m) return;
    applyReplace([m]);
    runFind();
    finder.index = Find.indexAfter(finder.matches, m, el('replaceInput').value.length);
    showFindMatch();
  }

  function replaceAllMatches() {
    var n = finder.matches.length;
    applyReplace(finder.matches);
    runFind();
    if (n) showToast('Replaced ' + n + (n === 1 ? ' match' : ' matches'));
  }

  function onFindKeydown(ev) {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      closeFindBar();
      return;
    }
    if (ev.key !== 'Enter' || ev.target.type !== 'text') return;
    ev.preventDefault();
    if (ev.target.id === 'replaceInput') replaceCurrent();
    else stepFind(ev.shiftKey ? -1 : 1);
  }

  function wireFindBar() {
    el('menuFind').addEventListener('click', function () { openFindBar(false); });
    el('menuReplace').addEventListener('click', function () { openFindBar(true); });
    el('findInput').addEventListener('input', function () { runFind(null); });
    ['findCase', 'findWord', 'findAlts', 'findGhosts'].forEach(function (id) {
      el(id).addEventListener('change', function () { runFind(null); });
    });
    el('findNextBtn').addEventListener('click', function () { stepFind(1); });
    el('findPrevBtn').addEventListener('click', function () { stepFind(-1); });
    el('findCloseBtn').addEventListener('click', closeFindBar);
    el('replaceBtn').addEventListener('click', replaceCurrent);
    el('replaceAllBtn').addEventListener('click', replaceAllMatches);
    el('findBar').addEventListener('keydown', onFindKeydown);
  }

  function handleModalTab(ev) {
    if (!activeModalContext || ev.key !== 'Tab') return false;
    var modal = el(activeModalContext.id);
    if (!modal || modal.classList.contains('wo-hidden')) return false;
    var focusable = Array.prototype.filter.call(
      modal.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'),
      function (node) { return node.offsetParent !== null; }
    );
    if (!focusable.length) return false;
    var first = focusable[0], last = focusable[focusable.length - 1];
    if (ev.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
      ev.preventDefault(); last.focus(); return true;
    }
    if (!ev.shiftKey && document.activeElement === last) {
      ev.preventDefault(); first.focus(); return true;
    }
    return false;
  }

  var POPOVER_IDS = ['fileMenu', 'toolsMenu', 'statsPopover', 'altPopover', 'ghostPopover', 'imagePopover', 'mathPopover', 'linkPopover', 'notePopover', 'blockMenu', 'contextMenu', 'labGuideOverlay'];

  function closeAllPopoversExcept(keepId) {
    POPOVER_IDS.forEach(
      function (id) {
        if (id !== keepId) {
          var node = el(id);
          if (node) {
            node.classList.add('wo-hidden');
            var controller = el(MENU_CONTROLLERS[id]);
            if (controller) controller.setAttribute('aria-expanded', 'false');
          }
        }
      }
    );
    if (!TOPBAR_MENUS[keepId]) {
      restoreFloatingMenusToTopbar();
    }
    if (keepId !== 'altPopover') {
      state.altTarget = null;
    }
    if (keepId !== 'ghostPopover') state.ghostTarget = null;
    if (keepId !== 'imagePopover') state.imageTarget = null;
    if (keepId !== 'mathPopover') state.mathTarget = null;
    if (keepId !== 'linkPopover') state.linkTarget = null;
    if (keepId !== 'notePopover') state.noteTarget = null;
    if (keepId !== 'blockMenu') state.blockMenuId = null;
    if (keepId !== 'contextMenu') state.contextTarget = null;
  }

  /** A menu's items that can be reached: enabled, and not in a hidden section (File's Share). */
  function shownMenuItems(menu) {
    return Array.prototype.filter.call(menu.querySelectorAll('button:not([disabled]), [role="menuitem"]'), function (item) {
      return !item.parentElement.closest('.wo-hidden:not(.wo-menu)');
    });
  }

  function wireAccessibleMenu(buttonId, menuId) {
    var button = el(buttonId), menu = el(menuId);
    if (!button || !menu) return;
    button.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (menu.classList.contains('wo-hidden')) button.click();
        var items = shownMenuItems(menu);
        if (items.length) items[ev.key === 'ArrowUp' ? items.length - 1 : 0].focus();
      }
    });
    menu.addEventListener('keydown', function (ev) {
      var items = shownMenuItems(menu);
      if (!items.length) return;
      var idx = items.indexOf(document.activeElement);
      if (ev.key === 'Escape') {
        ev.preventDefault(); closeAllPopoversExcept(null); button.focus(); return;
      }
      if (ev.key === 'Home' || ev.key === 'End' || ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (ev.key === 'Home') idx = 0;
        else if (ev.key === 'End') idx = items.length - 1;
        else if (ev.key === 'ArrowDown') idx = (idx + 1 + items.length) % items.length;
        else idx = (idx - 1 + items.length) % items.length;
        items[idx].focus();
      }
    });
  }

  /* --------------------------------------------------------------------------
   * Custom Right-Click Context Menu (Write_On + Text + Expandable Browser Menu)
   * ------------------------------------------------------------------------*/

  async function writeClipboard(text) {
    var val = String(text == null ? '' : text);
    state.internalClipboard = val;
    try {
      if (window.electronAPI && typeof window.electronAPI.writeClipboardText === 'function') {
        await window.electronAPI.writeClipboardText(val);
        return true;
      }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(val);
        return true;
      }
    } catch (_) {
      // internalClipboard fallback remains set
    }
    return true;
  }

  async function readClipboard() {
    try {
      if (window.electronAPI && typeof window.electronAPI.readClipboardText === 'function') {
        return await window.electronAPI.readClipboardText();
      }
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        var txt = await navigator.clipboard.readText();
        if (txt !== undefined && txt !== null) return txt;
      }
    } catch (_) {
      // fall back to internalClipboard
    }
    return state.internalClipboard || '';
  }

  function truncateLabel(str, maxLen) {
    var clean = String(str || '').trim().replace(/\s+/g, ' ');
    if (clean.length <= maxLen) return clean;
    return clean.slice(0, maxLen - 1) + '…';
  }

  function clampContextMenuPosition(x, y) {
    var menu = el('contextMenu');
    if (!menu) return;
    var vw = window.innerWidth || 1024;
    var vh = window.innerHeight || 768;
    var w = menu.offsetWidth || 288;
    var h = menu.offsetHeight || 420;
    var left = Math.max(8, Math.min(x, vw - w - 8));
    var top = Math.max(8, Math.min(y, vh - h - 8));
    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(top) + 'px';
  }

  function getCaretRangeFromPoint(x, y) {
    try {
      if (typeof document.caretRangeFromPoint === 'function') {
        return document.caretRangeFromPoint(x, y);
      }
      if (typeof document.caretPositionFromPoint === 'function') {
        var pos = document.caretPositionFromPoint(x, y);
        if (pos && pos.offsetNode) {
          var r = document.createRange();
          r.setStart(pos.offsetNode, pos.offset);
          r.collapse(true);
          return r;
        }
      }
    } catch (_) {
      // ignore
    }
    return null;
  }

  function buildSpellcheckDocWords(doc) {
    var counts = {};
    if (!doc || !Array.isArray(doc.blocks)) return counts;
    for (var i = 0; i < doc.blocks.length; i += 1) {
      var b = doc.blocks[i];
      if (!b || b.ghosted || b.type === 'hr') continue;
      var raw = b.variants[Math.max(0, Math.min(b.activeVariant || 0, b.variants.length - 1))] || '';
      var plain = Core.stripMarkdownFormatting(Core.resolveInlineClean(raw));
      var matches = plain.match(/[A-Za-z'\u2019-]{2,}/g) || [];
      for (var m = 0; m < matches.length; m += 1) {
        var key = matches[m].replace(/\u2019/g, "'").toLowerCase();
        counts[key] = (counts[key] || 0) + 1;
      }
    }
    return counts;
  }

  function isRangeAtSentenceStart(range, editableEl) {
    if (!range || !editableEl) return false;
    try {
      var pre = document.createRange();
      pre.selectNodeContents(editableEl);
      pre.setEnd(range.startContainer, range.startOffset);
      var before = pre.toString().replace(/[\s"'\u201C\u2018([]+$/, '');
      if (!before) return true;
      return /[.!?]$/.test(before);
    } catch (_) {
      return false;
    }
  }

  function getSingleWordSpellTarget(selInfo, wordInfo) {
    var src = null;
    if (selInfo && !selInfo.multiBlock && selInfo.range && selInfo.editable) {
      var trimmed = String(selInfo.text || '').trim();
      var cleaned = trimmed
        .replace(/^["'\u201C\u2018([{<\u2014\u2013.,;:!?…]+/, '')
        .replace(/["'\u201D\u2019)\]}>\u2014\u2013.,;:!?…]+$/, '');
      if (cleaned && /^[A-Za-z][A-Za-z'\u2019-]{1,48}$/.test(cleaned) && !/\s/.test(trimmed)) {
        src = {
          blockId: selInfo.blockId,
          text: cleaned,
          range: selInfo.range.cloneRange(),
          editable: selInfo.editable
        };
      }
    } else if (wordInfo && wordInfo.range && wordInfo.editable) {
      var wClean = String(wordInfo.text || '')
        .replace(/^["'\u201C\u2018([{<\u2014\u2013.,;:!?…]+/, '')
        .replace(/["'\u201D\u2019)\]}>\u2014\u2013.,;:!?…]+$/, '');
      if (wClean && /^[A-Za-z][A-Za-z'\u2019-]{1,48}$/.test(wClean)) {
        src = {
          blockId: wordInfo.blockId,
          text: wClean,
          range: wordInfo.range.cloneRange(),
          editable: wordInfo.editable
        };
      }
    }
    if (src) {
      src.sentenceStart = isRangeAtSentenceStart(src.range, src.editable);
    }
    return src;
  }

  function replaceContextSpellWord(target, replacement) {
    if (!target || !target.spellTarget || !replacement) return false;
    var st = target.spellTarget;
    var doc = activeDoc();
    var blk = findBlock(doc, st.blockId || target.blockId);
    if (!blk || !st.range || !st.editable) return false;
    pushUndoSnapshot();
    var range = st.range.cloneRange();
    var origSlice = range.toString();
    var leadPunct = (origSlice.match(/^["'\u201C\u2018([{<\u2014\u2013.,;:!?…]+/) || [''])[0];
    var trailPunct = (origSlice.match(/["'\u201D\u2019)\]}>\u2014\u2013.,;:!?…]+$/) || [''])[0];
    var finalText = leadPunct + replacement + trailPunct;
    range.deleteContents();
    var tn = document.createTextNode(finalText);
    range.insertNode(tn);
    try {
      var sel = window.getSelection();
      if (sel) {
        var collapsed = document.createRange();
        collapsed.setStart(tn, finalText.length);
        collapsed.collapse(true);
        sel.removeAllRanges();
        sel.addRange(collapsed);
      }
    } catch (_) {
      // ignore
    }
    blk.variants[blk.activeVariant] = serializeEditableDom(st.editable);
    renderSingleBlock(blk.id);
    refreshStatsAndLabIndicators();
    saveToStorage();
    showToast('Replaced with "' + replacement + '"');
    return true;
  }

  function renderContextSpellSection(target) {
    var sec = el('ctxSpellSection');
    var listEl = el('ctxSpellSuggestionsList');
    if (!sec || !listEl) return;
    listEl.innerHTML = '';

    var spellOn = state.settings.spellcheck !== false;
    if (!spellOn || !target || !target.spellTarget || target.altSpan || target.ghostSpan) {
      sec.classList.add('wo-hidden');
      return;
    }

    var wordText = target.spellTarget.text;
    var lowWord = wordText.replace(/\u2019/g, "'").toLowerCase();
    var suggestions = [];
    var seenSug = {};

    function pushSug(s) {
      var val = String(s || '').trim();
      var k = val.toLowerCase();
      if (!val || k === lowWord || seenSug[k]) return;
      seenSug[k] = true;
      suggestions.push(val);
    }

    var nativeSpell = state.pendingElectronSpell;
    var hasNativeMatch = Boolean(
      nativeSpell &&
      nativeSpell.at &&
      Date.now() - nativeSpell.at < 1500 &&
      String(nativeSpell.misspelledWord || nativeSpell.word || '').replace(/\u2019/g, "'").toLowerCase() === lowWord
    );
    if (hasNativeMatch && Array.isArray(nativeSpell.suggestions)) {
      nativeSpell.suggestions.forEach(pushSug);
    }

    var checker = globalThis.WriteOnSpellcheck;
    var checkRes = checker && typeof checker.checkWord === 'function'
      ? checker.checkWord(wordText, {
          customWords: state.settings.customDictionary || [],
          ignoredWords: state.ignoredSpellWords || {},
          docWords: buildSpellcheckDocWords(activeDoc()),
          sentenceStart: Boolean(target.spellTarget.sentenceStart),
          maxSuggestions: 5
        })
      : { misspelled: false, suggestions: [] };

    if (Array.isArray(checkRes.suggestions)) {
      checkRes.suggestions.forEach(pushSug);
    }

    if (!suggestions.length && !checkRes.misspelled && !hasNativeMatch) {
      sec.classList.add('wo-hidden');
      return;
    }

    suggestions.slice(0, 5).forEach(function (sug) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-menu-item wo-ctx-spell-suggestion';
      var strong = document.createElement('strong');
      strong.textContent = sug;
      btn.appendChild(strong);
      btn.addEventListener('click', function () {
        var t = state.contextTarget;
        closeAllPopoversExcept(null);
        replaceContextSpellWord(t, sug);
      });
      listEl.appendChild(btn);
    });

    if (el('ctxSpellAddDictLabel')) {
      el('ctxSpellAddDictLabel').textContent = 'Add "' + truncateLabel(wordText, 20) + '" to Dictionary';
    }
    sec.classList.remove('wo-hidden');
    if (typeof target.x === 'number' && typeof target.y === 'number') {
      clampContextMenuPosition(target.x, target.y);
    }
  }

  /** The words the right-click menu's ?? would ask about: the alternative's take, the selection, the word, or the paragraph. */
  function contextSuggestText(altSpan, selInfo, wordInfo, blk) {
    if (altSpan) return altSpan.querySelector('.wo-alt-label').textContent;
    if (selInfo && !selInfo.multiBlock) return selInfo.text;
    if (wordInfo) return wordInfo.text;
    return Core.resolveInlineClean(blk.variants[blk.activeVariant]);
  }

  function openContextMenu(ev) {
    var hasNativeMenuApi = Boolean(window.electronAPI && typeof window.electronAPI.showNativeContextMenu === 'function');
    if (ev.shiftKey) {
      if (hasNativeMenuApi) {
        ev.preventDefault();
        window.electronAPI.showNativeContextMenu({ x: ev.clientX, y: ev.clientY });
      }
      return;
    }
    if (ev.target && ev.target.closest && ev.target.closest('.js-native-ctx-passthrough')) {
      closeAllPopoversExcept(null);
      return;
    }
    if (touchMode() && !ev.fromMore) {
      // A long-press (slice M1): the compact selection toolbar, not the full menu over the words.
      ev.preventDefault();
      closeAllPopoversExcept(null);
      updateSelectionToolbar();
      setTimeout(updateSelectionToolbar, 0);
      return;
    }
    el('contextMenu').classList.toggle('is-touch', touchMode());
    if (state.bypassNextContextMenu) {
      state.bypassNextContextMenu = false;
      if (hasNativeMenuApi) {
        ev.preventDefault();
        window.electronAPI.showNativeContextMenu({ x: ev.clientX, y: ev.clientY });
      }
      return;
    }

    var pageView = el('pageView');
    if (state.sourceMode || !pageView || pageView.classList.contains('wo-hidden')) return;

    ev.preventDefault();
    closeAllPopoversExcept('contextMenu');

    var doc = activeDoc();
    if (!doc) return;

    var targetNode = ev.target && ev.target.nodeType === 3 ? ev.target.parentElement : ev.target;
    var blockEl = targetNode && targetNode.closest ? targetNode.closest('.wo-block') : null;
    if (!blockEl && state.activeBlockId) {
      blockEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + state.activeBlockId + '"]');
    }
    if (!blockEl) {
      blockEl = el('editorContainer').querySelector('.wo-block');
    }
    var blockId = blockEl ? blockEl.getAttribute('data-block-id') : (doc.blocks[0] && doc.blocks[0].id);
    var blk = findBlock(doc, blockId);
    if (!blk) return;

    state.activeBlockId = blockId;

    var altSpan = targetNode && targetNode.closest ? targetNode.closest('.wo-alt') : null;
    var ghostSpan = targetNode && targetNode.closest ? targetNode.closest('.wo-ghost') : null;
    var altId = altSpan ? altSpan.getAttribute('data-alt-id') : null;
    var ghostId = ghostSpan ? ghostSpan.getAttribute('data-ghost-id') : null;

    var selInfo = null;
    var wordInfo = null;
    var caretRange = null;
    var mbRange = getMultiSelectedBlockRange();

    if (mbRange && mbRange.blocks.length >= 2) {
      var mbEditable = el('editorContainer').querySelector('.wo-block[data-block-id="' + mbRange.blocks[0].id + '"] .wo-editable');
      selInfo = {
        multiBlock: true,
        blockId: mbRange.blocks[0].id,
        startBlockId: mbRange.blocks[0].id,
        endBlockId: mbRange.blocks[mbRange.blocks.length - 1].id,
        text: getMultiSelectedText(true),
        range: null,
        editable: mbEditable
      };
      blockId = selInfo.blockId;
      blk = mbRange.blocks[0];
    }

    var sel = !selInfo ? window.getSelection() : null;

    if (sel && sel.rangeCount > 0) {
      var preR = sel.getRangeAt(0);
      var preAnchor = preR.commonAncestorContainer.nodeType === 1
        ? preR.commonAncestorContainer
        : preR.commonAncestorContainer.parentElement;
      var preEditable = preAnchor && preAnchor.closest ? preAnchor.closest('.wo-editable') : null;
      if (preEditable && !preR.collapsed && preR.toString().trim()) {
        var preBlockId = preEditable.getAttribute('data-block-id');
        selInfo = {
          blockId: preBlockId,
          text: preR.toString(),
          range: preR.cloneRange(),
          editable: preEditable
        };
        blockId = preBlockId;
        blk = findBlock(doc, blockId) || blk;
      }
    }

    var hasPointerCoords = typeof ev.clientX === 'number' && typeof ev.clientY === 'number' && (ev.clientX !== 0 || ev.clientY !== 0);
    if (!selInfo && hasPointerCoords) {
      var ptRange = getCaretRangeFromPoint(ev.clientX, ev.clientY);
      if (ptRange) {
        var ptEl = ptRange.startContainer.nodeType === 1 ? ptRange.startContainer : ptRange.startContainer.parentElement;
        var ptEditable = ptEl && ptEl.closest ? ptEl.closest('.wo-editable') : null;
        if (ptEditable) {
          var ptBlockId = ptEditable.getAttribute('data-block-id');
          if (ptBlockId) {
            blockId = ptBlockId;
            blk = findBlock(doc, blockId) || blk;
            state.activeBlockId = blockId;
          }
          caretRange = ptRange.cloneRange();
          if (ptRange.startContainer.nodeType === 3) {
            try {
              var sPt = window.getSelection();
              sPt.removeAllRanges();
              sPt.addRange(ptRange);
              wordInfo = expandCaretToWordIfCollapsed();
            } catch (_) {
              // ignore
            }
          }
        }
      }
    }

    if (!selInfo && !caretRange && sel && sel.rangeCount > 0) {
      var r = sel.getRangeAt(0);
      var anchorNode = r.commonAncestorContainer.nodeType === 1
        ? r.commonAncestorContainer
        : r.commonAncestorContainer.parentElement;
      var editable = anchorNode && anchorNode.closest ? anchorNode.closest('.wo-editable') : null;
      if (editable) {
        var selBlockId = editable.getAttribute('data-block-id');
        if (selBlockId) {
          blockId = selBlockId;
          blk = findBlock(doc, blockId) || blk;
        }
        caretRange = r.cloneRange();
        wordInfo = expandCaretToWordIfCollapsed();
      }
    }

    var x = typeof ev.clientX === 'number' ? ev.clientX : 120;
    var y = typeof ev.clientY === 'number' ? ev.clientY : 120;

    state.contextTarget = {
      x: x,
      y: y,
      blockId: blockId,
      altId: altId,
      altSpan: altSpan,
      ghostId: ghostId,
      ghostSpan: ghostSpan,
      selectionInfo: selInfo,
      wordInfo: wordInfo,
      caretRange: caretRange,
      spellTarget: !altSpan && !ghostSpan ? getSingleWordSpellTarget(selInfo, wordInfo) : null
    };

    renderContextSpellSection(state.contextTarget);
    el('ctxSuggestBtn').classList.toggle('wo-hidden', !suggestOffered(contextSuggestText(altSpan, selInfo, wordInfo, blk)));

    // Contextual token section (.wo-alt or .wo-ghost)
    var tokenSec = el('ctxTokenSection');
    var showTokenSec = Boolean(altSpan || ghostSpan);
    tokenSec.classList.toggle('wo-hidden', !showTokenSec);
    el('ctxEditAltBtn').classList.toggle('wo-hidden', !altSpan);
    el('ctxFlipAltBtn').classList.toggle('wo-hidden', !altSpan);
    el('ctxSettleAltBtn').classList.toggle('wo-hidden', !altSpan);
    ['ctxBlindAltBtn', 'ctxStashUnusedBtn', 'ctxChordAltBtn', 'ctxClearBotBtn'].forEach(function (id) {
      el(id).classList.toggle('wo-hidden', !altSpan);
    });
    el('ctxRestoreGhostBtn').classList.toggle('wo-hidden', !ghostSpan);
    el('ctxGhostToOverflowBtn').classList.toggle('wo-hidden', !ghostSpan);
    el('ctxDeleteGhostBtn').classList.toggle('wo-hidden', !ghostSpan);
    el('ctxTokenLabel').textContent = altSpan ? 'Take' : (ghostSpan ? 'Ghosted text' : 'Active token');

    // Dynamic Write_On labels
    el('ctxAddAltLabel').textContent = selInfo && !selInfo.multiBlock
      ? '+ Take'
      : (wordInfo ? '+ Take on "' + truncateLabel(wordInfo.text, 16) + '"' : '+ Paragraph take');
    el('ctxParaAltLabel').textContent = blk.variants.length > 1
      ? 'Paragraph takes (' + (blk.activeVariant + 1) + '/' + blk.variants.length + ')…'
      : '+ Paragraph take';
    el('ctxGhostLabel').textContent = selInfo
      ? (selInfo.multiBlock ? 'Ghost Selected Blocks' : 'Ghost Selection')
      : (blk.ghosted ? 'Restore paragraph' : 'Ghost paragraph');
    el('ctxOverflowLabel').textContent = selInfo
      ? 'Sweep Selection to Overflow'
      : 'Sweep paragraph to Overflow';

    var hasSelection = Boolean(selInfo && selInfo.text.trim());
    var hasWordOrSel = Boolean((selInfo && !selInfo.multiBlock) || wordInfo);
    el('ctxBoldBtn').disabled = !hasWordOrSel;
    el('ctxItalicBtn').disabled = !hasWordOrSel;
    el('ctxStrikeBtn').disabled = !hasWordOrSel;
    el('ctxUndoBtn').disabled = state.undoStack.length === 0;
    el('ctxRedoBtn').disabled = state.redoStack.length === 0;
    el('ctxCutBtn').disabled = !hasSelection;
    el('ctxCopyBtn').disabled = !hasSelection;

    var ctxChips = el('contextMenu').querySelectorAll('.js-ctx-blk-type');
    for (var i = 0; i < ctxChips.length; i += 1) {
      ctxChips[i].classList.toggle('is-current', ctxChips[i].getAttribute('data-type') === blk.type);
    }

    // Reset expandable Browser & System section to collapsed
    el('ctxBrowserSubmenu').classList.add('wo-hidden');
    el('ctxBrowserToggleBtn').setAttribute('aria-expanded', 'false');

    var spellOnMenu = state.settings.spellcheck !== false;
    if (el('ctxSpellcheckToggleLabel')) {
      el('ctxSpellcheckToggleLabel').textContent = (spellOnMenu ? '✓ ' : '') + 'Spellcheck';
    }
    if (el('ctxSpellcheckStateKbd')) {
      el('ctxSpellcheckStateKbd').textContent = spellOnMenu ? 'On' : 'Off';
    }

    var hasElectron = Boolean(window.electronAPI && typeof window.electronAPI.showNativeContextMenu === 'function');
    el('ctxNativeMenuBtn').classList.toggle('wo-hidden', !hasElectron);
    el('ctxInspectBtn').classList.toggle('wo-hidden', !hasElectron);
    el('ctxNativePassBtn').classList.toggle('wo-hidden', hasElectron);

    var menu = el('contextMenu');
    menu.classList.remove('wo-hidden');
    clampContextMenuPosition(x, y);
  }

  function insertTextIntoContextTarget(target, text, asPlainText) {
    var doc = activeDoc();
    var blk = findBlock(doc, target.blockId);
    if (!blk) return;
    pushUndoSnapshot();

    var normalized = String(text == null ? '' : text).replace(/\r\n/g, '\n');
    var payloadText = asPlainText
      ? Core.stripMarkdownFormatting(normalized).replace(/\n+/g, ' ').trim()
      : normalized.replace(/\n+/g, ' ');

    if (target.selectionInfo && target.selectionInfo.range) {
      var r = target.selectionInfo.range;
      r.deleteContents();
      r.insertNode(document.createTextNode(payloadText));
      blk.variants[blk.activeVariant] = serializeEditableDom(target.selectionInfo.editable);
      renderSingleBlock(target.blockId);
    } else if (target.caretRange) {
      var cr = target.caretRange;
      var editableEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + target.blockId + '"] .wo-editable');
      if (editableEl && editableEl.contains(cr.startContainer)) {
        cr.insertNode(document.createTextNode(payloadText));
        blk.variants[blk.activeVariant] = serializeEditableDom(editableEl);
        renderSingleBlock(target.blockId);
      } else {
        blk.variants[blk.activeVariant] = (blk.variants[blk.activeVariant] || '') + payloadText;
        renderSingleBlock(target.blockId);
      }
    } else {
      var cur = blk.variants[blk.activeVariant] || '';
      var spacer = cur && !/\s$/.test(cur) && payloadText && !/^\s/.test(payloadText) ? ' ' : '';
      blk.variants[blk.activeVariant] = cur + spacer + payloadText;
      renderSingleBlock(target.blockId);
    }

    el('selectionToolbar').classList.add('wo-hidden');
    state.selectionState = null;
    saveToStorage();
  }

  function bindContextMenu() {
    var pageView = el('pageView');
    var ctxMenu = el('contextMenu');
    if (!pageView || !ctxMenu) return;

    pageView.addEventListener('contextmenu', openContextMenu);

    // Keep text selection alive when clicking items inside custom context menu
    ctxMenu.addEventListener('mousedown', function (ev) {
      ev.preventDefault();
    });

    // Contextual token buttons
    el('ctxEditAltBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (t && t.altId) openInlineAltPopover(t.blockId, t.altId, t.altSpan);
    });
    el('ctxFlipAltBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (t && t.altId) cycleInlineAlt(t.blockId, t.altId, 1);
    });
    el('ctxSettleAltBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (t && t.altId) {
        state.altTarget = { mode: 'inline', blockId: t.blockId, altId: t.altId };
        settleActiveAlt(false);
      }
    });
    // A take's rarer actions (slice 15e: Midnight blue's takes list keeps only the takes).
    [['ctxBlindAltBtn', startBlindSettle], ['ctxStashUnusedBtn', function () { settleActiveAlt(true); }],
      ['ctxChordAltBtn', function () { linkInlineChords(); }], ['ctxClearBotBtn', clearBotAlternatives]].forEach(function (pair) {
      el(pair[0]).addEventListener('click', function () {
        var t = state.contextTarget;
        runOnTakes(t && t.altId ? { mode: 'inline', blockId: t.blockId, altId: t.altId } : null, pair[1]);
      });
    });
    el('ctxRestoreGhostBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (t && t.ghostId) {
        state.ghostTarget = { blockId: t.blockId, ghostId: t.ghostId };
        resolveGhostAction('restore');
      }
    });
    el('ctxGhostToOverflowBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (t && t.ghostId) {
        state.ghostTarget = { blockId: t.blockId, ghostId: t.ghostId };
        resolveGhostAction('overflow');
      }
    });
    el('ctxDeleteGhostBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (t && t.ghostId) {
        state.ghostTarget = { blockId: t.blockId, ghostId: t.ghostId };
        resolveGhostAction('delete');
      }
    });

    // Write_On text editing actions
    el('ctxAddAltBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (!t) return;
      if (t.altSpan && t.altId) openInlineAltPopover(t.blockId, t.altId, t.altSpan);
      else if (t.selectionInfo) makeInlineAltFromSelection(t.selectionInfo);
      else if (t.wordInfo) makeInlineAltFromSelection(t.wordInfo);
      else openBlockAltPopover(t.blockId);
    });
    el('ctxSuggestBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (!t) return;
      var createdFresh = !(t.altSpan && t.altId) && Boolean(t.selectionInfo || t.wordInfo);
      if (t.altSpan && t.altId) openInlineAltPopover(t.blockId, t.altId, t.altSpan);
      else if (t.selectionInfo) makeInlineAltFromSelection(t.selectionInfo);
      else if (t.wordInfo) makeInlineAltFromSelection(t.wordInfo);
      else openBlockAltPopover(t.blockId);
      triggerSuggestForCurrentAlt('', { collapsePlaceholderOnEmpty: createdFresh });
    });
    el('ctxParaAltBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (t && t.blockId) openBlockAltPopover(t.blockId);
    });
    el('ctxGhostBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (!t) return;
      if (t.selectionInfo && t.selectionInfo.multiBlock) {
        state.selectionState = t.selectionInfo;
        ghostSelectionOrActiveBlock();
      } else if (t.selectionInfo && t.selectionInfo.text.trim()) {
        ghostInlineSelection(t.selectionInfo);
      } else if (t.blockId) {
        toggleGhostBlock(t.blockId);
      }
    });
    el('ctxOverflowBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (!t) return;
      if (t.selectionInfo && t.selectionInfo.text.trim()) {
        sweepSelectionOrBlockToOverflow(t.selectionInfo);
      } else if (t.blockId) {
        sweepBlockToOverflow(t.blockId);
      }
    });

    el('ctxBoldBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (t) toggleFormatOnSelection('**', t.selectionInfo || t.wordInfo);
    });
    el('ctxItalicBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (t) toggleFormatOnSelection('*', t.selectionInfo || t.wordInfo);
    });
    el('ctxStrikeBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (t) toggleStrike(t.selectionInfo || t.wordInfo);
    });
    el('ctxQuoteBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (t) toggleQuote(t.selectionInfo || { blockId: t.blockId });
    });
    el('ctxLinkBtn').addEventListener('click', function (ev) {
      ev.stopPropagation();
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (!t) return;
      var caret = t.caretRange ? { blockId: t.blockId, range: t.caretRange, editable: blockEditable(t.blockId) } : null;
      startLink(t.selectionInfo && !t.selectionInfo.multiBlock ? t.selectionInfo : t.wordInfo || caret);
    });
    if (el('ctxInsertImageBtn')) {
      el('ctxInsertImageBtn').addEventListener('click', function () {
        var t = state.contextTarget;
        closeAllPopoversExcept(null);
        state.pendingImageBlockId = t ? t.blockId : state.activeBlockId;
        if (el('imageFileInput')) el('imageFileInput').click();
      });
    }
    if (el('ctxInsertMathBtn')) {
      el('ctxInsertMathBtn').addEventListener('click', function () {
        var t = state.contextTarget;
        closeAllPopoversExcept(null);
        insertOrWrapMathSelection(t ? t.blockId : state.activeBlockId, t ? (t.selectionInfo || t.wordInfo) : null);
      });
    }

    var ctxTypeChips = ctxMenu.querySelectorAll('.js-ctx-blk-type');
    for (var c = 0; c < ctxTypeChips.length; c += 1) {
      ctxTypeChips[c].addEventListener('click', function () {
        var t = state.contextTarget;
        var nextType = this.getAttribute('data-type');
        closeAllPopoversExcept(null);
        if (!t || !nextType) return;
        var doc = activeDoc();
        var mb = getMultiSelectedBlockRange();
        if (mb && mb.blocks.length >= 2) {
          pushUndoSnapshot();
          for (var b = 0; b < mb.blocks.length; b += 1) {
            if (mb.blocks[b].type !== 'hr') Formats.retype(mb.blocks[b], nextType);
          }
          clearMultiBlockSelection();
          renderPageBlocks();
          saveToStorage();
          return;
        }
        var blk = findBlock(doc, t.blockId);
        if (blk) {
          pushUndoSnapshot();
          Formats.retype(blk, nextType);
          Formats.settleStarts(doc.blocks);
          renderPageBlocks();
          focusBlock(blk.id, true);
          saveToStorage();
        }
      });
    }

    // Standard Text Options
    el('ctxUndoBtn').addEventListener('click', function () {
      closeAllPopoversExcept(null);
      performUndo();
    });
    el('ctxRedoBtn').addEventListener('click', function () {
      closeAllPopoversExcept(null);
      performRedo();
    });
    el('ctxCopyBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (t && t.selectionInfo && t.selectionInfo.text) {
        writeClipboard(t.selectionInfo.text);
        showToast('Copied selection');
      }
    });
    el('ctxCutBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (!t || !t.selectionInfo || !t.selectionInfo.text) return;
      if (t.selectionInfo.multiBlock || !t.selectionInfo.range) {
        writeClipboard(t.selectionInfo.text);
        deleteMultiSelectedBlocks();
        showToast('Cut selected blocks');
        return;
      }
      pushUndoSnapshot();
      writeClipboard(t.selectionInfo.text);
      t.selectionInfo.range.deleteContents();
      var blk = findBlock(activeDoc(), t.blockId);
      if (blk) {
        blk.variants[blk.activeVariant] = serializeEditableDom(t.selectionInfo.editable);
        renderSingleBlock(t.blockId);
      }
      el('selectionToolbar').classList.add('wo-hidden');
      state.selectionState = null;
      saveToStorage();
      showToast('Cut selection');
    });
    el('ctxPasteBtn').addEventListener('click', async function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (!t) return;
      var clip = await readClipboard();
      if (!clip) {
        showToast('Clipboard empty or unavailable — press Ctrl+V');
        return;
      }
      insertTextIntoContextTarget(t, clip, false);
      showToast('Pasted');
    });
    el('ctxPastePlainBtn').addEventListener('click', async function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (!t) return;
      var clip = await readClipboard();
      if (!clip) {
        showToast('Clipboard empty or unavailable — press Ctrl+Shift+V');
        return;
      }
      insertTextIntoContextTarget(t, clip, true);
      showToast('Pasted as plain text');
    });
    el('ctxSelectAllBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (!t) return;
      var editableEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + t.blockId + '"] .wo-editable');
      if (!editableEl) return;
      editableEl.focus();
      try {
        var r = document.createRange();
        r.selectNodeContents(editableEl);
        var s = window.getSelection();
        s.removeAllRanges();
        s.addRange(r);
        updateSelectionToolbar();
      } catch (_) {
        // ignore
      }
    });

    // Expandable Browser & System Menu Toggle
    el('ctxBrowserToggleBtn').addEventListener('click', function (ev) {
      ev.stopPropagation();
      var sub = el('ctxBrowserSubmenu');
      var expanded = sub.classList.contains('wo-hidden');
      sub.classList.toggle('wo-hidden', !expanded);
      el('ctxBrowserToggleBtn').setAttribute('aria-expanded', String(expanded));
      if (state.contextTarget) {
        clampContextMenuPosition(state.contextTarget.x, state.contextTarget.y);
      }
    });

    el('ctxNativeMenuBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (window.electronAPI && typeof window.electronAPI.showNativeContextMenu === 'function') {
        window.electronAPI.showNativeContextMenu({ x: t ? t.x : 120, y: t ? t.y : 120 });
      }
    });

    el('ctxNativePassBtn').addEventListener('click', function () {
      closeAllPopoversExcept(null);
      state.bypassNextContextMenu = true;
      showToast('Next right-click opens native browser menu (or Shift+Right-Click anytime)');
    });

    el('ctxPrintBtn').addEventListener('click', function () {
      closeAllPopoversExcept(null);
      if (window.electronAPI && typeof window.electronAPI.windowAction === 'function') {
        window.electronAPI.windowAction('print');
      } else if (typeof window.print === 'function') {
        window.print();
      }
    });

    ['ctxFullScreenBtn', 'menuFullScreen', 'settingFullScreenBtn'].forEach(function (id) {
      el(id).addEventListener('click', function () {
        closeAllPopoversExcept(null);
        toggleFullScreen();
      });
    });

    el('ctxReloadBtn').addEventListener('click', function () {
      closeAllPopoversExcept(null);
      saveToStorage();
      if (window.electronAPI && typeof window.electronAPI.windowAction === 'function') {
        window.electronAPI.windowAction('reload');
      } else if (window.location && typeof window.location.reload === 'function') {
        window.location.reload();
      }
    });

    el('ctxInspectBtn').addEventListener('click', function () {
      var t = state.contextTarget;
      closeAllPopoversExcept(null);
      if (window.electronAPI && typeof window.electronAPI.windowAction === 'function') {
        window.electronAPI.windowAction('inspect', { x: t ? t.x : 0, y: t ? t.y : 0 });
      }
    });

    if (el('ctxSpellAddDictBtn')) {
      el('ctxSpellAddDictBtn').addEventListener('click', function () {
        var t = state.contextTarget;
        closeAllPopoversExcept(null);
        var w = t && t.spellTarget ? t.spellTarget.text : '';
        if (!w) return;
        var norm = w.replace(/\u2019/g, "'").toLowerCase();
        if (!Array.isArray(state.settings.customDictionary)) state.settings.customDictionary = [];
        if (state.settings.customDictionary.indexOf(norm) === -1) {
          state.settings.customDictionary.push(norm);
        }
        saveSettings();
        if (window.electronAPI && typeof window.electronAPI.addSpellWord === 'function') {
          window.electronAPI.addSpellWord(norm);
        }
        showToast('Added "' + w + '" to dictionary');
      });
    }

    if (el('ctxSpellIgnoreBtn')) {
      el('ctxSpellIgnoreBtn').addEventListener('click', function () {
        var t = state.contextTarget;
        closeAllPopoversExcept(null);
        var w = t && t.spellTarget ? t.spellTarget.text : '';
        if (!w) return;
        var norm = w.replace(/\u2019/g, "'").toLowerCase();
        state.ignoredSpellWords[norm] = true;
        showToast('Ignored "' + w + '" for this session');
      });
    }

    if (el('ctxSpellcheckToggleBtn')) {
      el('ctxSpellcheckToggleBtn').addEventListener('click', function () {
        closeAllPopoversExcept(null);
        state.settings.spellcheck = state.settings.spellcheck === false;
        saveSettings();
        if (el('settingSpellcheck')) {
          el('settingSpellcheck').checked = state.settings.spellcheck !== false;
        }
        showToast(state.settings.spellcheck !== false ? 'Spellcheck enabled' : 'Spellcheck turned off');
      });
    }

    if (window.electronAPI && typeof window.electronAPI.onSpellcheckContext === 'function') {
      window.electronAPI.onSpellcheckContext(function (data) {
        state.pendingElectronSpell = {
          misspelledWord: (data && data.misspelledWord) || '',
          suggestions: Array.isArray(data && data.suggestions) ? data.suggestions : [],
          at: Date.now()
        };
        if (state.contextTarget && !el('contextMenu').classList.contains('wo-hidden')) {
          renderContextSpellSection(state.contextTarget);
        }
      });
    }
  }

  function toggleOverflowDrawer(force) {
    state.overflowOpen = typeof force === 'boolean' ? force : !state.overflowOpen;
    if (state.overflowOpen && window.innerWidth <= 960 && state.labOpen) {
      state.labOpen = false;
      el('labDrawer').classList.add('wo-hidden');
      el('labToggleBtn').classList.remove('is-active');
      el('labToggleBtn').setAttribute('aria-pressed', 'false');
    }
    if (state.overflowOpen) closeOutlineWhenNarrow();
    el('overflowDrawer').classList.toggle('wo-hidden', !state.overflowOpen);
    if (!state.overflowOpen) setOverflowExtras(false);
    el('overflowToggleBtn').classList.toggle('is-active', state.overflowOpen);
    el('overflowToggleBtn').setAttribute('aria-pressed', state.overflowOpen ? 'true' : 'false');
    syncOpenDrawersLayout();
    if (state.overflowOpen) renderOverflowDrawer();
    renderHandInk();
  }

  /*
   * Overflow's stash box and margin notes (slice 15f). Midnight blue's Overflow shows only the
   * cards, as the reference's does; "notes" on its hint line and the palette bring the two up,
   * until Overflow closes. Other themes always show them; the command takes you there.
   */
  function setOverflowExtras(open) {
    el('overflowDrawer').classList.toggle('is-extras-open', open);
    el('overflowExtrasBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function openOverflowExtras(open) {
    if (!state.overflowOpen) toggleOverflowDrawer(true);
    setOverflowExtras(open);
    if (open) el('overflowInput').focus();
  }

  function toggleLabDrawer(force) {
    state.labOpen = typeof force === 'boolean' ? force : !state.labOpen;
    if (state.labOpen) viewModeForLab();
    if (state.labOpen && window.innerWidth <= 960 && state.overflowOpen) {
      state.overflowOpen = false;
      el('overflowDrawer').classList.add('wo-hidden');
      el('overflowToggleBtn').classList.remove('is-active');
      el('overflowToggleBtn').setAttribute('aria-pressed', 'false');
    }
    if (state.labOpen) closeOutlineWhenNarrow();
    el('labDrawer').classList.toggle('wo-hidden', !state.labOpen);
    el('labToggleBtn').classList.toggle('is-active', state.labOpen);
    el('labToggleBtn').setAttribute('aria-pressed', state.labOpen ? 'true' : 'false');
    syncOpenDrawersLayout();
    if (state.labOpen) {
      state.labReport = Core.analyzeLab(activeDoc());
      renderLabDrawer();
    }
    applyLabMarkersToBlocks();
    // The notes measure the room up to the Lab's left edge: drawn again as it opens or closes (U9).
    renderHandInk();
  }

  /*
   * Plan checks in the Lab (issue #147, slice TS2): experiment cards (src/experiments.js), who else
   * reads this (src/readers.js) and estimate pads (src/estimates.js). Shown only while the draft has
   * the checks on. The cards and the readers live in the draft's own record (doc.meta.experiments,
   * doc.meta.readers: the owner's decision of 15 December 2026), only what says something; a pad
   * is the draft's own text, a fenced ```estimate block. They ask questions and never rewrite.
   * ------------------------------------------------------------------------*/

  var plan = { drawn: '' };

  function setPlanMeta(key, kept) {
    var meta = ensureDocMeta(activeDoc());
    delete meta[key];
    Object.assign(meta, kept);
    scheduleSave();
  }

  /** The cards being written: those stored and any empty one just added (kept only while open). */
  function planCards() {
    var doc = activeDoc();
    var stored = Experiments.list(ensureDocMeta(doc).experiments);
    if (plan.cardsFor !== doc.id || JSON.stringify(Experiments.list(plan.cards)) !== JSON.stringify(stored)) plan.cards = stored;
    plan.cardsFor = doc.id;
    return plan.cards;
  }

  /** What the cards show: the draft and its cards; drawn again only when that changes elsewhere. */
  function planKey(doc) {
    return doc.id + JSON.stringify(plan.cards);
  }

  function setPlanCards(cards) {
    plan.cards = cards;
    setPlanMeta('experiments', Experiments.stored({ experiments: cards }));
  }

  function planField(label, hint, value, onInput) {
    var wrap = document.createElement('label');
    wrap.className = 'wo-plan-field';
    var name = document.createElement('span');
    name.textContent = label;
    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'wo-setting-textarea';
    input.placeholder = hint;
    input.value = value;
    input.addEventListener('input', function () { onInput(input.value); });
    wrap.appendChild(name);
    wrap.appendChild(input);
    return { wrap: wrap, input: input };
  }

  function questionList(questions) {
    var list = document.createElement('ul');
    list.className = 'wo-plan-questions';
    questions.forEach(function (q) {
      var li = document.createElement('li');
      li.textContent = q;
      list.appendChild(li);
    });
    return list;
  }

  function experimentCard(card) {
    var item = document.createElement('li');
    item.className = 'wo-plan-card';
    item.setAttribute('data-card-id', card.id);
    Experiments.FIELDS.forEach(function (f) {
      var field = planField(f.label, f.hint, card[f.id], function (value) {
        setPlanCards(Experiments.change(plan.cards, card.id, f.id, value));
        plan.drawn = planKey(activeDoc());
        renderPlanCounts();
      });
      field.input.setAttribute('data-field', f.id);
      item.appendChild(field.wrap);
    });
    item.appendChild(questionList([]));
    var remove = labButton('Remove', 'wo-btn-ghost wo-plan-remove', function () {
      setPlanCards(Experiments.remove(plan.cards, card.id));
      renderPlan();
    });
    remove.setAttribute('aria-label', 'Remove this experiment card');
    item.appendChild(remove);
    return item;
  }

  function addExperimentCard() {
    var cards = Experiments.add(planCards());
    setPlanCards(cards);
    renderPlan();
    var input = el('planExperimentsList').querySelector('[data-card-id="' + cards[cards.length - 1].id + '"] [data-field="belief"]');
    if (input) input.focus();
  }

  function readerRow(row) {
    var role = Readers.ROLES.filter(function (r) { return r.id === row.role; })[0];
    var box = document.createElement('div');
    box.className = 'wo-plan-reader';
    var name = document.createElement('span');
    name.className = 'wo-plan-role';
    name.textContent = role.label;
    box.appendChild(name);
    [['who', role.hint], ['cares', 'What they care about']].forEach(function (pair) {
      var input = document.createElement('input');
      input.type = 'text';
      input.className = 'wo-setting-textarea';
      input.placeholder = pair[1];
      input.value = row[pair[0]];
      input.setAttribute('data-field', pair[0]);
      input.id = 'briefReader-' + row.role + '-' + pair[0];
      input.setAttribute('aria-label', role.label + ': ' + (pair[0] === 'who' ? 'who' : 'what they care about'));
      input.addEventListener('input', function () {
        var rows = Readers.change(ensureDocMeta(activeDoc()).readers, row.role, pair[0], input.value);
        setPlanMeta('readers', Readers.stored({ readers: rows }));
      });
      box.appendChild(input);
    });
    return box;
  }

  /** The brief's rows for who else reads this (TS2), drawn as the brief opens; shown by kind (syncBriefKind). */
  function renderBriefReaders() {
    var rows = el('briefReadersRows');
    rows.innerHTML = '';
    Readers.rows(ensureDocMeta(activeDoc()).readers).forEach(function (r) { rows.appendChild(readerRow(r)); });
  }

  /** The cards, drawn again only for another draft or another set of cards, so typing keeps its place. */
  function renderPlanInputs() {
    var doc = activeDoc();
    var cards = planCards();
    var key = planKey(doc);
    if (plan.drawn === key) return;
    plan.drawn = key;
    var list = el('planExperimentsList');
    list.innerHTML = '';
    cards.forEach(function (c) { list.appendChild(experimentCard(c)); });
  }

  function missedItem(row) {
    var li = document.createElement('li');
    var said = document.createElement('span');
    said.className = 'wo-plan-missed';
    said.textContent = Readers.missedText(row);
    li.appendChild(said);
    var ask = labButton('Read as them', 'wo-btn-ghost wo-plan-read-as', function () { askAiReaderAs(row); });
    ask.title = 'Ask your AI provider (Settings, AI) to read this draft as ' + Readers.personaLabel(row) + '. Sent only now.';
    li.appendChild(document.createTextNode(' '));
    li.appendChild(ask);
    return li;
  }

  /** Ask the persona reader to read the draft as one of its other readers; the report shows under Marketing. */
  async function askAiReaderAs(row) {
    var report = await askAiReader('persona', row);
    el('planReadersStatus').textContent = report ? 'Read as ' + (row.who || row.cares) + ': the report is under Marketing, above.' : '';
    return report;
  }

  function codeBlocks(doc) {
    return doc.blocks.map(function (b) {
      return { id: b.id, type: b.type, lang: b.lang, text: b.variants[b.activeVariant] };
    });
  }

  function estimateItem(pad, n) {
    var li = document.createElement('li');
    li.className = 'wo-plan-estimate';
    var range = document.createElement('span');
    range.className = 'wo-plan-range';
    var text = Estimates.rangeText(pad.estimate);
    range.textContent = 'Pad ' + n + (text ? ' = ' + text : ': no parts yet');
    li.appendChild(range);
    li.appendChild(questionList(Estimates.questions(pad.estimate)));
    li.appendChild(labButton('Show me', 'wo-btn-ghost', function () {
      focusBlock(pad.blockId);
      focusAndPulseBlock(pad.blockId);
    }));
    return li;
  }

  /** A new pad after the caret's paragraph (else at the end), as one undo step. */
  function insertEstimatePad() {
    var doc = activeDoc();
    var at = state.activeBlockId ? findBlockIndex(doc, state.activeBlockId) : -1;
    var pos = at === -1 ? doc.blocks.length : at + 1;
    var made = Core.createBlock('code', [Estimates.TEMPLATE]);
    made.lang = Estimates.LANG;
    pushUndoSnapshot();
    doc.blocks.splice(pos, 0, made);
    recordHistorySnapshot('Inserted an estimate pad');
    renderPageBlocks();
    focusBlock(made.id);
    saveToStorage();
    renderPlan();
    showToast('Estimate pad inserted: one part a line, “label: low to high · source”');
  }

  /** What changes as the author types: the count, each card's questions, the readers missed and the pads. */
  function renderPlanCounts() {
    var doc = activeDoc();
    var cards = Experiments.list(planCards());
    var label = Experiments.untestedLabel(Experiments.untested(cards), cards.length);
    el('labPlanCount').textContent = label;
    el('labPlanCount').classList.toggle('wo-hidden', !label);
    plan.cards.forEach(function (c) {
      var item = el('planExperimentsList').querySelector('[data-card-id="' + c.id + '"] .wo-plan-questions');
      if (item) item.replaceWith(questionList(Experiments.questions(c)));
    });
    var missed = el('planReadersMissed');
    missed.innerHTML = '';
    var named = Readers.named(ensureDocMeta(doc).readers).length;
    el('planReadersNote').textContent = named
      ? 'Who signs, pays, uses and can block, from the brief: those this draft says nothing to are below.'
      : 'Name who signs, pays, uses and can block in the brief, and the Lab asks which of them this draft says nothing to.';
    Readers.unaddressed(ensureDocMeta(doc).readers, plainParagraphs(doc)).forEach(function (r) { missed.appendChild(missedItem(r)); });
    var pads = el('planEstimatesList');
    pads.innerHTML = '';
    Estimates.pads(codeBlocks(doc)).forEach(function (p, i) { pads.appendChild(estimateItem(p, i + 1)); });
  }

  /** The Plan section, only while the draft has the checks on; its parts follow the kind of piece (TS1). */
  function renderPlan() {
    var doc = activeDoc();
    var on = Boolean(doc) && Brief.checksOn(ensureDocMeta(doc));
    el('labPlan').classList.toggle('wo-hidden', !on);
    if (!on) return;
    var parts = PieceKinds.planParts(draftKind(doc));
    el('planExperiments').classList.toggle('wo-hidden', parts.indexOf('experiments') === -1);
    el('planReaders').classList.toggle('wo-hidden', parts.indexOf('readers') === -1);
    el('planEstimates').classList.toggle('wo-hidden', parts.indexOf('estimates') === -1);
    renderPlanInputs();
    renderPlanCounts();
    if (parts.indexOf('experiments') === -1) el('labPlanCount').classList.add('wo-hidden');
  }

  function wirePlan() {
    el('planAddExperimentBtn').addEventListener('click', addExperimentCard);
    el('planAddEstimateBtn').addEventListener('click', insertEstimatePad);
    el('planReadersBriefBtn').addEventListener('click', function () { openBrief(el('planReadersBriefBtn')); });
  }

  /*
   * One idea, many channels (issue #147, slice TS4, src/channels.js): linked versions of a draft
   * for LinkedIn, an email, a web page and a case study. Each is a draft of its own; the link is a
   * group and a channel in each one's own record (doc.meta.sibling, the owner's decision of
   * 15 December 2026). Shown only while the draft has the checks on, for a marketing piece, a
   * draft with no kind or one already linked. The check across the group asks where a figure, a
   * claim or the call to action disagrees; each sibling shows its channel's previews (CM8).
   * ------------------------------------------------------------------------*/

  /** The draft's group, deleted drafts left out; [] while it has no link. */
  function draftSiblings(doc) {
    var link = Channels.linkOf(ensureDocMeta(doc));
    return link ? Channels.members(Shelf.live(state.docs), link.group) : [];
  }

  function channelOfDraft(doc) {
    var link = Channels.linkOf(doc.meta);
    return link ? link.channel : '';
  }

  function setDraftChannel(doc, channel) {
    ensureDocMeta(doc).sibling = { group: Channels.groupFor(doc), channel: channel };
    scheduleSave();
  }

  /** A linked copy of the draft for a channel, with its brief, kind, folder and tags; opened at once. */
  function makeSibling(channel) {
    if (state.sourceMode) toggleSourceMode();
    var doc = activeDoc();
    var meta = ensureDocMeta(doc);
    if (!Channels.linkOf(meta)) setDraftChannel(doc, '');
    var title = Channels.siblingTitle(doc.title, channel);
    var copy = Core.parseWorkingMarkdown(Core.serializeWorkingMarkdown(doc), { meta: { images: meta.images } });
    if (copy.blocks[0].type === 'h1') copy.blocks[0] = Core.createBlock('h1', [title]);
    copy.title = title;
    copy.createdAt = Date.now();
    Object.assign(ensureDocMeta(copy), Brief.stored(meta), PieceKinds.stored(meta), Folders.metaFields(meta), Tags.metaFields(meta));
    copy.meta.sibling = { group: Channels.linkOf(meta).group, channel: channel };
    state.docs.unshift(copy);
    switchDraft(copy.id);
    renderDraftsList();
    showToast('Linked version made: ' + title);
    return copy;
  }

  function leaveSiblings() {
    delete ensureDocMeta(activeDoc()).sibling;
    scheduleSave();
    renderChannels();
    showToast('This draft is no longer linked to its other versions');
  }

  /** Open a sibling (or stay) and show the words a question is about. */
  function showSiblingPlace(pl) {
    if (pl.docId !== state.activeDocId) switchDraft(pl.docId);
    focusAndPulseBlock(pl.blockId);
  }

  function siblingItem(d) {
    var li = document.createElement('li');
    li.setAttribute('data-doc-id', d.id);
    var name = document.createElement('span');
    name.textContent = Channels.channelOf(channelOfDraft(d)).label + ': ' + Shelf.title(d.title);
    li.appendChild(name);
    li.appendChild(document.createTextNode(' '));
    li.appendChild(labButton('Open', 'wo-btn-ghost', function () { switchDraft(d.id); }));
    return li;
  }

  function channelQuestion(f) {
    var li = document.createElement('li');
    li.setAttribute('data-kind', f.kind);
    var said = document.createElement('span');
    said.textContent = f.question;
    li.appendChild(said);
    f.places.forEach(function (pl) {
      li.appendChild(document.createTextNode(' '));
      var btn = labButton(Channels.channelOf(pl.channel).label, 'wo-btn-ghost wo-channels-place', function () { showSiblingPlace(pl); });
      btn.title = 'Show “' + pl.words + '”';
      li.appendChild(btn);
    });
    return li;
  }

  /** What this draft shows in its channel's places (CM8): a LinkedIn post its fold, an email its inbox row. */
  function renderSiblingPreview(doc) {
    var ids = Channels.channelOf(channelOfDraft(doc)).previews;
    var list = el('channelsPreview');
    list.innerHTML = '';
    list.classList.toggle('wo-hidden', !ids.length);
    var body = bodyParagraphs(doc);
    ChannelPreview.previews({
      title: doc.title,
      linkedin: body.map(function (p) { return p.text; }).join('\n\n'),
      opening: ChannelPreview.opening(body),
      brief: Brief.forChecks(doc.meta)
    }).channels.filter(function (c) { return ids.indexOf(c.id) !== -1; })
      .forEach(function (c) { list.appendChild(channelPreviewNode(c)); });
  }

  function renderChannelGroup(doc, group) {
    var others = group.filter(function (d) { return d.id !== doc.id; });
    var list = el('channelsSiblings');
    list.innerHTML = '';
    others.forEach(function (d) { list.appendChild(siblingItem(d)); });
    var makers = el('channelsMake');
    makers.innerHTML = '';
    Channels.missing(group.length ? group : [doc]).forEach(function (c) {
      makers.appendChild(labButton('+ ' + c.label, 'wo-btn-outline', function () { makeSibling(c.id); }));
    });
    var found = Channels.compare(group.map(function (d) {
      return { id: d.id, channel: channelOfDraft(d), paragraphs: bodyParagraphs(d) };
    }));
    var questions = el('channelsQuestions');
    questions.innerHTML = '';
    found.forEach(function (f) { questions.appendChild(channelQuestion(f)); });
    el('labChannelsCount').textContent = String(found.length);
    el('labChannelsCount').classList.toggle('wo-hidden', !found.length);
    el('channelsNote').textContent = others.length
      ? 'Where these versions disagree on a figure, a claim or the call to action:' + (found.length ? '' : ' nowhere, so far.')
      : 'Make a linked version for another channel, and the Lab asks where they disagree.';
  }

  /** The Channels section, only while the draft has the checks on and its kind offers channels. */
  function renderChannels() {
    var doc = activeDoc();
    var meta = doc ? ensureDocMeta(doc) : {};
    var on = Boolean(doc) && Brief.checksOn(meta) && Channels.offered(draftKind(doc), meta);
    el('labChannels').classList.toggle('wo-hidden', !on);
    if (!on) return;
    el('channelsThisSelect').value = channelOfDraft(doc);
    el('channelsLeaveBtn').classList.toggle('wo-hidden', !Channels.linkOf(meta));
    renderChannelGroup(doc, draftSiblings(doc));
    renderSiblingPreview(doc);
  }

  function wireChannels() {
    var pick = el('channelsThisSelect');
    [Channels.ORIGINAL].concat(Channels.CHANNELS).forEach(function (c) {
      var option = document.createElement('option');
      option.value = c.id;
      option.textContent = c.label;
      pick.appendChild(option);
    });
    pick.addEventListener('change', function () {
      setDraftChannel(activeDoc(), pick.value);
      renderChannels();
    });
    el('channelsLeaveBtn').addEventListener('click', leaveSiblings);
  }

  /*
   * The outline beside the page (writing help item 10, src/outline.js): each paragraph's job, its
   * flags and the author's one-line note. The on-page Spine view stays as it is (the owner's
   * decision); this panel sits beside it. Notes live in doc.meta.paragraphNotes, which sync
   * carries like the brief; they never go into the .md file.
   */
  function closeOutlineWhenNarrow() {
    if (state.outlineOpen && window.innerWidth <= 960) toggleOutlineDrawer(false);
  }

  function toggleOutlineDrawer(force) {
    state.outlineOpen = typeof force === 'boolean' ? force : !state.outlineOpen;
    if (state.outlineOpen && window.innerWidth <= 960) {
      if (state.labOpen) toggleLabDrawer(false);
      if (state.overflowOpen) toggleOverflowDrawer(false);
    }
    el('outlineDrawer').classList.toggle('wo-hidden', !state.outlineOpen);
    el('outlinePanelBtn').classList.toggle('is-active', state.outlineOpen);
    syncOpenDrawersLayout();
    if (state.outlineOpen) renderOutlinePanel();
    renderHandInk();
    return state.outlineOpen;
  }

  /** The outline of the active draft, with its notes relinked (and stored, when they moved). */
  function draftOutline(doc) {
    var blocks = Core.resolveCleanBlocks(doc).map(function (b) {
      return { id: b.id, type: b.type, text: Core.stripMarkdownFormatting(b.text) };
    });
    var meta = ensureDocMeta(doc);
    var out = Outline.build(blocks, meta.paragraphNotes);
    if (out.changed) storeParagraphNotes(doc, out.notes);
    return out;
  }

  function storeParagraphNotes(doc, notes) {
    var meta = ensureDocMeta(doc);
    if (notes.length) meta.paragraphNotes = notes;
    else delete meta.paragraphNotes;
    scheduleSave();
  }

  function outlineHeading(row) {
    var li = document.createElement('li');
    li.className = 'wo-outline-heading wo-outline-level-' + row.level;
    li.textContent = row.text;
    return li;
  }

  function showOutlineParagraph(blockId) {
    var blockEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"]');
    if (!blockEl) return;
    if (typeof blockEl.scrollIntoView === 'function') blockEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
    focusBlock(blockId);
  }

  function outlineNoteInput(row) {
    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'wo-outline-note';
    input.maxLength = Outline.NOTE_LENGTH;
    input.value = row.note;
    input.placeholder = 'A one-line note…';
    input.setAttribute('aria-label', 'Note for paragraph ' + row.number);
    input.addEventListener('change', function () {
      var doc = activeDoc();
      storeParagraphNotes(doc, Outline.setNote(ensureDocMeta(doc).paragraphNotes, row, input.value));
      input.value = Outline.cleanNote(input.value);
    });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') input.blur();
    });
    return input;
  }

  function outlineParagraph(row) {
    var li = document.createElement('li');
    li.className = 'wo-outline-item' + (row.flags.length ? ' is-flagged' : '');
    li.setAttribute('data-block-id', row.blockId);
    var job = document.createElement('button');
    job.type = 'button';
    job.className = 'wo-outline-job';
    job.title = 'Show this paragraph (' + row.words + ' words, ' + row.sentences + ' sentence' + (row.sentences === 1 ? '' : 's') + ')';
    var num = document.createElement('span');
    num.className = 'wo-outline-num';
    num.textContent = '¶' + row.number;
    job.appendChild(num);
    job.appendChild(document.createTextNode(' ' + row.job));
    job.addEventListener('click', function () { showOutlineParagraph(row.blockId); });
    li.appendChild(job);
    row.flags.forEach(function (f) {
      var flag = document.createElement('p');
      flag.className = 'wo-outline-flag';
      flag.setAttribute('data-flag', f.id);
      flag.textContent = f.text;
      li.appendChild(flag);
    });
    li.appendChild(outlineNoteInput(row));
    return li;
  }

  function outlineOrphan(note) {
    var li = document.createElement('li');
    li.className = 'wo-outline-orphan';
    var text = document.createElement('span');
    text.textContent = note.note;
    var drop = document.createElement('button');
    drop.type = 'button';
    drop.className = 'wo-icon-btn';
    drop.textContent = '×';
    drop.setAttribute('aria-label', 'Remove the note “' + note.note + '”');
    drop.addEventListener('click', function () {
      var doc = activeDoc();
      storeParagraphNotes(doc, Outline.removeNote(ensureDocMeta(doc).paragraphNotes, note));
      renderOutlinePanel();
    });
    li.appendChild(text);
    li.appendChild(drop);
    return li;
  }

  /** The panel again; not while a note is being typed, which would lose the caret (its change redraws). */
  function renderOutlinePanel() {
    var doc = activeDoc();
    var list = el('outlineList');
    if (!doc || !state.outlineOpen || list.contains(document.activeElement)) return;
    var out = draftOutline(doc);
    list.innerHTML = '';
    out.rows.forEach(function (row) {
      list.appendChild(row.kind === 'heading' ? outlineHeading(row) : outlineParagraph(row));
    });
    if (!out.rows.some(function (r) { return r.kind === 'paragraph'; })) {
      var empty = document.createElement('li');
      empty.className = 'wo-empty-state';
      empty.textContent = 'No paragraphs yet: the outline fills in as you write.';
      list.appendChild(empty);
    }
    el('outlineOrphanList').innerHTML = '';
    out.orphans.forEach(function (n) { el('outlineOrphanList').appendChild(outlineOrphan(n)); });
    el('outlineOrphans').classList.toggle('wo-hidden', out.orphans.length === 0);
  }

  function populateModelSelect(provider) {
    var selectEl = el('settingModelSelect');
    if (!selectEl) return;
    selectEl.innerHTML = '';

    var list =
      (state.fetchedModels && state.fetchedModels[provider]) ||
      (Core.PROVIDER_MODEL_PRESETS && Core.PROVIDER_MODEL_PRESETS[provider]) ||
      [];

    list.forEach(function (m) {
      var opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.label || m.id;
      selectEl.appendChild(opt);
    });

    var customOpt = document.createElement('option');
    customOpt.value = '__custom__';
    customOpt.textContent = 'Custom / Manual ID…';
    selectEl.appendChild(customOpt);

    var rawModel = (state.settings.model || '').trim();
    var normalized = Core.normalizeModelAlias ? Core.normalizeModelAlias(provider, rawModel) : rawModel;
    var matched = list.some(function (m) {
      return m.id === rawModel || m.id === normalized;
    });
    if (matched) {
      selectEl.value = list.some(function (m) { return m.id === rawModel; }) ? rawModel : normalized;
    } else if (!rawModel && list.length > 0) {
      selectEl.value = list[0].id;
    } else {
      selectEl.value = '__custom__';
    }
  }

  /** Check the radio in a Settings choice group whose value is the setting's. */
  function checkChoice(groupId, value) {
    var radios = el(groupId).querySelectorAll('input[type="radio"]');
    for (var i = 0; i < radios.length; i += 1) radios[i].checked = radios[i].value === value;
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
    alt.innerHTML = '<span class="wo-alt-label">older</span><sup class="wo-alt-badge">1/2</sup>' +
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

  function syncSettingsModalFields() {
    el('settingFont').value = state.settings.font;
    el('settingFontSize').value = String(state.settings.fontSize || 19);
    el('settingFontSizeVal').textContent = String(state.settings.fontSize || 19);
    el('settingAudio').checked = Boolean(state.settings.audio);
    if (el('settingHighContrast')) el('settingHighContrast').checked = Boolean(state.settings.highContrast);
    if (el('settingGhostOpacity')) el('settingGhostOpacity').value = String(state.settings.ghostOpacity || 58);
    if (el('settingGhostOpacityVal')) el('settingGhostOpacityVal').textContent = String(state.settings.ghostOpacity || 58);
    if (el('settingSmartTypography')) el('settingSmartTypography').checked = state.settings.smartTypography !== false;
    if (el('settingSpellcheck')) el('settingSpellcheck').checked = state.settings.spellcheck !== false;
    el('settingDailyGoal').value = state.settings.dailyGoal ? String(state.settings.dailyGoal) : '';
    el('settingSnapshotKeep').value = String(state.settings.snapshotKeepDays);
    el('settingAiFeedbackOnly').checked = state.settings.aiFeedbackOnly;
    el('settingAiSendShelves').checked = state.settings.aiSendShelves;
    el('settingSkimView').checked = state.settings.skimView;
    el('settingReviewNotes').value = state.settings.reviewNotes;
    el('settingReviewPen').value = state.settings.reviewPen;
    el('settingGoalBar').checked = state.settings.goalBar;
    el('settingGoalConfetti').checked = state.settings.goalConfetti;
    syncChainSettingsFields();
    syncSprintSettingsFields();
    syncPhraseSettingsFields();
    fillVoiceSelects();
    if (el('settingMinimalChrome')) el('settingMinimalChrome').checked = state.settings.chrome === 'minimal';
    if (el('settingFramelessWindow')) el('settingFramelessWindow').checked = Boolean(state.settings.frameless);
    el('settingProvider').value = state.settings.provider || 'none';
    el('settingApiKey').value = state.settings.apiKey || '';
    el('settingModel').value = state.settings.model || '';
    el('settingBaseUrl').value = state.settings.baseUrl || 'http://localhost:11434';
    el('settingAzureEndpoint').value = state.settings.azureEndpoint || '';
    el('settingAzureApiVersion').value = state.settings.azureApiVersion || '';

    var prov = el('settingProvider').value;
    populateModelSelect(prov);
    el('aiModelRow').classList.toggle('wo-hidden', prov === 'none');
    el('aiBaseUrlRow').classList.toggle('wo-hidden', prov !== 'ollama');
    renderAzureRows();
    el('aiTestRow').classList.toggle('wo-hidden', prov === 'none');
    renderStoredAiKeys();
  }

  /* --------------------------------------------------------------------------
   * Publish Studio (Ghost & LinkedIn), Popovers & Edge Multi-Select
   * ------------------------------------------------------------------------*/

  function openExternalUrl(url) {
    var safeUrl = String(url || '').trim();
    if (!safeUrl) return;
    if (window.electronAPI && typeof window.electronAPI.openExternal === 'function') {
      window.electronAPI.openExternal(safeUrl);
      return;
    }
    if (window.scriptableAPI && typeof window.scriptableAPI.openExternal === 'function') {
      window.scriptableAPI.openExternal(safeUrl);
      return;
    }
    if (typeof window.open === 'function') {
      window.open(safeUrl, '_blank', 'noopener');
    }
  }

  function renderPublishResultLink(containerEl, leadText, primaryUrl, primaryLabel, secondaryUrl, secondaryLabel) {
    if (!containerEl) return;
    containerEl.innerHTML = '';
    var msg = document.createElement('span');
    msg.textContent = leadText + ' ';
    containerEl.appendChild(msg);
    if (primaryUrl) {
      var a1 = document.createElement('a');
      a1.href = primaryUrl;
      a1.target = '_blank';
      a1.rel = 'noopener';
      a1.textContent = primaryLabel || primaryUrl;
      containerEl.appendChild(a1);
    }
    if (secondaryUrl) {
      containerEl.appendChild(document.createTextNode(' · '));
      var a2 = document.createElement('a');
      a2.href = secondaryUrl;
      a2.target = '_blank';
      a2.rel = 'noopener';
      a2.textContent = secondaryLabel || secondaryUrl;
      containerEl.appendChild(a2);
    }
    containerEl.classList.remove('wo-hidden');
  }

  function populatePublishImageSelect(selectEl, doc, selectedRef) {
    if (!selectEl) return;
    var noneLabel = selectEl.id === 'liImageSelect' ? 'None (text only)' : 'None';
    selectEl.innerHTML = '';
    var noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = noneLabel;
    selectEl.appendChild(noneOpt);

    var imgs = (doc && doc.meta && doc.meta.images) || {};
    Object.keys(imgs).forEach(function (imgId) {
      var entry = imgs[imgId];
      if (!entry || !entry.dataUri) return;
      var ref = 'wo-img://' + imgId;
      var opt = document.createElement('option');
      opt.value = ref;
      opt.textContent = (entry.alt || entry.filename || imgId).slice(0, 48);
      selectEl.appendChild(opt);
    });
    selectEl.value = selectedRef || '';
  }

  function updateLinkedinCharCounter() {
    var ta = el('liCommentaryTextarea');
    var lbl = el('liCharCount');
    if (!ta || !lbl) return;
    var len = String(ta.value || '').length;
    lbl.textContent = len.toLocaleString() + ' / 3,000 chars';
    lbl.style.color = len > 3000 ? 'var(--wo-accent)' : '';
    renderChannelPreviews();
  }

  function insertTextAtTextareaCaret(ta, textToInsert) {
    if (!ta) return;
    var cur = ta.value || '';
    var start = typeof ta.selectionStart === 'number' ? ta.selectionStart : cur.length;
    var end = typeof ta.selectionEnd === 'number' ? ta.selectionEnd : start;
    var needSpace = start > 0 && !/\s$/.test(cur.slice(0, start)) && !/^\s/.test(textToInsert);
    var prefix = (needSpace ? ' ' : '') + textToInsert;
    ta.value = cur.slice(0, start) + prefix + cur.slice(end);
    var nextPos = start + prefix.length;
    if (typeof ta.setSelectionRange === 'function') {
      ta.focus();
      ta.setSelectionRange(nextPos, nextPos);
    }
    updateLinkedinCharCounter();
  }

  function renderLinkedinMentionChips() {
    var box = el('liMentionChips');
    if (!box) return;
    box.innerHTML = '';
    var contacts = Array.isArray(state.settings.linkedinContacts) ? state.settings.linkedinContacts : [];
    if (contacts.length === 0) {
      var empty = document.createElement('span');
      empty.className = 'wo-setting-status';
      empty.textContent = 'No saved mention contacts yet — save a name & LinkedIn URN below.';
      box.appendChild(empty);
      return;
    }

    contacts.forEach(function (c) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'wo-guide-chip';
      chip.title = 'Insert @' + c.name + ' (' + c.urn + ')';
      chip.textContent = '@ ' + c.name + ' ';

      var del = document.createElement('span');
      del.textContent = '×';
      del.title = 'Remove saved mention';
      del.style.marginLeft = '4px';
      del.style.opacity = '0.7';
      del.addEventListener('click', function (ev) {
        ev.stopPropagation();
        state.settings.linkedinContacts = state.settings.linkedinContacts.filter(function (x) {
          return x.id !== c.id;
        });
        saveSettings();
        renderLinkedinMentionChips();
      });

      chip.addEventListener('click', function () {
        insertTextAtTextareaCaret(el('liCommentaryTextarea'), '@[' + c.name + '](' + c.urn + ')');
      });

      chip.appendChild(del);
      box.appendChild(chip);
    });
  }

  // Publish's destinations: each tab and its panel (the Write_On page only where it can publish).
  var PUBLISH_TABS = { ghost: ['pubTabGhost', 'pubPanelGhost'], linkedin: ['pubTabLinkedin', 'pubPanelLinkedin'], page: ['pubTabPage', 'pubPanelPage'] };

  function switchPublishTab(tab) {
    var name = Object.prototype.hasOwnProperty.call(PUBLISH_TABS, tab) ? tab : 'ghost';
    Object.keys(PUBLISH_TABS).forEach(function (each) {
      var ids = PUBLISH_TABS[each];
      if (el(ids[0])) el(ids[0]).classList.toggle('is-active', each === name);
      if (el(ids[1])) el(ids[1]).classList.toggle('wo-hidden', each !== name);
    });
    var dock = document.querySelector('#' + PUBLISH_TABS[name][1] + ' .wo-publish-dock');
    if (dock && el('publishPreflight')) dock.insertBefore(el('publishPreflight'), dock.firstChild);
  }

  /*
   * Write_On page (issue #158, PP1 and PP2; docs/adr/0023, 0024; logic in src/pages.js): Publish's
   * third tab, on the hosted app with someone signed in. The @name is claimed at the first publish; the
   * page's address shows with a copy button; Publish again and Unpublish; its images go with it. PP2:
   * "Hide from search engines", changing the page's address or the @name (old ones lead on), and the
   * list of my pages. PP3 (docs/adr/0025): the index of my pages at /@name, with its feed, off until
   * turned on. PP5 (docs/adr/0028): the typeface of every page and the index, kept with the account, here
   * and in the account's settings. Nothing is sent until a control is used, and only to this app's own server.
   * Opened as a file, as the desktop app or signed out, the tab doesn't show and nothing is asked.
   */
  var Pages = globalThis.WriteOnPages;
  var pagesKept = { handle: null, index: false, typeface: 'serif', pages: [] };

  /** What the server says of my pages, kept for the tab and the account's settings. */
  function keepPagesLoaded(res) {
    pagesKept = { handle: res.handle, index: res.index, typeface: res.typeface, pages: res.pages, site: res.site };
  }

  var TYPEFACE_SAMPLE = 'Words on the page, and a note in the margin.';

  /** A radio per typeface, named and previewed in its own face (the app embeds each), built once (PP5). */
  function buildTypefaceChoices(boxId, name) {
    var box = el(boxId);
    if (box.childElementCount) return;
    Pages.TYPEFACES.forEach(function (face) {
      var label = document.createElement('label');
      label.className = 'wo-typeface-choice';
      var input = document.createElement('input');
      input.type = 'radio';
      input.name = name;
      input.value = face.id;
      var text = draftSpan('wo-typeface-text', '');
      var sample = draftSpan('wo-typeface-sample', TYPEFACE_SAMPLE);
      sample.style.fontFamily = face.family;
      text.append(draftSpan('wo-typeface-name', face.label), sample, draftSpan('wo-typeface-note', face.note));
      label.append(input, text);
      box.append(label);
    });
  }

  function renderTypefaceChoices(boxId) {
    Array.prototype.forEach.call(el(boxId).querySelectorAll('input'), function (input) { input.checked = input.value === pagesKept.typeface; });
  }

  /** The typeface's line once it is set: the face's name, as the setting shows it. */
  function typefaceSetLine(id) {
    var face = Pages.TYPEFACES.filter(function (f) { return f.id === id; })[0];
    var name = id === 'serif' ? 'the reader’s own serif' : face.label;
    return 'Your pages and index are now set in ' + name + '.';
  }

  /** Sets my pages' typeface; either place shows what the server now has, and the line goes where it was asked. */
  async function changeTypeface(id, say) {
    var res = await Pages.setTypeface(account.api, id);
    if (res.ok) pagesKept.typeface = res.typeface;
    renderTypefaceChoices('pageTypefaceChoices');
    renderAccountTypeface();
    if (!res.ok && res.signedOut) serverSignedOut();
    say(res.ok ? typefaceSetLine(res.typeface) : res.message);
  }

  /** In the account's settings, on the hosted app: the typeface once there is an @name, else where it starts. */
  function renderAccountTypeface() {
    var loaded = Boolean(state.accountPagesLoaded);
    el('accountPagesHeading').classList.toggle('wo-hidden', !loaded);
    el('accountTypefaceRow').classList.toggle('wo-hidden', !(loaded && pagesKept.handle));
    el('accountTypefaceNone').classList.toggle('wo-hidden', !loaded || Boolean(pagesKept.handle));
    renderTypefaceChoices('accountTypefaceChoices');
  }

  /** As the account's settings show: my pages' typeface, from the server, where pages can be published. */
  function loadAccountPages() {
    state.accountPagesLoaded = false;
    renderAccountTypeface();
    if (!Pages.available(account)) return null;
    buildTypefaceChoices('accountTypefaceChoices', 'accountTypeface');
    state.accountPagesReady = Pages.load(account.api).then(function (res) {
      if (res.ok) keepPagesLoaded(res);
      state.accountPagesLoaded = res.ok;
      renderAccountTypeface();
    });
    return state.accountPagesReady;
  }

  /** The id a draft's page is kept under: the server's once synced, so every device keeps one address. */
  function pageDraftId(doc) {
    var entry = Sync.book(syncBooks(), account.user.id).map[doc.id];
    return entry ? entry.id : doc.id;
  }

  function pageResult(message) {
    el('pagePublishResult').textContent = message || '';
    el('pagePublishResult').classList.toggle('wo-hidden', !message);
  }

  function pageListItem(item) {
    var li = document.createElement('li');
    var link = document.createElement('a');
    link.href = item.address;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = item.address;
    li.append(draftSpan('wo-page-list-title', item.title), link, draftSpan('wo-page-list-state', item.state));
    return li;
  }

  function renderPageList() {
    var items = Pages.listView(pagesKept.pages, location.origin);
    el('pageListEmpty').classList.toggle('wo-hidden', items.length > 0);
    el('pageList').replaceChildren.apply(el('pageList'), items.map(pageListItem));
  }

  /** The draft's page as kept, or null before its first publish. */
  function activePage() {
    var doc = activeDoc();
    return doc ? Pages.pageOf(pagesKept.pages, pageDraftId(doc)) : null;
  }

  /** Hide from search engines, the address and the @name: what the page now has. */
  function renderPageSettings(page) {
    if (page) el('pageHideCheck').checked = page.hideFromSearch;
    if (page) el('pageSlugInput').value = page.slug;
    el('pageSlugDetails').classList.toggle('wo-hidden', !page);
    el('pageRenameDetails').classList.toggle('wo-hidden', !pagesKept.handle);
    el('pageRenameInput').placeholder = pagesKept.handle || '';
  }

  /** The typeface of my pages: shown once there is an @name, as the index is. */
  function renderPageTypeface() {
    el('pageTypefaceRow').classList.toggle('wo-hidden', !pagesKept.handle);
    renderTypefaceChoices('pageTypefaceChoices');
  }

  /** The index of my pages: shown once there is an @name; its address and feed while on. */
  function renderPageIndex() {
    var v = Pages.indexView(pagesKept.handle, pagesKept.index, location.origin, pagesKept.site);
    ['pageIndexRow', 'pageIndexNote'].forEach(function (id) { el(id).classList.toggle('wo-hidden', !v.show); });
    el('pageIndexCheck').checked = v.on;
    el('pageIndexLinks').classList.toggle('wo-hidden', !v.on);
    el('pageIndexLink').textContent = v.address;
    el('pageIndexLink').setAttribute('href', v.address || '#');
    el('pageFeedLink').setAttribute('href', v.feed || '#');
  }

  function renderPagePanel() {
    var page = activePage();
    var v = Pages.view(page, location.origin);
    ['pageHandleRow', 'pageHandleNote'].forEach(function (id) { el(id).classList.toggle('wo-hidden', Boolean(pagesKept.handle)); });
    el('pageStatusLine').textContent = v.line;
    el('pageAddressRow').classList.toggle('wo-hidden', !v.address);
    el('pageAddressLink').textContent = v.address;
    if (v.address) el('pageAddressLink').setAttribute('href', v.address);
    el('pagePublishBtn').textContent = v.publish;
    el('pageUnpublishBtn').classList.toggle('wo-hidden', !v.canUnpublish);
    renderPageSettings(page);
    renderPageTypeface();
    renderPageIndex();
    renderPageList();
  }

  function pagesFailed(res) {
    if (res.signedOut) serverSignedOut();
    pageResult(res.message);
    return false;
  }

  /** As Publish opens: the tab only where it can publish, then the @name and pages from the server. */
  function openPagePanel() {
    var on = Pages.available(account);
    el('pubTabPage').classList.toggle('wo-hidden', !on);
    pageResult('');
    if (!on) return null;
    el('pageHideCheck').checked = false;
    buildTypefaceChoices('pageTypefaceChoices', 'pageTypeface');
    renderPagePanel();
    state.pagesReady = Pages.load(account.api).then(function (res) {
      if (!res.ok) return pagesFailed(res);
      keepPagesLoaded(res);
      return renderPagePanel();
    });
    return state.pagesReady;
  }

  function keepPage(page, message) {
    pagesKept.pages = [page].concat(pagesKept.pages.filter(function (p) { return p.draftId !== page.draftId; }));
    renderPagePanel();
    pageResult(message);
  }

  async function claimHandleFirst() {
    if (pagesKept.handle) return true;
    var res = await Pages.claim(account.api, el('pageHandleInput').value);
    if (!res.ok) {
      el('pageHandleInput').focus();
      return pagesFailed(res);
    }
    pagesKept.handle = res.handle;
    pagesKept.site = res.site;
    return true;
  }

  async function publishPage() {
    var doc = activeDoc();
    if (!doc || !(await claimHandleFirst())) return;
    var article = Notes.article(doc, Core, globalThis.WriteOnPublish.renderHtmlRuns, { keepImageRefs: true });
    var res = await Pages.publish(account.api, Pages.body(doc, article, pageDraftId(doc), { hideFromSearch: el('pageHideCheck').checked }));
    if (!res.ok) return pagesFailed(res);
    keepPage(res.page, res.created ? 'Published. Anyone with the address can read it.' : 'Published again, at the same address.');
  }

  async function unpublishPage() {
    var res = await Pages.unpublish(account.api, pageDraftId(activeDoc()));
    if (!res.ok) return pagesFailed(res);
    keepPage(res.page, 'Unpublished: the page is gone. Publishing again brings it back at the same address.');
  }

  /** A published page's address or search setting changed at once; before its first publish, the setting goes with it. */
  async function changePage(wanted, message) {
    var page = activePage();
    if (!page) return;
    var res = await Pages.change(account.api, page.draftId, Object.assign({ slug: page.slug, hideFromSearch: page.hideFromSearch }, wanted));
    if (!res.ok) {
      renderPagePanel();
      return pagesFailed(res);
    }
    keepPage(res.page, message);
  }

  function changeHidden() {
    var hide = el('pageHideCheck').checked;
    return changePage({ hideFromSearch: hide }, hide ? 'Hidden from search engines.' : 'Search engines may list it.');
  }

  function changeAddress() {
    return changePage({ slug: el('pageSlugInput').value }, 'Address changed. The old one sends readers to the new.');
  }

  /** A new @name: every page moves to it, so the list is read again. */
  async function renameHandle() {
    var res = await Pages.claim(account.api, el('pageRenameInput').value);
    if (!res.ok) {
      el('pageRenameInput').focus();
      return pagesFailed(res);
    }
    var loaded = await Pages.load(account.api);
    if (!loaded.ok) return pagesFailed(loaded);
    keepPagesLoaded(loaded);
    el('pageRenameInput').value = '';
    renderPagePanel();
    pageResult('Your @name is now @' + res.handle + '. Old addresses send readers on.');
  }

  /** The index of my pages on or off, at once. */
  async function changeIndex() {
    var res = await Pages.setIndex(account.api, el('pageIndexCheck').checked);
    if (!res.ok) {
      renderPageIndex();
      return pagesFailed(res);
    }
    pagesKept.index = res.index;
    renderPageIndex();
    pageResult(res.index ? 'Your index is on: anyone can see your published pages listed at its address.' : 'Your index is off: your pages are reached only by their links.');
  }

  var PAGE_CONTROLS = ['pagePublishBtn', 'pageUnpublishBtn', 'pageHideCheck', 'pageSlugBtn', 'pageRenameBtn', 'pageIndexCheck', 'pageTypefaceRow'];

  /** One change at a time: the controls wait while it is sent. */
  function pageAction(fn) {
    return function () {
      PAGE_CONTROLS.forEach(function (id) { el(id).disabled = true; });
      pageResult('');
      state.pageSent = Promise.resolve(fn()).finally(function () {
        PAGE_CONTROLS.forEach(function (id) { el(id).disabled = false; });
      });
      return state.pageSent;
    };
  }

  function wirePagePanel() {
    el('pubTabPage').addEventListener('click', function () { switchPublishTab('page'); });
    el('pagePublishBtn').addEventListener('click', pageAction(publishPage));
    el('pageUnpublishBtn').addEventListener('click', pageAction(unpublishPage));
    el('pageHideCheck').addEventListener('change', pageAction(changeHidden));
    el('pageSlugBtn').addEventListener('click', pageAction(changeAddress));
    el('pageRenameBtn').addEventListener('click', pageAction(renameHandle));
    el('pageIndexCheck').addEventListener('change', pageAction(changeIndex));
    el('pageTypefaceChoices').addEventListener('change', function (e) {
      return pageAction(function () { return changeTypeface(e.target.value, pageResult); })();
    });
    el('accountTypefaceChoices').addEventListener('change', function (e) {
      el('accountTypefaceRow').disabled = true;
      state.accountTypefaceSent = changeTypeface(e.target.value, setAccountStatus).finally(function () { el('accountTypefaceRow').disabled = false; });
    });
    el('pageCopyBtn').addEventListener('click', function () { copyToClipboard(el('pageAddressLink').textContent, 'Address copied'); });
  }

  /** The blog the Ghost tab sends to, as the publishing text names it: its host, or "your blog". */
  function blogName() {
    return Core.ghostBlogName(el('ghostSiteUrlInput') ? el('ghostSiteUrlInput').value : '');
  }

  /** Name the blog in the Ghost tab, its Send button and the draft option (slice L2). */
  function refreshBlogLabels() {
    var name = blogName();
    var tab = el('pubTabGhost');
    if (tab) tab.textContent = (name === 'your blog' ? 'Your blog' : name) + ' (Ghost)';
    var send = el('sendGhostBtn');
    if (send && !send.disabled) send.textContent = 'Send to ' + name;
    var draft = el('ghostStatusSelect') ? el('ghostStatusSelect').querySelector('option[value="draft"]') : null;
    if (draft) draft.textContent = 'Draft on ' + name;
  }

  function readPublishFieldsToSettings() {
    state.settings.ghost = Object.assign({}, state.settings.ghost, {
      siteUrl: el('ghostSiteUrlInput') ? el('ghostSiteUrlInput').value.trim() : '',
      adminApiKey: el('ghostApiKeyInput') ? el('ghostApiKeyInput').value.trim() : '',
      proxyUrl: el('ghostProxyUrlInput') ? el('ghostProxyUrlInput').value.trim() : '',
      defaultStatus: el('ghostStatusSelect') ? el('ghostStatusSelect').value : 'draft'
    });
    state.settings.linkedin = Object.assign({}, state.settings.linkedin, {
      clientId: el('liClientIdInput') ? el('liClientIdInput').value.trim() : '',
      clientSecret: el('liClientSecretInput') ? el('liClientSecretInput').value.trim() : '',
      accessToken: el('liAccessTokenInput') ? el('liAccessTokenInput').value.trim() : '',
      authorUrn: el('liAuthorUrnInput') ? el('liAuthorUrnInput').value.trim() : '',
      visibility: el('liVisibilitySelect') ? el('liVisibilitySelect').value : 'PUBLIC'
    });
    saveSettings();
  }

  /** The CORS help only on file://, the proxy URL only where the page fetches Ghost itself (DR5b). */
  function ghostHelpPlaces() {
    return globalThis.WriteOnPublish.ghostHelpPlaces({
      protocol: location.protocol,
      electron: Boolean(window.electronAPI),
      scriptable: Boolean(window.scriptableAPI),
      hosted: account.hosted
    });
  }

  function showGhostHelp() {
    var places = ghostHelpPlaces();
    el('ghostCorsDetails').classList.toggle('wo-hidden', !places.corsHelp);
    el('ghostCorsDetails').open = false;
    el('ghostProxyUrlRow').classList.toggle('wo-hidden', !places.proxyUrl);
  }

  function openPublishModal(defaultTab) {
    var doc = activeDoc();
    if (!doc) return;
    ensureDocMeta(doc);
    closeAllPopoversExcept(null);

    var gCfg = state.settings.ghost || {};
    var gp = doc.meta.ghostPost || {};
    if (el('ghostSiteUrlInput')) el('ghostSiteUrlInput').value = gCfg.siteUrl || '';
    refreshBlogLabels();
    if (el('ghostApiKeyInput')) el('ghostApiKeyInput').value = gCfg.adminApiKey || '';
    if (el('ghostProxyUrlInput')) el('ghostProxyUrlInput').value = gCfg.proxyUrl || '';
    if (el('ghostTitleInput')) el('ghostTitleInput').value = doc.title || 'Untitled';
    if (el('ghostStatusSelect')) el('ghostStatusSelect').value = gp.status || gCfg.defaultStatus || 'draft';
    if (el('ghostTagsInput')) el('ghostTagsInput').value = gp.tagsCsv || '';
    if (el('ghostSlugInput')) el('ghostSlugInput').value = gp.slug || '';
    if (el('ghostExcerptInput')) el('ghostExcerptInput').value = gp.excerpt || '';
    populatePublishImageSelect(el('ghostFeatureImageSelect'), doc, doc.meta.featureImageRef || '');
    if (el('ghostUpdateExistingRow')) {
      var hasExisting = Boolean(gp && gp.id);
      el('ghostUpdateExistingRow').classList.toggle('wo-hidden', !hasExisting);
      if (el('ghostUpdateExistingCheck')) el('ghostUpdateExistingCheck').checked = hasExisting;
    }
    if (el('ghostCorsSnippetCode') && Core.getGhostCorsConfigSnippet) {
      var origin = typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? location.origin : '*';
      el('ghostCorsSnippetCode').textContent = Core.getGhostCorsConfigSnippet(origin);
    }
    showGhostHelp();
    if (el('ghostConnStatus')) el('ghostConnStatus').textContent = '';
    if (el('ghostPublishResult')) el('ghostPublishResult').classList.add('wo-hidden');

    var liCfg = state.settings.linkedin || {};
    if (el('liClientIdInput')) el('liClientIdInput').value = liCfg.clientId || '';
    if (el('liClientSecretInput')) el('liClientSecretInput').value = liCfg.clientSecret || '';
    if (el('liAccessTokenInput')) el('liAccessTokenInput').value = liCfg.accessToken || '';
    if (el('liAuthorUrnInput')) el('liAuthorUrnInput').value = liCfg.authorUrn || '';
    if (el('liVisibilitySelect')) el('liVisibilitySelect').value = liCfg.visibility || 'PUBLIC';
    if (el('linkedinGuideDetails')) el('linkedinGuideDetails').open = !liCfg.accessToken;

    var liDraft = Core.formatDraftForLinkedin ? Core.formatDraftForLinkedin(doc) : { text: '', firstImageRef: '' };
    if (el('liCommentaryTextarea')) el('liCommentaryTextarea').value = liDraft.text || '';
    populatePublishImageSelect(el('liImageSelect'), doc, liDraft.firstImageRef || '');
    updateLinkedinCharCounter();
    renderLinkedinMentionChips();
    if (el('liConnStatus')) el('liConnStatus').textContent = '';
    if (el('liPublishResult')) el('liPublishResult').classList.add('wo-hidden');

    renderPublishPreflight(doc);
    openPagePanel();
    switchPublishTab(defaultTab === 'page' && !Pages.available(account) ? 'ghost' : defaultTab);
    if (el('publishModal')) openAccessibleModal('publishModal', document.activeElement);
  }

  async function publishCurrentDraftToGhost(overrides, transportFn) {
    var doc = activeDoc();
    if (!doc) throw new Error('No active draft');
    ensureDocMeta(doc);
    readPublishFieldsToSettings();
    var o = overrides || {};
    if (!(o.siteUrl || state.settings.ghost.siteUrl) && el('ghostSiteUrlInput')) el('ghostSiteUrlInput').focus();
    var gp = doc.meta.ghostPost || {};
    var useExisting =
      o.updateExisting !== undefined
        ? Boolean(o.updateExisting)
        : Boolean(gp.id && gp.updatedAt && el('ghostUpdateExistingCheck') && el('ghostUpdateExistingCheck').checked);

    var tagsCsv = o.tagsCsv !== undefined ? o.tagsCsv : (el('ghostTagsInput') ? el('ghostTagsInput').value.trim() : '');
    var slug = o.slug !== undefined ? o.slug : (el('ghostSlugInput') ? el('ghostSlugInput').value.trim() : '');
    var excerpt = o.excerpt !== undefined ? o.excerpt : (el('ghostExcerptInput') ? el('ghostExcerptInput').value.trim() : '');

    var res = await Core.publishToGhost(
      {
        doc: doc,
        siteUrl: o.siteUrl || state.settings.ghost.siteUrl,
        adminApiKey: o.adminApiKey || state.settings.ghost.adminApiKey,
        proxyUrl: o.proxyUrl !== undefined ? o.proxyUrl : state.settings.ghost.proxyUrl,
        title: o.title || (el('ghostTitleInput') ? el('ghostTitleInput').value.trim() : doc.title),
        status: o.status || (el('ghostStatusSelect') ? el('ghostStatusSelect').value : 'draft'),
        tagsCsv: tagsCsv,
        slug: slug,
        excerpt: excerpt,
        featureImageRef:
          o.featureImageRef !== undefined
            ? o.featureImageRef
            : (el('ghostFeatureImageSelect') ? el('ghostFeatureImageSelect').value : doc.meta.featureImageRef),
        existingPostId: useExisting ? gp.id : '',
        updatedAt: useExisting ? gp.updatedAt : ''
      },
      transportFn
    );

    doc.meta.ghostPost = {
      id: res.id,
      updatedAt: res.updatedAt,
      url: res.url,
      editorUrl: res.editorUrl,
      status: res.status,
      slug: (res.post && res.post.slug) || slug,
      tagsCsv: tagsCsv,
      excerpt: excerpt
    };
    saveToStorage();
    return res;
  }

  async function publishCurrentDraftToLinkedin(overrides, transportFn) {
    var doc = activeDoc();
    if (!doc) throw new Error('No active draft');
    readPublishFieldsToSettings();
    var o = overrides || {};
    var res = await Core.publishToLinkedin(
      {
        doc: doc,
        accessToken: o.accessToken || state.settings.linkedin.accessToken,
        authorUrn: o.authorUrn !== undefined ? o.authorUrn : state.settings.linkedin.authorUrn,
        visibility: o.visibility || (el('liVisibilitySelect') ? el('liVisibilitySelect').value : 'PUBLIC'),
        commentary: o.commentary !== undefined ? o.commentary : (el('liCommentaryTextarea') ? el('liCommentaryTextarea').value : ''),
        imageRef: o.imageRef !== undefined ? o.imageRef : (el('liImageSelect') ? el('liImageSelect').value : ''),
        proxyUrl: o.proxyUrl !== undefined ? o.proxyUrl : state.settings.ghost.proxyUrl
      },
      transportFn
    );

    if (res && res.authorUrn && !state.settings.linkedin.authorUrn) {
      state.settings.linkedin.authorUrn = res.authorUrn;
      if (el('liAuthorUrnInput')) el('liAuthorUrnInput').value = res.authorUrn;
      saveSettings();
    }
    return res;
  }

  async function copyAndOpenLinkedinComposer() {
    var raw = el('liCommentaryTextarea') ? el('liCommentaryTextarea').value : Core.formatDraftForLinkedin(activeDoc()).text;
    var clip = Core.stripLinkedinMentionsForClipboard ? Core.stripLinkedinMentionsForClipboard(raw) : raw;
    await writeClipboard(clip);
    openExternalUrl('https://www.linkedin.com/feed/?shareActive=true');
    showToast('Copied clean LinkedIn post — paste into LinkedIn composer');
    return clip;
  }

  async function startGuidedLinkedinOAuth() {
    readPublishFieldsToSettings();
    var clientId = state.settings.linkedin.clientId;
    var clientSecret = state.settings.linkedin.clientSecret;
    var authUrl = Core.buildLinkedinOAuthUrl({ clientId: clientId });
    var st = el('liConnStatus');

    if (window.electronAPI && typeof window.electronAPI.startLinkedinOAuth === 'function') {
      if (st) st.textContent = 'Waiting for browser LinkedIn authorization…';
      var callbackRes = await window.electronAPI.startLinkedinOAuth({ authUrl: authUrl });
      if (!clientSecret) {
        if (el('liAuthCodeInput')) el('liAuthCodeInput').value = callbackRes.code || '';
        throw new Error('Authorized code received — enter the client secret and click Exchange code.');
      }
      if (st) st.textContent = 'Exchanging code for access token…';
      var tok = await Core.exchangeLinkedinAuthCode({
        code: callbackRes.code,
        redirectUri: callbackRes.redirectUri,
        clientId: clientId,
        clientSecret: clientSecret
      });
      state.settings.linkedin.accessToken = tok.accessToken;
      if (el('liAccessTokenInput')) el('liAccessTokenInput').value = tok.accessToken;
      var prof = await Core.fetchLinkedinMemberProfile({ accessToken: tok.accessToken });
      state.settings.linkedin.authorUrn = prof.authorUrn;
      if (el('liAuthorUrnInput')) el('liAuthorUrnInput').value = prof.authorUrn;
      saveSettings();
      if (st) st.textContent = 'Connected as ' + prof.name;
      showToast('Connected LinkedIn: ' + prof.name);
      return prof;
    }

    openExternalUrl(authUrl);
    if (st) {
      st.textContent = 'Sign in on LinkedIn tab, then copy ?code= from the redirect URL and click Exchange code.';
    }
    if (el('liAuthCodeInput')) el('liAuthCodeInput').focus();
    return { opened: true, authUrl: authUrl };
  }

  function findBlockIdAtPointer(ev) {
    var direct = ev && ev.target && ev.target.closest ? ev.target.closest('.wo-block[data-block-id]') : null;
    if (direct) return direct.getAttribute('data-block-id');
    var container = el('editorContainer');
    if (!container || typeof ev.clientY !== 'number' || ev.clientY === 0) return null;
    var blocks = container.querySelectorAll('.wo-block[data-block-id]');
    for (var i = 0; i < blocks.length; i += 1) {
      if (typeof blocks[i].getBoundingClientRect !== 'function') continue;
      var r = blocks[i].getBoundingClientRect();
      if (ev.clientY >= r.top - 10 && ev.clientY <= r.bottom + 10) {
        return blocks[i].getAttribute('data-block-id');
      }
    }
    return null;
  }

  function bindMultiBlockSelectionEvents() {
    var container = el('editorContainer');
    if (!container) return;

    container.addEventListener('mousedown', function (ev) {
      if (ev.button !== 0) return;
      if (
        ev.target &&
        ev.target.closest &&
        ev.target.closest('button, input, select, textarea, .wo-gutter-btn, .wo-alt, .wo-ghost, .wo-math, .wo-inline-image, .wo-spine-controls')
      ) {
        return;
      }
      var blockEl = ev.target && ev.target.closest ? ev.target.closest('.wo-block[data-block-id]') : null;
      if (!blockEl) {
        clearMultiBlockSelection();
        return;
      }
      var bid = blockEl.getAttribute('data-block-id');
      if (ev.shiftKey && state.activeBlockId && state.activeBlockId !== bid) {
        ev.preventDefault();
        setMultiBlockSelection(state.activeBlockId, bid);
        state.pointerMouseIsDown = false;
        state.pointerDragAnchorBlockId = null;
        return;
      }
      clearMultiBlockSelection();
      state.pointerMouseIsDown = true;
      state.pointerDragAnchorBlockId = bid;
      state.activeBlockId = bid;
    });

    document.addEventListener('mousemove', function (ev) {
      if (!state.pointerMouseIsDown || !state.pointerDragAnchorBlockId) return;
      var overBlockId = findBlockIdAtPointer(ev);
      if (!overBlockId) return;
      if (overBlockId !== state.pointerDragAnchorBlockId || state.multiBlockSelection) {
        setMultiBlockSelection(state.pointerDragAnchorBlockId, overBlockId);
      }
    });

    var endPointerDrag = function () {
      state.pointerMouseIsDown = false;
      state.pointerDragAnchorBlockId = null;
    };
    document.addEventListener('mouseup', endPointerDrag);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('blur', endPointerDrag);
    }

    document.addEventListener('copy', function (ev) {
      if (!state.multiBlockSelection) return;
      var ae = document.activeElement;
      if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) return;
      ev.preventDefault();
      var copyTxt = getMultiSelectedText(true);
      if (ev.clipboardData && typeof ev.clipboardData.setData === 'function') {
        ev.clipboardData.setData('text/plain', copyTxt);
      }
      writeClipboard(copyTxt);
      showToast('Copied selected blocks');
    });

    document.addEventListener('cut', function (ev) {
      if (!state.multiBlockSelection) return;
      var ae = document.activeElement;
      if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) return;
      ev.preventDefault();
      var cutTxt = getMultiSelectedText(true);
      if (ev.clipboardData && typeof ev.clipboardData.setData === 'function') {
        ev.clipboardData.setData('text/plain', cutTxt);
      }
      writeClipboard(cutTxt);
      deleteMultiSelectedBlocks();
      showToast('Cut selected blocks');
    });
  }

  function bindImageMathAndPublishUi() {
    // Inline Image Popover
    if (el('imgCloseBtn')) {
      el('imgCloseBtn').addEventListener('click', function () {
        closeAllPopoversExcept(null);
      });
    }
    if (el('imgCaptionInput')) {
      el('imgCaptionInput').addEventListener('input', function (e) {
        var t = state.imageTarget;
        if (!t) return;
        updateImageTokenInBlock(t.blockId, t.imgSrc, e.target.value);
      });
    }
    var widthBtns = document.querySelectorAll('.js-img-width');
    for (var w = 0; w < widthBtns.length; w += 1) {
      widthBtns[w].addEventListener('click', function () {
        var t = state.imageTarget;
        var nextW = this.getAttribute('data-width') || 'regular';
        if (!t || !t.imgId) return;
        var doc = activeDoc();
        ensureDocMeta(doc);
        if (!doc.meta.images[t.imgId]) return;
        doc.meta.images[t.imgId].cardWidth = nextW;
        for (var j = 0; j < widthBtns.length; j += 1) {
          widthBtns[j].classList.toggle('is-current', widthBtns[j].getAttribute('data-width') === nextW);
        }
        renderSingleBlock(t.blockId);
        saveToStorage();
      });
    }
    if (el('imgSetFeatureBtn')) {
      el('imgSetFeatureBtn').addEventListener('click', function () {
        var t = state.imageTarget;
        if (!t) return;
        var doc = activeDoc();
        ensureDocMeta(doc);
        doc.meta.featureImageRef = doc.meta.featureImageRef === t.imgSrc ? '' : t.imgSrc;
        el('imgSetFeatureBtn').textContent = doc.meta.featureImageRef === t.imgSrc ? 'Feature image ✓' : 'Set as feature image';
        saveToStorage();
        showToast(doc.meta.featureImageRef ? 'Set as Ghost feature image' : 'Cleared Ghost feature image');
      });
    }
    if (el('imgDeleteBtn')) {
      el('imgDeleteBtn').addEventListener('click', function () {
        var t = state.imageTarget;
        if (!t) return;
        updateImageTokenInBlock(t.blockId, t.imgSrc, null);
        closeAllPopoversExcept(null);
        showToast('Removed inline image');
      });
    }

    // Link box (slice M1)
    el('linkForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      applyLink();
    });
    el('linkCloseBtn').addEventListener('click', function () { closeAllPopoversExcept(null); });
    el('linkRemoveBtn').addEventListener('click', removeLink);
    el('linkOpenBtn').addEventListener('click', function () {
      var t = state.linkTarget;
      closeAllPopoversExcept(null);
      if (t) openExternalUrl(Links.safeHref(t.href));
    });

    // LaTeX Math Popover
    if (el('mathCloseBtn')) {
      el('mathCloseBtn').addEventListener('click', function () {
        closeAllPopoversExcept(null);
      });
    }
    if (el('mathInput')) {
      el('mathInput').addEventListener('input', refreshMathPreviewBox);
      el('mathInput').addEventListener('keydown', function (ev) {
        if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
          ev.preventDefault();
          applyMathPopoverChanges(false);
        }
      });
    }
    if (el('mathDisplayCheck')) {
      el('mathDisplayCheck').addEventListener('change', refreshMathPreviewBox);
    }
    if (el('mathApplyBtn')) {
      el('mathApplyBtn').addEventListener('click', function () {
        applyMathPopoverChanges(false);
      });
    }
    if (el('mathDeleteBtn')) {
      el('mathDeleteBtn').addEventListener('click', function () {
        applyMathPopoverChanges(true);
      });
    }

    // Publish Studio Modal
    if (el('closePublishModalBtn')) {
      el('closePublishModalBtn').addEventListener('click', function () {
        closeAccessibleModal('publishModal');
      });
    }
    if (el('pubTabGhost')) {
      el('pubTabGhost').addEventListener('click', function () { switchPublishTab('ghost'); });
    }
    if (el('pubTabLinkedin')) {
      el('pubTabLinkedin').addEventListener('click', function () { switchPublishTab('linkedin'); });
    }
    wirePagePanel();
    if (el('ghostSiteUrlInput')) el('ghostSiteUrlInput').addEventListener('input', refreshBlogLabels);
    ['ghostSiteUrlInput', 'ghostApiKeyInput', 'ghostProxyUrlInput', 'ghostStatusSelect', 'liClientIdInput', 'liClientSecretInput', 'liAccessTokenInput', 'liAuthorUrnInput', 'liVisibilitySelect'].forEach(function (id) {
      var node = el(id);
      if (node) {
        node.addEventListener('change', readPublishFieldsToSettings);
      }
    });
    if (el('testGhostBtn')) {
      el('testGhostBtn').addEventListener('click', async function () {
        readPublishFieldsToSettings();
        var st = el('ghostConnStatus');
        st.textContent = 'Connecting…';
        try {
          var res = await Core.testGhostConnection(state.settings.ghost);
          st.textContent = 'Connected to ' + (res.siteTitle || res.url);
        } catch (err) {
          st.textContent = err && err.message ? err.message : 'Ghost test failed';
        }
      });
    }
    if (el('copyGhostCorsBtn')) {
      el('copyGhostCorsBtn').addEventListener('click', function () {
        var code = el('ghostCorsSnippetCode') ? el('ghostCorsSnippetCode').textContent : '';
        copyToClipboard(code, 'Copied Nginx CORS config');
      });
    }
    if (el('copyGhostHtmlBtn')) {
      el('copyGhostHtmlBtn').addEventListener('click', function () {
        var html = Core.buildGhostPostHtml(activeDoc(), {
          title: el('ghostTitleInput') ? el('ghostTitleInput').value.trim() : activeDoc().title
        });
        copyToClipboard(html, 'Copied clean Ghost HTML');
      });
    }
    if (el('sendGhostBtn')) {
      el('sendGhostBtn').addEventListener('click', async function () {
        var btn = el('sendGhostBtn');
        var name = blogName();
        btn.disabled = true;
        btn.textContent = 'Sending…';
        try {
          var postedId = state.activeDocId;
          var res = await publishCurrentDraftToGhost();
          var resBox = el('ghostPublishResult');
          renderPublishResultLink(
            resBox,
            res.status === 'published' ? 'Published to ' + name + '!' : 'Saved Draft on ' + name + '!',
            res.editorUrl,
            'Open in Ghost Editor',
            res.status === 'published' ? res.url : '',
            res.status === 'published' ? 'View Live Post' : ''
          );
          showToast(res.status === 'published' ? 'Published to ' + name : 'Saved Ghost draft');
          if (res.status === 'published') offerFinished(postedId);
        } catch (err) {
          var errBox = el('ghostPublishResult');
          if (errBox) {
            errBox.textContent = err && err.message ? err.message : 'Ghost publish failed';
            errBox.classList.remove('wo-hidden');
          }
          showToast(err && err.message ? err.message : 'Ghost publish failed');
        } finally {
          btn.disabled = false;
          refreshBlogLabels();
        }
      });
    }

    if (el('liOAuthConnectBtn')) {
      el('liOAuthConnectBtn').addEventListener('click', async function () {
        try {
          await startGuidedLinkedinOAuth();
        } catch (err) {
          if (el('liConnStatus')) el('liConnStatus').textContent = err && err.message ? err.message : 'OAuth setup needed';
        }
      });
    }
    if (el('liExchangeCodeBtn')) {
      el('liExchangeCodeBtn').addEventListener('click', async function () {
        readPublishFieldsToSettings();
        var code = el('liAuthCodeInput') ? el('liAuthCodeInput').value.trim() : '';
        var st = el('liConnStatus');
        if (!code) {
          if (st) st.textContent = 'Paste the ?code= value first.';
          return;
        }
        try {
          if (st) st.textContent = 'Exchanging code…';
          var tok = await Core.exchangeLinkedinAuthCode({
            code: code,
            clientId: state.settings.linkedin.clientId,
            clientSecret: state.settings.linkedin.clientSecret,
            proxyUrl: state.settings.ghost.proxyUrl
          });
          state.settings.linkedin.accessToken = tok.accessToken;
          if (el('liAccessTokenInput')) el('liAccessTokenInput').value = tok.accessToken;
          var prof = await Core.fetchLinkedinMemberProfile({ accessToken: tok.accessToken, proxyUrl: state.settings.ghost.proxyUrl });
          state.settings.linkedin.authorUrn = prof.authorUrn;
          if (el('liAuthorUrnInput')) el('liAuthorUrnInput').value = prof.authorUrn;
          saveSettings();
          if (st) st.textContent = 'Connected as ' + prof.name;
        } catch (err) {
          if (st) st.textContent = err && err.message ? err.message : 'Exchange failed';
        }
      });
    }
    if (el('liVerifyTokenBtn')) {
      el('liVerifyTokenBtn').addEventListener('click', async function () {
        readPublishFieldsToSettings();
        var st = el('liConnStatus');
        try {
          if (st) st.textContent = 'Verifying token…';
          var prof = await Core.fetchLinkedinMemberProfile({
            accessToken: state.settings.linkedin.accessToken,
            proxyUrl: state.settings.ghost.proxyUrl
          });
          state.settings.linkedin.authorUrn = prof.authorUrn;
          if (el('liAuthorUrnInput')) el('liAuthorUrnInput').value = prof.authorUrn;
          saveSettings();
          if (st) st.textContent = 'Verified: ' + prof.name + ' (' + prof.authorUrn + ')';
        } catch (err) {
          if (st) st.textContent = err && err.message ? err.message : 'Verification failed';
        }
      });
    }
    if (el('liAddContactBtn')) {
      el('liAddContactBtn').addEventListener('click', function () {
        var name = el('liContactNameInput') ? el('liContactNameInput').value.trim() : '';
        var urn = el('liContactUrnInput') ? el('liContactUrnInput').value.trim() : '';
        if (!name || !/^urn:li:(person|organization):[A-Za-z0-9_-]+$/.test(urn)) {
          showToast('Enter exact name and valid urn:li:person:… or urn:li:organization:…');
          return;
        }
        state.settings.linkedinContacts = state.settings.linkedinContacts || [];
        state.settings.linkedinContacts.push({ id: Core.nextId('li'), name: name, urn: urn });
        saveSettings();
        el('liContactNameInput').value = '';
        el('liContactUrnInput').value = '';
        renderLinkedinMentionChips();
        insertTextAtTextareaCaret(el('liCommentaryTextarea'), '@[' + name + '](' + urn + ')');
        updateLinkedinCharCounter();
      });
    }
    if (el('liRefreshFromDraftBtn')) {
      el('liRefreshFromDraftBtn').addEventListener('click', function () {
        var d = Core.formatDraftForLinkedin(activeDoc());
        if (el('liCommentaryTextarea')) el('liCommentaryTextarea').value = d.text || '';
        updateLinkedinCharCounter();
      });
    }
    if (el('liCommentaryTextarea')) {
      el('liCommentaryTextarea').addEventListener('input', updateLinkedinCharCounter);
    }
    if (el('liCopyAndOpenBtn')) {
      el('liCopyAndOpenBtn').addEventListener('click', copyAndOpenLinkedinComposer);
    }
    if (el('liPublishDirectBtn')) {
      el('liPublishDirectBtn').addEventListener('click', async function () {
        var btn = el('liPublishDirectBtn');
        var prev = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Publishing…';
        try {
          var postedId = state.activeDocId;
          var res = await publishCurrentDraftToLinkedin();
          renderPublishResultLink(el('liPublishResult'), 'Posted to LinkedIn!', res.postUrl, 'View Post on LinkedIn');
          showToast('Published to LinkedIn');
          offerFinished(postedId);
        } catch (err) {
          var errBox = el('liPublishResult');
          if (errBox) {
            errBox.textContent = err && err.message ? err.message : 'LinkedIn publish failed';
            errBox.classList.remove('wo-hidden');
          }
          showToast(err && err.message ? err.message : 'LinkedIn publish failed');
        } finally {
          btn.disabled = false;
          btn.textContent = prev || 'Publish directly to LinkedIn';
        }
      });
    }
  }

  /*
   * The phone layout (640 px and below): Drafts and More leave the toolbar for the bottom bar,
   * each just before its slot there, and go back to where they were when the window widens.
   * The same elements move, so their ids, listeners and shortcuts stay as they are.
   */
  var PHONE_BAR_QUERY = '(max-width: 640px)';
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

  function syncPhoneBar() {
    var onPhone = typeof window.matchMedia === 'function' && window.matchMedia(PHONE_BAR_QUERY).matches;
    placeInPhoneBar('draftsMenuBtn', onPhone);
    placeInPhoneBar('mobileMoreBtn', onPhone);
  }

  /** The whole text of the paragraph with the caret, when the caret is not on a word. */
  function activeParagraphSelection() {
    var editable = state.activeBlockId
      ? el('editorContainer').querySelector('.wo-editable[data-block-id="' + state.activeBlockId + '"]')
      : null;
    if (!editable || !editable.textContent.trim()) return null;
    var range = document.createRange();
    range.selectNodeContents(editable);
    return { range: range };
  }

  /** Format, on a phone: the selection toolbar (bold, italic, ghost, alternative) for the words at the caret. */
  function openFormatAtCaret() {
    closeAllPopoversExcept(null);
    var info = expandCaretToWordIfCollapsed() || activeParagraphSelection();
    if (!info) {
      showToast('Put the caret in a paragraph to format it');
      return;
    }
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(info.range);
    updateSelectionToolbar();
  }

  function bindUi() {
    // Topbar menus
    wireAccessibleMenu('fileMenuBtn', 'fileMenu');
    wireAccessibleMenu('toolsMenuBtn', 'toolsMenu');
    el('fileShareSection').classList.toggle('wo-hidden', !Toolbar.canShare(navigator));

    function closeMobileActions() {
      if (el('mobileActions')) el('mobileActions').classList.add('wo-hidden');
      if (el('mobileMoreBtn')) el('mobileMoreBtn').setAttribute('aria-expanded', 'false');
    }
    if (el('mobileMoreBtn')) el('mobileMoreBtn').addEventListener('click', function (ev) {
      ev.stopPropagation();
      var panel = el('mobileActions');
      var opening = panel.classList.contains('wo-hidden');
      panel.classList.toggle('wo-hidden', !opening);
      el('mobileMoreBtn').setAttribute('aria-expanded', opening ? 'true' : 'false');
      if (opening) {
        // From 1100 to 1279 px More sits mid-bar, and the stylesheet opens the sheet under it (slice 15g).
        panel.style.setProperty('--wo-more-left', Math.round(el('mobileMoreBtn').getBoundingClientRect().left) + 'px');
        var shownItems = Array.prototype.filter.call(panel.querySelectorAll('button'), function (b) {
          return b.getClientRects().length > 0;
        });
        var first = shownItems[0] || panel.querySelector('button');
        if (first) first.focus();
      }
    });
    if (el('mobileOverflowBtn')) el('mobileOverflowBtn').addEventListener('click', function () { closeMobileActions(); toggleOverflowDrawer(true); });
    if (el('mobileLabBtn')) el('mobileLabBtn').addEventListener('click', function () { closeMobileActions(); toggleLabDrawer(true); });
    if (el('mobileSourceBtn')) el('mobileSourceBtn').addEventListener('click', function () { closeMobileActions(); toggleSourceMode(); });
    if (el('mobileSpineBtn')) el('mobileSpineBtn').addEventListener('click', function () { closeMobileActions(); toggleSpineView(); });
    if (el('mobileEarBtn')) el('mobileEarBtn').addEventListener('click', function () { closeMobileActions(); if (state.earState.active) stopEarPass(); else startEarPass(); });
    el('mobileTimelapseBtn').addEventListener('click', function () { closeMobileActions(); openTimelapse(); });
    if (el('mobileImageBtn')) el('mobileImageBtn').addEventListener('click', function () { closeMobileActions(); state.pendingImageBlockId = state.activeBlockId; el('imageFileInput').click(); });
    if (el('mobileMathBtn')) el('mobileMathBtn').addEventListener('click', function () { closeMobileActions(); insertOrWrapMathSelection(); });
    if (el('mobileFileBtn')) el('mobileFileBtn').addEventListener('click', function () { closeMobileActions(); closeAllPopoversExcept('fileMenu'); openMenuInActiveChrome('fileMenu', el('mobileFileBtn')); });
    if (el('mobileSettingsBtn')) el('mobileSettingsBtn').addEventListener('click', function () { closeMobileActions(); syncSettingsModalFields(); openAccessibleModal('settingsModal', el('mobileMoreBtn')); });
    // On the hosted app, the account (slice U10: the top bar's account button left for Settings).
    el('mobileAccountBtn').addEventListener('click', function () { closeMobileActions(); openAccount(); });
    if (el('mobilePublishBtn')) el('mobilePublishBtn').addEventListener('click', function () { closeMobileActions(); openPublishModal('ghost'); });
    el('mobileStatsBtn').addEventListener('click', function () {
      closeMobileActions();
      closeAllPopoversExcept('statsPopover');
      openMenuInActiveChrome('statsPopover', el('docTitleInput'));
    });
    el('mobileBarOverflowBtn').addEventListener('click', function () { closeAllPopoversExcept(null); toggleOverflowDrawer(); });
    el('mobileBarLabBtn').addEventListener('click', function () { closeAllPopoversExcept(null); toggleLabDrawer(); });
    el('mobileFormatBtn').addEventListener('mousedown', function (ev) { ev.preventDefault(); });
    el('mobileFormatBtn').addEventListener('click', openFormatAtCaret);
    syncPhoneBar();
    if (typeof window.matchMedia === 'function') {
      var phoneMq = window.matchMedia(PHONE_BAR_QUERY);
      if (typeof phoneMq.addEventListener === 'function') phoneMq.addEventListener('change', syncPhoneBar);
    }
    el('draftsMenuBtn').addEventListener('click', function (ev) {
      ev.stopPropagation();
      closeAllPopoversExcept(null);
      toggleDraftsSidebar();
    });
    el('closeDraftsBtn').addEventListener('click', function () { toggleDraftsSidebar(false); });
    el('draftsSearchInput').addEventListener('input', renderDraftsList);
    el('draftsShelves').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-shelf]');
      if (btn) showShelf(btn.getAttribute('data-shelf'));
    });
    el('finishedMoveBackBtn').addEventListener('click', function () { moveDraftBack(state.activeDocId); });
    el('backupDraftsBtn').addEventListener('click', backupAllDrafts);
    el('newFolderBtn').addEventListener('click', function () { showNewFolderForm(el('newFolderForm').classList.contains('wo-hidden')); });
    el('newFolderCancelBtn').addEventListener('click', function () { showNewFolderForm(false); });
    el('newFolderForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      addFolder(el('newFolderInput').value);
    });
    el('draftsSidebar').addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      ev.preventDefault();
      ev.stopPropagation();
      toggleDraftsSidebar(false);
      el('draftsMenuBtn').focus();
    });

    el('paletteInput').addEventListener('input', renderPalette);
    el('paletteInput').addEventListener('keydown', onPaletteKeydown);
    wireFindBar();
    el('commandPalette').addEventListener('mousedown', function (ev) {
      if (ev.target === el('commandPalette')) closeAccessibleModal('commandPalette');
    });

    el('newDraftBtn').addEventListener('click', function () {
      closeAllPopoversExcept(null);
      createNewDraft();
    });

    el('fileMenuBtn').addEventListener('click', function (ev) {
      ev.stopPropagation();
      var menu = el('fileMenu');
      var willOpen = menu.classList.contains('wo-hidden');
      closeAllPopoversExcept(willOpen ? 'fileMenu' : null);
      if (willOpen) openMenuInActiveChrome('fileMenu', el('fileMenuBtn'));
    });

    el('toolsMenuBtn').addEventListener('click', function (ev) {
      ev.stopPropagation();
      var willOpen = el('toolsMenu').classList.contains('wo-hidden');
      closeAllPopoversExcept(willOpen ? 'toolsMenu' : null);
      if (willOpen) openMenuInActiveChrome('toolsMenu', el('toolsMenuBtn'));
    });
    // Choosing a tool closes the menu first (capture), so what the tool opens stays open.
    el('toolsMenu').addEventListener('click', function (ev) {
      if (!ev.target.closest('.wo-menu-item')) return;
      var fromKeyboard = el('toolsMenu').contains(document.activeElement);
      el('toolsMenu').classList.add('wo-hidden');
      el('toolsMenuBtn').setAttribute('aria-expanded', 'false');
      restoreFloatingMenusToTopbar();
      if (fromKeyboard) el('toolsMenuBtn').focus();
    }, true);

    el('statsPillBtn').addEventListener('click', function (ev) {
      ev.stopPropagation();
      var pop = el('statsPopover');
      var willOpen = pop.classList.contains('wo-hidden');
      closeAllPopoversExcept(willOpen ? 'statsPopover' : null);
      if (willOpen) openMenuInActiveChrome('statsPopover', el('statsPillBtn'));
    });

    if (el('targetWordsInput')) {
      el('targetWordsInput').addEventListener('input', function (e) {
        setTargetWordBudget(e.target.value);
      });
    }
    if (el('trimToBudgetBtn')) {
      el('trimToBudgetBtn').addEventListener('click', function () {
        closeAllPopoversExcept(null);
        runBudgetTrim();
      });
    }
    if (el('todaysInkToggleBtn')) {
      el('todaysInkToggleBtn').addEventListener('click', function () {
        toggleTodaysInk();
      });
    }
    ['openTimelapseBtn', 'menuTimelapse'].forEach(function (id) {
      el(id).addEventListener('click', function () {
        closeAllPopoversExcept(null);
        openTimelapse();
      });
    });

    if (el('spineViewBtn')) {
      el('spineViewBtn').addEventListener('click', function () {
        toggleSpineView();
      });
    }
    if (el('earPassBtn')) {
      el('earPassBtn').addEventListener('click', function () {
        if (state.earState.active) stopEarPass();
        else startEarPass();
      });
    }
    if (el('chromeToggleBtn')) {
      el('chromeToggleBtn').addEventListener('click', function () {
        toggleMinimalChrome();
      });
    }

    // Focus mode: the dock (Drafts, Lab, Overflow, palette) and the way out
    el('minLabBtn').addEventListener('click', function () {
      if (labOpensAsMenu()) openLabGuideOverlay();
      else el('labToggleBtn').click();
    });
    el('minOverflowBtn').addEventListener('click', function () {
      toggleOverflowDrawer();
    });
    el('minPaletteBtn').addEventListener('click', togglePalette);
    bindCommandButtons();
    el('minPaletteKey').textContent = shortcutLabel('Mod+K');
    if (el('minExpandChromeBtn')) {
      el('minExpandChromeBtn').addEventListener('click', function () {
        toggleMinimalChrome(false);
      });
    }
    if (el('minWinMinBtn')) {
      el('minWinMinBtn').addEventListener('click', function () {
        if (window.electronAPI && window.electronAPI.windowAction) window.electronAPI.windowAction('minimize');
      });
    }
    if (el('minWinMaxBtn')) {
      el('minWinMaxBtn').addEventListener('click', function () {
        if (window.electronAPI && window.electronAPI.windowAction) window.electronAPI.windowAction('maximize');
      });
    }
    if (el('minWinCloseBtn')) {
      el('minWinCloseBtn').addEventListener('click', function () {
        if (window.electronAPI && window.electronAPI.windowAction) window.electronAPI.windowAction('close');
      });
    }
    if (el('minDraftsBtn')) {
      el('minDraftsBtn').addEventListener('click', function (ev) {
        ev.stopPropagation();
        closeAllPopoversExcept(null);
        toggleDraftsSidebar();
      });
    }
    if (el('insertImageBtn')) {
      el('insertImageBtn').addEventListener('click', function () {
        state.pendingImageBlockId = state.activeBlockId;
        if (el('imageFileInput')) el('imageFileInput').click();
      });
    }
    if (el('insertMathBtn')) {
      el('insertMathBtn').addEventListener('click', function (ev) {
        ev.stopPropagation();
        insertOrWrapMathSelection();
      });
    }
    if (el('publishModalBtn')) {
      el('publishModalBtn').addEventListener('click', function () {
        openPublishModal('ghost');
      });
    }
    el('saveStatus').addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      ev.preventDefault();
      el('saveStatus').click();
    });
    el('saveStatus').addEventListener('click', function (ev) {
      doSaveAct(el('saveStatus').getAttribute('data-act'), ev);
    });
    wireSaveNib();

    el('docTitleInput').addEventListener('input', function () {
      var doc = activeDoc();
      if (!doc) return;
      doc.title = el('docTitleInput').value;
      document.title = Shelf.windowTitle(doc.title);
      renderDraftsList();
      scheduleSave();
    });

    // Places toggles
    el('sourceToggleBtn').addEventListener('click', toggleSourceMode);
    el('applySourceBtn').addEventListener('click', toggleSourceMode);
    el('overflowToggleBtn').addEventListener('click', function () {
      toggleOverflowDrawer();
    });
    el('closeOverflowBtn').addEventListener('click', function () {
      toggleOverflowDrawer(false);
    });
    el('labToggleBtn').addEventListener('click', function () {
      toggleLabDrawer();
    });
    el('outlinePanelBtn').addEventListener('click', function () { toggleOutlineDrawer(); });
    el('closeOutlineBtn').addEventListener('click', function () { toggleOutlineDrawer(false); });
    el('outlineList').addEventListener('focusout', function () {
      setTimeout(function () { if (!el('outlineList').contains(document.activeElement)) renderOutlinePanel(); }, 0);
    });
    el('closeLabBtn').addEventListener('click', function () {
      toggleLabDrawer(false);
    });
    wireBrief();
    wirePlan();
    wireChannels();

    // File menu actions
    el('menuOpenMd').addEventListener('click', openWorkingMarkdown);
    el('menuSaveMd').addEventListener('click', function () {
      saveWorkingMarkdown(false);
    });
    el('menuSaveMdAs').addEventListener('click', function () {
      saveWorkingMarkdown(true);
    });
    el('menuExportCleanMd').addEventListener('click', exportAfterCheck(exportCleanMarkdown));
    el('menuCopyCleanMd').addEventListener('click', exportAfterCheck(function () {
      closeAllPopoversExcept(null);
      var clean = Core.serializeCleanMarkdown(activeDoc());
      state.lastExport = { kind: 'clean-md-copy', filename: 'clipboard', data: clean };
      copyToClipboard(clean, 'Copied Clean Markdown');
    }));
    el('menuExportDocx').addEventListener('click', exportAfterCheck(exportDocxFile));
    el('menuExportLatex').addEventListener('click', exportAfterCheck(exportLatexFile));
    el('menuExportTufteBook').addEventListener('click', exportAfterCheck(noteExports['export-tufte-book']));
    el('menuExportTufteHandout').addEventListener('click', exportAfterCheck(noteExports['export-tufte-handout']));
    el('menuExportHtml').addEventListener('click', exportAfterCheck(exportHtmlFile));
    el('menuExportCritic').addEventListener('click', exportAfterCheck(exportCriticFile));
    [['menuPdfArticle', 'article'], ['menuPdfTufteBook', 'book'], ['menuPdfTufteHandout', 'handout']].forEach(function (pair) {
      el(pair[0]).addEventListener('click', exportAfterCheck(function () { return exportPdfFile(pair[1]); }));
    });
    el('noteApplyBtn').addEventListener('click', function () { applyNotePopover(false); });
    el('noteDeleteBtn').addEventListener('click', function () { applyNotePopover(true); });
    el('noteCloseBtn').addEventListener('click', function () { closeAllPopoversExcept(null); });
    el('ctxSideNoteBtn').addEventListener('click', function () { addNoteFromContext('side'); });
    el('ctxMarginNoteBtn').addEventListener('click', function () { addNoteFromContext('margin'); });
    el('preflightGoBtn').addEventListener('click', exportAnyway);
    el('closePreflightBtn').addEventListener('click', function () { closeAccessibleModal('preflightModal'); });
    el('publishPreflightReviewBtn').addEventListener('click', function () {
      foldPublishPreflight(el('publishPreflightReviewBtn').getAttribute('aria-expanded') === 'true');
    });
    el('publishPreflightGoBtn').addEventListener('click', function () {
      el('publishPreflight').classList.add('wo-hidden');
      el('publishHeading').focus();
    });
    if (el('menuFormatTypography')) {
      el('menuFormatTypography').addEventListener('click', function () {
        closeAllPopoversExcept(null);
        formatDocumentTypography();
      });
    }
    if (el('menuShareCleanMd')) el('menuShareCleanMd').addEventListener('click', exportAfterCheck(shareCleanMarkdown));
    if (el('menuShareDocx')) el('menuShareDocx').addEventListener('click', exportAfterCheck(shareDocxFile));

    if (el('imageFileInput')) {
      el('imageFileInput').addEventListener('change', function (ev) {
        var files = ev.target.files;
        var targetBid = state.pendingImageBlockId;
        state.pendingImageBlockId = null;
        if (files && files.length > 0) insertImageFiles(files, targetBid);
        ev.target.value = '';
      });
    }

    el('browserFileInput').addEventListener('change', function (ev) {
      var file = ev.target.files && ev.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        loadOpenedMarkdown(String(reader.result || ''), file.name);
      };
      reader.readAsText(file);
      ev.target.value = '';
    });

    // Settings
    el('settingsBtn').addEventListener('click', function () {
      closeAllPopoversExcept(null);
      syncSettingsModalFields();
      el('testAiStatus').textContent = '';
      openAccessibleModal('settingsModal', document.activeElement);
    });

    el('closeSettingsBtn').addEventListener('click', function () {
      closeAccessibleModal('settingsModal');
    });
    el('saveSettingsBtn').addEventListener('click', function () {
      closeAccessibleModal('settingsModal');
    });

    el('settingTheme').addEventListener('change', function (e) {
      var prevTheme = state.settings.theme;
      var nextTheme = e.target.value;
      var wasGwilym = prevTheme === 'gwilym-light' || prevTheme === 'gwilym-dark';
      var isGwilym = nextTheme === 'gwilym-light' || nextTheme === 'gwilym-dark';
      var wasMidnight = prevTheme === 'jason-midnight';
      var isMidnight = nextTheme === 'jason-midnight';
      state.settings.theme = nextTheme;
      if (!wasGwilym && isGwilym) {
        state.settings.font = 'alegreya';
        state.settings.fontSize = 21;
        state.settings.highlight = 'dotted';
        syncSettingsModalFields();
      } else if (!wasMidnight && isMidnight) {
        state.settings.font = 'mono';
        state.settings.fontSize = 20;
        state.settings.highlight = 'squiggle';
        syncSettingsModalFields();
      } else if ((wasGwilym && !isGwilym && !isMidnight) || (wasMidnight && !isMidnight && !isGwilym)) {
        state.settings.font = 'serif';
        state.settings.fontSize = 19;
        state.settings.highlight = 'squiggle';
        syncSettingsModalFields();
      }
      saveSettings();
    });
    if (el('settingHighContrast')) el('settingHighContrast').addEventListener('change', function (e) {
      state.settings.highContrast = Boolean(e.target.checked);
      saveSettings();
    });
    if (el('settingGhostOpacity')) el('settingGhostOpacity').addEventListener('input', function (e) {
      state.settings.ghostOpacity = Number(e.target.value) || 58;
      if (el('settingGhostOpacityVal')) el('settingGhostOpacityVal').textContent = String(state.settings.ghostOpacity);
      saveSettings();
    });
    if (el('forgetCredentialsBtn')) el('forgetCredentialsBtn').addEventListener('click', function () {
      state.settings.apiKey = '';
      state.settings.ghost.adminApiKey = '';
      state.settings.linkedin.clientSecret = '';
      state.settings.linkedin.accessToken = '';
      if (el('settingApiKey')) el('settingApiKey').value = '';
      if (el('ghostApiKeyInput')) el('ghostApiKeyInput').value = '';
      if (el('liClientSecretInput')) el('liClientSecretInput').value = '';
      if (el('liAccessTokenInput')) el('liAccessTokenInput').value = '';
      saveSettings();
      showToast('Session credentials forgotten');
    });

    el('settingFont').addEventListener('change', function (e) {
      state.settings.font = e.target.value;
      saveSettings();
    });
    el('settingHighlight').addEventListener('change', function (e) {
      state.settings.highlight = e.target.value;
      saveSettings();
    });
    el('settingFontSize').addEventListener('input', function (e) {
      state.settings.fontSize = Number(e.target.value) || 19;
      el('settingFontSizeVal').textContent = String(state.settings.fontSize);
      saveSettings();
    });
    el('settingAudio').addEventListener('change', function (e) {
      state.settings.audio = e.target.checked;
      saveSettings();
    });
    el('settingAiFeedbackOnly').addEventListener('change', function (e) {
      state.settings.aiFeedbackOnly = e.target.checked;
      saveSettings();
    });
    el('settingAiSendShelves').addEventListener('change', function (e) {
      state.settings.aiSendShelves = e.target.checked;
      saveSettings();
    });
    el('settingSkimView').addEventListener('change', function (e) {
      setSkimView(Boolean(e.target.checked));
    });
    el('settingReviewNotes').addEventListener('change', function (e) {
      setReviewNotes(MarginNotes.style(e.target.value), state.settings.reviewPen);
    });
    el('settingReviewPen').addEventListener('change', function (e) {
      setReviewNotes(state.settings.reviewNotes, MarginNotes.pen(e.target.value));
    });
    el('settingSnapshotKeep').addEventListener('change', function (e) {
      state.settings.snapshotKeepDays = Snapshots.storedKeepDays(e.target.value);
      saveSettings();
      applySnapshotLimit();
    });
    el('settingDailyGoal').addEventListener('change', function (e) {
      state.settings.dailyGoal = WritingLog.normalizeGoal(e.target.value);
      e.target.value = state.settings.dailyGoal ? String(state.settings.dailyGoal) : '';
      saveSettings();
    });
    el('settingGoalBar').addEventListener('change', function (e) {
      state.settings.goalBar = Boolean(e.target.checked);
      saveSettings();
    });
    el('settingGoalConfetti').addEventListener('change', function (e) {
      state.settings.goalConfetti = Boolean(e.target.checked);
      saveSettings();
    });
    bindChainCalendar();
    bindSprints();
    bindNudge();
    bindMilestones();
    bindLeftOff();
    bindHandInk();
    bindShownWords();
    bindStarter();
    bindLawWeek();
    bindPhraseSettings();
    if (el('settingSmartTypography')) {
      el('settingSmartTypography').addEventListener('change', function (e) {
        state.settings.smartTypography = Boolean(e.target.checked);
        saveSettings();
      });
    }
    if (el('settingSpellcheck')) {
      el('settingSpellcheck').addEventListener('change', function (e) {
        state.settings.spellcheck = Boolean(e.target.checked);
        saveSettings();
      });
    }
    if (el('formatDraftTypographyBtn')) {
      el('formatDraftTypographyBtn').addEventListener('click', function () {
        formatDocumentTypography();
      });
    }
    if (el('settingMinimalChrome')) {
      el('settingMinimalChrome').addEventListener('change', function (e) {
        toggleMinimalChrome(Boolean(e.target.checked));
      });
    }
    if (el('settingFramelessWindow')) {
      el('settingFramelessWindow').addEventListener('change', function (e) {
        toggleFramelessWindow(Boolean(e.target.checked));
      });
    }
    el('settingProvider').addEventListener('change', function (e) {
      state.settings.provider = e.target.value;
      state.settings.model = '';
      syncSettingsModalFields();
      saveSettings();
    });
    el('settingApiKey').addEventListener('input', function (e) {
      state.settings.apiKey = e.target.value.trim();
      saveSettings();
    });
    el('settingModelSelect').addEventListener('change', function (e) {
      var val = e.target.value;
      if (val === '__custom__') {
        el('settingModel').focus();
        return;
      }
      state.settings.model = val;
      el('settingModel').value = val;
      saveSettings();
      renderAzureRows();
    });
    el('settingModel').addEventListener('input', function (e) {
      state.settings.model = e.target.value.trim();
      populateModelSelect(state.settings.provider);
      saveSettings();
      renderAzureRows();
    });
    el('settingBaseUrl').addEventListener('input', function (e) {
      state.settings.baseUrl = e.target.value.trim();
      saveSettings();
    });
    el('settingAzureEndpoint').addEventListener('input', function (e) {
      state.settings.azureEndpoint = e.target.value.trim();
      saveSettings();
      renderAzureRows();
    });
    el('settingAzureApiVersion').addEventListener('input', function (e) {
      state.settings.azureApiVersion = e.target.value.trim();
      saveSettings();
      renderAzureRows();
    });

    el('loadModelsBtn').addEventListener('click', async function () {
      var st = el('testAiStatus');
      var prov = state.settings.provider;
      if (!prov || prov === 'none') return;
      st.textContent = 'Loading models…';
      el('loadModelsBtn').disabled = true;
      try {
        var models = await Core.fetchProviderModels({
          provider: prov,
          apiKey: aiKeyParam(),
          baseUrl: state.settings.baseUrl,
          azure: aiAzure()
        }, aiTransport());
        if (!models || models.length === 0) {
          st.textContent = 'No models returned for this account.';
          return;
        }
        state.fetchedModels[prov] = models;
        var currentHint = (state.settings.model || '').trim().toLowerCase();
        var match = null;
        if (currentHint) {
          match = models.find(function (m) {
            return m.id.toLowerCase() === currentHint || m.id.toLowerCase().indexOf(currentHint) !== -1;
          });
        }
        if (match) {
          state.settings.model = match.id;
        } else if (!state.settings.model) {
          state.settings.model = models[0].id;
        }
        el('settingModel').value = state.settings.model;
        populateModelSelect(prov);
        saveSettings();
        st.textContent = 'Loaded ' + models.length + ' model' + (models.length === 1 ? '' : 's') + ' from account.';
      } catch (err) {
        st.textContent = 'Failed: ' + (err.message || 'Check key/URL');
      } finally {
        el('loadModelsBtn').disabled = false;
      }
    });

    el('testAiBtn').addEventListener('click', async function () {
      var st = el('testAiStatus');
      st.textContent = 'Testing…';
      try {
        var r = await Core.requestAiAlternatives({
          provider: state.settings.provider,
          apiKey: aiKeyParam(),
          model: state.settings.model,
          baseUrl: state.settings.baseUrl,
          azure: aiAzure(),
          targetText: 'clear',
          surroundingText: 'Write a clear sentence.',
          level: 'word'
        }, aiTransport());
        if (r.model && r.model !== state.settings.model) {
          state.settings.model = r.model;
          el('settingModel').value = r.model;
          populateModelSelect(state.settings.provider);
          saveSettings();
        }
        st.textContent = 'Connected via ' + (r.model || 'default') + ' (' + r.alternatives.join(', ') + ')';
      } catch (err) {
        st.textContent = 'Failed: ' + (err.message || 'Check key/URL');
      }
    });

    // Page footer add paragraph
    el('addParagraphBtn').addEventListener('click', function () {
      var doc = activeDoc();
      var blk = Core.createBlock('p', ['']);
      doc.blocks.push(blk);
      renderPageBlocks();
      focusBlock(blk.id, false);
      saveToStorage();
    });

    // Overflow form & scratchpad
    el('overflowExtrasBtn').addEventListener('click', function () {
      openOverflowExtras(!el('overflowDrawer').classList.contains('is-extras-open'));
    });
    el('overflowAddForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      addOverflowNoteFromInput();
    });
    el('overflowInput').addEventListener('input', fitOverflowInput);
    el('overflowInput').addEventListener('keydown', function (ev) {
      if (!isPlainEnter(ev) || ev.ctrlKey || ev.metaKey) return;
      ev.preventDefault();
      ev.stopPropagation();
      addOverflowNoteFromInput();
    });

    if (el('overflowScratchpad')) {
      el('overflowScratchpad').addEventListener('input', function (e) {
        var meta = ensureDocMeta(activeDoc());
        meta.overflowNotes = e.target.value;
        scheduleSave();
      });
    }

    // Lab trim buttons, Walkthrough, Guide Overlay, Style Guides & Craft Lenses
    var trimBtns = document.querySelectorAll('.js-trim-btn');
    for (var tb = 0; tb < trimBtns.length; tb += 1) {
      trimBtns[tb].addEventListener('click', function () {
        runLabTrim(Number(this.getAttribute('data-pct')), true);
      });
    }

    if (el('startWalkthroughBtn')) {
      el('startWalkthroughBtn').addEventListener('click', function () {
        startTrimWalkthrough(state.trimProposals, 'The Lab cuts');
      });
    }

    if (el('closeLabGuideBtn')) {
      el('closeLabGuideBtn').addEventListener('click', function () {
        openLabGuideOverlay(false);
      });
    }
    el('labGuideFullBtn').addEventListener('click', function () {
      openLabGuideOverlay(false);
      toggleLabDrawer(true);
    });

    var guideLensChecks = document.querySelectorAll('.js-lab-lens');
    for (var lc = 0; lc < guideLensChecks.length; lc += 1) {
      guideLensChecks[lc].addEventListener('change', function () {
        toggleLabLens(this.value, this.checked);
      });
    }

    var guideTrimBtns = document.querySelectorAll('.js-guide-trim');
    for (var gtb = 0; gtb < guideTrimBtns.length; gtb += 1) {
      guideTrimBtns[gtb].addEventListener('click', function () {
        runLabTrim(Number(this.getAttribute('data-pct')), true);
      });
    }

    if (el('guideBudgetTrimBtn')) {
      el('guideBudgetTrimBtn').addEventListener('click', runBudgetTrim);
    }

    if (el('trimWalkPrevBtn')) el('trimWalkPrevBtn').addEventListener('click', function () { walkthroughStep(-1); });
    if (el('trimWalkNextBtn')) el('trimWalkNextBtn').addEventListener('click', function () { walkthroughStep(1); });
    if (el('trimWalkKeepBtn')) el('trimWalkKeepBtn').addEventListener('click', keepCurrentWalkthroughCut);
    if (el('trimWalkGhostBtn')) el('trimWalkGhostBtn').addEventListener('click', ghostCurrentWalkthroughCut);
    if (el('trimWalkMakeCutsBtn')) el('trimWalkMakeCutsBtn').addEventListener('click', makeAllWalkthroughCuts);
    if (el('trimWalkDoneBtn')) el('trimWalkDoneBtn').addEventListener('click', stopTrimWalkthrough);

    var styleChips = document.querySelectorAll('.js-style-guide-chip');
    for (var sc = 0; sc < styleChips.length; sc += 1) {
      styleChips[sc].addEventListener('click', function () {
        toggleStyleGuide(this.getAttribute('data-guide'));
      });
    }
    if (el('aiStyleReviewBtn')) {
      el('aiStyleReviewBtn').addEventListener('click', runAiStyleReview);
      el('readerReportBtn').addEventListener('click', askReadersReport);
    }

    if (el('craftCadenceToggle')) {
      el('craftCadenceToggle').addEventListener('change', function (e) {
        state.craftCadence = Boolean(e.target.checked);
        renderPageBlocks();
      });
    }
    el('rhythmLongestBtn').addEventListener('click', showLongestSentence);
    if (el('craftAbstractToggle')) {
      el('craftAbstractToggle').addEventListener('change', function (e) {
        state.craftAbstract = Boolean(e.target.checked);
        renderPageBlocks();
      });
    }
    if (el('craftEchoToggle')) {
      el('craftEchoToggle').addEventListener('change', function (e) {
        state.craftEcho = Boolean(e.target.checked);
        renderEchoRadarList();
      });
    }
    el('craftRepeatsToggle').addEventListener('change', function (e) {
      state.craftRepeats = Boolean(e.target.checked);
      refreshStatsAndLabIndicators();
    });
    if (el('craftSpineToggle')) {
      el('craftSpineToggle').addEventListener('change', function (e) {
        toggleSpineView(Boolean(e.target.checked));
      });
    }
    if (el('craftTodaysInkToggle')) {
      el('craftTodaysInkToggle').addEventListener('change', function (e) {
        toggleTodaysInk(Boolean(e.target.checked));
      });
    }

    // Spoken-Ear Pass controls
    if (el('earPlayPauseBtn')) el('earPlayPauseBtn').addEventListener('click', toggleEarPlayPause);
    if (el('earSpeedSelect')) {
      el('earSpeedSelect').addEventListener('change', function (e) {
        state.earState.speed = Number(e.target.value) || 1.0;
        if (state.earState.active && state.earState.playing) scheduleEarCueStep();
      });
    }
    if (el('earStumbleBtn')) el('earStumbleBtn').addEventListener('click', dropEarStumble);
    el('readFromHereBtn').addEventListener('click', readFromHere);
    ['settingReadAloudVoice', 'earVoiceSelect'].forEach(function (id) {
      el(id).addEventListener('change', function (e) { chooseReadAloudVoice(e.target.value); });
    });
    if (window.speechSynthesis && typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', fillVoiceSelects);
    }
    fillVoiceSelects();
    if (el('earStopBtn')) el('earStopBtn').addEventListener('click', function () { stopEarPass(false); });

    // Time-Lapse controls
    if (el('timelapseRange')) {
      el('timelapseRange').addEventListener('input', function (e) {
        previewTimelapseAt(Number(e.target.value));
      });
    }
    if (el('timelapseRestoreBtn')) el('timelapseRestoreBtn').addEventListener('click', restoreTimelapseState);
    if (el('timelapseCloseBtn')) el('timelapseCloseBtn').addEventListener('click', closeTimelapse);
    el('timelapseCompareBtn').addEventListener('click', function () { setTimelapseCompare(!state.timelapseCompare); });
    el('timelapseNameBtn').addEventListener('click', openRevisionPass);
    el('timelapseNameForm').addEventListener('submit', function (e) {
      e.preventDefault();
      startRevisionPass(el('timelapseNameInput').value);
    });
    el('timelapseNameCancel').addEventListener('click', function () { el('timelapseNameForm').classList.add('wo-hidden'); });

    // Floating Selection Toolbar actions. Cancelling mousedown and touchstart keeps the selection
    // (on iPad a tap would otherwise clear it), but cancelling touchstart also cancels the tap's
    // click, so a tap that ends on the button runs it here; cancelling touchend stops any later
    // click, so a tap runs the action once.
    function preventSelectionBlur(btn) {
      if (!btn) return;
      btn.addEventListener('mousedown', function (ev) {
        ev.preventDefault();
      });
      btn.addEventListener('touchstart', function (ev) {
        ev.preventDefault();
      }, { passive: false });
      btn.addEventListener('touchend', function (ev) {
        ev.preventDefault();
        var touch = ev.changedTouches && ev.changedTouches[0];
        var under = touch ? document.elementFromPoint(touch.clientX, touch.clientY) : btn;
        if (under && btn.contains(under)) btn.click();
      }, { passive: false });
    }

    preventSelectionBlur(el('selAltBtn'));
    el('selAltBtn').addEventListener('click', function (ev) {
      ev.stopPropagation();
      var selInfo = state.selectionState || expandCaretToWordIfCollapsed();
      if (selInfo && !selInfo.multiBlock) makeInlineAltFromSelection(selInfo);
    });

    preventSelectionBlur(el('selSuggestBtn'));
    el('selSuggestBtn').addEventListener('click', function (ev) {
      ev.stopPropagation();
      var selInfo = state.selectionState || expandCaretToWordIfCollapsed();
      if (!selInfo || selInfo.multiBlock) return;
      makeInlineAltFromSelection(selInfo);
      triggerSuggestForCurrentAlt('', { collapsePlaceholderOnEmpty: true });
    });

    preventSelectionBlur(el('selGhostBtn'));
    el('selGhostBtn').addEventListener('click', function () {
      ghostSelectionOrActiveBlock();
    });

    preventSelectionBlur(el('selOverflowBtn'));
    el('selOverflowBtn').addEventListener('click', function () {
      sweepSelectionOrBlockToOverflow();
    });

    preventSelectionBlur(el('selBoldBtn'));
    el('selBoldBtn').addEventListener('click', function () {
      toggleFormatOnSelection('**');
    });

    preventSelectionBlur(el('selItalicBtn'));
    el('selItalicBtn').addEventListener('click', function () {
      toggleFormatOnSelection('*');
    });

    preventSelectionBlur(el('selQuoteBtn'));
    el('selQuoteBtn').addEventListener('click', function () {
      toggleQuote();
    });

    preventSelectionBlur(el('selStrikeBtn'));
    el('selStrikeBtn').addEventListener('click', function () {
      toggleStrike();
    });

    preventSelectionBlur(el('selLinkBtn'));
    el('selLinkBtn').addEventListener('click', function (ev) {
      ev.stopPropagation();
      startLink();
    });
    ['h1', 'h2', 'h3'].forEach(function (kind) {
      var btn = el('sel' + kind.toUpperCase() + 'Btn');
      preventSelectionBlur(btn);
      btn.addEventListener('click', function () { toggleBlockType(kind); });
    });
    preventSelectionBlur(el('selBulletBtn'));
    el('selBulletBtn').addEventListener('click', function () {
      toggleBlockType('ul');
    });
    preventSelectionBlur(el('selNumberBtn'));
    el('selNumberBtn').addEventListener('click', function () {
      toggleBlockType('ol');
    });

    if (el('selMathBtn')) {
      preventSelectionBlur(el('selMathBtn'));
      el('selMathBtn').addEventListener('click', function (ev) {
        ev.stopPropagation();
        insertOrWrapMathSelection();
      });
    }

    if (el('selMoreBtn')) {
      preventSelectionBlur(el('selMoreBtn'));
      el('selMoreBtn').addEventListener('click', function (ev) {
        ev.stopPropagation();
        var rect = el('selMoreBtn').getBoundingClientRect();
        var targetNode = state.selectionState && state.selectionState.editable
          ? state.selectionState.editable
          : el('editorContainer');
        openContextMenu({
          fromMore: true,
          preventDefault: function () {},
          target: targetNode,
          clientX: rect && rect.left ? rect.left : 140,
          clientY: rect && rect.bottom ? rect.bottom + 6 : 140
        });
      });
    }

    // Alternative Popover controls
    el('altCloseBtn').addEventListener('click', function () {
      el('altPopover').classList.add('wo-hidden');
      state.altTarget = null;
    });

    el('altAnotherBtn').addEventListener('click', writeAnotherVersion);
    // However the popover closes, the word's held width goes with it (slice U11a).
    new MutationObserver(function () {
      if (el('altPopover').classList.contains('wo-hidden')) releaseAltWidth();
    }).observe(el('altPopover'), { attributes: true, attributeFilter: ['class'] });
    el('altMoreBtn').addEventListener('click', function () {
      setAltMoreOpen(el('altMoreMenu').classList.contains('wo-hidden'));
    });
    el('altMoreMenu').addEventListener('click', function () { setAltMoreOpen(false); });
    wireAccessibleMenu('altMoreBtn', 'altMoreMenu');
    renderAltKeys();
    window.addEventListener('resize', positionAltPopover);
    window.addEventListener('scroll', positionAltPopover, true);

    if (el('altTabWord')) el('altTabWord').addEventListener('click', function () { switchAltGranularityTab('word'); });
    if (el('altTabSentence')) el('altTabSentence').addEventListener('click', function () { switchAltGranularityTab('sentence'); });
    if (el('altTabParagraph')) el('altTabParagraph').addEventListener('click', function () { switchAltGranularityTab('paragraph'); });

    el('altNewInput').addEventListener('input', function (ev) { showTakePreview(ev.target.value); });
    el('altNewInput').addEventListener('blur', clearTakePreview);
    el('altNewInput').addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' || ev.key === 'Enter') clearTakePreview();
    });
    el('altNewInput').addEventListener('keydown', returnAddsTake);
    el('altNewInput').addEventListener('beforeinput', returnAddsTake);
    el('altAddForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      clearTakePreview();
      var val = el('altNewInput').value.trim();
      if (!val) return;
      el('altNewInput').value = '';
      if (val === '??' || val.startsWith('?? ')) {
        var steer = val.slice(2).trim();
        triggerSuggestForCurrentAlt(steer);
        return;
      }
      var t = state.altTarget;
      if (!t) {
        el('altPopover').classList.add('wo-hidden');
        return;
      }
      var curOpts = null;
      if (t.mode === 'inline') {
        var curCtx = getAltTokenContext(t.blockId, t.altId);
        curOpts = curCtx && curCtx.token ? curCtx.token.options : null;
      } else {
        var curBlk = findBlock(activeDoc(), t.blockId);
        curOpts = curBlk ? curBlk.variants : null;
      }
      if (!curOpts) {
        el('altPopover').classList.add('wo-hidden');
        state.altTarget = null;
        return;
      }
      var normVal = val.replace(/\s+/g, ' ').trim().toLowerCase();
      var hasPlaceholderDup = curOpts.length === 2 && normalizeOptionKey(curOpts[0]) === normalizeOptionKey(curOpts[1]);
      var dupIdx = -1;
      for (var oi = 0; oi < (hasPlaceholderDup ? 1 : curOpts.length); oi += 1) {
        if (String(curOpts[oi] == null ? '' : curOpts[oi]).replace(/\s+/g, ' ').trim().toLowerCase() === normVal) {
          dupIdx = oi;
          break;
        }
      }
      if (dupIdx !== -1) {
        activateAltIndex(dupIdx);
        showToast('That option is already in the list');
        return;
      }
      var addedManual = appendAltOptions([val], true, false);
      if (!addedManual || !addedManual.length) {
        showToast('That option is already in the list');
      }
    });

    el('altAiSuggestBtn').addEventListener('click', function () {
      var steerVal = el('altNewInput').value.trim();
      if (steerVal.startsWith('??')) steerVal = steerVal.slice(2).trim();
      el('altNewInput').value = '';
      triggerSuggestForCurrentAlt(steerVal);
    });

    el('altSettleBtn').addEventListener('click', function () {
      settleActiveAlt(false);
    });
    if (el('altBlindSettleBtn')) {
      el('altBlindSettleBtn').addEventListener('click', function () {
        startBlindSettle();
      });
    }
    if (el('altClearBotBtn')) {
      el('altClearBotBtn').addEventListener('click', function () {
        clearBotAlternatives();
      });
    }
    if (el('altChordBtn')) {
      el('altChordBtn').addEventListener('click', function () {
        linkInlineChords();
      });
    }
    el('altStashUnusedBtn').addEventListener('click', function () {
      settleActiveAlt(true);
    });

    if (el('blindChooseLeftBtn')) el('blindChooseLeftBtn').addEventListener('click', function () { chooseBlindCandidate('left'); });
    if (el('blindChooseRightBtn')) el('blindChooseRightBtn').addEventListener('click', function () { chooseBlindCandidate('right'); });
    if (el('closeBlindSettleBtn')) {
      el('closeBlindSettleBtn').addEventListener('click', function () {
        closeAccessibleModal('blindSettleModal');
        state.blindState = null;
      });
    }

    // Ghost popover controls
    el('ghostCloseBtn').addEventListener('click', function () {
      el('ghostPopover').classList.add('wo-hidden');
      state.ghostTarget = null;
    });
    el('ghostRestoreBtn').addEventListener('click', function () {
      resolveGhostAction('restore');
    });
    el('ghostToOverflowBtn').addEventListener('click', function () {
      resolveGhostAction('overflow');
    });
    el('ghostDeleteBtn').addEventListener('click', function () {
      resolveGhostAction('delete');
    });

    // Block gutter menu actions
    el('blkAddAltBtn').addEventListener('click', function () {
      var bid = state.blockMenuId;
      closeAllPopoversExcept(null);
      if (bid) openBlockAltPopover(bid);
    });
    el('blkFlipAltBtn').addEventListener('click', function () {
      if (state.blockMenuId) cycleBlockAlt(state.blockMenuId, 1);
    });
    el('blkSettleAltBtn').addEventListener('click', function () {
      var bid = state.blockMenuId;
      closeAllPopoversExcept(null);
      if (bid) {
        state.altTarget = { mode: 'block', blockId: bid };
        settleActiveAlt(false);
      }
    });
    [['blkBlindAltBtn', startBlindSettle], ['blkStashUnusedBtn', function () { settleActiveAlt(true); }]].forEach(function (pair) {
      el(pair[0]).addEventListener('click', function () {
        var bid = state.blockMenuId;
        runOnTakes(bid ? { mode: 'block', blockId: bid } : null, pair[1]);
      });
    });
    el('blkGhostToggleBtn').addEventListener('click', function () {
      var bid = state.blockMenuId;
      closeAllPopoversExcept(null);
      if (bid) toggleGhostBlock(bid);
    });
    el('blkSweepOverflowBtn').addEventListener('click', function () {
      var bid = state.blockMenuId;
      closeAllPopoversExcept(null);
      if (bid) sweepBlockToOverflow(bid);
    });
    el('blkDeleteBtn').addEventListener('click', function () {
      var bid = state.blockMenuId;
      closeAllPopoversExcept(null);
      var doc = activeDoc();
      var idx = findBlockIndex(doc, bid);
      if (idx !== -1) {
        pushUndoSnapshot();
        if (doc.blocks.length === 1) doc.blocks[0] = Core.createBlock('p', ['']);
        else doc.blocks.splice(idx, 1);
        renderPageBlocks();
        saveToStorage();
      }
    });

    var typeChips = document.querySelectorAll('.js-blk-type');
    for (var tc = 0; tc < typeChips.length; tc += 1) {
      typeChips[tc].addEventListener('click', function () {
        var bid = state.blockMenuId;
        var nextType = this.getAttribute('data-type');
        closeAllPopoversExcept(null);
        var blk = findBlock(activeDoc(), bid);
        if (blk && nextType) {
          pushUndoSnapshot();
          Formats.retype(blk, nextType);
          Formats.settleStarts(activeDoc().blocks);
          renderPageBlocks();
          focusBlock(blk.id, true);
          saveToStorage();
        }
      });
    }

    bindContextMenu();
    bindMultiBlockSelectionEvents();
    bindImageMathAndPublishUi();

    document.addEventListener('pointerdown', closePageTagsOutside);

    // Touch or mouse: the last pointer decides which selection toolbar shows (slice M1).
    document.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType) state.lastPointerType = ev.pointerType;
      syncPointerMode();
    }, true);

    // Selection tracking & outside click dismissal
    document.addEventListener('selectionchange', updateSelectionToolbar);
    document.addEventListener('selectionchange', syncFocusCount);
    document.addEventListener('mouseup', function () {
      setTimeout(updateSelectionToolbar, 10);
    });
    document.addEventListener('touchend', function () {
      setTimeout(updateSelectionToolbar, 35);
    });

    if (typeof window !== 'undefined' && window.visualViewport) {
      var updateKeyboardOffset = function () {
        var kbOffset = Toolbar.keyboardOffset(window.innerHeight, window.visualViewport);
        document.documentElement.style.setProperty('--wo-kb-offset', kbOffset + 'px');
      };
      window.visualViewport.addEventListener('resize', updateKeyboardOffset);
      window.visualViewport.addEventListener('scroll', updateKeyboardOffset);
      window.visualViewport.addEventListener('resize', keepCaretInView);
    }
    el('editorContainer').addEventListener('input', function () {
      setTimeout(keepCaretInView, 0);
    });

    document.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !document.body.contains(t) || !t.closest) return;
      if (!t.closest('#mobileActions') && !t.closest('#mobileMoreBtn')) {
        if (el('mobileActions')) el('mobileActions').classList.add('wo-hidden');
        if (el('mobileMoreBtn')) el('mobileMoreBtn').setAttribute('aria-expanded', 'false');
      }
      if (
        !t.closest('.wo-menu') &&
        !t.closest('.wo-popover') &&
        !t.closest('.wo-float-toolbar') &&
        !t.closest('.wo-dropdown-wrap') &&
        !t.closest('.wo-gutter-btn') &&
        !t.closest('.wo-alt') &&
        !t.closest('.wo-ghost') &&
        !t.closest('.wo-math') &&
        !t.closest('.wo-note') &&
        !t.closest('.wo-inline-image') &&
        !t.closest('.wo-lab-guide') &&
        !t.closest('.wo-min-chip') &&
        !t.closest('#insertMathBtn') &&
        !t.closest('#insertImageBtn') &&
        !t.closest('#mobileActions') &&
        !t.closest('#mobileBar') &&
        !t.closest('#blindSettleModal')
      ) {
        closeAllPopoversExcept(null);
      }
    });

    // Up and Down keep their goal column only over a run of presses: any other key or a click ends it.
    document.addEventListener('keydown', function (ev) {
      if (!LineNav.keepsGoal(ev)) state.lineGoalX = null;
    }, true);
    document.addEventListener('mousedown', function () {
      state.lineGoalX = null;
    }, true);

    // Global Keyboard Shortcuts
    document.addEventListener('keydown', function (ev) {
      if (handleModalTab(ev)) return;

      if (Commands.isPaletteKey(ev)) {
        ev.preventDefault();
        togglePalette();
        return;
      }

      if (ev.key === 'Escape') {
        if (!activeModalContext && (putStarterAway() || escapeShownWords())) return;
        if (escapeLeavesFocus()) {
          toggleMinimalChrome(false);
          return;
        }
        if (!activeModalContext && escapeHandInk()) return;
        closeAllPopoversExcept(null);
        clearMultiBlockSelection();
        if (activeModalContext) closeAccessibleModal(activeModalContext.id);
        if (el('settingsModal') && !activeModalContext) el('settingsModal').classList.add('wo-hidden');
        if (el('blindSettleModal') && !activeModalContext) el('blindSettleModal').classList.add('wo-hidden');
        if (el('publishModal') && !activeModalContext) el('publishModal').classList.add('wo-hidden');
        state.blindState = null;
        el('selectionToolbar').classList.add('wo-hidden');
        return;
      }

      if (state.multiBlockSelection && (ev.key === 'Backspace' || ev.key === 'Delete')) {
        var aeDel = document.activeElement;
        var inInputDel = aeDel && (aeDel.tagName === 'INPUT' || aeDel.tagName === 'TEXTAREA' || aeDel.tagName === 'SELECT');
        if (!inInputDel) {
          ev.preventDefault();
          deleteMultiSelectedBlocks();
          return;
        }
      }

      if (state.earState.active && ev.key === ' ') {
        var activeEl = document.activeElement;
        var inInput = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT');
        if (!inInput) {
          ev.preventDefault();
          dropEarStumble();
          return;
        }
      }

      var registered = Commands.forKey(Commands.COMMANDS, ev, commandHolds);
      if (registered) {
        ev.preventDefault();
        runCommand(registered);
        return;
      }

      if (handleAltPopoverArrows(ev)) return;

      if (state.hoveredAlt && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) {
        ev.preventDefault();
        cycleInlineAlt(state.hoveredAlt.blockId, state.hoveredAlt.altId, ev.key === 'ArrowDown' ? 1 : -1);
        return;
      }
      handleParagraphHoverArrows(ev);
    });

    if (window.electronAPI && typeof window.electronAPI.onSystemScheme === 'function') {
      window.electronAPI.onSystemScheme(function (data) { followSystemScheme(Boolean(data && data.dark)); });
    }

    // Electron native menu IPC events
    if (window.electronAPI && typeof window.electronAPI.onMenuAction === 'function') {
      window.electronAPI.onMenuAction(function (action) {
        if (action === 'new-draft') createNewDraft();
        else if (action === 'open-md') openWorkingMarkdown();
        else if (action === 'save-md') saveWorkingMarkdown(false);
        else if (action === 'save-md-as') saveWorkingMarkdown(true);
        else if (action === 'export-clean-md') exportAfterCheck(exportCleanMarkdown)();
        else if (action === 'export-docx') exportAfterCheck(exportDocxFile)();
        else if (action === 'export-tex') exportAfterCheck(exportLatexFile)();
        else if (noteExports[action]) exportAfterCheck(noteExports[action])();
        else if (action === 'toggle-source') toggleSourceMode();
        else if (action === 'toggle-overflow') toggleOverflowDrawer();
        else if (action === 'toggle-lab') toggleLabDrawer();
        else if (action === 'toggle-minimal-chrome') toggleMinimalChrome();
        else if (action === 'toggle-spine') toggleSpineView();
        else if (action === 'publish-modal') openPublishModal('ghost');
        else if (action === 'format-bold') toggleFormatOnSelection('**');
        else if (action === 'format-italic') toggleFormatOnSelection('*');
      });
    }
  }

  /* --------------------------------------------------------------------------
   * The hosted app: sign-in, registration from an invitation, recovery codes,
   * signing out and an admin's invitations (docs/adr/0006, W4a; logic in src/account.js).
   * Opened as a file, or as the iPad's or the desktop app's build, none of this shows and
   * nothing is fetched.
   * ------------------------------------------------------------------------*/

  var Account = globalThis.WriteOnAccount;
  var account = { hosted: false, user: null, api: null, invitation: null, codes: [], view: 'signedOut', confirm: null };

  function accountKeys() {
    var creds = typeof navigator !== 'undefined' ? navigator.credentials : undefined;
    return Account.passkeys(creds, window.PublicKeyCredential);
  }

  function setAccountStatus(message) {
    el('accountStatus').textContent = message || '';
  }

  /**
   * The account in Settings, its last tab on the hosted app (slice U10: off the top bar), holding
   * the account itself (U11c); on phones More opens it too. Signed out, the tab's first line says
   * no one is; signed in, the signed-in view's own line says who.
   */
  function renderAccountButton() {
    ['settingsTab-account', 'mobileAccountBtn'].forEach(function (id) {
      el(id).classList.toggle('wo-hidden', !account.hosted);
    });
    el('settingsAccountWho').textContent = Account.button(account.user).who;
    showAccountWho();
    renderServerHistoryButton();
    renderAiKeysForAccount();
    renderGoalsForAccount();
    renderPdfForAccount();
  }

  /** "No one is signed in" leads the tab only while that is what it is: an invitation leads with its welcome (DR3). */
  function showAccountWho() {
    el('settingsAccountWho').classList.toggle('wo-hidden', Boolean(account.user) || account.view === 'register');
  }

  /** One view at a time; the account settings show with the signed-in view (data-account-with, U11c) and load as it shows. */
  function showAccountView(view) {
    account.view = view;
    showAccountWho();
    Array.prototype.forEach.call(document.querySelectorAll('[data-account-view], [data-account-with]'), function (section) {
      var of = section.getAttribute('data-account-view') || section.getAttribute('data-account-with');
      section.classList.toggle('wo-hidden', of !== view);
    });
    el('accountUserName').textContent = account.user ? account.user.name : '';
    var admin = view === 'signedIn' && Boolean(account.user && account.user.admin);
    el('accountAdmin').classList.toggle('wo-hidden', !admin);
    hideAccountConfirm();
    if (admin) loadInvitations();
    if (view === 'signedIn') showAccountSettings();
  }

  function defaultAccountView() {
    if (account.invitation) return 'register';
    return account.user ? 'signedIn' : 'signedOut';
  }

  /**
   * The account, in place in Settings' Account tab (U11c; the owner: "don't make people click again
   * for no reason"), opened by the palette, More, an invitation and the sync status.
   */
  function openAccount() {
    if (el('settingsModal').classList.contains('wo-hidden')) {
      closeAllPopoversExcept(null);
      syncSettingsModalFields();
      openAccessibleModal('settingsModal', document.activeElement);
    }
    showSettingsSection(el('settingsTab-account'));
  }

  /** The Account tab as it opens: the view for now, unless recovery codes are still waiting to be kept. */
  function refreshAccountTab() {
    setAccountStatus('');
    showAccountView(account.view === 'codes' ? 'codes' : defaultAccountView());
  }

  /** Signed in (by passkey, registration or a code): the button and the view follow. */
  function becomeSignedIn(user, view) {
    account.user = user;
    renderAccountButton();
    showAccountView(view || 'signedIn');
    noteSync(null);
    startSync();
  }

  function accountFailed(result) {
    setAccountStatus(Account.statusFor(result, pageKnowsOffline()));
    return false;
  }

  /** The sync line already says the page is offline, or the browser does (DR12: the tab says it once). */
  function pageKnowsOffline() {
    var browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    return browserOffline || Boolean(state.syncShown && state.syncShown.status === 'offline');
  }

  function signInWithPasskey() {
    setAccountStatus('Waiting for your passkey…');
    return Account.signIn(account.api, accountKeys()).then(function (r) {
      if (!r.ok) return accountFailed(r);
      setAccountStatus('');
      becomeSignedIn(r.user);
      showToast('Signed in as ' + r.user.name);
      return true;
    });
  }

  function registerFromInvitation() {
    setAccountStatus('Waiting for your passkey…');
    return Account.register(account.api, accountKeys(), account.invitation, el('accountName').value).then(function (r) {
      if (!r.ok) return accountFailed(r);
      account.invitation = null;
      showRecoveryCodes(r.recoveryCodes);
      setAccountStatus('Welcome, ' + r.user.name + '. Your passkey is made.');
      becomeSignedIn(r.user, 'codes');
      return true;
    });
  }

  /** Recovery codes, shown once (at registration, or when new ones are made) and never stored. */
  function showRecoveryCodes(codes) {
    account.codes = codes;
    el('accountCodesList').innerHTML = '';
    codes.forEach(function (code) {
      var li = document.createElement('li');
      li.textContent = code;
      el('accountCodesList').appendChild(li);
    });
  }

  function forgetRecoveryCodes() {
    if (state.internalClipboard === Account.codesText(account.codes)) state.internalClipboard = '';
    account.codes = [];
    el('accountCodesList').innerHTML = '';
    setAccountStatus('');
    showAccountView('signedIn');
  }

  function recoverWithCode() {
    return Account.recover(account.api, el('accountRecoveryCode').value).then(function (r) {
      if (!r.ok) return accountFailed(r);
      el('accountRecoveryCode').value = '';
      setAccountStatus('Signed in with a recovery code; it won’t work again. ' + r.codesLeft + ' left.');
      becomeSignedIn(r.user);
      return true;
    });
  }

  /** This page is signed out (by sign-out, sign-out everywhere, deletion or an ended session). */
  function signedOutHere(message) {
    account.user = null;
    stopSync();
    renderAccountButton();
    noteSync(null);
    setAccountStatus(message);
    showAccountView('signedOut');
  }

  function signOutOfAccount() {
    return Account.signOut(account.api).then(function (r) {
      if (!r.ok) return accountFailed(r);
      signedOutHere('Signed out. Your drafts are still here, on this device.');
      return true;
    });
  }

  function renderInvitations(list) {
    var ul = el('accountInvitations');
    ul.innerHTML = '';
    Account.invitationRows(list).forEach(function (row) {
      var li = document.createElement('li');
      var text = document.createElement('span');
      text.textContent = row.label + ': ' + row.detail;
      li.appendChild(text);
      if (row.canRevoke) {
        var revoke = document.createElement('button');
        revoke.type = 'button';
        revoke.className = 'wo-btn wo-btn-ghost wo-btn-xs';
        revoke.textContent = 'Revoke';
        revoke.setAttribute('data-revoke', row.id);
        revoke.setAttribute('aria-label', 'Revoke: ' + row.label + ', ' + row.detail);
        li.appendChild(revoke);
      }
      ul.appendChild(li);
    });
  }

  function loadInvitations() {
    return Account.invitations(account.api).then(function (r) {
      if (!r.ok) return accountFailed(r);
      renderInvitations(r.invitations);
      return true;
    });
  }

  function makeInvitation() {
    return Account.invite(account.api, el('accountInviteAdmin').checked).then(function (r) {
      if (!r.ok) return accountFailed(r);
      el('accountInviteLink').value = r.url;
      el('accountInviteLinkRow').classList.remove('wo-hidden');
      setAccountStatus((r.admin ? 'An admin invitation' : 'An invitation') + ' is ready: send the link to the person you’re inviting.');
      return loadInvitations();
    });
  }

  function revokeInvitation(id) {
    return Account.revoke(account.api, id).then(function (r) {
      if (!r.ok) return accountFailed(r);
      setAccountStatus('Revoked: that link no longer works.');
      return loadInvitations();
    });
  }

  function bindAccount() {
    el('accountSignInBtn').addEventListener('click', signInWithPasskey);
    el('accountRegisterBtn').addEventListener('click', registerFromInvitation);
    el('accountRecoverBtn').addEventListener('click', recoverWithCode);
    el('accountSignOutBtn').addEventListener('click', signOutOfAccount);
    el('accountCopyCodesBtn').addEventListener('click', function () {
      writeClipboard(Account.codesText(account.codes)).then(function () { showToast('Recovery codes copied'); });
    });
    el('accountCodesDoneBtn').addEventListener('click', forgetRecoveryCodes);
    el('accountInviteBtn').addEventListener('click', makeInvitation);
    el('accountCopyInviteBtn').addEventListener('click', function () {
      writeClipboard(el('accountInviteLink').value).then(function () { showToast('Invitation link copied'); });
    });
    el('accountInvitations').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-revoke]');
      if (btn) revokeInvitation(btn.getAttribute('data-revoke'));
    });
  }

  /* Account settings (W8p; logic in src/account.js): the person's passkeys (adding one, W8q), new recovery codes,
   * the export, signing out everywhere and deleting the account. Each change that can't be undone
   * asks first in a row inside the dialog (#accountConfirm), focus on Cancel. */

  function settingsFailed(r) {
    if (r.signedOut) {
      signedOutHere(r.message);
      noteSync({ status: 'signedOut', waiting: false, kept: [] });
    } else {
      setAccountStatus(Account.statusFor(r, pageKnowsOffline()));
    }
    return false;
  }

  function renderPasskeys(list) {
    var ul = el('accountPasskeys');
    ul.innerHTML = '';
    Account.passkeyRows(list).forEach(function (row) {
      var li = document.createElement('li');
      var text = document.createElement('span');
      text.textContent = row.label + ': ' + row.detail;
      li.appendChild(text);
      if (row.canRemove) {
        var remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'wo-btn wo-btn-ghost wo-btn-xs';
        remove.textContent = 'Remove';
        remove.setAttribute('data-remove-passkey', row.id);
        remove.setAttribute('aria-label', 'Remove: ' + row.label + ', ' + row.detail);
        li.appendChild(remove);
      }
      ul.appendChild(li);
    });
  }

  function loadAccountSettings() {
    return Account.settings(account.api).then(function (r) {
      if (r.offline) {
        showSyncStatus(Sync.message({ status: 'offline' })); // one line, the sync's own (DR3)
        return false;
      }
      if (!r.ok) return settingsFailed(r);
      renderPasskeys(r.passkeys);
      el('accountCodesLeft').textContent = Account.codesLeftText(r.recoveryCodesLeft);
      return true;
    });
  }

  /** The account settings, under the signed-in view: the export's link, then the passkeys and codes left as they load. */
  function showAccountSettings() {
    el('accountExportLink').setAttribute('href', Account.EXPORT_ROUTE);
    el('accountPasskeys').innerHTML = '';
    el('accountCodesLeft').textContent = '';
    loadAccountPages();
    return loadAccountSettings();
  }

  function removeAccountPasskey(id) {
    return Account.removePasskey(account.api, id).then(function (r) {
      if (!r.ok) return settingsFailed(r);
      setAccountStatus('Passkey removed: it no longer signs you in.');
      return loadAccountSettings();
    });
  }

  /** Another passkey on this device (W8q): a cancel by the person says nothing. */
  function addAccountPasskey() {
    var btn = el('accountAddPasskeyBtn');
    btn.disabled = true;
    setAccountStatus('Waiting for your passkey…');
    return Account.addPasskey(account.api, accountKeys()).then(function (r) {
      btn.disabled = false;
      if (!r.ok) return settingsFailed(r);
      setAccountStatus('Passkey added: it signs you in too.');
      return loadAccountSettings();
    });
  }

  function makeNewRecoveryCodes() {
    return Account.newRecoveryCodes(account.api).then(function (r) {
      if (!r.ok) return settingsFailed(r);
      showRecoveryCodes(r.recoveryCodes);
      setAccountStatus('Your new recovery codes: the old ones no longer work.');
      showAccountView('codes');
      el('accountCodesHeading').focus();
      return true;
    });
  }

  function signOutEverywhere() {
    return Account.signOutEverywhere(account.api).then(function (r) {
      if (!r.ok) return settingsFailed(r);
      signedOutHere('Signed out everywhere, on this device too. Your drafts are still here.');
      el('accountSignInBtn').focus();
      return true;
    });
  }

  function deleteTheAccount(name) {
    return Account.deleteAccount(account.api, name).then(function (r) {
      if (!r.ok) return settingsFailed(r);
      signedOutHere('Your account is deleted, with its drafts on the server. The drafts on this device are still here.');
      el('accountSignInBtn').focus();
      return true;
    });
  }

  var ACCOUNT_CONFIRMS = {
    passkey: { text: 'Remove this passkey? The device that holds it won’t sign you in any more.', action: 'Remove it', run: removeAccountPasskey },
    codes: { text: 'Make ten new recovery codes? The ones you have now stop working.', action: 'Make new codes', run: makeNewRecoveryCodes },
    remove: { text: 'Delete your account and everything of it on the server? This can’t be undone. Type your name to confirm.', action: 'Delete the account', run: deleteTheAccount, name: true }
  };

  function askAccountConfirm(kind, id) {
    var ask = ACCOUNT_CONFIRMS[kind];
    account.confirm = { kind: kind, id: id };
    setAccountStatus('');
    el('accountConfirmText').textContent = ask.text;
    el('accountConfirmBtn').textContent = ask.action;
    el('accountConfirmNameRow').classList.toggle('wo-hidden', !ask.name);
    el('accountConfirmName').value = '';
    el('accountConfirmBtn').disabled = Boolean(ask.name);
    el('accountConfirm').classList.remove('wo-hidden');
    el(ask.name ? 'accountConfirmName' : 'accountConfirmCancelBtn').focus();
  }

  function hideAccountConfirm() {
    account.confirm = null;
    el('accountConfirm').classList.add('wo-hidden');
  }

  function confirmAccountAction() {
    var asked = account.confirm;
    var name = el('accountConfirmName').value;
    hideAccountConfirm();
    if (!asked) return Promise.resolve(false);
    var ask = ACCOUNT_CONFIRMS[asked.kind];
    return ask.run(ask.name ? name : asked.id);
  }

  function cancelAccountConfirm() {
    hideAccountConfirm();
    el('accountSettingsHeading').focus();
  }

  function bindAccountSettings() {
    el('accountPasskeys').addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-remove-passkey]');
      if (btn) askAccountConfirm('passkey', btn.getAttribute('data-remove-passkey'));
    });
    el('accountAddPasskeyBtn').addEventListener('click', addAccountPasskey);
    el('accountNewCodesBtn').addEventListener('click', function () { askAccountConfirm('codes'); });
    el('accountSignOutEverywhereBtn').addEventListener('click', signOutEverywhere);
    el('accountDeleteBtn').addEventListener('click', function () { askAccountConfirm('remove'); });
    el('accountConfirmName').addEventListener('input', function () {
      el('accountConfirmBtn').disabled = !Account.namesAccount(el('accountConfirmName').value, account.user);
    });
    el('accountConfirmBtn').addEventListener('click', confirmAccountAction);
    el('accountConfirmCancelBtn').addEventListener('click', cancelAccountConfirm);
  }

  /** Is this Write_On's own server? Only then the account shows; an invitation link opens it. */
  function startAccount() {
    if (typeof fetch !== 'function' || typeof location === 'undefined') return null;
    bindAccount();
    bindAccountSettings();
    bindServerHistory();
    bindStoredAiKeys();
    account.api = Account.client(fetch.bind(window));
    return Account.detect(account.api, location.protocol).then(function (found) {
      account.hosted = found.hosted;
      account.user = found.user;
      renderAccountButton();
      if (found.user) startSync();
      if (!found.hosted) return found;
      account.invitation = Account.invitationIn(location.hash);
      if (account.invitation) {
        history.replaceState(null, '', location.pathname + location.search);
        openAccount();
      }
      return found;
    });
  }

  /* --------------------------------------------------------------------------
   * The hosted app: syncing drafts and their meta (docs/adr/0006, W4b; logic in src/sync.js).
   * Only while someone is signed in on the hosted app. This device's storage stays the first
   * copy: a pass runs a few seconds after a save, every minute and when the page comes back,
   * and a draft changed here and elsewhere is kept as two drafts.
   * ------------------------------------------------------------------------*/

  var Sync = globalThis.WriteOnSync;
  var SYNC_AFTER_SAVE_MS = 3000;
  var SYNC_EVERY_MS = 60000;
  var sync = { books: null, running: null, again: false, soon: null, every: null, welcome: null };

  function syncBooks() {
    if (!sync.books) {
      try {
        sync.books = Sync.readBooks(localStorage.getItem(Sync.STORAGE_KEY));
      } catch (_) {
        sync.books = {};
      }
    }
    return sync.books;
  }

  function keepSyncBooks() {
    try {
      localStorage.setItem(Sync.STORAGE_KEY, JSON.stringify(syncBooks()));
    } catch (_) {
      // the next pass finds the same drafts again; nothing is lost
    }
  }

  function syncBody(doc) {
    return Sync.body(doc, Core.serializeWorkingMarkdown(doc, { omitImagePayloads: true }));
  }

  function syncSum(doc) {
    return Sync.sum(syncBody(doc));
  }

  function untouchedWelcome(text) {
    if (sync.welcome === null) sync.welcome = Core.serializeWorkingMarkdown(Core.createWelcomeDocument(), { omitImagePayloads: true });
    return text === sync.welcome;
  }

  function syncItems() {
    return state.docs.map(function (doc) {
      var sent = syncBody(doc);
      return { id: doc.id, body: sent, sum: Sync.sum(sent), skip: untouchedWelcome(sent.text) };
    });
  }

  /** The page's draft from the server's; an existing one keeps its id, file and this device's Time-Lapse. */
  function draftFromServer(draft, old) {
    var meta = Object.assign({}, draft.meta);
    if (old) {
      meta.historySnapshots = old.meta.historySnapshots;
      meta.sessionStats = old.meta.sessionStats;
    }
    var doc = Core.parseWorkingMarkdown(draft.text, { id: old ? old.id : undefined, title: draft.title, filePath: old ? old.filePath : null, meta: meta });
    doc.title = draft.title;
    doc.updatedAt = draft.updatedAt || Date.now();
    doc.editedAt = doc.updatedAt;
    // Words written on another device aren't today's words here.
    state.seenDrafts[doc.id] = { text: Core.serializeWorkingMarkdown(doc), at: doc.editedAt };
    return doc;
  }

  /**
   * The account's sync, under the name: what needs saying, or nothing; and when it last synced,
   * beside the name ("Signed in as Writer · synced at 04:43", DR3), kept while a pass fails.
   */
  function showSyncStatus(text, syncedAt) {
    el('accountSyncStatus').textContent = text;
    if (syncedAt !== undefined) el('accountSyncedAt').textContent = syncedAt ? ' · ' + syncedAt : '';
  }

  /** What the last pass asks of the writer, for the save status (slice U1): null while signed out by hand or not syncing. */
  function noteSync(shown) {
    state.syncShown = shown;
    renderSaveStatus();
  }

  /** The server ended the session (a sync, history or AI call answered 401): the drafts stay here, and the status says so. */
  function serverSignedOut() {
    account.user = null;
    stopSync();
    renderAccountButton();
    showAccountView('signedOut');
    noteSync({ status: 'signedOut', waiting: false, kept: [] });
  }

  /** A status that needs the writer, clicked: the account says more (and signs in); a draft kept twice shows the drafts. */
  function openWhatSyncNeeds(act) {
    if (act === 'account') {
      openAccount();
      return;
    }
    noteSync(Object.assign({}, state.syncShown, { kept: [] }));
    closeAllPopoversExcept(null);
    toggleDraftsSidebar(true);
  }

  function afterSyncPass(run) {
    var book = syncBooks()[account.user.id];
    var applied = Sync.apply(book, state.docs, run.changes, { sumOf: syncSum, make: draftFromServer });
    keepSyncBooks();
    showSyncStatus(Sync.message(run), run.status === 'ok' ? Sync.syncedAt(new Date()) : undefined);
    if (applied.touched.length || applied.dropped.length) {
      state.docs = applied.docs;
      applied.dropped.forEach(function (id) {
        forgetPlace(id);
        forgetSnapshotArchive(id);
      });
      keepADraftShown();
      renderPageBlocks();
      saveToStorage();
    }
    if (applied.kept.length) showToast('Changed here and on another device: both kept as drafts (' + applied.kept.join(', ') + ')');
    var kept = ((state.syncShown && state.syncShown.kept) || []).concat(applied.kept);
    noteSync({ status: run.status, waiting: run.status === 'offline' && Sync.waiting(book, syncItems()), kept: kept, at: new Date() });
    if (run.status === 'signedOut') {
      serverSignedOut();
      showToast(Sync.message(run, new Date()));
    }
  }

  /*
   * The shelves (CM12, ADR 0015; logic in src/shelf-sync.js): after the drafts, the proof shelf,
   * customer words and swipe file are merged with the account's and saved there. Only those three
   * lists go; the rest of the settings, the AI switch that sends the shelves to a provider among
   * them, stay on this device. What came in is merged with any change made here meanwhile.
   */
  var ShelfSync = globalThis.WriteOnShelfSync;
  var SHELF_SETTINGS = {
    proofShelf: Shelves.proofShelf, customerWords: Shelves.customerWords, swipeFile: Shelves.swipeFile,
    problemLog: ProblemLog.list, positioning: Positioning.list, lawWeek: LawWeek.list
  };

  function takeShelves(sent, merged) {
    var here = ShelfSync.pick(state.settings);
    var next = ShelfSync.merge(sent, here, merged);
    if (ShelfSync.same(next, here)) return;
    ShelfSync.NAMES.forEach(function (name) { state.settings[name] = SHELF_SETTINGS[name](next[name]); });
    saveSettings();
    refreshStatsAndLabIndicators();
    renderIdeas();
    renderLawWeek();
  }

  function syncShelves(user, run) {
    var sent = ShelfSync.pick(state.settings);
    return ShelfSync.pass(account.api, Sync.book(syncBooks(), user.id), sent).then(function (shelved) {
      if (shelved.status === 'ok' && account.user === user) takeShelves(sent, shelved.shelves);
      run.status = shelved.status;
      return run;
    });
  }

  /** One pass now (or, while one runs, another straight after it). Resolves when it's done. */
  function syncNow() {
    if (!account.user) return Promise.resolve(null);
    if (sync.running) {
      sync.again = true;
      return sync.running;
    }
    if (state.sourceMode) return Promise.resolve(null);
    if (purgeDeletedDrafts()) afterShelfChange();
    var user = account.user;
    sync.running = Sync.pass(account.api, Sync.book(syncBooks(), user.id), syncItems()).then(function (run) {
      return run.status === 'ok' && account.user === user ? syncShelves(user, run) : run;
    }).then(function (run) {
      return run.status === 'ok' && account.user === user ? syncWritingLog(user, run) : run;
    }).then(function (run) {
      if (account.user === user) afterSyncPass(run);
      sync.running = null;
      if (!sync.again) return run;
      sync.again = false;
      return syncNow();
    });
    return sync.running;
  }

  /** After a save here, a pass a few seconds later (saves come with typing). */
  function syncSoon() {
    if (!account.user) return;
    clearTimeout(sync.soon);
    sync.soon = setTimeout(syncNow, SYNC_AFTER_SAVE_MS);
  }

  function syncWhenBack() {
    if (document.visibilityState !== 'hidden') syncNow();
  }

  function startSync() {
    if (!sync.every) {
      sync.every = setInterval(syncWhenBack, SYNC_EVERY_MS);
      window.addEventListener('online', syncNow);
      window.addEventListener('focus', syncWhenBack);
    }
    return syncNow();
  }

  function stopSync() {
    clearInterval(sync.every);
    clearTimeout(sync.soon);
    sync.every = null;
    window.removeEventListener('online', syncNow);
    window.removeEventListener('focus', syncWhenBack);
    showSyncStatus('', '');
  }

  /** A draft deleted here goes from the server too, now or at the next pass. */
  function forgetSyncedDraft(docId) {
    if (Sync.forget(syncBooks(), docId)) keepSyncBooks();
  }

  /* --------------------------------------------------------------------------
   * The hosted app: the server's versions of the open draft (docs/adr/0006, W5; logic in
   * src/history.js). Signed in, Time-Lapse offers them beside this device's own snapshots, which
   * stay as they are: read one, compare it with now, copy it, restore it as a new version on top
   * (through the sync, so another device's save in between is kept too), delete one or all but the
   * current one, and set how long versions are kept. Signed out or opened as a file, nothing shows.
   * ------------------------------------------------------------------------*/

  var History = globalThis.WriteOnHistory;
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

  function historyFailed(result) {
    setHistoryStatus(result.message);
    if (result.signedOut && account.user) serverSignedOut();
    return false;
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
      btn.className = 'wo-btn wo-btn-ghost wo-btn-xs';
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
    var entry = account.user && doc ? Sync.book(syncBooks(), account.user.id).map[doc.id] : null;
    serverHistory.localId = doc ? doc.id : null;
    serverHistory.draftId = entry ? entry.id : null;
    serverHistory.versions = [];
    renderServerVersions();
    if (!entry) {
      setHistoryStatus('This draft isn’t on the server yet: write in it and it’s sent at the next sync.');
      return Promise.resolve(false);
    }
    return History.versions(account.api, entry.id).then(function (r) {
      if (!r.ok) return historyFailed(r);
      serverHistory.versions = r.versions;
      renderServerVersions();
      return true;
    });
  }

  function loadRetention() {
    return History.retention(account.api).then(function (r) {
      if (!r.ok) return historyFailed(r);
      el('historyRetentionDays').value = r.retentionDays === null ? '' : String(r.retentionDays);
      el('historyRetentionText').textContent = History.retentionText(r.retentionDays);
      return true;
    });
  }

  function openServerHistory() {
    closeTimelapse();
    var doc = activeDoc();
    el('historyDraftTitle').textContent = doc ? doc.title : '';
    setHistoryStatus('');
    hideHistoryConfirm();
    showHistoryVersion(false);
    // Time-Lapse's button is in the closed stats popover, so focus comes back to what opens it.
    var back = ['statsPillBtn', 'mobileMoreBtn'].map(el).filter(function (b) { return b && b.offsetParent; })[0];
    openAccessibleModal('historyModal', back || el('statsPillBtn'));
    return historyWork(syncNow().then(loadServerVersions).then(function (ok) {
      return ok && loadRetention();
    }));
  }

  function currentServerText() {
    var doc = activeDoc();
    return doc ? syncBody(doc).text : '';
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
      if (!r.ok) return historyFailed(r);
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
    if (!v || !doc || doc.id !== serverHistory.localId) return Promise.resolve(false);
    recordHistorySnapshot('Before restoring a server version');
    var restored = draftFromServer({ title: v.title, text: v.text, meta: v.meta, updatedAt: Date.now() }, doc);
    state.docs = state.docs.map(function (d) { return d.id === doc.id ? restored : d; });
    renderPageBlocks();
    saveToStorage();
    return historyWork(syncNow().then(loadServerVersions).then(function (ok) {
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
        if (!r.ok) return historyFailed(r);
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
        if (!r.ok) return historyFailed(r);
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
        if (!r.ok) return historyFailed(r);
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
  var Azure = globalThis.WriteOnAzureOpenAI;
  var aiKeys = { userId: null, keys: [], replacing: null, removing: null };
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
    return aiRelayed() ? AiKeys.transport(account.api, aiSignedOut) : undefined;
  }

  function aiSignedOut() {
    if (account.user) serverSignedOut();
  }

  function aiKeysWork(promise) {
    state.aiKeysReady = promise;
    return promise;
  }

  /** Where drafts and keys are kept, in words true for how the app runs now (DR3, src/storage-words.js). */
  function renderStorageWords() {
    var prov = state.settings.provider;
    var words = StorageWords.words({ hosted: account.hosted, signedIn: Boolean(account.user), keptKey: AiKeys.has(aiKeys.keys, prov), provider: prov });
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
    el('aiStoredTick').classList.toggle('wo-hidden', !isReady);
    el('aiStoreKeyBtn').classList.toggle('wo-hidden', isReady);
    el('aiCancelReplaceBtn').classList.toggle('wo-hidden', view.state !== 'replace');
    el('aiReplaceKeyBtn').classList.toggle('wo-hidden', !isReady);
    el('aiDeleteStoredKeyBtn').classList.toggle('wo-hidden', !isReady);
    el('aiRemoveConfirm').classList.toggle('wo-hidden', !asking);
    if (asking) el('aiRemoveConfirmText').textContent = AiKeys.removeQuestion(prov);
  }

  function storedAiKeysFailed(result) {
    if (result.signedOut) aiSignedOut();
    el('aiStoredStatus').textContent = result.message;
    return false;
  }

  function loadStoredAiKeys() {
    return AiKeys.list(account.api).then(function (r) {
      if (!r.ok) return storedAiKeysFailed(r);
      aiKeys.keys = r.keys;
      aiKeys.replacing = null;
      aiKeys.removing = null;
      renderStoredAiKeys();
      applySettingsToDom(); // the Lab names the provider it will use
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
    aiKeys.replacing = null;
    aiKeys.removing = null;
    forgetAiChoice(userId);
    renderStoredAiKeys();
    applySettingsToDom();
    if (userId) aiKeysWork(loadAiChoice(userId).then(function () { return account.user ? loadStoredAiKeys() : false; }));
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
  var AI_CHOICE_SEND_MS = 1000;
  var aiChoice = { userId: null, loaded: false, known: null, timer: null, note: '' };

  /** Is this device following the signed-in account's AI choice (read from it already)? */
  function aiChoiceFollowed() {
    return Boolean(account && account.user) && aiChoice.loaded && aiChoice.userId === account.user.id;
  }

  function forgetAiChoice(userId) {
    clearTimeout(aiChoice.timer);
    aiChoice.userId = userId;
    aiChoice.loaded = false;
    aiChoice.known = null;
    aiChoice.timer = null;
    aiChoice.note = '';
  }

  /** Under the provider: why the choice wasn't kept, or, while this device uses no provider with a kept key, which ones have one. */
  function renderAiAccountNote() {
    var signedIn = Boolean(account.hosted && account.user);
    var keysLine = AiKeys.storable(state.settings.provider) ? '' : AiKeys.keptText(aiKeys.keys);
    var text = signedIn ? aiChoice.note || keysLine : '';
    el('aiAccountNote').textContent = text;
    el('aiAccountNote').classList.toggle('wo-hidden', !text);
  }

  function aiChoiceFailed(result) {
    if (result.signedOut) aiSignedOut();
    aiChoice.note = result.message;
    renderAiAccountNote();
    return false;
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

  function loadAiChoice(userId) {
    return AiChoice.read(account.api).then(function (r) {
      if (aiChoice.userId !== userId) return false;
      if (!r.ok) return aiChoiceFailed(r);
      aiChoice.loaded = true;
      aiChoice.known = r.choice;
      var step = AiChoice.atSignIn(r.choice, AiChoice.of(state.settings));
      if (step.apply) applyAiChoice(step.apply);
      return step.send ? sendAiChoice() : true;
    });
  }

  /** Sends this device's provider and model to the account, unless the account already holds them. */
  function sendAiChoice() {
    aiChoice.timer = null;
    var choice = AiChoice.of(state.settings);
    if (!aiChoiceFollowed() || !choice || AiChoice.same(choice, aiChoice.known)) return Promise.resolve(false);
    state.aiChoiceSent = AiChoice.save(account.api, choice).then(function (r) {
      if (!r.ok) return aiChoiceFailed(r);
      aiChoice.known = r.choice;
      aiChoice.note = '';
      renderAiAccountNote();
      return true;
    });
    return state.aiChoiceSent;
  }

  /** From saveSettings: a provider or model changed here while following the account is sent a moment later. */
  function noteAiChoice() {
    if (!aiChoice || !aiChoiceFollowed() || AiChoice.same(AiChoice.of(state.settings), aiChoice.known)) return;
    clearTimeout(aiChoice.timer);
    aiChoice.timer = setTimeout(sendAiChoice, AI_CHOICE_SEND_MS);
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
  var GOALS_SEND_MS = 1000;
  var goalsSync = { userId: null, loaded: false, known: null, timer: null, note: '' };

  /** Is this device following the signed-in account's goals (read from it already)? */
  function goalsFollowed() {
    return Boolean(account && account.user) && goalsSync.loaded && goalsSync.userId === account.user.id;
  }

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
      clearTimeout(goalsSync.timer);
      goalsSync = { userId: userId, loaded: false, known: null, timer: null, note: '' };
      if (userId) state.goalsReady = loadGoals(userId);
      forgetOtherLogs();
    }
    renderGoalsAccountNote();
  }

  function goalsFailed(result) {
    if (result.signedOut) aiSignedOut();
    goalsSync.note = result.message;
    renderGoalsAccountNote();
    return false;
  }

  /** The account's goals put into this device's settings, saved here too so the page still works offline. */
  function applyGoals(goals) {
    Object.assign(state.settings, GoalsSync.of(goals));
    normalizeGoalSettings();
    if (!state.settings.nudge) liftNudge();
    forgetLeftOffWhenOff();
    goalsSync.known = GoalsSync.of(state.settings);
    saveSettings();
    syncSettingsModalFields();
  }

  function loadGoals(userId) {
    return GoalsSync.read(account.api).then(function (r) {
      if (goalsSync.userId !== userId) return false;
      if (!r.ok) return goalsFailed(r);
      goalsSync.loaded = true;
      goalsSync.known = r.goals;
      var step = GoalsSync.atSignIn(r.goals, GoalsSync.of(state.settings));
      if (step.apply) applyGoals(step.apply);
      return step.send ? sendGoals() : true;
    });
  }

  /** Sends this device's goals to the account, unless the account already holds them. */
  function sendGoals() {
    goalsSync.timer = null;
    if (!goalsFollowed() || GoalsSync.same(state.settings, goalsSync.known)) return Promise.resolve(false);
    state.goalsSent = GoalsSync.save(account.api, state.settings).then(function (r) {
      if (!r.ok) return goalsFailed(r);
      goalsSync.known = r.goals;
      goalsSync.note = '';
      renderGoalsAccountNote();
      return true;
    });
    return state.goalsSent;
  }

  /** From saveSettings: a goal or habit changed here while following the account is sent a moment later. */
  function noteGoals() {
    if (!goalsSync || !goalsFollowed() || GoalsSync.same(state.settings, goalsSync.known)) return;
    clearTimeout(goalsSync.timer);
    goalsSync.timer = setTimeout(sendGoals, GOALS_SEND_MS);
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
    renderGoalBar();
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
    renderGoalBar();
  }

  /** After the drafts and shelves: this device's log up, every device's down. The pass's status stays. */
  function syncWritingLog(user, run) {
    var device = deviceId();
    var map = LogSync.mapOf(Sync.book(syncBooks(), user.id));
    return sendWritingLog(device, map).then(function (sent) {
      return sent && sent.signedOut ? sent : LogSync.read(account.api);
    }).then(function (r) {
      if (r.signedOut && account.user === user) { serverSignedOut(); return run; }
      if (r.ok && account.user === user) takeOtherLogs(r.devices, device, map);
      return run;
    });
  }

  function storeAiKey() {
    var prov = state.settings.provider;
    return aiKeysWork(AiKeys.save(account.api, prov, state.settings.apiKey).then(function (r) {
      if (!r.ok) return storedAiKeysFailed(r);
      showToast('Key saved to your account');
      return loadStoredAiKeys();
    }));
  }

  function deleteStoredAiKey() {
    return aiKeysWork(AiKeys.remove(account.api, state.settings.provider).then(function (r) {
      if (!r.ok) return storedAiKeysFailed(r);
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
   * The tour of the controls (issue #21's tutorial, slice T1; the steps, their words and the
   * card's place are src/tour.js). This is the edge: what shows, the rects, the card and ring,
   * focus, the first-run start and the replays. It stores nothing.
   * ------------------------------------------------------------------------*/

  var tour = { state: null, saved: null };
  var TOUR_RING_PAD = 4;

  function tourContext() {
    return {
      touch: touchMode(),
      hosted: account.hosted,
      desktop: Boolean(window.electronAPI),
      file: location.protocol === 'file:',
      mac: Commands.isMac(navigator.platform),
      canShare: Toolbar.canShare(navigator),
      pdf: !el('filePdfSection').classList.contains('wo-hidden')
    };
  }

  /** With a layout (a browser), a control shows when it has boxes; without one (jsdom), when nothing round it is hidden. */
  function tourControlShown(id) {
    var node = el(id);
    if (!node || node.closest('.wo-hidden, [hidden]')) return false;
    if (document.documentElement.getBoundingClientRect().width === 0) return true;
    return node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden';
  }

  function unionRect(a, b) {
    return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
  }

  /** The step's control (and what goes with it) as one rect, or null for the page. */
  function tourRect(step) {
    if (!step.control) return null;
    return [step.control].concat(step.also).map(function (id) { return el(id).getBoundingClientRect(); }).reduce(unionRect);
  }

  /** The viewport, or what the on-screen keyboard leaves of it. */
  function tourBounds() {
    var vv = window.visualViewport;
    if (vv) return { left: vv.offsetLeft, top: vv.offsetTop, width: vv.width, height: vv.height };
    return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  }

  /** Windows' caption buttons over the title bar (Window Controls Overlay): the card keeps clear of them (slice T3). */
  function tourCaptionArea() {
    var wco = navigator.windowControlsOverlay;
    if (!wco || !wco.visible) return null;
    var r = wco.getTitlebarAreaRect();
    return { left: r.right, top: 0, right: window.innerWidth, bottom: r.bottom };
  }

  function placeTourRing(rect) {
    var ring = el('tourRing');
    ring.classList.toggle('wo-hidden', !rect);
    if (!rect) return;
    ring.style.left = (rect.left - TOUR_RING_PAD) + 'px';
    ring.style.top = (rect.top - TOUR_RING_PAD) + 'px';
    ring.style.width = (rect.right - rect.left + TOUR_RING_PAD * 2) + 'px';
    ring.style.height = (rect.bottom - rect.top + TOUR_RING_PAD * 2) + 'px';
  }

  /** The card beside its control, inside the viewport, never over it; the ring round the control. */
  function placeTour() {
    var card = el('tourCard');
    var rect = tourRect(Tour.current(tour.state));
    placeTourRing(rect);
    var size = card.getBoundingClientRect();
    var pos = Tour.place({ width: size.width, height: size.height }, rect, tourBounds(), tourCaptionArea());
    card.style.left = pos.left + 'px';
    card.style.top = pos.top + 'px';
    card.setAttribute('data-side', pos.side);
  }

  function drawTour() {
    var step = Tour.current(tour.state);
    el('tourTitle').textContent = step.title;
    el('tourText').textContent = step.text;
    el('tourCount').textContent = Tour.count(tour.state);
    el('tourBackBtn').classList.toggle('wo-hidden', tour.state.index === 0);
    el('tourNextBtn').textContent = step.last ? 'Done' : 'Next';
    el('tourTutorialBtn').classList.toggle('wo-hidden', !step.last);
    el('tourCard').classList.toggle('is-touch', touchMode());
    el('tourCard').setAttribute('data-control', step.control || 'page');
    placeTour();
  }

  function showTourStep() {
    drawTour();
    el('tourTitle').focus();
  }

  /** The window resized, rotated or changed theme: the same step, its control picked again. */
  function refreshTour() {
    if (!tour.state) return;
    tour.state = Tour.refresh(tour.state, Tour.steps(tourContext(), tourControlShown));
    if (tour.state.done) endTour(false);
    else drawTour();
  }

  function startTour() {
    var started = Tour.start(Tour.steps(tourContext(), tourControlShown));
    if (started.done) return;
    if (!tour.state) {
      var range = liveRange();
      tour.saved = range && el('editorContainer').contains(range.startContainer) ? range.cloneRange() : null;
      listenWhileTouring(true);
    }
    tour.state = started;
    el('tourCard').classList.remove('wo-hidden');
    showTourStep();
  }

  /** The page again, the caret where it was (or at the start of the first paragraph). */
  function returnToPage(saved) {
    var editable = saved && document.contains(saved.startContainer) ? saved.startContainer.parentElement.closest('.wo-editable') : null;
    if (!editable) {
      skipToPage();
      return;
    }
    editable.focus();
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(saved);
  }

  function endTour(focusPage) {
    if (!tour.state) return;
    var saved = tour.saved;
    tour.state = null;
    tour.saved = null;
    listenWhileTouring(false);
    el('tourCard').classList.add('wo-hidden');
    el('tourRing').classList.add('wo-hidden');
    if (focusPage) returnToPage(saved);
  }

  function stepTour(move) {
    tour.state = move(tour.state);
    if (tour.state.done) endTour(true);
    else showTourStep();
  }

  /** Tab and Shift+Tab go round the card's buttons. */
  function trapTourTab(ev) {
    var buttons = Array.prototype.filter.call(el('tourCard').querySelectorAll('button'), function (b) {
      return !b.classList.contains('wo-hidden');
    });
    var i = buttons.indexOf(ev.target);
    var last = buttons.length - 1;
    var to = ev.shiftKey ? (i <= 0 ? last : i - 1) : (i === last ? 0 : i + 1);
    ev.preventDefault();
    buttons[to].focus();
  }

  function isTypingKey(ev) {
    return ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.target.tagName !== 'BUTTON';
  }

  /** Esc ends the tour; Tab stays in its card; typing ends it, the keys going to the page. */
  function onTourKeydown(ev) {
    var inCard = el('tourCard').contains(ev.target);
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      endTour(true);
    } else if (ev.key === 'Tab' && inCard) {
      trapTourTab(ev);
    } else if (isTypingKey(ev)) {
      endTour(inCard);
    }
  }

  /** A click or tap anywhere but the card ends the tour, and does what it does. */
  function onTourPointerdown(ev) {
    if (!el('tourCard').contains(ev.target)) endTour(false);
  }

  function listenWhileTouring(on) {
    var method = on ? 'addEventListener' : 'removeEventListener';
    window[method]('keydown', onTourKeydown, true);
    document[method]('pointerdown', onTourPointerdown, true);
    window[method]('resize', refreshTour);
    if (window.visualViewport) window.visualViewport[method]('resize', refreshTour);
  }

  /** A Help item's menu, sheet or Settings closes before what it opens. */
  function closeHelpSource() {
    closeAllPopoversExcept(null);
    el('mobileActions').classList.add('wo-hidden');
    el('mobileMoreBtn').setAttribute('aria-expanded', 'false');
    if (!el('settingsModal').classList.contains('wo-hidden')) closeAccessibleModal('settingsModal');
  }

  /** Take the tour again: what it came from closes first, and it starts at step 1. */
  function replayTour() {
    closeHelpSource();
    setTimeout(startTour, 0);
  }

  /* --------------------------------------------------------------------------
   * The tutorial draft (issue #21's tutorial, slice T2; its text is src/tutorial.js): an ordinary
   * draft, "Learn Write_On by doing", made when asked for and opened again by its title.
   * ------------------------------------------------------------------------*/

  function tutorialContext() {
    return {
      touch: touchMode(),
      mac: Commands.isMac(navigator.platform),
      file: ghostHelpPlaces().corsHelp, // the CORS line only where Publish… shows its help: file://, not the desktop app (slice T3)
      canShare: Toolbar.canShare(navigator)
    };
  }

  /** A new tutorial draft at the top of Drafts, as New draft makes one. */
  function makeTutorialDraft() {
    var doc = Core.parseWorkingMarkdown(Tutorial.markdown(tutorialContext()), { title: Tutorial.TITLE });
    doc.createdAt = Date.now(); // Today's Ink, as for any new draft
    state.docs.unshift(doc);
    return doc;
  }

  /**
   * Open the tutorial draft: the one on the Drafts shelf by its title, else a new one at its top.
   * Its takes and ghosts must be seen, so Write turns to Edits, and says so.
   */
  function openTutorialDraft() {
    closeHelpSource();
    var found = Tutorial.find(state.docs);
    if (state.sourceMode) toggleSourceMode();
    var doc = found || makeTutorialDraft();
    state.draftsShelf = 'drafts';
    state.activeDocId = doc.id;
    state.trimProposals = [];
    if (!found) state.activeBlockId = doc.blocks[1].id;
    if (currentViewMode() === 'write') {
      setViewMode('edits', true);
      showToast('Showing Edits, so you can see the takes');
    }
    renderPageBlocks();
    saveToStorage();
    if (found) openWhereLeftOff();
    else focusBlock(doc.blocks[1].id, false);
  }

  /** The boot that made the Welcome draft is a first run: the tour opens (not over a recovered copy). */
  function maybeStartFirstRunTour(source) {
    if (source === 'recovery' || !bootMadeWelcome || window.__WRITE_ON_NO_FIRST_RUN_TOUR__ || state.undoStack.length) return;
    startTour();
  }

  function bindTour() {
    el('tourNextBtn').addEventListener('click', function () { stepTour(Tour.next); });
    el('tourBackBtn').addEventListener('click', function () { stepTour(Tour.back); });
    el('tourSkipBtn').addEventListener('click', function () { endTour(true); });
    el('tourTutorialBtn').addEventListener('click', function () {
      endTour(false);
      openTutorialDraft();
    });
    ['menuTutorial', 'mobileTutorialBtn', 'settingsTutorialBtn'].forEach(function (id) {
      el(id).addEventListener('click', openTutorialDraft);
    });
    ['menuTour', 'mobileTourBtn', 'settingsTourBtn'].forEach(function (id) {
      el(id).addEventListener('click', replayTour);
    });
    // A theme or pointer change while it's open re-places the card.
    new MutationObserver(refreshTour).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-pointer'] });
  }

  function init() {
    bindSettingsSections();
    el('skipToPage').addEventListener('click', skipToPage);
    buildAppearanceChoices();
    loadFromStorage();
    tidyShelves();
    rememberDraftTexts();
    try {
      var sanitizedBootSettings = JSON.stringify(settingsForPersistence());
      localStorage.setItem(STORAGE_SETTINGS_KEY, sanitizedBootSettings);
      idbPut(STORAGE_SETTINGS_KEY, sanitizedBootSettings).catch(function () {});
    } catch (_) {}
    applySettingsToDom();
    // "Saved 5 minutes ago" moves on by itself (slice U10).
    setInterval(renderSaveStatus, SAVE_STATUS_EVERY_MS);
    // After midnight the bar starts again: check the day whenever the page comes back.
    document.addEventListener('visibilitychange', renderGoalBar);
    window.addEventListener('focus', renderGoalBar);
    // The first open of a week (or the page coming back in a new week) shows the recap.
    maybeShowRecap();
    document.addEventListener('visibilitychange', maybeShowRecap);
    labelShortcuts();
    renderShortcutsList();
    syncFaviconForColorScheme();
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      try {
        var darkMq = window.matchMedia('(prefers-color-scheme: dark)');
        var onSchemeChange = function (e) {
          syncFaviconForColorScheme(Boolean(e && e.matches));
          if (state.settings.theme === 'system') applySettingsToDom();
        };
        if (typeof darkMq.addEventListener === 'function') {
          darkMq.addEventListener('change', onSchemeChange);
        } else if (typeof darkMq.addListener === 'function') {
          darkMq.addListener(onSchemeChange);
        }
      } catch (_) {
        // ignore
      }
    }
    bindUi();
    bindTour();
    renderPageBlocks();
    openWhereLeftOff();
    recordHistorySnapshot('Initial draft');
    // The page is drawn: the stylesheet's stand-ins for the phone's bars give way (slice DR1).
    document.documentElement.setAttribute('data-booted', 'true');

    if (!bootFromScriptable) {
      state.recoveryReady = reconcileWithRecoveryStore();
      state.recoveryReady.then(maybeStartFirstRunTour, function () {});
    }
    state.snapshotsReady = Promise.resolve(state.recoveryReady).then(applySnapshotLimit, applySnapshotLimit);
    state.accountReady = startAccount();

    if (
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      document.querySelector('link[rel="manifest"]') &&
      typeof location !== 'undefined' &&
      (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')
    ) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }

    if (window.electronAPI && typeof window.electronAPI.windowAction === 'function') {
      try {
        Promise.resolve(window.electronAPI.windowAction('getWindowState')).then(function (ws) {
          if (ws && typeof ws.frameless === 'boolean') {
            state.settings.frameless = ws.frameless;
            if (el('settingFramelessWindow')) el('settingFramelessWindow').checked = ws.frameless;
            applyWindowLook(ws);
            followSystemScheme(ws.systemDark);
          }
        }).catch(function () {});
      } catch (_) {
        // ignore
      }
    }
  }

  // Expose API for keyboard/menu integration and automated E2E testing
  globalThis.WriteOnApp = {
    getState: function () {
      return state;
    },
    getDoc: activeDoc,
    runCommand: runCommand,
    showLabFinding: showLabFinding,
    askReadersReport: askReadersReport,
    askAiTakes: askAiTakes,
    askAiReader: askAiReader,
    askAiReaderAs: askAiReaderAs,
    renderReadersReport: renderReadersReport,
    setViewMode: setViewMode,
    getViewMode: currentViewMode,
    getWritingLog: function () { return state.writingLog; },
    getShownLog: function () { return shownLog(); },
    syncNow: syncNow,
    getStats: function () {
      return Core.computeDocumentStats(activeDoc());
    },
    getLastExport: function () {
      return state.lastExport;
    },
    isTouchDevice: isTouchDevice,
    shareCleanMarkdown: shareCleanMarkdown,
    shareDocxFile: shareDocxFile,
    openInlineAltPopover: openInlineAltPopover,
    openBlockAltPopover: openBlockAltPopover,
    cycleInlineAlt: cycleInlineAlt,
    cycleBlockAlt: cycleBlockAlt,
    settleActiveAlt: settleActiveAlt,
    appendAltOptions: appendAltOptions,
    triggerSuggestForCurrentAlt: triggerSuggestForCurrentAlt,
    clearBotAlternatives: clearBotAlternatives,
    linkInlineChords: linkInlineChords,
    switchAltGranularityTab: switchAltGranularityTab,
    startBlindSettle: startBlindSettle,
    chooseBlindCandidate: chooseBlindCandidate,
    toggleGhostBlock: toggleGhostBlock,
    sweepBlockToOverflow: sweepBlockToOverflow,
    insertOverflowCard: insertOverflowCard,
    toggleOverflowDrawer: toggleOverflowDrawer,
    toggleLabDrawer: toggleLabDrawer,
    runLabTrim: runLabTrim,
    acceptTrimProposal: acceptTrimProposal,
    toggleStyleGuide: toggleStyleGuide,
    applyStyleFindingAsAlt: applyStyleFindingAsAlt,
    applyStyleFindingAsGhost: applyStyleFindingAsGhost,
    runAiStyleReview: runAiStyleReview,
    openLabGuideOverlay: openLabGuideOverlay,
    toggleLabLens: toggleLabLens,
    startTrimWalkthrough: startTrimWalkthrough,
    walkthroughStep: walkthroughStep,
    keepCurrentWalkthroughCut: keepCurrentWalkthroughCut,
    ghostCurrentWalkthroughCut: ghostCurrentWalkthroughCut,
    makeAllWalkthroughCuts: makeAllWalkthroughCuts,
    stopTrimWalkthrough: stopTrimWalkthrough,
    setTargetWordBudget: setTargetWordBudget,
    runBudgetTrim: runBudgetTrim,
    toggleMinimalChrome: toggleMinimalChrome,
    toggleFramelessWindow: toggleFramelessWindow,
    toggleSpineView: toggleSpineView,
    toggleOutlineDrawer: toggleOutlineDrawer,
    refreshStatsAndLabIndicators: refreshStatsAndLabIndicators,
    toggleTodaysInk: toggleTodaysInk,
    moveBlock: moveBlock,
    startEarPass: startEarPass,
    readFromHere: readFromHere,
    toggleEarPlayPause: toggleEarPlayPause,
    dropEarStumble: dropEarStumble,
    stopEarPass: stopEarPass,
    openTimelapse: openTimelapse,
    previewTimelapseAt: previewTimelapseAt,
    restoreTimelapseState: restoreTimelapseState,
    closeTimelapse: closeTimelapse,
    recordHistorySnapshot: recordHistorySnapshot,
    startRevisionPass: startRevisionPass,
    setTimelapseCompare: setTimelapseCompare,
    applySnapshotLimit: applySnapshotLimit,
    checkStorageSpace: checkStorageSpace,
    toggleSourceMode: toggleSourceMode,
    createNewDraft: createNewDraft,
    switchDraft: switchDraft,
    deleteDraft: deleteDraft,
    removeDraft: removeDraft,
    restoreDraft: restoreDraft,
    markDraftFinished: markDraftFinished,
    moveDraftBack: moveDraftBack,
    exportName: safeFilename,
    exportCleanMarkdown: exportCleanMarkdown,
    exportDocxFile: exportDocxFile,
    exportLatexFile: exportLatexFile,
    saveWorkingMarkdown: saveWorkingMarkdown,
    performUndo: performUndo,
    performRedo: performRedo,
    openContextMenu: openContextMenu,
    setMultiBlockSelection: setMultiBlockSelection,
    clearMultiBlockSelection: clearMultiBlockSelection,
    getMultiSelectedText: getMultiSelectedText,
    deleteMultiSelectedBlocks: deleteMultiSelectedBlocks,
    insertImageDataUri: insertImageDataUri,
    openImagePopover: openImagePopover,
    openMathPopover: openMathPopover,
    insertOrWrapMathSelection: insertOrWrapMathSelection,
    openPublishModal: openPublishModal,
    formatDocumentTypography: formatDocumentTypography,
    publishCurrentDraftToGhost: publishCurrentDraftToGhost,
    publishCurrentDraftToLinkedin: publishCurrentDraftToLinkedin,
    copyAndOpenLinkedinComposer: copyAndOpenLinkedinComposer,
    syncFaviconForColorScheme: syncFaviconForColorScheme
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading' && !document.getElementById('editorContainer')) {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }
})();
