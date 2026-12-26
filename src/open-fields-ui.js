/*
 * Write_On's open fields (docs/adr/0081; stream #188): the fields that show a list or words kept in the
 * settings, while another window or a sync changes them. Each remembers what it was drawn with, so an
 * edit can be told from what came in. What comes in is drawn at once, except over words not kept yet and
 * in the field the writer is in, which is drawn again once they leave it.
 * A UI part (ADR 0037): app.js builds the app context and calls install(app) once, before the parts that draw.
 */
(function (root) {
  'use strict';

  function install(app) {
    var drawn = new Map(); // field: { text: as the setting has it, value: as the field then held it }
    var waiting = new Map(); // the first field of a group: { fields, texts }, not drawn yet
    var parts = []; // what each part draws again when lists come in

    /** Is the writer in this field? Not once they have gone to another window. */
    function inUse(field) {
      return field === document.activeElement && document.hasFocus();
    }

    /** Does the field hold something other than what it was drawn with? */
    function edited(field) {
      return field.value !== was(field);
    }

    /** What the field held when it was last drawn. */
    function was(field) {
      return drawn.has(field) ? drawn.get(field).value : '';
    }

    /** The field holds the setting `text` as it now stands in it, typed or drawn. */
    function kept(field, text) {
      drawn.set(field, { text: text, value: field.value });
      waiting.delete(field);
    }

    function draw(field, text) {
      var caret = field === document.activeElement && [field.selectionStart, field.selectionEnd];
      if (field.value !== text) {
        field.value = text;
        if (caret && typeof caret[0] === 'number') field.setSelectionRange(caret[0], caret[1]);
      }
      kept(field, text);
    }

    function shows(field, text) {
      return drawn.has(field) && drawn.get(field).text === text;
    }

    /** Show the settings' `texts` in `fields`, all together, unless one is in use or holds an edit: then later. */
    function follow(fields, texts) {
      waiting.delete(fields[0]);
      if (fields.every(function (field, i) { return shows(field, texts[i]); })) return;
      if (fields.some(function (field) { return inUse(field) || (drawn.has(field) && edited(field)); })) {
        waiting.set(fields[0], { fields: fields, texts: texts });
        return;
      }
      fields.forEach(function (field, i) { draw(field, texts[i]); });
    }

    function followWaiting() {
      Array.from(waiting.values()).forEach(function (group) { follow(group.fields, group.texts); });
    }

    /** The page passes to another account (ADR 0086): what the last one typed and didn't keep is dropped, so every field is drawn again. */
    function drop() {
      drawn.forEach(function (last, field) { field.value = last.value; }); // before the blur, which would keep it
      waiting.clear();
      if (drawn.has(document.activeElement)) document.activeElement.blur();
    }

    function nameOf(control) {
      return control.tagName + (control.getAttribute('aria-label') || control.textContent);
    }

    /** `redraw`, which makes controls inside `id` again, with the keyboard, the caret and any words typed there left as they were. */
    function keeping(id, redraw) {
      var place = app.el(id);
      function again(name) {
        return Array.from(place.querySelectorAll('button, select, input, textarea, a, [tabindex]')).filter(function (c) { return nameOf(c) === name; })[0];
      }
      var focused = place.contains(document.activeElement) ? document.activeElement : null;
      var caret = focused && [focused.selectionStart, focused.selectionEnd];
      var typed = Array.from(place.querySelectorAll('input[type="text"]')).filter(function (field) { return field.value; });
      redraw();
      typed.filter(function (field) { return !field.isConnected; }).forEach(function (field) {
        var now = again(nameOf(field));
        if (now) now.value = field.value;
      });
      var control = focused && !focused.isConnected && again(nameOf(focused));
      if (!control) return;
      control.focus({ preventScroll: true });
      if (typeof caret[0] === 'number') control.setSelectionRange(caret[0], caret[1]);
    }

    /** `redraw` is a part's, run whenever another window or a sync has changed the lists. */
    function whenListsCome(redraw) {
      parts.push(redraw);
    }

    function listsCame() {
      parts.forEach(function (redraw) { redraw(); });
    }

    // After the field's own change event, and once the focus is where it goes.
    document.addEventListener('blur', function () { if (waiting.size) setTimeout(followWaiting, 0); }, true);

    return {
      draw: draw,
      drop: drop,
      edited: edited,
      follow: follow,
      inUse: inUse,
      keeping: keeping,
      kept: kept,
      listsCame: listsCame,
      was: was,
      whenListsCome: whenListsCome
    };
  }

  root.WriteOnOpenFieldsUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
