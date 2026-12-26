/*
 * Write_On: what is stored in localStorage under the app's own keys, and the damaged values set aside
 * (docs/adr/0082). Nothing is written over a value that can't all be read until a copy of it is kept:
 * in localStorage where there is room, moved from there to the database, which has more; and where
 * there is none, in the database alone, nothing being written over the value meanwhile. With no room
 * in either, or `Damaged.LIMIT` copies kept already, the value is held as it is until the writer
 * chooses. The writer is told once, and the copies are listed in Settings › Library & backup.
 * A UI part (ADR 0037): app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var Damaged = root.WriteOnDamaged;
  var Days = root.WriteOnDays;

  var TOLD_MS = 20000;
  var NO_ANSWER_MS = 10000;

  function install(app) {
    var el = app.el;
    var OF = {};
    OF[app.docsKey] = 'docs';
    OF[app.settingsKey] = 'settings';
    OF[app.logKey] = 'log';
    OF[app.startersKey] = 'starters';
    OF[app.placeKey] = 'place';

    var seen = {}; // each value as last looked at: whole, or set aside, so it may be written over
    var held = {}; // { key: the copy of a value not set aside yet, which nothing is written over }
    var waiting = {}; // { key: what was to be written over it }
    var fresh = []; // the copies this window kept in localStorage and hasn't told of
    var news = []; // what the writer is still to be told of: { of, held }
    var work = Promise.resolve();

    function get(key) {
      try {
        return localStorage.getItem(key);
      } catch (_) {
        return null;
      }
    }

    function put(key, value) {
      try {
        localStorage.setItem(key, value);
        return true;
      } catch (_) {
        return false; // full, or refused
      }
    }

    /* Keeping a copy ----------------------------------------------------------------------------- */

    /** The list in localStorage: the copies kept here, and the names of those in the database. None if it can't be read. */
    function listHere() {
      try {
        return Damaged.read(get(Damaged.KEY));
      } catch (_) {
        return [];
      }
    }

    function hasText(copy) {
      return typeof copy.raw === 'string';
    }

    /** Change the list in localStorage. False when there is no room, or it is damaged itself: then it is left alone. */
    function changeHere(change) {
      try {
        localStorage.setItem(Damaged.KEY, JSON.stringify(change(Damaged.read(get(Damaged.KEY)))));
        return true;
      } catch (_) {
        return false;
      }
    }

    /** The copy kept in localStorage: true if it is, or was already. */
    function keepHere(copy) {
      var out;
      var stored = changeHere(function (list) {
        out = Damaged.add(list.filter(function (kept) { return hasText(kept) || kept.id !== copy.id; }), [copy]); // a name alone is no copy
        return out.list;
      });
      if (stored) fresh = fresh.concat(out.added);
      return stored && !out.full;
    }

    /** The copies put into the database's list, in one change: resolves to those that are new there. Rejects if they can't all be. */
    async function keepThere(copies) {
      var out;
      var none = new Promise(function (resolve, reject) { setTimeout(reject, NO_ANSWER_MS); });
      await Promise.race([app.device.update(Damaged.KEY, function (stored) {
        out = Damaged.add(Damaged.read(stored), copies);
        if (out.full) throw new Error('no room for another copy');
        return out.added.length ? JSON.stringify(out.list) : null;
      }), none]);
      // localStorage has only the names of those, so that any window can ask what was found and when.
      changeHere(function (here) {
        return Damaged.index(out.list).concat(here.filter(function (copy) { return hasText(copy) && !isIn(out.list, copy); }));
      });
      return out.added;
    }

    function isIn(list, copy) {
      return list.some(function (other) { return other.id === copy.id; });
    }

    /** The copies here moved to the database. The writer is told of one by the window that adds it there. */
    async function moveThere() {
      var here = listHere().filter(hasText);
      var added = fresh;
      try {
        if (here.length) added = await keepThere(here);
      } catch (_) { /* no database, or no room in it: they stay here */ }
      fresh.forEach(function (copy) { if (isIn(added, copy)) news.push({ of: copy.of }); });
      fresh = [];
    }

    /** One thing after another; once all is done the writer is told, and Settings drawn again if it shows them. */
    function next(job) {
      work = work.then(job).catch(function () {});
      var mine = work;
      mine.then(function () { if (work === mine) tell(); });
      return mine;
    }

    /** The value may be written over now, and what waited is written. */
    function release(key, raw) {
      delete held[key];
      seen[key] = raw;
      if (!(key in waiting)) return;
      var value = waiting[key];
      delete waiting[key];
      if (key === app.docsKey) app.saveToStorage(); // all that was written since, and the save status with it
      else if (value === null) remove(key);
      else write(key, value);
    }

    /** A value that only the database has room for a copy of: resolves to whether it is kept. */
    async function keepLarge(copy) {
      try {
        if ((await keepThere([copy])).length) news.push({ of: copy.of });
        return true;
      } catch (_) {
        return false;
      }
    }

    /** Each value held, tried again: it may be written over once its copy is kept. */
    async function tryHeld() {
      var keys = Object.keys(held);
      for (var i = 0; i < keys.length; i += 1) {
        var copy = held[keys[i]];
        if (await keepLarge(copy)) release(keys[i], copy.raw);
        else news.push({ of: copy.of, held: true });
      }
    }

    /** A damaged value set aside. Whether it may be written over at once. */
    function setAside(key, raw) {
      var copy = Damaged.copyOf(OF[key], raw, Date.now());
      if (app.whoseUi.userId()) copy.who = app.whoseUi.userId(); // listed for that account alone (ADR 0086)
      if (copy.cleared) put(key, copy.raw); // a key or a password never waits
      if (keepHere(copy)) {
        next(moveThere);
        seen[key] = copy.raw;
        return true;
      }
      held[key] = copy;
      next(tryHeld);
      return false;
    }

    /** Whether the value stored under `key` may be written over: it is whole, or set aside. */
    function clear(key) {
      var raw = get(key);
      if (held[key] && raw === held[key].raw) return false;
      delete held[key]; // another window has dealt with it
      delete waiting[key];
      if (raw === seen[key]) return true;
      if (Damaged.isDamaged(OF[key], raw)) return setAside(key, raw);
      seen[key] = raw;
      return true;
    }

    /** The recovery copy of the drafts, `raw`, set aside if parts of it are damaged: resolves to whether it may be written over. */
    async function keepCopy(raw) {
      if (raw === seen[app.docsKey] || !Damaged.isDamaged('docs', raw)) return true;
      var kept = false;
      await next(async function () { kept = await keepLarge(Damaged.copyOf('docs', raw, Date.now())); });
      return kept;
    }

    /* Reading and writing ------------------------------------------------------------------------ */

    /** What is stored; while a damaged value is held, what was to be written over it. */
    function read(key) {
      return held[key] ? waiting[key] || null : get(key);
    }

    /** Store a value. False when it couldn't be, or must wait. */
    function write(key, value) {
      if (!clear(key)) {
        waiting[key] = value;
        return false;
      }
      if (!put(key, value)) return false;
      seen[key] = value;
      return true;
    }

    function remove(key) {
      if (!clear(key)) waiting[key] = null;
      else {
        try {
          localStorage.removeItem(key);
        } catch (_) { /* nothing kept */ }
      }
    }

    /** At launch, before anything is written: every value looked at. */
    function look() {
      Object.keys(OF).forEach(clear);
      next(moveThere); // one kept here because the database couldn't be reached then
    }

    /** Whether any window has found the stored drafts damaged since `at`: a draft missing from what it stored next wasn't deleted. */
    function draftsFoundSince(at) {
      return Damaged.foundSince(listHere(), 'docs', at);
    }

    /* Telling the writer, and Settings ------------------------------------------------------------ */

    function tell() {
      [false, true].forEach(function (isHeld) {
        var ofs = news.filter(function (n) { return Boolean(n.held) === isHeld; }).map(function (n) { return n.of; });
        if (ofs.length) app.showToast(Damaged.message(ofs, isHeld), { label: 'Show in Settings', run: show }, TOLD_MS);
      });
      if (news.length) render();
      news = [];
    }

    function show() {
      if (el('settingsModal').classList.contains('wo-hidden')) {
        app.modal.closePopovers();
        app.syncSettingsModalFields();
        app.modal.open('settingsModal', document.activeElement);
      }
      app.showSettingsSection(el('settingsTab-drafts'));
      render().then(function () {
        var first = el('damagedList').querySelector('button');
        if (first) first.focus();
      });
    }

    /** Every copy: the database's, those only here, and the values held. */
    async function copies() {
      var there = [];
      try {
        there = Damaged.read(await app.device.get(Damaged.KEY));
      } catch (_) { /* what is here is listed */ }
      var kept = there.concat(listHere().filter(function (copy) {
        return hasText(copy) && !isIn(there, copy);
      }));
      return Object.keys(held).map(function (key) { return Object.assign({ key: key }, held[key]); }).concat(kept);
    }

    async function render() {
      var kept = await copies();
      var shown = kept.filter(function (copy) { return copy.key || app.whoseUi.readable(copy) !== null; });
      var others = kept.length - shown.length;
      el('damagedOthers').textContent = others ? others + (others === 1 ? ' damaged copy is' : ' damaged copies are') + ' kept on this device for another account.' : '';
      el('damagedCopies').classList.toggle('wo-hidden', !kept.length);
      el('damagedList').textContent = '';
      shown.forEach(function (copy) { el('damagedList').appendChild(rowOf(copy)); });
    }

    function button(label, name, run) {
      var node = document.createElement('button');
      node.type = 'button';
      node.className = 'wo-btn wo-btn-outline wo-btn-xs';
      node.textContent = label;
      node.setAttribute('aria-describedby', name);
      node.addEventListener('click', run);
      return node;
    }

    function rowOf(copy) {
      var own = app.whoseUi.readable(copy);
      var mixed = own !== null && own !== copy.raw;
      var row = document.createElement('li');
      row.className = 'wo-setting-row';
      var said = document.createElement('span');
      said.className = 'wo-setting-status';
      said.id = 'damaged-' + copy.id;
      said.textContent = Damaged.line(copy, Days.when(copy.at, Date.now(), 'moment')) + (copy.key ? ' Not set aside: nothing is saved over it yet.' : '') +
        (mixed ? ' It has another account’s drafts in it too: the file holds yours alone, and the copy stays.' : '');
      row.appendChild(said);
      if (own !== null) row.appendChild(button('Save as a file', said.id, function () {
        app.shareAndSay(Damaged.fileName(copy, Days.dayKey(new Date(copy.at))), own, 'text/plain;charset=utf-8', 'Downloaded the damaged copy');
      }));
      if (!mixed || copy.key) row.appendChild(button(copy.key ? 'Let it be replaced' : 'Delete', said.id, function () { return drop(copy); }));
      return row;
    }

    /** A copy goes, with Undo, and a value held for want of room has it; or a held value is given up. */
    async function drop(copy) {
      if (copy.key) giveUp(copy);
      else if (!await forget(copy)) return app.showToast('The damaged copy couldn’t be deleted just now. Try again.');
      else await next(tryHeld);
      await render();
      (el('damagedList').querySelector('button') || el('settingsBackupBtn')).focus();
      if (!copy.key) app.showToast('Damaged copy deleted', { label: 'Undo', run: function () { return bringBack(copy); } });
    }

    function giveUp(copy) {
      if (!(copy.key in waiting)) waiting[copy.key] = null; // nothing to put in its place: it goes
      release(copy.key, copy.raw);
    }

    /** Deleted from both places. Whether it is. */
    async function forget(copy) {
      function others(list) { return list.filter(function (kept) { return kept.id !== copy.id; }); }
      var there = await app.device.update(Damaged.KEY, function (stored) {
        var list = Damaged.read(stored);
        return isIn(list, copy) ? JSON.stringify(others(list)) : null;
      }).then(function () { return true; }, function () { return false; });
      if (!there && !isIn(listHere().filter(hasText), copy)) return false;
      return changeHere(others) || there;
    }

    async function bringBack(copy) {
      if (!keepHere(copy) && !await keepLarge(copy)) app.showToast('There is no room to put the damaged copy back.');
      fresh = []; // the writer knows of it
      news = [];
      await next(moveThere);
      return render();
    }

    return { clear: clear, draftsFoundSince: draftsFoundSince, keepCopy: keepCopy, look: look, read: read, remove: remove, render: render, write: write };
  }

  root.WriteOnDamagedUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
