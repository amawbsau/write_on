/*
 * Write_On settings (stream #188, slice 2)
 * What a setting is and its default, how a stored copy of the settings is read, and what is never
 * stored: the credentials, one list (CLAUDE.md, Boundaries). The app reads and writes storage; the
 * rules live here. A feature's own list (the shelves, the watch list…) is tidied by its module.
 */
(function (root) {
  'use strict';

  var DEFAULT_GHOST_OPACITY = 58;

  /** Session-only: blanked before settings are stored, and when a stored copy is read. */
  var CREDENTIALS = ['apiKey', 'ghost.adminApiKey', 'linkedin.clientSecret', 'linkedin.accessToken'];

  /** The settings a new writer starts with, in the order they are stored. */
  var DEFAULTS = deepFreeze({
    // The check-in look in the device's light or dark (ADR 0095). A copy stored before that has `light`
    // whether or not it was chosen, and is drawn as chosen (src/settings-view.js).
    theme: 'system',
    // The typeface and take marker once chosen, now each look's own (docs/CUT.md): kept as stored, read by nothing.
    font: 'sans',
    highlight: 'squiggle',
    chrome: 'full',
    // The desktop app's, which was cut: no control sets it, and a stored value is carried untouched.
    frameless: false,
    fontSize: 19,
    audio: false,
    highContrast: false,
    ghostOpacity: DEFAULT_GHOST_OPACITY,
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
    // The tab the Publish dialog was last used on, before both were cut (docs/CUT.md): kept, read by nothing.
    publishTab: '',
    // Keep writing (issue #26): all off until the author turns them on.
    dailyGoal: 0,
    goalBar: false,
    goalConfetti: false,
    // The chain calendar's, cut (docs/CUT.md), as are milestones and the weekly recap below: kept as
    // stored and read by nothing. They stay in the account's goals (src/goals-sync.js).
    chainCalendar: false,
    chainRestDays: [0, 6],
    chainFreezes: 1,
    chainBy: 'day',
    chainWeekDays: 5,
    // Sprints and the keep-going nudge (slice K3): off until turned on; the nudge after a minute's pause.
    sprints: false,
    nudge: false,
    nudgeAfter: 60,
    milestones: false,
    weeklyRecap: false,
    // Where you left off (slice K5): on until turned off (FW-02, ADR 0067); `leftOffChosen` once the
    // switch has been used, so a stored `off` without it reads as the old default (src/starting.js).
    leftOff: true,
    leftOffChosen: false,
    // Set at the first launch of a version that starts in Write (F6, ADR 0067): a copy without it
    // that has drafts and no chosen view is a writer who is told once (src/starting.js).
    writeFirstTold: false,
    // The first launch's line, owed until it is answered (T6, ADR 0067 as amended): the openings it
    // may still be offered at and the sample to offer with it; nothing owed until a first launch
    // says so, so a copy stored before this owes nothing (src/starting.js). This device only.
    startOwed: { left: 0, sample: '' },
    // The starter (slice K6): off until turned on; even then it deals only when asked.
    starter: false,
    // The Lab's phrase lists (writing help 4b): the author's watch list, "never check", lists turned off.
    phraseWatchList: [],
    phraseNeverCheck: [],
    phraseListsOff: [],
    // The author's own terms and glosses, for the jargon check (issue #42, CM4), which is cut: carried, read by nothing (docs/CUT.md).
    jargonGlossary: [],
    // The proof shelf, customer words and swipe file (issue #42, CM10): their screens are cut, so
    // they are only carried and synced (src/synced-lists.js, docs/CUT.md).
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
    // The cut switch that sent the lists to an AI provider (docs/CUT.md): kept as stored, read by nothing.
    aiSendShelves: false,
    // Skim view (issue #42, CM5): not in the view switch until turned on (the owner's decision).
    skimView: false,
    // The cut choice of Review's notes and their pen (docs/CUT.md): kept as stored, read by nothing.
    reviewNotes: 'tidy',
    reviewPen: 'red',
    // Backups (EN-01, ADR 0049; src/backups.js): when the drafts were last backed up, the days since on
    // which they changed, the nudge's day, and whether the browser was asked to keep storage. This device only.
    backup: { at: 0, changedDays: [], nudgedOn: '', persistAsked: false },
    // Focus mode (EN-06, ADR 0049; src/typewriter.js): typewriter scrolling on. All but the paragraph
    // dims (FW-07 B, ADR 0068); `focusDimChosen` once the choice has been used, so a stored `off`
    // without it reads as the old default.
    typewriter: true,
    focusDim: 'paragraph',
    focusDimChosen: false,
    // The quiet page (FW-06, ADR 0068; src/quiet-page.js): the bar rests while typing until turned off. This device only.
    restBar: true,
    // The line's length once chosen, now fixed (docs/CUT.md): kept as stored, read by nothing.
    lineLength: 'medium'
  });

  /** The switches a stored copy may lack or hold as another kind, and the value they then take. */
  var SWITCHES = { smartTypography: true, spellcheck: true, highContrast: false };

  function deepFreeze(value) {
    if (value && typeof value === 'object') {
      Object.keys(value).forEach(function (key) { deepFreeze(value[key]); });
      Object.freeze(value);
    }
    return value;
  }

  function copy(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function isObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  /** Fresh defaults, the app's to change. */
  function defaults() {
    return copy(DEFAULTS);
  }

  /** A copy of the settings with every credential blank (a group that is missing stays missing). */
  function withoutCredentials(settings) {
    var safe = copy(settings);
    CREDENTIALS.forEach(function (path) {
      var keys = path.split('.');
      var last = keys.pop();
      var holder = keys.reduce(function (at, key) { return isObject(at) ? at[key] : undefined; }, safe);
      if (isObject(holder)) holder[last] = '';
    });
    return safe;
  }

  /** What is stored of the settings: everything but the credentials. */
  function forStorage(settings) {
    return withoutCredentials(settings || {});
  }

  /** The Ghost or LinkedIn group: the stored one over the current one, when it is a group at all. */
  function group(current, loaded) {
    return Object.assign({}, current, isObject(loaded) ? loaded : {});
  }

  /** Put back the default of a value the stored copy held as another kind. */
  function tidy(settings) {
    Object.keys(SWITCHES).forEach(function (name) {
      if (typeof settings[name] !== 'boolean') settings[name] = SWITCHES[name];
    });
    if (!Number.isFinite(Number(settings.ghostOpacity))) settings.ghostOpacity = DEFAULT_GHOST_OPACITY;
    if (!Array.isArray(settings.customDictionary)) settings.customDictionary = [];
    settings.skimView = settings.skimView === true;
    return settings;
  }

  /**
   * A stored copy of the settings, read over the current ones (the defaults when none are given):
   * what it holds wins, what it lacks is kept, credentials are blank, and a value of the wrong
   * kind takes its default. Anything that isn't settings reads as the current ones unchanged.
   */
  function stored(raw, current) {
    var base = copy(current || DEFAULTS);
    if (!isObject(raw)) return base;
    var loaded = withoutCredentials(raw);
    var next = Object.assign(copy(base), loaded);
    next.ghost = group(base.ghost, loaded.ghost);
    next.linkedin = group(base.linkedin, loaded.linkedin);
    if (!Array.isArray(loaded.linkedinContacts)) next.linkedinContacts = base.linkedinContacts;
    if (!Array.isArray(loaded.jargonGlossary)) next.jargonGlossary = base.jargonGlossary;
    return tidy(next);
  }

  var WriteOnSettings = {
    DEFAULTS: DEFAULTS,
    DEFAULT_GHOST_OPACITY: DEFAULT_GHOST_OPACITY,
    CREDENTIALS: CREDENTIALS,
    defaults: defaults,
    withoutCredentials: withoutCredentials,
    forStorage: forStorage,
    stored: stored
  };

  root.WriteOnSettings = WriteOnSettings;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnSettings;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
