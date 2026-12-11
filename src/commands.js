/*
 * Write_On Commands
 * The command registry (docs/reviews/2026-12-11-ui-slices.md, slice 5): every toolbar, menu and
 * global-shortcut action once, with the controls that run it and its shortcut. The palette lists
 * and fuzzy-matches it; the global shortcuts look their key up in it.
 */
(function (root) {
  'use strict';

  var GROUPS = ['Actions', 'Drafts', 'Settings', 'Publish'];

  function command(id, group, label, controls, extra) {
    var c = { id: id, group: group, label: label, controls: controls };
    Object.keys(extra || {}).forEach(function (k) { c[k] = extra[k]; });
    return c;
  }

  var COMMANDS = [
    command('edit.find', 'Actions', 'Find…', ['menuFind'], { words: 'search', keys: 'Mod+F' }),
    command('edit.replace', 'Actions', 'Replace…', ['menuReplace'], { words: 'find search', keys: 'Mod+H' }),
    command('view.lab', 'Actions', 'The Lab: findings worth a look', ['labToggleBtn'], { keys: 'Mod+Shift+L' }),
    command('view.overflow', 'Actions', 'Overflow: passages set aside', ['overflowToggleBtn'], { keys: 'Mod+Shift+D' }),
    command('view.source', 'Actions', 'Source: the Markdown underneath', ['sourceToggleBtn'], { keys: 'Mod+U' }),
    command('tools.outline', 'Actions', 'Outline & reorder', ['spineViewBtn'], { hint: 'Spine', keys: 'Mod+Shift+X' }),
    command('tools.readAloud', 'Actions', 'Read aloud', ['earPassBtn'], { hint: 'Spoken Ear', keys: 'Mod+Shift+P' }),
    command('insert.image', 'Actions', 'Insert image…', ['insertImageBtn']),
    command('insert.equation', 'Actions', 'Insert equation', ['insertMathBtn'], { words: 'latex math' }),
    command('tools.typography', 'Actions', 'Format typography', ['menuFormatTypography'], { words: 'quotes dashes' }),
    command('view.focus', 'Actions', 'Focus mode', ['chromeToggleBtn'], { words: 'hide toolbar minimal', keys: 'Mod+Shift+M' }),
    command('file.open', 'Actions', 'Open .md…', ['menuOpenMd'], { words: 'file', keys: 'Mod+O' }),
    command('file.save', 'Actions', 'Save', ['menuSaveMd'], { words: 'file', keys: 'Mod+S' }),
    command('file.saveAs', 'Actions', 'Save as…', ['menuSaveMdAs'], { words: 'file', keys: 'Mod+Shift+S' }),
    command('export.md', 'Actions', 'Export Markdown (.md)', ['menuExportCleanMd'], { keys: 'Mod+Shift+E' }),
    command('export.copy', 'Actions', 'Copy as Markdown', ['menuCopyCleanMd'], { words: 'clipboard' }),
    command('export.docx', 'Actions', 'Export Word (.docx)', ['menuExportDocx']),
    command('export.latex', 'Actions', 'Export LaTeX (.tex)', ['menuExportLatex']),
    command('drafts.show', 'Drafts', 'Show drafts', ['draftsMenuBtn'], { words: 'sidebar search switch' }),
    command('drafts.new', 'Drafts', 'New draft', ['newDraftBtn']),
    command('drafts.backup', 'Drafts', 'Back up all drafts (.zip)', ['backupDraftsBtn']),
    command('settings.open', 'Settings', 'Open settings', ['settingsBtn'], { words: 'preferences' }),
    command('settings.spellcheck', 'Settings', 'Spellcheck on or off', ['settingSpellcheck'], { words: 'spelling' }),
    command('settings.typography', 'Settings', 'Smart typography on or off', ['settingSmartTypography'], { words: 'curly quotes' }),
    command('settings.sound', 'Settings', 'Typing sounds on or off', ['settingAudio'], { words: 'audio ticks' }),
    command('settings.contrast', 'Settings', 'High contrast on or off', ['settingHighContrast']),
    command('publish.ghost', 'Publish', 'Publish to gwilym.blog', ['publishModalBtn'], { hint: 'Ghost', keys: 'Mod+Shift+B' }),
    command('publish.linkedin', 'Publish', 'Post to LinkedIn', ['publishModalBtn', 'pubTabLinkedin'])
  ];

  /** True on macOS and iOS, where shortcuts use Cmd and are shown as symbols. */
  function isMac(platform) {
    return /Mac|iPhone|iPad|iPod/.test(String(platform || ''));
  }

  /** How a shortcut ('Mod+Shift+S') reads: Ctrl+Shift+S, or ⇧⌘S on a Mac. */
  function keyLabel(keys, mac) {
    if (!keys) return '';
    var parts = keys.split('+');
    var last = parts[parts.length - 1];
    if (!mac) return parts.map(function (p) { return p === 'Mod' ? 'Ctrl' : p; }).join('+');
    return (parts.indexOf('Shift') !== -1 ? '⇧' : '') + '⌘' + last;
  }

  /** A key press as the registry writes it ('Mod+Shift+S'), or '' when it is no Ctrl/Cmd chord. */
  function chord(ev) {
    if (!ev.key || ev.altKey || !(ev.ctrlKey || ev.metaKey)) return '';
    return 'Mod+' + (ev.shiftKey ? 'Shift+' : '') + ev.key.toUpperCase();
  }

  /** The command a key press runs, or null. */
  function forKey(list, ev) {
    var pressed = chord(ev);
    if (!pressed) return null;
    return list.filter(function (c) { return c.keys === pressed; })[0] || null;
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

  /** One command per draft, in the Drafts group; the current draft is marked. */
  function draftCommands(docs, activeId) {
    return (docs || []).map(function (doc) {
      return {
        id: 'draft:' + doc.id,
        group: 'Drafts',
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
    isMac: isMac,
    keyLabel: keyLabel,
    forKey: forKey,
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
