/*
 * What Write_On says about itself and its spelling (stream #259, slice D3: EL-12, EL-14, EE-04;
 * docs/adr/0051). A UI part (docs/adr/0037-a-ui-part-per-place.md): app.js calls install(app) once.
 * It draws About Write_On (the desktop app's Help menu, and the foot of Settings), the version at
 * the foot of Settings, the spelling languages beside the Spellcheck switch (the desktop app's
 * shipped dictionaries), and, where keys are session-only, the line under an empty key box that
 * the first ?? without a key leads to. The desktop app's side is electron/spelling.js and about.js.
 * Slice D5 (EL-09, ADR 0058) adds what Esc does in the desktop window: the page uses it first, and
 * only an Esc nothing used asks the window to leave full screen.
 */
(function (root) {
  'use strict';

  var ONE_LANGUAGE = 'Spelling is checked in at least one language. To stop the underlines, turn Spellcheck off.';
  var SHIPPED = 'Their dictionaries come with Write_On: nothing is downloaded.';
  var NOT_ASKED = 'The AI was not asked: its key is not typed in.';

  function install(app) {
    var el = app.el;
    var told = false; // the first ?? without a key has been said, this session

    function bridge() {
      return window.electronAPI || {};
    }

    function offers(name) {
      return typeof bridge()[name] === 'function';
    }

    /* ---- About Write_On, and the version at the foot of Settings (EL-12) ---- */

    function licenceFold(licence) {
      var fold = document.createElement('details');
      fold.className = 'wo-about-licence';
      var summary = document.createElement('summary');
      summary.textContent = licence.title;
      var text = document.createElement('pre');
      text.className = 'wo-about-text';
      text.tabIndex = 0;
      text.textContent = licence.text;
      fold.appendChild(summary);
      fold.appendChild(text);
      return fold;
    }

    /** What the desktop app told: its version, where new ones are, the licences of its shipped files. */
    function showAbout(info) {
      el('settingsVersion').textContent = 'Write_On ' + info.version;
      el('aboutVersion').textContent = 'Version ' + info.version;
      el('aboutReleasesLink').href = info.releases;
      el('aboutReleasesLink').textContent = info.releases.replace(/^https:\/\//, '');
      el('aboutReleases').classList.remove('wo-hidden');
      var shipped = el('aboutShipped');
      shipped.textContent = '';
      info.licences.forEach(function (licence) { shipped.appendChild(licenceFold(licence)); });
    }

    /** Open About; when it closes, focus goes back to `opener` (the Help menu has none: where it was). */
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
      if (offers('about')) bridge().about().then(showAbout);
    }

    /* ---- The spelling languages (EE-04): the desktop app's shipped dictionaries ---- */

    function languageBoxes() {
      return Array.prototype.slice.call(el('spellLanguageList').querySelectorAll('input'));
    }

    function tickChosen(chosen) {
      languageBoxes().forEach(function (box) { box.checked = chosen.indexOf(box.value) !== -1; });
    }

    function languageRow(language) {
      var label = document.createElement('label');
      label.className = 'wo-spell-language';
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.value = language.code;
      label.appendChild(box);
      label.appendChild(document.createTextNode(language.name));
      return label;
    }

    function showLanguages(spelling) {
      var list = el('spellLanguageList');
      list.textContent = '';
      spelling.offered.forEach(function (language) { list.appendChild(languageRow(language)); });
      tickChosen(spelling.chosen);
      el('spellLanguages').classList.toggle('wo-hidden', spelling.offered.length === 0);
    }

    /** A box ticked or cleared: the languages now ticked are checked from here on; the last one stays. */
    function chooseLanguages(ev) {
      var codes = languageBoxes().filter(function (box) { return box.checked; }).map(function (box) { return box.value; });
      el('spellLanguagesNote').textContent = codes.length ? SHIPPED : ONE_LANGUAGE;
      if (!codes.length) {
        ev.target.checked = true;
        return;
      }
      bridge().setSpellLanguages(codes).then(tickChosen);
    }

    /** With Spellcheck off the languages can't be changed: they would change nothing seen. */
    function syncLanguagesOffered() {
      el('spellLanguages').disabled = !el('settingSpellcheck').checked;
    }

    function wireLanguages() {
      if (!offers('spelling') || !offers('setSpellLanguages')) return;
      el('spellLanguageList').addEventListener('change', chooseLanguages);
      el('settingSpellcheck').addEventListener('change', syncLanguagesOffered);
      bridge().spelling().then(showLanguages);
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

    function syncSettings() {
      syncKeyLine();
      syncLanguagesOffered();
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
      var watcher = new MutationObserver(syncSettings);
      ['settingsModal', 'aiKeyRow', 'aiStoredRow', 'settingsTab-account'].forEach(function (id) {
        watcher.observe(el(id), { attributes: true, attributeFilter: ['class'] });
      });
      el('settingApiKey').addEventListener('input', syncKeyLine);
      el('forgetCredentialsBtn').addEventListener('click', function () { setTimeout(syncKeyLine, 0); });
    }

    /* ---- Esc in full screen (EL-09) ---- */

    var ESC_ATTRIBUTES = ['class', 'hidden', 'open', 'style', 'aria-expanded'];

    function isElement(node) {
      return node.nodeType === 1;
    }

    /**
     * A change Esc made to the page: an element put in or taken out, or one of the attributes that
     * show and hide things given another value. Words drawn again, a class set to what it was and
     * a control first said to be shut (aria-expanded from nothing to false) are not changes.
     */
    function changed(record) {
      if (record.type === 'childList') {
        return Array.prototype.some.call(record.addedNodes, isElement) || Array.prototype.some.call(record.removedNodes, isElement);
      }
      var now = record.target.getAttribute(record.attributeName);
      if (record.attributeName === 'aria-expanded') return record.oldValue === 'true' && now !== 'true';
      return now !== record.oldValue;
    }

    /** A dialog, drawing place or Board on screen: Esc is its key while it is. */
    function dialogOpen() {
      return Array.prototype.some.call(document.querySelectorAll('[role="dialog"]'), function (node) {
        return !node.closest('.wo-hidden') && !node.hidden;
      });
    }

    /**
     * Watch one Esc from before the page hears it until its handlers have run. The page used it if
     * something on it changed, the focus moved, or a dialog is still open. Unused, the window is
     * asked to leave full screen: a window not in full screen is left as it is (electron/main.js).
     */
    function watchEscape(ev) {
      if (ev.key !== 'Escape') return;
      app.settleTyping(); // the counts that were waiting are drawn now, so they are not taken for Esc's doing
      var used = false;
      var focused = document.activeElement;
      var watcher = new MutationObserver(function (records) { used = used || records.some(changed); });
      watcher.observe(document.documentElement, { subtree: true, childList: true, attributeFilter: ESC_ATTRIBUTES, attributeOldValue: true });
      setTimeout(function () {
        watcher.disconnect();
        if (used || document.activeElement !== focused || dialogOpen()) return;
        bridge().windowAction('leaveFullScreen');
      }, 0);
    }

    wireAbout();
    wireLanguages();
    wireKeyLine();
    if (offers('windowAction')) window.addEventListener('keydown', watchEscape, true);

    return { openAbout: openAbout, askedAi: askedAi };
  }

  root.WriteOnDesktopUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
