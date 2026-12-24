'use strict';

// The menu bar and the native right-click menu, as Electron templates (stream #259, slice D6:
// EL-10, EL-11, EL-13; docs/adr/0060). The page describes its menu bar from the command registry
// (src/menu-bar.js) and sends the description; here it is checked as data from a page (labels,
// shortcuts, command ids and ticks: nothing else is kept) and drawn, with access keys. A command
// chosen is sent back to the page by its id. Open Recent, Quit, the clipboard's items and the
// developer's (Reload, Developer Tools, Inspect: only outside the packaged app) are main's own,
// named in the description and made here.

var MAX_MENUS = 8;
var MAX_ITEMS = 40;
var MAX_LABEL = 60;
var COMMAND_ID = /^[a-z]+\.[A-Za-z]+$/;
var KEY = /^(?:[A-Z0-9]|[/'.,=\-[\]]|Enter|F(?:[1-9]|1[0-2]))$/;
var MODIFIERS = { Mod: 'CmdOrCtrl', Alt: 'Alt', Shift: 'Shift' };
var ROLES = { cut: 'cut', copy: 'copy', paste: 'paste', pastePlain: 'pasteAndMatchStyle', selectAll: 'selectAll' };
var OWN = ['recent', 'quit', 'developer'].concat(Object.keys(ROLES));

// Until the page has sent its menu (a moment at the start), and if it never does.
var STARTING = [
  { label: 'File', items: [{ main: 'recent' }, { separator: true }, { main: 'quit' }] },
  { label: 'Edit', items: [{ main: 'cut', label: 'Cut' }, { main: 'copy', label: 'Copy' }, { main: 'paste', label: 'Paste' }, { main: 'selectAll', label: 'Select all' }] },
  { label: 'View', items: [{ main: 'developer' }] }
];

/**
 * A shortcut as the registry writes it ('Mod+Shift+S', 'Alt+]', 'F11') as Electron's accelerator,
 * or '' for anything else: a key needs a modifier unless it is a function key.
 */
function accelerator(keys) {
  var parts = String(keys || '').split('+');
  var key = parts.pop();
  var known = parts.every(function (m, at) { return MODIFIERS[m] && parts.indexOf(m) === at; });
  if (!known || !KEY.test(key) || (!parts.length && !/^F\d/.test(key))) return '';
  return parts.map(function (m) { return MODIFIERS[m]; }).concat(key).join('+');
}

/** A label from the page: one line of text, not too long; '' when it is not one. */
function cleanLabel(value) {
  if (typeof value !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, MAX_LABEL);
}

function withKeys(item, raw) {
  if (accelerator(raw.keys)) item.keys = raw.keys;
  return item;
}

function cleanOwn(raw) {
  var item = { main: raw.main };
  if (cleanLabel(raw.label)) item.label = cleanLabel(raw.label);
  return withKeys(item, raw);
}

function cleanCommand(raw) {
  var item = withKeys({ id: raw.id, label: cleanLabel(raw.label) }, raw);
  if (typeof raw.checked === 'boolean') {
    item.checked = raw.checked;
    if (raw.radio === true) item.radio = true;
  }
  return item;
}

function isCommand(raw) {
  return typeof raw.id === 'string' && COMMAND_ID.test(raw.id) && Boolean(cleanLabel(raw.label));
}

/** One item as the page may send it, or null: a separator, one of main's own, a command, or (at the top level of a menu) a submenu. */
function cleanItem(raw, nested) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.separator === true) return { separator: true };
  if (OWN.indexOf(raw.main) !== -1) return cleanOwn(raw);
  if (isCommand(raw)) return cleanCommand(raw);
  return nested ? null : cleanMenu(raw, true);
}

function cleanMenu(raw, nested) {
  if (!raw || typeof raw !== 'object' || !cleanLabel(raw.label) || !Array.isArray(raw.items)) return null;
  var items = raw.items.slice(0, MAX_ITEMS).map(function (item) { return cleanItem(item, nested); }).filter(Boolean);
  return items.length ? { label: cleanLabel(raw.label), items: items } : null;
}

/** The page's menu bar, kept only as far as it is the data expected; null when nothing of it is. */
function clean(pageMenu) {
  if (!Array.isArray(pageMenu)) return null;
  var menus = pageMenu.slice(0, MAX_MENUS).map(function (menu) { return cleanMenu(menu, false); }).filter(Boolean);
  return menus.length ? menus : null;
}

function isWordChar(ch) {
  return /[A-Za-z0-9]/.test(ch || '');
}

/** Where a label's access key goes: the first free letter that starts a word, else the first free letter; -1 when none is free. */
function accessKeyAt(label, used) {
  var starts = [];
  var rest = [];
  label.split('').forEach(function (ch, at) {
    if (!isWordChar(ch)) return;
    (isWordChar(label.charAt(at - 1)) ? rest : starts).push(at);
  });
  var free = starts.concat(rest).filter(function (at) { return !used[label.charAt(at).toLowerCase()]; });
  return free.length ? free[0] : -1;
}

function escaped(text) {
  return text.replace(/&/g, '&&');
}

/** Each labelled item of one menu given an access key (the & before a letter), no letter twice. */
function accessKeys(items) {
  var used = {};
  return items.map(function (item) {
    if (!item.label) return item;
    var at = accessKeyAt(item.label, used);
    if (at === -1) return Object.assign({}, item, { label: escaped(item.label) });
    used[item.label.charAt(at).toLowerCase()] = true;
    return Object.assign({}, item, { label: escaped(item.label.slice(0, at)) + '&' + escaped(item.label.slice(at)) });
  });
}

function commandEntry(item, own) {
  var entry = { label: item.label, click: function () { own.send(item.id); } };
  if (item.keys) {
    // The page answers its own shortcuts, so the menu shows them without taking the key a second
    // time; a function key alone is no chord the page's shortcuts hear, so the menu takes that.
    entry.accelerator = accelerator(item.keys);
    entry.registerAccelerator = item.keys.indexOf('+') === -1;
  }
  if ('checked' in item) {
    entry.type = item.radio ? 'radio' : 'checkbox';
    entry.checked = item.checked;
  }
  return entry;
}

function ownEntries(item, own) {
  if (item.main === 'recent') return [{ label: 'Open Recent', submenu: own.recent }];
  if (item.main === 'quit') return [{ role: 'quit', label: own.quitLabel || 'Quit' }];
  if (item.main === 'developer') {
    return own.developer ? [{ type: 'separator' }, { role: 'reload', label: 'Reload' }, { role: 'toggleDevTools', label: 'Developer Tools' }] : [];
  }
  return [Object.assign({ role: ROLES[item.main] }, item.label ? { label: item.label } : {})];
}

function entries(item, own) {
  if (item.separator) return [{ type: 'separator' }];
  if (item.main) return ownEntries(item, own);
  if (item.items) return [menuEntry(item, own)];
  return [commandEntry(item, own)];
}

function menuEntry(menu, own) {
  var submenu = menu.items.reduce(function (all, item) { return all.concat(entries(item, own)); }, []);
  return { label: menu.label, submenu: accessKeys(submenu) };
}

/**
 * The application menu's template from the page's cleaned menu (or the starting one). `own` is
 * main's part: `send(id)` tells the page a command was chosen, `recent` is Open Recent's submenu,
 * `developer` says whether Reload and Developer Tools are offered (EL-13), `quitLabel` is the
 * platform's word for leaving (Exit on Windows).
 */
function template(pageMenu, own) {
  return accessKeys((pageMenu || STARTING).map(function (menu) { return menuEntry(menu, own); }));
}

function spellingEntries(p, own) {
  var suggestions = Array.isArray(p.dictionarySuggestions) ? p.dictionarySuggestions.slice(0, 5) : [];
  if (!suggestions.length) return [];
  var rows = suggestions.map(function (suggestion) {
    return { label: suggestion, click: function () { own.replaceMisspelling(suggestion); } };
  });
  if (p.misspelledWord) {
    rows.push({ label: 'Add "' + p.misspelledWord + '" to Dictionary', click: function () { own.addWord(p.misspelledWord); } });
  }
  return rows.concat([{ type: 'separator' }]);
}

/**
 * The native right-click menu ("Open native system menu…"). Undo and Redo are the app's own
 * (EL-10): the page is told, as for the menu bar's. Reload and Inspect only with `own.developer`.
 */
function contextTemplate(params, own) {
  var p = params || {};
  var rows = spellingEntries(p, own).concat([
    { label: 'Undo', click: function () { own.send('edit.undo'); } },
    { label: 'Redo', click: function () { own.send('edit.redo'); } },
    { type: 'separator' },
    { role: 'cut' },
    { role: 'copy' },
    { role: 'paste' },
    { role: 'pasteAndMatchStyle' },
    { role: 'delete' },
    { role: 'selectAll' },
    { type: 'separator' },
    { role: 'togglefullscreen' }
  ]);
  if (!own.developer) return rows;
  return rows.concat([
    { type: 'separator' },
    { role: 'reload' },
    { label: 'Inspect Element', click: function () { own.inspect(Math.round(p.x || 0), Math.round(p.y || 0)); } }
  ]);
}

/** Reload, Developer Tools and Inspect are offered outside the packaged app, or when it is started with --dev (EL-13). */
function developerTools(isPackaged, argv) {
  return !isPackaged || (argv || []).indexOf('--dev') !== -1;
}

module.exports = {
  accelerator: accelerator,
  clean: clean,
  template: template,
  contextTemplate: contextTemplate,
  developerTools: developerTools
};
