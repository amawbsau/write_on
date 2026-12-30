/*
 * Write_On's Drafts list (WH17 to WH19, DR2, DR2b, DR9; ADR 0037): the sidebar's lists (Drafts,
 * Finished, Recently deleted), folders, tag chips and tag editors, a row's actions and its `…` menu,
 * and the page's tags line. A UI part: app.js builds the app context and calls install(app) once;
 * what this part draws and binds lives here, and every rule it follows lives in its gated logic
 * modules (drafts.js, draft-lists.js, folders.js, tags.js).
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Drafts = root.WriteOnDrafts;
  var DraftLists = root.WriteOnDraftLists;
  var Folders = root.WriteOnFolders;
  var Tags = root.WriteOnTags;
  var Windows = root.WriteOnWindows;

  /**
   * The part, wired to the app context. Returns what app.js still calls: the list drawn, the page's
   * tags line, the new-folder form, the list shown, and the small span maker other places use.
   */
  function install(app) {
    var state = app.state;
    var el = app.el;

    var LIST_NAMES = { drafts: 'Drafts', finished: 'Finished', deleted: 'Recently deleted' };
    var LIST_EMPTY = { drafts: 'No drafts match.', finished: 'Nothing finished yet.', deleted: 'Nothing deleted in the last 30 days.' };

    /** The sidebar's list entries (WH17): Drafts, Finished and Recently deleted, with counts, the one shown marked. */
    function renderListButtons(counts) {
      var buttons = el('draftsLists').querySelectorAll('[data-list]');
      for (var i = 0; i < buttons.length; i += 1) {
        var listName = buttons[i].getAttribute('data-list');
        var n = listName === 'drafts' ? 0 : counts[listName];
        buttons[i].textContent = LIST_NAMES[listName] + (n ? ' (' + n + ')' : '');
        if (listName === state.draftsList) buttons[i].setAttribute('aria-current', 'true');
        else buttons[i].removeAttribute('aria-current');
      }
    }

    /** The drafts sidebar (slice 4): one row per draft on the list shown (WH17) that the search keeps, the current one marked. */
    function renderDraftsList() {
      var list = el('draftsList');
      if (!list) return;
      app.renderLawWeekLine();
      var counts = DraftLists.counts(state.docs);
      // The count is a part of its own: a phone's bar draws the word alone (phone.css), its name still says both.
      el('draftsCountLabel').innerHTML = 'Library<span class="wo-drafts-count"> (' + Number(counts.drafts) + ')</span>';
      renderListButtons(counts);
      if (!state.draftsOpen) return;
      list.innerHTML = '';
      var now = Date.now();
      var listName = state.draftsList;
      var query = el('draftsSearchInput').value;
      renderTagChips();
      var rows = Tags.filter(Drafts.filter(DraftLists.on(state.docs, listName).map(function (d) {
        var row = Drafts.summarize(d, Core.computeDocumentStats(d), Core.serializeCleanMarkdown(d), now);
        row.title = DraftLists.title(d.title);
        row.doc = d;
        return row;
      }), query), state.draftTagFilter);
      var searching = Boolean(query.trim() || state.draftTagFilter.length);
      if (listName === 'deleted') rows.forEach(function (r) { list.appendChild(deletedRow(r, now)); });
      else renderFolderGroups(list, rows, listName, searching);
      if (!rows.length && !list.querySelector('.wo-folder')) {
        var none = document.createElement('p');
        none.className = 'wo-drawer-sub';
        none.textContent = searching ? 'No drafts match.' : LIST_EMPTY[listName];
        list.appendChild(none);
      }
    }

    /** Drafts and Finished (WH18): unfiled drafts at the top, then each folder as a group that opens and closes. */
    function renderFolderGroups(list, rows, listName, searching) {
      var folders = Folders.list(state.settings.draftFolders, state.docs);
      var layout = Folders.group(rows, folders, {
        closed: state.settings.draftFoldersClosed,
        showEmpty: listName === 'drafts',
        searching: searching
      });
      layout.loose.forEach(function (r) { appendDraftRow(list, r, listName, folders); });
      layout.groups.forEach(function (g) {
        var box = document.createElement('section');
        box.className = 'wo-folder';
        box.setAttribute('aria-label', 'Folder ' + g.name);
        box.appendChild(folderHead(g));
        if (g.open) g.rows.forEach(function (r) { appendDraftRow(box, r, listName, folders); });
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
      app.saveSettings();
      renderDraftsList();
    }

    function moveDraftToFolder(docId, folder) {
      var doc = app.draftById(docId);
      if (!doc) return;
      Folders.moveTo(doc, folder);
      app.saveToStorage();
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
      app.saveSettings();
      showNewFolderForm(false);
      state.draftsList = 'drafts';
      renderDraftsList();
      return out.name;
    }

    /** The folder's × (WH18): its drafts move to the top level, none is deleted; Undo puts the folder and its drafts back. */
    function deleteFolder(name) {
      var before = state.settings.draftFolders.slice();
      var out = Folders.remove(before, state.docs, name);
      state.settings.draftFolders = out.folders;
      app.saveSettings();
      app.saveToStorage();
      renderDraftsList();
      app.showToast('Folder deleted', {
        label: 'Undo',
        run: function () {
          state.settings.draftFolders = Windows.joinList(state.settings.draftFolders, out.folders, before);
          out.moved.forEach(function (id) {
            var doc = app.draftById(id);
            if (doc) Folders.moveTo(doc, name);
          });
          app.saveSettings();
          app.saveToStorage();
          renderDraftsList();
        }
      });
    }

    /** A draft's row, and its tag field below it while open (WH19). */
    function appendDraftRow(parent, r, listName, folders) {
      parent.appendChild(draftRow(r, listName, folders));
      if (state.tagsRowId === r.id) parent.appendChild(tagEditor(r.doc, true));
    }

    /** The drafts whose tags the chips count and suggest: every one not in Recently deleted. */
    function taggableDocs() {
      return state.docs.filter(function (d) { return DraftLists.listOf(d) !== 'deleted'; });
    }

    /** The Drafts list's tag chips (WH19): each filters the list with the search box; Delete tag is in its
     *  context menu (DR2b). Only the tags of the drafts on the list shown (DR2), so a chosen tag the list
     *  doesn't use is dropped. */
    function renderTagChips() {
      var box = el('draftTagChips');
      var live = DraftLists.on(state.docs, state.draftsList);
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
      var title = DraftLists.title(doc.title);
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
      app.saveToStorage();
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
      var doc = app.activeDoc();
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
      var doc = app.activeDoc();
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
      app.showToast('Tag deleted', {
        label: 'Undo',
        run: function () {
          had.forEach(function (h) {
            var doc = app.draftById(h.id);
            if (doc) Tags.addTo(doc, h.tag);
          });
          tagsChanged();
        }
      });
    }

    function showList(listName) {
      state.draftsList = LIST_NAMES[listName] ? listName : 'drafts';
      renderDraftsList();
    }

    function rowAction(text, label, run, className) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = className || 'wo-btn wo-btn-plain wo-btn-xs wo-draft-act';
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
      var anchor = popupMenu.anchor;
      closePopupMenu(false);
      run();
      var active = document.activeElement;
      if (active && active !== document.body && document.contains(active)) return;
      var again = label === null ? (document.contains(anchor) && anchor) : sidebarButton(label);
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

    /** The `…` menu's items (DR2b): Folder ▸ (when folders exist), Tags…, Copy link, Mark as finished or Move back, Delete. */
    function rowMenuItems(r, listName, folders) {
      var items = [];
      if (folders.length) items.push({ label: 'Folder ▸', items: function () { return folderMenuItems(r, folders); } });
      items.push({ label: 'Tags…', run: function () { toggleRowTags(r.id); } });
      if (app.draftLinkOffered()) items.push({ label: 'Copy link', run: function () { app.copyDraftLink(r.id); } }); // only where a link would open something (ADR 0072)
      items.push(listName === 'finished'
        ? { label: 'Move back', run: function () { app.moveDraftBack(r.id); } }
        : { label: 'Mark as finished', run: function () { app.markDraftFinished(r.id); } });
      if (DraftLists.canDelete(state.docs, r.id)) items.push({ label: 'Delete', danger: true, run: function () { app.removeDraft(r.id); } });
      return items;
    }

    function folderMenuItems(r, folders) {
      var now = Folders.folderOf(r.doc);
      return [''].concat(folders).map(function (name) {
        return { label: name || 'No folder', checked: name === now, run: function () { moveDraftToFolder(r.id, name); } };
      });
    }

    /** A row's `…` (DR2b): by touch it stands for the row's actions, which hide (src/styles/, ADR 0033).
     *  `items` gives the menu's entries as it opens. */
    function rowMoreButton(r, items) {
      var label = 'Actions for ' + r.title;
      var btn = rowAction('…', label, function () {
        if (popupMenu && popupMenu.anchor === btn) closePopupMenu(true);
        else openPopupMenu(btn, label, items());
      }, 'wo-icon-btn wo-icon-btn-sm wo-draft-more');
      btn.setAttribute('aria-haspopup', 'menu');
      btn.setAttribute('aria-expanded', 'false');
      return btn;
    }

    /** A row in Recently deleted: when it goes for good, Restore and Delete now (WH17); on a phone the two
     *  are behind its `…` (src/styles/library-phone.css). */
    function deletedRow(r, now) {
      var row = document.createElement('div');
      row.className = 'wo-draft-row is-gone';
      var what = draftSpan('wo-draft-gone', '');
      what.appendChild(draftSpan('wo-draft-select-title', r.title));
      what.appendChild(draftSpan('wo-draft-select-meta', r.words + ' · ' + DraftLists.goneIn(r.doc, now)));
      row.appendChild(what);
      function restore() { app.restoreDraft(r.id, false); }
      function deleteNow() { app.deleteDraft(r.id); }
      row.appendChild(rowAction('Restore', 'Restore ' + r.title, restore));
      row.appendChild(rowAction('Delete now', 'Delete now ' + r.title, deleteNow));
      row.appendChild(rowMoreButton(r, function () {
        return [{ label: 'Restore', run: restore }, { label: 'Delete now', danger: true, run: deleteNow }];
      }));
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
      var at = r.edited.indexOf(' at '); // "21 Dec at 21:28": a phone's row says the day alone (L1; src/styles/library-phone.css)
      var day = at === -1 ? r.edited : r.edited.slice(0, at);
      var meta = line.appendChild(draftSpan('wo-draft-select-meta', r.words + (day ? ' · ' + day : '')));
      if (at !== -1) meta.appendChild(draftSpan('wo-draft-clock', r.edited.slice(at)));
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
        app.chooseDraft(r.id); // the Library closes on every width (FW-03)
      });
      return btn;
    }

    /** A row's actions (DR2b): with a fine pointer they show on the row's hover and focus, and always on
     *  the open draft's row; by touch the row's `…` stands for them (src/styles/, ADR 0033). */
    function draftRowActs(r, listName, folders) {
      var acts = document.createElement('div');
      acts.className = 'wo-draft-acts';
      if (folders.length) acts.appendChild(folderPicker(r, folders));
      var tagBtn = rowAction('#', 'Tags for ' + r.title, function () { toggleRowTags(r.id); }, 'wo-icon-btn wo-icon-btn-sm wo-draft-act');
      tagBtn.setAttribute('aria-expanded', state.tagsRowId === r.id ? 'true' : 'false');
      acts.appendChild(tagBtn);
      if (listName === 'finished') {
        acts.appendChild(rowAction('Move back', 'Move back to Drafts: ' + r.title, function () { app.moveDraftBack(r.id); }));
      } else {
        acts.appendChild(rowAction('✓', 'Mark as finished: ' + r.title, function () { app.markDraftFinished(r.id); }, 'wo-icon-btn wo-icon-btn-sm wo-draft-act'));
      }
      if (DraftLists.canDelete(state.docs, r.id)) {
        acts.appendChild(rowAction('×', 'Delete draft ' + r.title, function () { app.removeDraft(r.id); }, 'wo-icon-btn wo-icon-btn-sm'));
      }
      return acts;
    }

    /** By mouse a row has no room for "Copy link" (ADR 0072): a right-click (or Shift+F10) opens the row's menu. */
    function bindRowMenu(row, r, listName, folders) {
      row.addEventListener('contextmenu', function (ev) {
        if (ev.target.closest('input, select')) return;
        ev.preventDefault();
        openPopupMenu(row.querySelector('.wo-draft-select'), 'Actions for ' + r.title, rowMenuItems(r, listName, folders));
      });
    }

    function draftRow(r, listName, folders) {
      var current = r.id === state.activeDocId;
      var row = document.createElement('div');
      row.className = 'wo-draft-row' + (current ? ' is-current' : '');
      row.appendChild(draftRowButton(r, current));
      row.appendChild(draftRowActs(r, listName, folders));
      row.appendChild(rowMoreButton(r, function () { return rowMenuItems(r, listName, folders); }));
      bindRowMenu(row, r, listName, folders);
      return row;
    }

    return {
      renderDraftsList: renderDraftsList,
      renderPageTags: renderPageTags,
      openPageTags: openPageTags,
      closePageTagsOutside: closePageTagsOutside,
      showNewFolderForm: showNewFolderForm,
      addFolder: addFolder,
      showList: showList,
      draftSpan: draftSpan
    };
  }

  root.WriteOnDraftsUi = { install: install };
})(globalThis);
