/*
 * Write_On's rows for who else reads this, in the brief (ADR 0037; src/readers.js).
 * A UI part: app.js builds the app context and calls install(app) once, before the Lab drawer's.
 */
(function (root) {
  'use strict';

  var Readers = root.WriteOnReaders;

  /** The part, wired to the app context. Returns what app.js calls. */
  function install(app) {
    var activeMeta = app.activeMeta;
    var el = app.el;
    var scheduleSave = app.scheduleSave;

    /* One field of one row typed: only the rows that say something are stored (doc.meta.readers). */
    function setReader(role, field, value) {
      var meta = activeMeta();
      var rows = Readers.change(meta.readers, role, field, value);
      delete meta.readers;
      Object.assign(meta, Readers.metaFields({ readers: rows }));
      scheduleSave();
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
        input.addEventListener('input', function () { setReader(row.role, pair[0], input.value); });
        box.appendChild(input);
      });
      return box;
    }

    /** The brief's rows for who else reads this, drawn as the brief opens; shown by kind (syncBriefKind). */
    function renderBriefReaders() {
      var rows = el('briefReadersRows');
      rows.innerHTML = '';
      Readers.rows(activeMeta().readers).forEach(function (r) { rows.appendChild(readerRow(r)); });
    }

    return { renderBriefReaders: renderBriefReaders };
  }

  root.WriteOnBriefReadersUi = { install: install };
})(globalThis);
