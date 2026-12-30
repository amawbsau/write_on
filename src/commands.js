/*
 * Write_On Commands
 * The command registry (docs/reviews/2026-12-11-ui-slices.md, slices 5 and 5b): every toolbar,
 * menu, editing and global-shortcut action once, with the controls it clicks (or the action it
 * runs) and its shortcut. The palette lists and fuzzy-matches it; the global shortcuts look their
 * key up in it; Settings lists its shortcuts; the menus and tooltips take their key labels from it.
 *
 * An editing command names its action in `run` and, where it has one, its condition in `when`;
 * the app answers both. `palette: false` keeps a keyboard-only command out of the palette;
 * `needs` names the setting that must be on for the palette to list it; `moreKeys` gives a
 * command a second shortcut. `labels` names controls that show its shortcut without being
 * clicked by it (the right-click and paragraph menus' items).
 *
 * `menu` is a command's name in a menu, where the palette's label says more than a menu item
 * should: the page's menus and the desktop app's menu bar (src/menu-bar.js, ADR 0060) both show
 * it. `desktopKeys` are shortcuts only the desktop window answers (a browser keeps Ctrl+N, Ctrl+P
 * and the zoom keys for itself); `tick` names the state that ticks a command in the menu bar;
 * `menuKeys` is the shortcut a menu shows for the one command whose key is answered ahead of the
 * registry (the palette's own Ctrl+K, `isPaletteKey`).
 */
(function (root) {
  'use strict';

  var GROUPS = ['Actions', 'Library', 'Settings', 'Publish'];

  function command(id, group, label, controls, extra) {
    var c = { id: id, group: group, label: label, controls: controls };
    Object.keys(extra || {}).forEach(function (k) { c[k] = extra[k]; });
    return c;
  }

  var COMMANDS = [
    command('edit.find', 'Actions', 'Find…', ['menuFind'], { words: 'search', keys: 'Mod+F' }),
    command('edit.replace', 'Actions', 'Replace…', ['menuReplace'], { words: 'find search', keys: 'Mod+H' }),
    command('view.lab', 'Actions', 'The Lab: findings worth a look', ['labToggleBtn'], { keys: 'Mod+Shift+L', menu: 'Lab', tick: 'lab' }),
    command('view.overflow', 'Actions', 'Overflow: passages set aside', ['overflowToggleBtn'], { keys: 'Mod+Shift+D', menu: 'Overflow', tick: 'overflow' }),
    command('view.sources', 'Actions', 'Sources: passages from your reading', [], { run: 'sources', words: 'source cards excerpts quotations highlights readwise', menu: 'Sources', tick: 'sources' }),
    command('overflow.extras', 'Actions', 'Overflow: new card and scratch notes', [], { run: 'overflowExtras', words: 'stash card scratchpad outline notes margin' }),
    command('view.source', 'Actions', 'Source: the Markdown underneath', ['sourceToggleBtn'], { keys: 'Mod+U', menu: 'Source', tick: 'source' }),
    command('tools.outline', 'Actions', 'Outline & reorder', ['spineViewBtn'], { words: 'spine', keys: 'Mod+Shift+X', tick: 'outline' }),
    command('tools.readersReport', 'Actions', 'Reader’s report from your AI', [], { run: 'readersReport', words: 'ai comments' }),
    command('tools.outlinePanel', 'Actions', 'Paragraph notes: each paragraph’s job and notes', ['outlinePanelBtn'], { words: 'outline spine flags', menu: 'Paragraph notes', tick: 'notes' }),
    command('tools.board', 'Actions', 'Board: plan the piece on cards', ['boardBtn'], { words: 'plan cards canvas columns arrange reorder arrows notes sketch', menu: 'Board…' }),
    command('tools.readAloud', 'Actions', 'Read aloud', ['earPassBtn'], { words: 'spoken ear listen speak', keys: 'Mod+Shift+P', tick: 'readAloud' }),
    command('tools.readFromHere', 'Actions', 'Read from here', ['readFromHereBtn'], { words: 'read aloud listen speak caret spoken ear' }),
    command('tools.timelapse', 'Actions', 'Time-Lapse: replay the draft\'s history', ['menuTimelapse'], { words: 'history snapshots rewind restore versions', menu: 'Time-Lapse' }),
    command('tools.revisionPass', 'Actions', 'Start a revision pass: name a snapshot', [], { run: 'revisionPass', words: 'time-lapse history snapshot compare before after milestone' }),
    command('tools.ideas', 'Actions', 'Idea tools: prompt cards, scaffolds, headlines', [], { run: 'ideaTools', words: 'stuck prompt card headline takes framework pas aida bab shrink ladder marketing', needs: 'clearWriting' }),
    command('tools.starter', 'Actions', 'Give me a starter…', ['menuStarter'], { words: 'prompt idea topic blank stuck deal', needs: 'starter' }),
    command('insert.image', 'Actions', 'Insert image…', ['insertImageBtn'], { menu: 'Image…' }),
    command('insert.drawing', 'Actions', 'Insert drawing…', ['insertDrawingBtn'], { words: 'figure diagram sketch draw canvas', menu: 'Drawing…' }),
    command('insert.table', 'Actions', 'Insert table', ['insertTableBtn'], { words: 'grid rows columns cells pipe', menu: 'Table' }),
    command('insert.citation', 'Actions', 'Insert citation…', ['insertCitationBtn'], { words: 'cite reference source author year bibliography', menu: 'Citation…' }),
    command('tools.references', 'Actions', 'References…', ['menuReferences'], { words: 'bibliography bibtex bib sources citations cite' }),
    command('insert.equation', 'Actions', 'Insert equation', ['insertMathBtn'], { words: 'latex math', menu: 'Equation' }),
    command('tools.reviewMarks', 'Actions', 'Reviewer’s marks: take or refuse what is left', [], { run: 'reviewMarks', words: 'criticmarkup changes accept reject take refuse all file', menu: 'Reviewer’s marks' }),
    command('tools.typography', 'Actions', 'Format typography', ['menuFormatTypography'], { words: 'quotes dashes' }),
    command('view.focus', 'Actions', 'Focus mode', ['chromeToggleBtn'], { words: 'hide toolbar minimal', keys: 'Mod+Shift+M', tick: 'focus' }),
    command('view.fullScreen', 'Actions', 'Full screen', ['menuFullScreen'], { words: 'f11 window hide', desktopKeys: ['F11'] }),
    command('view.mode', 'Actions', 'View: next mode', [], { run: 'viewModeNext', words: 'write edits review marks plain cycle', keys: 'Mod+.' }),
    command('view.modeWrite', 'Actions', 'View: Write (text only)', [], { run: 'viewModeWrite', words: 'plain clean reading hide marks', menu: 'Write', tick: 'modeWrite' }),
    command('view.modeEdits', 'Actions', 'View: Edits (your changes)', [], { run: 'viewModeEdits', words: 'alternatives ghosts takes', menu: 'Edits', tick: 'modeEdits' }),
    command('view.modeReview', 'Actions', 'View: Review (everything)', [], { run: 'viewModeReview', words: 'findings checks spelling lab', menu: 'Review', tick: 'modeReview' }),
    command('view.zoomIn', 'Actions', 'Zoom in', [], { run: 'zoomIn', words: 'bigger larger text size magnify', desktopKeys: ['Mod+=', 'Mod+Shift+='], needs: 'desktop' }),
    command('view.zoomOut', 'Actions', 'Zoom out', [], { run: 'zoomOut', words: 'smaller text size', desktopKeys: ['Mod+-'], needs: 'desktop' }),
    command('view.zoomReset', 'Actions', 'Actual size', [], { run: 'zoomReset', words: 'zoom reset 100 normal text size', desktopKeys: ['Mod+0'], needs: 'desktop' }),
    command('tools.palette', 'Actions', 'Command palette', ['minPaletteBtn'], { menuKeys: 'Mod+K', palette: false, menu: 'Command palette…' }),
    command('view.labGuide', 'Actions', 'Lab guide: lenses and word budget', [], { run: 'labGuide', words: 'target cap trim' }),
    command('file.open', 'Actions', 'Open .md…', ['menuOpenMd'], { words: 'file', keys: 'Mod+O' }),
    command('file.save', 'Actions', 'Save', ['menuSaveMd'], { words: 'file', keys: 'Mod+S' }),
    command('file.saveAs', 'Actions', 'Save as…', ['menuSaveMdAs'], { words: 'file', keys: 'Mod+Shift+S' }),
    command('file.print', 'Actions', 'Print…', [], { run: 'print', words: 'paper printer pdf', desktopKeys: ['Mod+P'] }),
    command('export.md', 'Actions', 'Export Markdown (.md)', ['menuExportCleanMd'], { keys: 'Mod+Shift+E', menu: 'Markdown (.md)' }),
    command('export.copy', 'Actions', 'Copy as Markdown', ['menuCopyCleanMd'], { words: 'clipboard' }),
    command('export.linkedin', 'Actions', 'Copy for LinkedIn', ['menuCopyLinkedin'], { words: 'clipboard post share social paste update feed' }), // longer than Copy link's, which "copy link" should find first
    command('export.docx', 'Actions', 'Export Word (.docx)', ['menuExportDocx'], { menu: 'Word (.docx)' }),
    command('export.latex', 'Actions', 'Export LaTeX (.tex)', ['menuExportLatex'], { menu: 'LaTeX (.tex)' }),
    command('export.tufteBook', 'Actions', 'Export LaTeX, Tufte book (.tex)', ['menuExportTufteBook'], { words: 'side notes margin', menu: 'LaTeX, Tufte book (.tex)' }),
    command('export.tufteHandout', 'Actions', 'Export LaTeX, Tufte handout (.tex)', ['menuExportTufteHandout'], { words: 'side notes margin', menu: 'LaTeX, Tufte handout (.tex)' }),
    command('export.html', 'Actions', 'Export HTML (.html)', ['menuExportHtml'], { words: 'web page margin notes', menu: 'HTML with margin notes (.html)' }),
    command('export.critic', 'Actions', 'Export CriticMarkup (.md)', ['menuExportCritic'], { words: 'review alternatives ghosts notes changes', menu: 'CriticMarkup for review (.md)' }),
    command('notes.side', 'Actions', 'Add a side note', [], { run: 'sideNote', words: 'footnote tufte numbered' }),
    command('notes.margin', 'Actions', 'Add a margin note', [], { run: 'marginNote', words: 'tufte unnumbered' }),
    command('notes.fullwidth', 'Actions', 'Full width on or off (Tufte layout)', [], { run: 'fullWidth', words: 'wide block' }),
    command('drafts.show', 'Library', 'Show the Library', ['draftsMenuBtn'], { words: 'drafts sidebar search switch list', menu: 'Library' }),
    command('drafts.new', 'Library', 'New draft', ['newDraftBtn'], { desktopKeys: ['Mod+N'] }),
    command('drafts.backup', 'Library', 'Back up all drafts (.zip)', ['backupDraftsBtn']),
    command('drafts.tags', 'Library', 'Tags for this draft', [], { run: 'draftTags', words: 'label' }),
    command('settings.open', 'Settings', 'Open settings', ['settingsBtn'], { words: 'preferences', menu: 'Settings…', desktopKeys: ['Mod+,'] }),
    command('draft.copyLink', 'Actions', 'Copy link to this draft', [], { run: 'copyDraftLink', words: 'address url share open check-in', needs: 'linkable' }),
    command('account.open', 'Settings', 'Account: sign in, sign out, invitations', [], { run: 'account', words: 'login passkey user profile', needs: 'hosted' }),
    command('settings.spellcheck', 'Settings', 'Spellcheck on or off', ['settingSpellcheck'], { words: 'spelling' }),
    command('settings.typography', 'Settings', 'Smart typography on or off', ['settingSmartTypography'], { words: 'curly quotes' }),
    command('settings.sound', 'Settings', 'Typing sounds on or off', ['settingAudio'], { words: 'audio ticks' }),
    command('settings.contrast', 'Settings', 'High contrast on or off', ['settingHighContrast']),
    command('help.tour', 'Settings', 'Help: tour of the controls', [], { run: 'tour', words: 'tutorial guide tips learn walkthrough', menu: 'Tour of the controls' }),
    command('help.tutorial', 'Settings', 'Help: open the tutorial draft', [], { run: 'tutorial', words: 'guide tips learn lessons practise practice', menu: 'Tutorial draft' }),
    command('help.shortcuts', 'Settings', 'Help: keyboard shortcuts', ['settingsBtn', 'settingsTab-shortcuts'], { words: 'keys hotkeys list', menu: 'Shortcuts' }),
    command('help.about', 'Settings', 'About drafti.ng', [], { run: 'about', words: 'version licence license fonts release' }),
    // Only where a draft can be published as a drafti.ng page: the hosted app, signed in.
    command('publish.page', 'Publish', 'Publish…', ['publishModalBtn'], { words: 'drafti.ng page share web', keys: 'Mod+Shift+B', when: 'canPublish', needs: 'publishable' }),
    command('edit.undo', 'Actions', 'Undo', [], { run: 'undo', when: 'canUndo', keys: 'Mod+Z' }),
    command('edit.redo', 'Actions', 'Redo', [], { run: 'redo', when: 'canRedo', keys: 'Mod+Y', moreKeys: ['Mod+Shift+Z'] }),
    command('alt.inline', 'Actions', 'Add a take', [], { run: 'inlineAlt', words: 'alternative option phrasing', keys: 'Mod+/', labels: ['ctxAddAltBtn'] }),
    command('alt.paragraph', 'Actions', 'Add a paragraph take', [], { run: 'paragraphAlt', keys: 'Mod+Shift+/', palette: false, labels: ['blkAddAltBtn'] }),
    command('edit.ghost', 'Actions', 'Ghost the selection or paragraph', [], { run: 'ghost', words: 'hide', keys: 'Mod+Shift+G', labels: ['ctxGhostBtn'] }),
    command('edit.sweep', 'Actions', 'Sweep to Overflow', [], { run: 'sweep', words: 'set aside', keys: 'Mod+Shift+O', labels: ['ctxOverflowBtn'] }),
    command('format.bold', 'Actions', 'Bold', [], { run: 'bold', when: 'canFormat', keys: 'Mod+B', palette: false, labels: ['selBoldBtn'] }),
    command('format.italic', 'Actions', 'Italic', [], { run: 'italic', when: 'canFormat', keys: 'Mod+I', palette: false, labels: ['selItalicBtn'] }),
    command('format.quote', 'Actions', 'Quote', [], { run: 'quote', when: 'canQuote', keys: "Mod+'", palette: false, labels: ['selQuoteBtn'] }),
    command('format.link', 'Actions', 'Link', [], { run: 'link', when: 'canQuote', keys: 'Mod+Shift+K', palette: false, labels: ['selLinkBtn'] }),
    command('block.menu', 'Actions', 'Paragraph actions…', [], { run: 'blockMenu', words: 'handle block menu ghost sweep delete type heading list', keys: 'Alt+Enter' }),
    command('alt.settle', 'Actions', 'Keep the take showing', [], { run: 'settle', when: 'altOpen', keys: 'Mod+Enter', palette: false, labels: ['ctxSettleAltBtn'] }),
    command('alt.previous', 'Actions', 'Flip to the previous take', [], { run: 'flipPrevious', keys: 'Alt+[', palette: false }),
    command('alt.next', 'Actions', 'Flip to the next take', [], { run: 'flipNext', keys: 'Alt+]', palette: false, labels: ['ctxFlipAltBtn', 'blkFlipAltBtn'] })
  ];

  /**
   * Keys the browser or the window answers itself (Cut, Paste, Print…): the right-click menu
   * shows them, but they run no command and are not in Settings' list.
   */
  var BROWSER_KEYS = [
    { label: 'Cut', keys: 'Mod+X', labels: ['ctxCutBtn'] },
    { label: 'Copy', keys: 'Mod+C', labels: ['ctxCopyBtn'] },
    { label: 'Paste', keys: 'Mod+V', labels: ['ctxPasteBtn'] },
    { label: 'Paste as plain text', keys: 'Mod+Shift+V' },
    { label: 'Select all', keys: 'Mod+A' },
    { label: 'Print', keys: 'Mod+P' },
    { label: 'Full screen', keys: 'F11' },
    { label: 'Reload', keys: 'Mod+R' }
  ];

  var MAC_SYMBOLS = { Alt: '⌥', Shift: '⇧', Mod: '⌘' };
  var MAC_KEYS = { Enter: '↩\uFE0E' }; // text style, never an emoji keycap (slice U11a)

  /** True on macOS and iOS, where shortcuts use Cmd and are shown as symbols. */
  function isMac(platform) {
    return /Mac|iPhone|iPad|iPod/.test(String(platform || ''));
  }

  /** How a shortcut ('Mod+Shift+S') reads: Ctrl+Shift+S, or ⇧⌘S on a Mac. */
  function keyLabel(keys, mac) {
    if (!keys) return '';
    var parts = keys.split('+');
    var last = parts.pop();
    if (!mac) return parts.map(function (p) { return p === 'Mod' ? 'Ctrl' : p; }).concat(last).join('+');
    var mods = ['Alt', 'Shift', 'Mod'].filter(function (p) { return parts.indexOf(p) !== -1; });
    return mods.map(function (p) { return MAC_SYMBOLS[p]; }).join('') + (MAC_KEYS[last] || last);
  }

  /** Every shortcut a command has, its main one first. */
  function allKeys(c) {
    return (c.keys ? [c.keys] : []).concat(c.moreKeys || []);
  }

  /** A command's name in a menu: the page's menus and the desktop app's menu bar show the same one. */
  function menuLabel(c) {
    return c.menu || c.label;
  }

  /** The shortcut a menu shows beside a command: its own, else the one named for menus, else the desktop window's first. */
  function shownKeys(c) {
    return c.keys || c.menuKeys || (c.desktopKeys || [])[0] || '';
  }

  /**
   * The key as the registry writes it: brackets by their place on the keyboard (Option+[ types
   * a quote on a Mac), Shift+/ as /, other characters in capitals, named keys as they are.
   */
  function keyName(ev) {
    var bracket = { BracketLeft: '[', BracketRight: ']' }[ev.code];
    if (bracket) return bracket;
    if (ev.key === '?') return '/';
    if (ev.key === '+') return '='; // the same key, with or without Shift, and the number pad's
    return ev.key.length === 1 ? ev.key.toUpperCase() : ev.key;
  }

  /** A function key pressed alone ('F11'), or ''. */
  function functionKey(ev) {
    return /^F\d+$/.test(ev.key) && !ev.shiftKey ? ev.key : '';
  }

  /** A key press as the registry writes it ('Mod+Shift+S', 'Alt+]', 'F11'), or '' when it is no chord. */
  function chord(ev) {
    if (!ev.key) return '';
    var mod = ev.ctrlKey || ev.metaKey;
    if (!mod && !ev.altKey) return functionKey(ev);
    if (mod && !ev.altKey) return 'Mod+' + (ev.shiftKey ? 'Shift+' : '') + keyName(ev);
    return mod ? '' : 'Alt+' + keyName(ev);
  }

  /**
   * The command a key press runs, or null. A command with a `when` runs only when `when(name)`
   * says so; with no `when` to ask, it does not run.
   */
  function forKey(list, ev, when) {
    var pressed = chord(ev);
    if (!pressed) return null;
    var holds = when || function () { return false; };
    return list.filter(function (c) {
      return allKeys(c).indexOf(pressed) !== -1 && (!c.when || holds(c.when));
    })[0] || null;
  }

  /** The command a key press runs in the desktop window alone (`desktopKeys`), or null. */
  function forDesktopKey(list, ev) {
    var pressed = chord(ev);
    if (!pressed) return null;
    return list.filter(function (c) { return (c.desktopKeys || []).indexOf(pressed) !== -1; })[0] || null;
  }

  /** Whether the palette lists a command: all but the keyboard-only ones. */
  // The commands that change the draft's text: a finished draft, which is read-only, refuses them (OQ-09, ADR 0065).
  var CHANGING = /^(insert|notes|alt|format|block)\./;
  var CHANGING_TOO = ['edit.replace', 'edit.undo', 'edit.redo', 'edit.ghost', 'edit.sweep', 'tools.typography'];

  function changesText(c) {
    return CHANGING.test(c.id) || CHANGING_TOO.indexOf(c.id) !== -1;
  }

  // Those that act on the page's own paragraphs: takes, notes, what Insert puts in, the paragraph's menu.
  var ON_PAGE = /^(alt|insert|notes|block)\./;
  var ON_PAGE_TOO = ['edit.ghost', 'edit.sweep', 'tools.typography'];

  /** Whether a command acts on the page's paragraphs: it does nothing while Source is shown. */
  function actsOnPage(c) {
    return ON_PAGE.test(c.id) || ON_PAGE_TOO.indexOf(c.id) !== -1;
  }

  /** The ids of the controls that run or stand for these commands. */
  function controlsOf(list) {
    return list.reduce(function (ids, c) { return ids.concat(c.controls, c.labels || []); }, []);
  }

  /** The ids of the controls that run or stand for a command that changes the text. */
  function changingControls(list) { return controlsOf((list || COMMANDS).filter(changesText)); }

  /** The same for a command that acts on the page's paragraphs. */
  function pageControls() { return controlsOf(COMMANDS.filter(actsOnPage)); }

  function inPalette(c) {
    return c.palette !== false;
  }

  /** The commands but those whose setting (`needs`) is named in `settings` and off. */
  function offered(list, settings) {
    return list.filter(function (c) {
      return !(c.needs && Object.prototype.hasOwnProperty.call(settings, c.needs) && !settings[c.needs]);
    });
  }

  /** The palette's commands under `settings`: all but the keyboard-only ones and those whose setting (`needs`) is off. */
  function paletteCommands(list, settings) {
    return list.filter(function (c) {
      return inPalette(c) && (!c.needs || Boolean(settings && settings[c.needs]));
    });
  }

  /**
   * The Shortcuts list: every command with a shortcut, in registry order, with all its keys; in the
   * desktop app (`desktop`) also the ones only its window answers. Ctrl+Shift+= is Ctrl+= with the
   * hand still on Shift: answered, not listed.
   */
  function shortcuts(list, desktop) {
    return list.map(function (c) {
      var own = desktop ? (c.desktopKeys || []).filter(function (k) { return k !== 'Mod+Shift+='; }) : [];
      return { id: c.id, label: c.label, keys: allKeys(c).concat(own) };
    }).filter(function (s) { return s.keys.length; });
  }

  /**
   * Which control shows which shortcut: the controls a command clicks and those it only labels,
   * then the browser's own keys. One entry per control, `{ control, keys }`.
   */
  function keyLabels(list) {
    var out = [];
    list.concat(BROWSER_KEYS).forEach(function (c) {
      if (!c.keys) return;
      (c.controls || []).concat(c.labels || []).forEach(function (id) {
        out.push({ control: id, keys: c.keys });
      });
    });
    return out;
  }

  function isPaletteKey(ev) {
    return chord(ev) === 'Mod+K';
  }

  function isWordStart(text, i) {
    return i === 0 || /[^a-z0-9]/.test(text.charAt(i - 1));
  }

  /**
   * How well a query matches a text: its letters must appear in order; each scores 1, plus 2
   * when it follows the last one and 3 at the start of a word; shorter texts win ties. Null when
   * the letters are not all there.
   */
  function score(query, text) {
    var q = String(query || '').toLowerCase().replace(/\s+/g, '');
    if (!q) return 0;
    var t = String(text || '').toLowerCase();
    var total = 0;
    var prev = -2;
    for (var n = 0; n < q.length; n += 1) {
      var i = t.indexOf(q.charAt(n), prev + 1);
      if (i === -1) return null;
      total += 1 + (i === prev + 1 ? 2 : 0) + (isWordStart(t, i) ? 3 : 0);
      prev = i;
    }
    return total - t.length / 1000;
  }

  function searchText(c) {
    return [c.label, c.hint, c.words].filter(Boolean).join(' ');
  }

  /** The commands that match, grouped in GROUPS order (empty groups left out), best first. */
  function search(list, query) {
    var scored = list
      .map(function (c, at) { return { c: c, at: at, s: score(query, searchText(c)) }; })
      .filter(function (r) { return r.s !== null; })
      .sort(function (a, b) { return b.s - a.s || a.at - b.at; });
    return GROUPS.map(function (group) {
      var items = scored.filter(function (r) { return r.c.group === group; }).map(function (r) { return r.c; });
      return { group: group, items: items };
    }).filter(function (g) { return g.items.length > 0; });
  }

  /** One command per draft, in the Library group; the current draft is marked. */
  function draftCommands(docs, activeId) {
    return (docs || []).map(function (doc) {
      return {
        id: 'draft:' + doc.id,
        group: 'Library',
        label: doc.title || 'Untitled',
        hint: doc.id === activeId ? 'current' : '',
        draftId: doc.id
      };
    });
  }

  /** The grouped results as one list, in the order the arrow keys walk them. */
  function flatten(groups) {
    return groups.reduce(function (all, g) { return all.concat(g.items); }, []);
  }

  /** The next place after an arrow key, wrapping at both ends; -1 when there is nothing. */
  function step(index, delta, count) {
    if (!count) return -1;
    return (index + delta + count) % count;
  }

  var WriteOnCommands = {
    GROUPS: GROUPS,
    COMMANDS: COMMANDS,
    changesText: changesText,
    actsOnPage: actsOnPage,
    changingControls: changingControls,
    pageControls: pageControls,
    BROWSER_KEYS: BROWSER_KEYS,
    keyLabels: keyLabels,
    isMac: isMac,
    keyLabel: keyLabel,
    allKeys: allKeys,
    menuLabel: menuLabel,
    shownKeys: shownKeys,
    forKey: forKey,
    forDesktopKey: forDesktopKey,
    inPalette: inPalette,
    offered: offered,
    paletteCommands: paletteCommands,
    shortcuts: shortcuts,
    isPaletteKey: isPaletteKey,
    score: score,
    search: search,
    draftCommands: draftCommands,
    flatten: flatten,
    step: step
  };

  root.WriteOnCommands = WriteOnCommands;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCommands;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
