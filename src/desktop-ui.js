/*
 * About Write_On and the line under an empty key box (stream #259, slice D3: EL-12, EL-14). A UI
 * part (docs/adr/0037-a-ui-part-per-place.md): app.js calls install(app) once. It opens About (the
 * palette, and the foot of Settings), says under an empty key box, where keys are session-only,
 * that they are never kept, leads the first ?? without a key to that box, and prints. The name is
 * from the desktop app, which was cut (docs/CUT.md).
 */
(function (root) {
  'use strict';

  var NOT_ASKED = 'The AI was not asked: its key is not typed in.';

  function install(app) {
    var el = app.el;
    var told = false; // the first ?? without a key has been said, this session

    /* ---- About Write_On (EL-12) ---- */

    /** Open About; when it closes, focus goes back to `opener` (the palette has none: where it was). */
    function openAbout(opener) {
      if (!el('aboutModal').classList.contains('wo-hidden')) return;
      app.modal.open('aboutModal', opener || document.activeElement);
    }

    function closeAbout() {
      app.modal.close('aboutModal');
    }

    function wireAbout() {
      el('aboutBtn').addEventListener('click', function () { openAbout(el('aboutBtn')); });
      el('closeAboutBtn').addEventListener('click', closeAbout);
      el('aboutDoneBtn').addEventListener('click', closeAbout);
      // Esc closes About alone, not the Settings it may have been opened over.
      el('aboutModal').addEventListener('keydown', function (ev) {
        if (ev.key !== 'Escape') return;
        ev.preventDefault();
        ev.stopPropagation();
        closeAbout();
      });
    }

    /* ---- The line under an empty key box, and the first ?? that needed the key (EL-14) ---- */

    function hidden(id) {
      return el(id).classList.contains('wo-hidden');
    }

    /**
     * A key is asked for, none is typed, and none can be kept: the box is shown and empty, and
     * this is not the hosted app (whose Account tab then shows, and whose keys have their own words).
     */
    function keyForgotten() {
      return !hidden('aiKeyRow') && hidden('aiStoredRow') && hidden('settingsTab-account') && !el('settingApiKey').value.trim();
    }

    function syncKeyLine() {
      var show = keyForgotten();
      el('aiKeyForgotNote').classList.toggle('wo-hidden', !show);
      if (show) el('settingApiKey').setAttribute('aria-describedby', 'aiKeyForgotNote');
      else el('settingApiKey').removeAttribute('aria-describedby');
    }

    function showKeyBox() {
      el('settingsBtn').click();
      el('settingsTab-ai').click();
      el('settingApiKey').focus();
    }

    /**
     * ?? was asked with `provider` chosen for wording. The first time a provider that needs a key
     * has none, say so once, with the way to the key box: the takes that came were offline ones.
     */
    function askedAi(provider) {
      var needsKey = Boolean(provider) && provider !== 'none' && provider !== 'ollama';
      if (told || !needsKey || app.aiKeyParam()) return;
      told = true;
      app.showToast(NOT_ASKED, { label: 'Type the key', run: showKeyBox });
    }

    function wireKeyLine() {
      // The key box is shown, hidden and filled by Settings as it opens and by the provider chosen
      // (src/hosted-ui.js): the line follows what is on screen, whoever changed it.
      var watcher = new MutationObserver(syncKeyLine);
      ['settingsModal', 'aiKeyRow', 'aiStoredRow', 'settingsTab-account'].forEach(function (id) {
        watcher.observe(el(id), { attributes: true, attributeFilter: ['class'] });
      });
      el('settingApiKey').addEventListener('input', syncKeyLine);
      el('forgetCredentialsBtn').addEventListener('click', function () { setTimeout(syncKeyLine, 0); });
    }

    function print() {
      window.print();
    }

    wireAbout();
    wireKeyLine();

    return {
      openAbout: openAbout,
      askedAi: askedAi,
      /** The command actions this part answers (src/commands.js `run`); app.js adds them to its own. */
      actions: {
        about: function () { openAbout(); },
        print: print
      }
    };
  }

  root.WriteOnDesktopUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
