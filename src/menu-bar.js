/*
 * Write_On Menu Bar
 * The desktop app's menu bar, described from the command registry (stream #259, slice D6: EL-11;
 * docs/adr/0060): which command sits in which menu, each under the one name and the one shortcut
 * the registry gives it, with a tick where it is a toggle that is on. The page sends the
 * description to the desktop app (src/desktop-ui.js), which draws it (electron/app-menu.js). It
 * is data only: labels, shortcuts as the registry writes them, command ids, ticks, and the names
 * of the items the desktop app itself owns (`main`: Open Recent, Quit, the clipboard's, and the
 * developer's items it adds only when it is not the packaged app).
 */
(function (root) {
  'use strict';

  var SEPARATOR = '-';

  /** A view mode: one of three, so its tick is a radio's. */
  function radio(id) {
    return { id: id, radio: true };
  }

  /** An item the desktop app owns; `named` is the browser key whose name it carries. */
  function own(main, named) {
    return { main: main, named: named };
  }

  // File, Edit, View, then the app's own, then Help: the platform's order.
  var MENUS = [
    { label: 'File', items: [
      'drafts.new', 'file.open', own('recent'), 'file.save', 'file.saveAs', SEPARATOR,
      { label: 'Export', items: ['export.md', 'export.copy', 'export.linkedin', 'export.docx', 'export.latex', 'export.tufteBook', 'export.tufteHandout', 'export.html', SEPARATOR, 'export.critic'] },
      SEPARATOR,
      'file.print', SEPARATOR,
      'settings.open', SEPARATOR,
      own('quit')
    ] },
    { label: 'Edit', items: [
      'edit.undo', 'edit.redo', SEPARATOR,
      own('cut', 'Cut'), own('copy', 'Copy'), own('paste', 'Paste'), own('pastePlain', 'Paste as plain text'), own('selectAll', 'Select all'), SEPARATOR,
      'edit.find', 'edit.replace', SEPARATOR,
      'format.bold', 'format.italic', 'format.quote', 'format.link', SEPARATOR,
      'alt.inline', 'alt.paragraph', 'edit.ghost', 'edit.sweep', SEPARATOR,
      'block.menu'
    ] },
    { label: 'View', items: [
      radio('view.modeWrite'), radio('view.modeEdits'), radio('view.modeReview'), SEPARATOR,
      'drafts.show', 'view.lab', 'view.overflow', 'view.sources', 'view.source', 'tools.outline', 'tools.outlinePanel', SEPARATOR,
      'view.focus', 'view.fullScreen', SEPARATOR,
      'view.zoomIn', 'view.zoomOut', 'view.zoomReset',
      own('developer')
    ] },
    { label: 'Tools', items: [
      'tools.palette', SEPARATOR,
      'tools.board', 'tools.readAloud', 'tools.readFromHere', 'tools.timelapse', SEPARATOR,
      { label: 'Insert', items: ['insert.image', 'insert.equation', 'insert.drawing', 'insert.table', 'insert.citation'] },
      'tools.references', 'tools.reviewMarks', 'tools.typography'
    ] },
    { label: 'Help', items: ['help.tour', 'help.tutorial', 'help.shortcuts', SEPARATOR, 'help.about'] }
  ];

  function byId(list, id) {
    return list.filter(function (c) { return c.id === id; })[0];
  }

  function ownItem(spec, browserKeys) {
    var named = browserKeys.filter(function (k) { return k.label === spec.named; })[0];
    return named ? { main: spec.main, label: named.label, keys: named.keys } : { main: spec.main };
  }

  function commandItem(spec, c, registry, ticks) {
    var item = { id: c.id, label: registry.menuLabel(c) };
    var keys = registry.shownKeys(c);
    if (keys) item.keys = keys;
    if (c.tick) item.checked = Boolean(ticks[c.tick]);
    if (spec.radio) item.radio = true;
    return item;
  }

  function describeItem(spec, registry, ticks) {
    if (spec === SEPARATOR) return { separator: true };
    if (spec.main) return ownItem(spec, registry.BROWSER_KEYS);
    if (spec.items) return describeMenu(spec, registry, ticks);
    var plain = typeof spec === 'string' ? { id: spec } : spec;
    return commandItem(plain, byId(registry.COMMANDS, plain.id), registry, ticks);
  }

  function describeMenu(menu, registry, ticks) {
    return { label: menu.label, items: menu.items.map(function (spec) { return describeItem(spec, registry, ticks); }) };
  }

  /**
   * The menu bar as data, from the registry (`WriteOnCommands`) and which ticks are on
   * (`{ lab: true, … }`, named by each command's `tick`).
   */
  function describe(registry, ticks) {
    return MENUS.map(function (menu) { return describeMenu(menu, registry, ticks || {}); });
  }

  /** Every command id the menu bar holds, in order. */
  function commandIds() {
    var ids = [];
    function walk(items) {
      items.forEach(function (spec) {
        if (spec.items) walk(spec.items);
        else if (typeof spec === 'string' && spec !== SEPARATOR) ids.push(spec);
        else if (spec.id) ids.push(spec.id);
      });
    }
    MENUS.forEach(function (menu) { walk(menu.items); });
    return ids;
  }

  var WriteOnMenuBar = { MENUS: MENUS, describe: describe, commandIds: commandIds };

  root.WriteOnMenuBar = WriteOnMenuBar;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnMenuBar;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
