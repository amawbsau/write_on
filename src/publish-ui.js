/*
 * Write_On Publish Studio UI part (docs/adr/0037-a-ui-part-per-place.md): the LinkedIn tab, and what
 * the Studio's tabs share. The LinkedIn tab: the post made from the draft, its count against
 * LinkedIn's 3,000, saved mentions, signing in (OAuth, a pasted code or a pasted token), Post, and
 * Copy and open LinkedIn. Shared with the Ghost tab: the connection fields read into the settings,
 * the image picker and the line that links to what was sent. A UI part: app.js calls install(app)
 * once, then bind() with the rest of the Studio's listeners. What is sent is made in publishing.js.
 * The LinkedIn tokens stay session-only, as the Ghost admin key does (storage-policy.js).
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Publish = root.WriteOnPublish;

  var LINKEDIN_LIMIT = 3000;
  var MENTION_URN = /^urn:li:(person|organization):[A-Za-z0-9_-]+$/;

  function install(app) {
    var state = app.state;
    var el = app.el;

    /** A field's value, or `missing` where the page has no such field. */
    function valueOf(id, missing) {
      var node = el(id);
      return node ? node.value : missing;
    }

    function trimmed(id) {
      return String(valueOf(id, '')).trim();
    }

    function fill(id, value) {
      var node = el(id);
      if (node) node.value = value;
    }

    function say(id, text) {
      var node = el(id);
      if (node) node.textContent = text;
    }

    function on(id, type, run) {
      var node = el(id);
      if (node) node.addEventListener(type, run);
    }

    /** What was thrown, in its own words, or `otherwise` when it has none. */
    function why(err, otherwise) {
      return err && err.message ? err.message : otherwise;
    }

    /** The connection fields of both tabs, kept in the settings (the keys and tokens for this session only). */
    function readFields() {
      state.settings.ghost = Object.assign({}, state.settings.ghost, {
        siteUrl: trimmed('blogSiteUrlInput'),
        adminApiKey: trimmed('blogApiKeyInput'),
        proxyUrl: trimmed('blogProxyUrlInput'),
        defaultStatus: valueOf('blogStatusSelect', 'draft')
      });
      state.settings.linkedin = Object.assign({}, state.settings.linkedin, {
        clientId: trimmed('liClientIdInput'),
        clientSecret: trimmed('liClientSecretInput'),
        accessToken: trimmed('liAccessTokenInput'),
        authorUrn: trimmed('liAuthorUrnInput'),
        visibility: valueOf('liVisibilitySelect', 'PUBLIC')
      });
      app.saveSettings();
    }

    function newLink(url, label) {
      var a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = label || url;
      return a;
    }

    /** The line under Send once something has gone: the words, then a link or two to what was sent. */
    function renderResultLink(containerEl, leadText, primaryUrl, primaryLabel, secondaryUrl, secondaryLabel) {
      if (!containerEl) return;
      containerEl.innerHTML = '';
      var msg = document.createElement('span');
      msg.textContent = leadText + ' ';
      containerEl.appendChild(msg);
      if (primaryUrl) containerEl.appendChild(newLink(primaryUrl, primaryLabel));
      if (secondaryUrl) {
        containerEl.appendChild(document.createTextNode(' · '));
        containerEl.appendChild(newLink(secondaryUrl, secondaryLabel));
      }
      containerEl.classList.remove('wo-hidden');
    }

    function sayFailed(id, message) {
      var box = el(id);
      if (box) {
        box.textContent = message;
        box.classList.remove('wo-hidden');
      }
      app.showToast(message);
    }

    function newOption(value, label) {
      var opt = document.createElement('option');
      opt.value = value;
      opt.textContent = label;
      return opt;
    }

    function draftImages(doc) {
      return (doc && doc.meta && doc.meta.images) || {};
    }

    /** The image picker of a tab: the draft's images after "none", with the one chosen. */
    function fillImageSelect(selectEl, doc, selectedRef) {
      if (!selectEl) return;
      selectEl.innerHTML = '';
      selectEl.appendChild(newOption('', selectEl.id === 'liImageSelect' ? 'None (text only)' : 'None'));
      var imgs = draftImages(doc);
      Object.keys(imgs).forEach(function (imgId) {
        var entry = imgs[imgId];
        if (!entry || !entry.dataUri) return;
        selectEl.appendChild(newOption('wo-img://' + imgId, (entry.alt || entry.filename || imgId).slice(0, 48)));
      });
      selectEl.value = selectedRef || '';
    }

    function updateCharCounter() {
      var ta = el('liCommentaryTextarea');
      var lbl = el('liCharCount');
      if (!ta || !lbl) return;
      var len = String(ta.value || '').length;
      lbl.textContent = len.toLocaleString() + ' / 3,000 chars';
      lbl.style.color = len > LINKEDIN_LIMIT ? 'var(--wo-accent)' : '';
      app.renderChannelPreviews();
    }

    /** Where the post's selection starts and ends; its end when it says neither. */
    function selectionOf(ta, text) {
      var start = typeof ta.selectionStart === 'number' ? ta.selectionStart : text.length;
      return { start: start, end: typeof ta.selectionEnd === 'number' ? ta.selectionEnd : start };
    }

    /** `insert` in place of the post's selection, a space put before it where it would touch a word. */
    function insertAtCaret(ta, insert) {
      if (!ta) return;
      var cur = ta.value || '';
      var at = selectionOf(ta, cur);
      var needSpace = at.start > 0 && !/\s$/.test(cur.slice(0, at.start)) && !/^\s/.test(insert);
      var put = (needSpace ? ' ' : '') + insert;
      ta.value = cur.slice(0, at.start) + put + cur.slice(at.end);
      var next = at.start + put.length;
      if (typeof ta.setSelectionRange === 'function') {
        ta.focus();
        ta.setSelectionRange(next, next);
      }
      updateCharCounter();
    }

    function mention(name, urn) {
      insertAtCaret(el('liCommentaryTextarea'), '@[' + name + '](' + urn + ')');
    }

    function removeContact(id) {
      state.settings.linkedinContacts = state.settings.linkedinContacts.filter(function (x) {
        return x.id !== id;
      });
      app.saveSettings();
      renderMentionChips();
    }

    function mentionChip(c) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'wo-guide-chip';
      chip.title = 'Insert @' + c.name + ' (' + c.urn + ')';
      chip.textContent = '@ ' + c.name + ' ';

      var del = document.createElement('span');
      del.textContent = '×';
      del.title = 'Remove saved mention';
      del.style.marginLeft = '4px';
      del.style.opacity = '0.7';
      del.addEventListener('click', function (ev) {
        ev.stopPropagation();
        removeContact(c.id);
      });

      chip.addEventListener('click', function () { mention(c.name, c.urn); });
      chip.appendChild(del);
      return chip;
    }

    function renderMentionChips() {
      var box = el('liMentionChips');
      if (!box) return;
      box.innerHTML = '';
      var contacts = Array.isArray(state.settings.linkedinContacts) ? state.settings.linkedinContacts : [];
      if (contacts.length === 0) {
        var empty = document.createElement('span');
        empty.className = 'wo-setting-status';
        empty.textContent = 'No saved mention contacts yet — save a name & LinkedIn URN below.';
        box.appendChild(empty);
        return;
      }
      contacts.forEach(function (c) { box.appendChild(mentionChip(c)); });
    }

    function addContact() {
      var name = trimmed('liContactNameInput');
      var urn = trimmed('liContactUrnInput');
      if (!name || !MENTION_URN.test(urn)) {
        app.showToast('Enter exact name and valid urn:li:person:… or urn:li:organization:…');
        return;
      }
      state.settings.linkedinContacts = state.settings.linkedinContacts || [];
      state.settings.linkedinContacts.push({ id: Core.nextId('li'), name: name, urn: urn });
      app.saveSettings();
      fill('liContactNameInput', '');
      fill('liContactUrnInput', '');
      renderMentionChips();
      mention(name, urn);
      updateCharCounter();
    }

    var LINKEDIN_FIELDS = {
      liClientIdInput: 'clientId',
      liClientSecretInput: 'clientSecret',
      liAccessTokenInput: 'accessToken',
      liAuthorUrnInput: 'authorUrn'
    };

    /** The LinkedIn tab as Publish opens: the connection as kept, and the post made from the draft. */
    function showLinkedin(doc) {
      var cfg = state.settings.linkedin || {};
      Object.keys(LINKEDIN_FIELDS).forEach(function (id) { fill(id, cfg[LINKEDIN_FIELDS[id]] || ''); });
      fill('liVisibilitySelect', cfg.visibility || 'PUBLIC');
      var guide = el('linkedinGuideDetails');
      if (guide) guide.open = !cfg.accessToken;

      var draft = Publish.formatDraftForLinkedin(doc);
      fill('liCommentaryTextarea', draft.text || '');
      fillImageSelect(el('liImageSelect'), doc, draft.firstImageRef || '');
      updateCharCounter();
      renderMentionChips();
      say('liConnStatus', '');
      var result = el('liPublishResult');
      if (result) result.classList.add('wo-hidden');
    }

    /** `value` where the caller gave one (even an empty one), else what the field says. */
    function given(value, id, missing) {
      return value !== undefined ? value : valueOf(id, missing);
    }

    /** What the post is sent with, over the draft: each the caller's, else the tab's. */
    function postOptions(o) {
      var kept = state.settings.linkedin;
      return {
        accessToken: o.accessToken || kept.accessToken,
        authorUrn: o.authorUrn !== undefined ? o.authorUrn : kept.authorUrn,
        visibility: o.visibility || valueOf('liVisibilitySelect', 'PUBLIC'),
        commentary: given(o.commentary, 'liCommentaryTextarea', ''),
        imageRef: given(o.imageRef, 'liImageSelect', ''),
        proxyUrl: o.proxyUrl !== undefined ? o.proxyUrl : state.settings.ghost.proxyUrl
      };
    }

    function keepAuthorUrn(urn) {
      state.settings.linkedin.authorUrn = urn;
      fill('liAuthorUrnInput', urn);
    }

    async function publishToLinkedin(overrides, transportFn) {
      app.settleTyping();
      var doc = app.activeDoc();
      if (!doc) throw new Error('No active draft');
      readFields();
      var options = postOptions(overrides || {});
      options.doc = await app.exportDoc('linkedin', doc);
      var res = await Publish.publishToLinkedin(options, transportFn);

      if (res && res.authorUrn && !state.settings.linkedin.authorUrn) {
        keepAuthorUrn(res.authorUrn);
        app.saveSettings();
      }
      return res;
    }

    async function copyAndOpenComposer() {
      var ta = el('liCommentaryTextarea');
      var raw = ta ? ta.value : Publish.formatDraftForLinkedin(app.activeDoc()).text;
      var clip = Publish.stripLinkedinMentionsForClipboard(raw);
      await app.writeClipboard(clip);
      app.openExternalUrl('https://www.linkedin.com/feed/?shareActive=true');
      app.showToast('Copied clean LinkedIn post — paste into LinkedIn composer');
      return clip;
    }

    function keepToken(token) {
      state.settings.linkedin.accessToken = token;
      fill('liAccessTokenInput', token);
    }

    /** A new token kept, then whose it is; the member's URN is kept too. */
    async function connectWithToken(token, extra) {
      keepToken(token);
      var prof = await Publish.fetchLinkedinMemberProfile(Object.assign({ accessToken: token }, extra));
      keepAuthorUrn(prof.authorUrn);
      app.saveSettings();
      say('liConnStatus', 'Connected as ' + prof.name);
      return prof;
    }

    /** The desktop app's sign-in: the browser hands the code back, and it is exchanged at once. */
    async function signInOnDesktop(authUrl) {
      var cfg = state.settings.linkedin;
      var clientId = cfg.clientId;
      var clientSecret = cfg.clientSecret;
      say('liConnStatus', 'Waiting for browser LinkedIn authorization…');
      var callbackRes = await window.electronAPI.startLinkedinOAuth({ authUrl: authUrl });
      if (!clientSecret) {
        fill('liAuthCodeInput', callbackRes.code || '');
        throw new Error('Authorized code received — enter the client secret and click Exchange code.');
      }
      say('liConnStatus', 'Exchanging code for access token…');
      var tok = await Publish.exchangeLinkedinAuthCode({
        code: callbackRes.code,
        redirectUri: callbackRes.redirectUri,
        clientId: clientId,
        clientSecret: clientSecret
      });
      var prof = await connectWithToken(tok.accessToken);
      app.showToast('Connected LinkedIn: ' + prof.name);
      return prof;
    }

    async function startSignIn() {
      readFields();
      var authUrl = Publish.buildLinkedinOAuthUrl({ clientId: state.settings.linkedin.clientId });
      if (window.electronAPI && typeof window.electronAPI.startLinkedinOAuth === 'function') {
        return signInOnDesktop(authUrl);
      }
      app.openExternalUrl(authUrl);
      say('liConnStatus', 'Sign in on LinkedIn tab, then copy ?code= from the redirect URL and click Exchange code.');
      var code = el('liAuthCodeInput');
      if (code) code.focus();
      return { opened: true, authUrl: authUrl };
    }

    async function connect() {
      try {
        await startSignIn();
      } catch (err) {
        say('liConnStatus', why(err, 'OAuth setup needed'));
      }
    }

    async function exchangeCode() {
      readFields();
      var code = trimmed('liAuthCodeInput');
      if (!code) return say('liConnStatus', 'Paste the ?code= value first.');
      try {
        say('liConnStatus', 'Exchanging code…');
        var proxyUrl = state.settings.ghost.proxyUrl;
        var tok = await Publish.exchangeLinkedinAuthCode({
          code: code,
          clientId: state.settings.linkedin.clientId,
          clientSecret: state.settings.linkedin.clientSecret,
          proxyUrl: proxyUrl
        });
        await connectWithToken(tok.accessToken, { proxyUrl: proxyUrl });
      } catch (err) {
        say('liConnStatus', why(err, 'Exchange failed'));
      }
    }

    async function verifyToken() {
      readFields();
      try {
        say('liConnStatus', 'Verifying token…');
        var prof = await Publish.fetchLinkedinMemberProfile({
          accessToken: state.settings.linkedin.accessToken,
          proxyUrl: state.settings.ghost.proxyUrl
        });
        keepAuthorUrn(prof.authorUrn);
        app.saveSettings();
        say('liConnStatus', 'Verified: ' + prof.name + ' (' + prof.authorUrn + ')');
      } catch (err) {
        say('liConnStatus', why(err, 'Verification failed'));
      }
    }

    async function post() {
      var btn = el('liPublishDirectBtn');
      var prev = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Publishing…';
      try {
        var postedId = state.activeDocId;
        var res = await publishToLinkedin();
        renderResultLink(el('liPublishResult'), 'Posted to LinkedIn!', res.postUrl, 'View Post on LinkedIn');
        app.showToast('Published to LinkedIn');
        app.offerFinished(postedId);
      } catch (err) {
        sayFailed('liPublishResult', why(err, 'LinkedIn publish failed'));
      } finally {
        btn.disabled = false;
        btn.textContent = prev || 'Publish directly to LinkedIn';
      }
    }

    function refreshFromDraft() {
      fill('liCommentaryTextarea', Publish.formatDraftForLinkedin(app.activeDoc()).text || '');
      updateCharCounter();
    }

    var CONNECTION_FIELDS = ['blogSiteUrlInput', 'blogApiKeyInput', 'blogProxyUrlInput', 'blogStatusSelect',
      'liClientIdInput', 'liClientSecretInput', 'liAccessTokenInput', 'liAuthorUrnInput', 'liVisibilitySelect'];

    function bind() {
      CONNECTION_FIELDS.forEach(function (id) { on(id, 'change', readFields); });
      on('liOAuthConnectBtn', 'click', connect);
      on('liExchangeCodeBtn', 'click', exchangeCode);
      on('liVerifyTokenBtn', 'click', verifyToken);
      on('liAddContactBtn', 'click', addContact);
      on('liRefreshFromDraftBtn', 'click', refreshFromDraft);
      on('liCommentaryTextarea', 'input', updateCharCounter);
      on('liCopyAndOpenBtn', 'click', copyAndOpenComposer);
      on('liPublishDirectBtn', 'click', post);
    }

    return {
      bind: bind,
      readFields: readFields,
      renderResultLink: renderResultLink,
      fillImageSelect: fillImageSelect,
      showLinkedin: showLinkedin,
      publishToLinkedin: publishToLinkedin,
      copyAndOpenComposer: copyAndOpenComposer
    };
  }

  root.WriteOnPublishUi = { install: install };
})(typeof window !== 'undefined' ? window : globalThis);
