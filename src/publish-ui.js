/*
 * Write_On Publish Studio UI part (docs/adr/0037-a-ui-part-per-place.md): opening the Studio, its
 * tabs (which one it opens on: docs/adr/0065), the channel previews and the "still open" line; the
 * "Copy or save a file" tab (the copies and File's exports, FW-13); the Ghost tab (the connection and its
 * problems, the post's fields, Send); and the LinkedIn tab (the post made from the draft, its count
 * against LinkedIn's 3,000, saved mentions, signing in by OAuth, a pasted code or a pasted token,
 * Post, and Copy and open LinkedIn). The Write_On page tab is pages-ui.js. A UI part: app.js calls
 * install(app) once, then bind(). What is sent is made in publishing.js. The Ghost admin key and the
 * LinkedIn tokens stay session-only (storage-policy.js).
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Publish = root.WriteOnPublish;
  var Pages = root.WriteOnPages;
  var Brief = root.WriteOnBrief;
  var ChannelPreview = root.WriteOnChannelPreview;
  var Preflight = root.WriteOnPreflight;

  var LINKEDIN_LIMIT = 3000;
  var MENTION_URN = /^urn:li:(person|organization):[A-Za-z0-9_-]+$/;
  // Publish's ways out: each tab and its panel (the Write_On page only where it can publish).
  var PUBLISH_TABS = { file: ['pubTabFile', 'pubPanelFile'], blog: ['pubTabBlog', 'pubPanelBlog'], linkedin: ['pubTabLinkedin', 'pubPanelLinkedin'], page: ['pubTabPage', 'pubPanelPage'] };
  var BLOG_FIELDS = { siteUrl: ['blogSiteUrlInput', 'blogSiteUrlError'], adminApiKey: ['blogApiKeyInput', 'blogApiKeyError'] };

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
      renderPostButton();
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
      renderChannelPreviews();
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

    // The sign-in under way, for this session only: the state it was started with, and a code the
    // desktop app has already taken for it.
    var signIn = { state: '', code: '' };

    function hasToken() {
      return Boolean((state.settings.linkedin || {}).accessToken);
    }

    /** Post directly says what it still needs, until there is a token (FW-14). */
    function renderPostButton() {
      say('liPublishDirectBtn', hasToken() ? 'Post directly to LinkedIn' : 'Post directly (set up first)');
    }

    /** No token yet: unfold the set-up and go to its first field, in place of a post that can only fail. */
    function showSetUp() {
      var guide = el('linkedinGuideDetails');
      guide.open = true;
      say('liConnStatus', 'Posting from here needs a LinkedIn developer app, set up once. Copy & open LinkedIn composer needs none.');
      el('liClientIdInput').focus();
    }

    /** The LinkedIn tab as Publish opens: the connection as kept, and the post made from the draft. */
    function showLinkedin(doc) {
      var cfg = state.settings.linkedin || {};
      Object.keys(LINKEDIN_FIELDS).forEach(function (id) { fill(id, cfg[LINKEDIN_FIELDS[id]] || ''); });
      fill('liVisibilitySelect', cfg.visibility || 'PUBLIC');
      var guide = el('linkedinGuideDetails');
      if (guide) guide.open = false; // FW-14: the post first, what needs a developer app folded under it
      renderPostButton();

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
      app.wentOut({ kind: 'linkedin-copy' });
      return clip;
    }

    function keepToken(token) {
      state.settings.linkedin.accessToken = token;
      fill('liAccessTokenInput', token);
      renderPostButton();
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
      if (callbackRes.state !== signIn.state) throw new Error('That return isn’t from the sign-in you started here. Sign in again.');
      if (!clientSecret) {
        signIn.code = callbackRes.code || '';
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
      signIn = { state: Publish.newLinkedinState(), code: '' };
      var authUrl = Publish.buildLinkedinOAuthUrl({ clientId: state.settings.linkedin.clientId, state: signIn.state });
      if (window.electronAPI && typeof window.electronAPI.startLinkedinOAuth === 'function') {
        return signInOnDesktop(authUrl);
      }
      app.openExternalUrl(authUrl);
      say('liConnStatus', 'Sign in on LinkedIn tab, then paste the whole address it sends your browser to and click Exchange code.');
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
      var pasted = trimmed('liAuthCodeInput');
      try {
        var code = pasted && pasted === signIn.code ? pasted : Publish.linkedinCodeFrom(pasted, signIn.state);
        say('liConnStatus', 'Exchanging code…');
        var proxyUrl = state.settings.ghost.proxyUrl;
        var tok = await Publish.exchangeLinkedinAuthCode({
          code: code,
          clientId: state.settings.linkedin.clientId,
          clientSecret: state.settings.linkedin.clientSecret,
          proxyUrl: proxyUrl
        });
        signIn = { state: '', code: '' };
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
      readFields();
      if (!hasToken()) return showSetUp();
      var btn = el('liPublishDirectBtn');
      var prev = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Publishing…';
      try {
        var postedId = state.activeDocId;
        var res = await publishToLinkedin();
        renderResultLink(el('liPublishResult'), 'Posted to LinkedIn!', res.postUrl, 'View Post on LinkedIn');
        app.showToast('Published to LinkedIn');
        if (postedId === state.activeDocId) app.wentOut({ kind: 'linkedin' });
      } catch (err) {
        sayFailed('liPublishResult', why(err, 'LinkedIn publish failed'));
      } finally {
        btn.disabled = false;
        btn.textContent = prev;
      }
    }

    function refreshFromDraft() {
      fill('liCommentaryTextarea', Publish.formatDraftForLinkedin(app.activeDoc()).text || '');
      updateCharCounter();
    }

    /** A field's words, trimmed; `missing` as it is where the page has no such field. */
    function wordsOf(id, missing) {
      return el(id) ? trimmed(id) : missing;
    }

    function reveal(id, shown) {
      var node = el(id);
      if (node) node.classList.toggle('wo-hidden', !shown);
    }

    function isChecked(id) {
      var node = el(id);
      return Boolean(node) && node.checked;
    }

    /** The blog the Ghost tab sends to, as the publishing text names it: its host, or "your blog". */
    function blogName() {
      return Publish.ghostBlogName(valueOf('blogSiteUrlInput', ''));
    }

    /** Name the blog in the Ghost tab, its Send button and the draft option (slice L2). */
    function refreshBlogLabels() {
      var name = blogName();
      say('pubTabBlog', (name === 'your blog' ? 'Your blog' : name) + ' (Ghost)');
      var send = el('sendBlogBtn');
      if (send && !send.disabled) send.textContent = 'Send to ' + name;
      var status = el('blogStatusSelect');
      var draft = status ? status.querySelector('option[value="draft"]') : null;
      if (draft) draft.textContent = 'Draft on ' + name;
    }

    /** Say what is wrong with the Ghost connection under the field it concerns, and go there (ED-06 A); null clears both. */
    function showBlogFieldProblem(problem) {
      Object.keys(BLOG_FIELDS).forEach(function (field) {
        var wrong = Boolean(problem) && problem.field === field;
        var input = el(BLOG_FIELDS[field][0]);
        var note = el(BLOG_FIELDS[field][1]);
        note.textContent = wrong ? problem.message : '';
        note.classList.toggle('wo-hidden', !wrong);
        if (wrong) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
        if (wrong) input.focus();
      });
    }

    /** The CORS help only on file://, the proxy URL only where the page fetches Ghost itself (DR5b). */
    function blogHelpPlaces() {
      return Publish.blogHelpPlaces({
        protocol: location.protocol,
        electron: Boolean(window.electronAPI),
        scriptable: Boolean(window.scriptableAPI),
        hosted: app.accountUi.account.hosted
      });
    }

    function showBlogHelp() {
      var places = blogHelpPlaces();
      el('blogCorsDetails').classList.toggle('wo-hidden', !places.corsHelp);
      el('blogCorsDetails').open = false;
      ['blogAdvanced', 'blogProxyUrlRow'].forEach(function (id) { el(id).classList.toggle('wo-hidden', !places.proxyUrl); });
    }

    /** The connection as kept: the blog, its key (this session's) and the proxy, Advanced open on one in use (ED-15). */
    function fillConnection(cfg) {
      fill('blogSiteUrlInput', cfg.siteUrl || '');
      refreshBlogLabels();
      fill('blogApiKeyInput', cfg.adminApiKey || '');
      fill('blogProxyUrlInput', cfg.proxyUrl || '');
      el('blogAdvanced').open = Boolean(cfg.proxyUrl);
    }

    /** The post's fields, from what was last sent of this draft. */
    function fillPost(doc, gp, cfg) {
      fill('blogTitleInput', doc.title || 'Untitled');
      fill('blogStatusSelect', gp.status || cfg.defaultStatus || 'draft');
      fill('blogTagsInput', gp.tagsCsv || '');
      fill('blogSlugInput', gp.slug || '');
      fill('blogExcerptInput', gp.excerpt || '');
      fillImageSelect(el('blogFeatureImageSelect'), doc, doc.meta.featureImageRef || '');
    }

    /** "Update the post sent before", ticked, once there is one. */
    function showUpdateExisting(gp) {
      var hasExisting = Boolean(gp.id);
      reveal('blogUpdateExistingRow', hasExisting);
      var check = el('blogUpdateExistingCheck');
      if (check && el('blogUpdateExistingRow')) check.checked = hasExisting;
    }

    function showCorsSnippet() {
      var origin = location.origin && location.origin !== 'null' ? location.origin : '*';
      say('blogCorsSnippetCode', Publish.getGhostCorsConfigSnippet(origin));
    }

    /** The Ghost tab as Publish opens. */
    function showGhost(doc) {
      var cfg = state.settings.ghost || {};
      var gp = doc.meta.ghostPost || {};
      fillConnection(cfg);
      fillPost(doc, gp, cfg);
      showUpdateExisting(gp);
      showCorsSnippet();
      showBlogHelp();
      say('blogConnStatus', '');
      reveal('blogPublishResult', false);
    }

    /** The post sent before, where it is to be updated rather than a new one made. */
    function existingPost(o, gp) {
      var update = o.updateExisting !== undefined
        ? Boolean(o.updateExisting)
        : Boolean(gp.id && gp.updatedAt && isChecked('blogUpdateExistingCheck'));
      return update ? { id: gp.id, updatedAt: gp.updatedAt } : { id: '', updatedAt: '' };
    }

    /** The post's own fields as they are sent and then kept: each the caller's, else the tab's. */
    function postFields(o) {
      return {
        tagsCsv: o.tagsCsv !== undefined ? o.tagsCsv : trimmed('blogTagsInput'),
        slug: o.slug !== undefined ? o.slug : trimmed('blogSlugInput'),
        excerpt: o.excerpt !== undefined ? o.excerpt : trimmed('blogExcerptInput')
      };
    }

    /** Where the post goes: each the caller's, else the settings'. */
    function connection(o) {
      var kept = state.settings.ghost;
      return {
        siteUrl: o.siteUrl || kept.siteUrl,
        adminApiKey: o.adminApiKey || kept.adminApiKey,
        proxyUrl: o.proxyUrl !== undefined ? o.proxyUrl : kept.proxyUrl
      };
    }

    /** What publishing.js is asked to send: `sent` is the draft as Ghost takes it. */
    function blogRequest(o, doc, sent, fields, existing) {
      return Object.assign({ doc: sent }, connection(o), {
        title: o.title || wordsOf('blogTitleInput', doc.title),
        status: o.status || valueOf('blogStatusSelect', 'draft'),
        tagsCsv: fields.tagsCsv,
        slug: fields.slug,
        excerpt: fields.excerpt,
        featureImageRef: given(o.featureImageRef, 'blogFeatureImageSelect', doc.meta.featureImageRef),
        existingPostId: existing.id,
        updatedAt: existing.updatedAt
      });
    }

    /** What Ghost answered, kept with the draft for the next send: the draft as it is now, as Undo may have replaced its object. */
    function keepGhostPost(docId, res, fields) {
      var doc = app.draftById(docId);
      if (!doc) return;
      doc.meta.ghostPost = {
        id: res.id,
        updatedAt: res.updatedAt,
        url: res.url,
        editorUrl: res.editorUrl,
        status: res.status,
        slug: (res.post && res.post.slug) || fields.slug,
        tagsCsv: fields.tagsCsv,
        excerpt: fields.excerpt
      };
      app.saveToStorage();
    }

    async function publishToBlog(overrides, transportFn) {
      app.settleTyping();
      var doc = app.activeDoc();
      if (!doc) throw new Error('No active draft');
      readFields();
      var o = overrides || {};
      var urlField = el('blogSiteUrlInput');
      if (!(o.siteUrl || state.settings.ghost.siteUrl) && urlField) urlField.focus();
      var existing = existingPost(o, doc.meta.ghostPost || {});
      var fields = postFields(o);
      var sent = await app.exportDoc('ghost', doc); // a drawing as its PNG; the draft keeps its SVG (ADR 0048)
      var res = await Publish.publishToBlog(blogRequest(o, doc, sent, fields, existing), transportFn);
      keepGhostPost(doc.id, res, fields);
      return res;
    }

    async function testConnection() {
      readFields();
      var problem = Publish.ghostConnectionProblem(state.settings.ghost);
      showBlogFieldProblem(problem);
      say('blogConnStatus', '');
      if (problem) return;
      say('blogConnStatus', 'Connecting…');
      try {
        var res = await Publish.testBlogConnection(state.settings.ghost);
        say('blogConnStatus', 'Connected to ' + (res.siteTitle || res.url));
      } catch (err) {
        say('blogConnStatus', why(err, 'Ghost test failed'));
      }
    }

    function copyCorsSnippet() {
      var code = el('blogCorsSnippetCode');
      app.copyToClipboard(code ? code.textContent : '', 'Copied Nginx CORS config');
    }

    function copyGhostHtml() {
      var doc = app.activeDoc();
      var html = Publish.buildGhostPostHtml(doc, { title: wordsOf('blogTitleInput', doc.title) });
      app.copyToClipboard(html, 'Copied clean Ghost HTML');
    }

    /** What was sent, linked: the editor, and the live post once published. */
    function sayPosted(res, name) {
      var live = res.status === 'published';
      renderResultLink(
        el('blogPublishResult'),
        live ? 'Published to ' + name + '!' : 'Saved Draft on ' + name + '!',
        res.editorUrl,
        'Open in Ghost Editor',
        live ? res.url : '',
        live ? 'View Live Post' : ''
      );
      app.showToast(live ? 'Published to ' + name : 'Saved Ghost draft');
    }

    async function send() {
      var btn = el('sendBlogBtn');
      var name = blogName();
      btn.disabled = true;
      btn.textContent = 'Sending…';
      try {
        var postedId = state.activeDocId;
        var res = await publishToBlog();
        sayPosted(res, name);
        if (res.status === 'published' && postedId === state.activeDocId) app.wentOut({ kind: 'ghost', name: name === 'your blog' ? '' : name });
      } catch (err) {
        sayFailed('blogPublishResult', why(err, 'Ghost publish failed'));
      } finally {
        btn.disabled = false;
        refreshBlogLabels();
      }
    }

    /**
     * Publish Studio's channel previews (issue #42, CM8; src/channel-preview.js): where the title,
     * excerpt, post and opening get cut off, with counts, while the draft has the checks on.
     */
    function renderChannelPreviews() {
      var doc = app.activeDoc();
      var on = Brief.checksOn(doc.meta);
      el('publishPreviews').classList.toggle('wo-hidden', !on);
      var list = el('publishPreviewsList');
      list.innerHTML = '';
      if (!on) return;
      var result = ChannelPreview.previews({
        title: el('blogTitleInput').value.trim() || doc.title,
        excerpt: el('blogExcerptInput').value,
        linkedin: el('liCommentaryTextarea').value,
        opening: ChannelPreview.opening(app.bodyParagraphs(doc)),
        brief: Brief.forChecks(doc.meta)
      });
      var oneThing = el('publishPreviewsOneThing');
      oneThing.textContent = result.oneThing ? 'Your one thing: ' + result.oneThing : '';
      oneThing.classList.toggle('wo-hidden', !result.oneThing);
      result.channels.forEach(function (channel) { list.appendChild(channelPreviewNode(channel)); });
    }

    function previewRow(p) {
      var row = document.createElement('div');
      row.className = 'wo-preview-part';
      row.setAttribute('data-part', p.id);
      row.setAttribute('data-cut', String(p.cut));
      row.setAttribute('data-over', String(Boolean(p.over)));
      [['wo-preview-label', p.label], ['wo-preview-text', p.shown], ['wo-preview-count', ChannelPreview.note(p)]]
        .forEach(function (bit) {
          var span = document.createElement('span');
          span.className = bit[0];
          span.textContent = bit[1];
          row.appendChild(span);
        });
      return row;
    }

    /** One channel's places, as the Studio and a linked copy's card show them. */
    function channelPreviewNode(channel) {
      var section = document.createElement('section');
      section.className = 'wo-preview-channel';
      section.setAttribute('data-channel', channel.id);
      var heading = document.createElement('h4');
      heading.textContent = channel.label;
      section.appendChild(heading);
      channel.parts.forEach(function (p) { section.appendChild(previewRow(p)); });
      return section;
    }

    /** The previews again after the brief changes, while Publish Studio is open beneath it. */
    function refreshChannelPreviewsIfOpen() {
      if (!el('publishModal').classList.contains('wo-hidden')) renderChannelPreviews();
    }

    /** Fold or unfold the list under the line above Send. */
    function foldPublishPreflight(folded) {
      el('publishPreflightMore').classList.toggle('wo-hidden', folded);
      el('publishPreflightReviewBtn').setAttribute('aria-expanded', String(!folded));
    }

    /** Publish Studio's line of what is still open, above Send, while anything is (DR5); Review unfolds the list. */
    function renderPublishPreflight(doc) {
      var items = app.preflightItems(doc);
      el('publishPreflight').classList.toggle('wo-hidden', !items.length);
      el('publishPreflightSummary').textContent = Preflight.line(items);
      app.renderPreflightList('publishPreflightList', items, 'publishModal');
      foldPublishPreflight(true);
    }

    function switchPublishTab(tab) {
      var name = isTab(tab) ? tab : 'file';
      Object.keys(PUBLISH_TABS).forEach(function (each) {
        var ids = PUBLISH_TABS[each];
        if (el(ids[0])) el(ids[0]).classList.toggle('is-active', each === name);
        reveal(ids[1], each === name);
      });
      var dock = document.querySelector('#' + PUBLISH_TABS[name][1] + ' .wo-publish-dock');
      if (dock && el('publishPreflight')) dock.insertBefore(el('publishPreflight'), dock.firstChild);
    }

    function isTab(name) {
      return Object.prototype.hasOwnProperty.call(PUBLISH_TABS, name);
    }

    function pageOffered() {
      return Pages.available(app.accountUi.account);
    }

    /** The tab last used on this device, while it can still be shown; else none. */
    function lastUsed() {
      var kept = state.settings.publishTab;
      if (!isTab(kept)) return '';
      return kept === 'page' && !pageOffered() ? '' : kept;
    }

    /** Keep the tab the writer chose, for the next time Publish opens (this device's settings). */
    function keepTab(name) {
      if (state.settings.publishTab === name) return;
      state.settings.publishTab = name;
      app.saveSettings();
    }

    /**
     * The tab Publish opens on (FW-13 and HO-12; docs/adr/0065), the first of these that applies:
     * 1. the way out that was asked for by name (LinkedIn from the palette, a file from a finished page),
     *    the page only where it can publish;
     * 2. for Publish… itself (which asks for 'blog'): the Write_On page tab where this draft has a page, or
     *    a signed-in writer has an @name and no blog (app.pageFirst, pages-ui.js);
     * 3. the tab last used;
     * 4. "Copy or save a file", which needs no set-up.
     */
    function tabToShow(wanted) {
      var offered = pageOffered();
      if (wanted === 'ghost') return 'blog'; // "Publish to your blog", by name (OQ-11): 'blog' alone is Publish… itself
      if (isTab(wanted) && wanted !== 'blog' && (wanted !== 'page' || offered)) return wanted;
      if (offered && app.pageFirst()) return 'page';
      return lastUsed() || 'file';
    }

    /** The line at the foot of the file tab: what every copy and file holds, and how long it is. */
    function showFileTab(doc) {
      var words = Core.computeDocumentStats(doc).activeWords;
      say('fileSendsLine', 'Every one sends the text as it will print: ' + words.toLocaleString('en-GB') + (words === 1 ? ' word' : ' words') +
        '. Ghosted words, takes not showing and Overflow stay here.');
      foldMoreFormats(true);
    }

    function foldMoreFormats(folded) {
      reveal('fileMoreFormats', !folded);
      el('fileMoreBtn').setAttribute('aria-expanded', String(!folded));
    }

    /** A copy or a file from the first tab: the dialog closes, and the message says what went out. */
    function leaveWith(run) {
      return function () {
        app.modal.close('publishModal');
        return run();
      };
    }

    // Whether the writer has chosen a tab since Publish opened: the dialog then stays where they put it.
    var tabChosen = false;

    /** Still as the dialog opened: no tab chosen, and nothing in Ghost's form being used. */
    function asOpened() {
      return !tabChosen && !el('pubPanelBlog').contains(document.activeElement);
    }

    function openPublishModal(defaultTab) {
      app.settleTyping();
      var doc = app.activeDoc();
      if (!doc) return;
      app.modal.closePopovers();
      showFileTab(doc);
      showGhost(doc);
      showLinkedin(doc);
      renderPublishPreflight(doc);
      var listed = app.openPagePanel();
      tabChosen = false;
      switchPublishTab(tabToShow(defaultTab));
      // The list of my pages may say this draft has a page, or the writer an @name: the tab follows it once (HO-12).
      if (listed) listed.then(function () { if (asOpened()) switchPublishTab(tabToShow(defaultTab)); });
      if (el('publishModal')) app.modal.open('publishModal', document.activeElement);
    }

    var CONNECTION_FIELDS = ['blogSiteUrlInput', 'blogApiKeyInput', 'blogProxyUrlInput', 'blogStatusSelect',
      'liClientIdInput', 'liClientSecretInput', 'liAccessTokenInput', 'liAuthorUrnInput', 'liVisibilitySelect'];

    function bindStudio() {
      on('closePublishModalBtn', 'click', function () { app.modal.close('publishModal'); });
      Object.keys(PUBLISH_TABS).forEach(function (name) {
        on(PUBLISH_TABS[name][0], 'click', function () {
          tabChosen = true;
          keepTab(name);
          switchPublishTab(name);
        });
      });
      on('publishPreflightReviewBtn', 'click', function () {
        foldPublishPreflight(el('publishPreflightReviewBtn').getAttribute('aria-expanded') === 'true');
      });
      on('publishPreflightGoBtn', 'click', function () {
        el('publishPreflight').classList.add('wo-hidden');
        el('publishHeading').focus();
      });
    }

    function bindFileTab() {
      on('fileCopyTextBtn', 'click', leaveWith(app.copyText));
      on('fileCopyMdBtn', 'click', leaveWith(app.copyMarkdown));
      on('fileMoreBtn', 'click', function () {
        foldMoreFormats(el('fileMoreBtn').getAttribute('aria-expanded') === 'true');
      });
      Array.prototype.forEach.call(el('pubPanelFile').querySelectorAll('[data-export]'), function (btn) {
        btn.addEventListener('click', leaveWith(function () { return app.exportDraft(btn.getAttribute('data-export')); }));
      });
    }

    function bindGhost() {
      on('blogSiteUrlInput', 'input', refreshBlogLabels);
      Object.keys(BLOG_FIELDS).forEach(function (field) {
        on(BLOG_FIELDS[field][0], 'input', function () { showBlogFieldProblem(null); });
      });
      on('testBlogBtn', 'click', testConnection);
      on('copyBlogCorsBtn', 'click', copyCorsSnippet);
      on('copyBlogHtmlBtn', 'click', copyGhostHtml);
      on('sendBlogBtn', 'click', send);
    }

    function bind() {
      app.fields.whenListsCome(renderMentionChips);
      bindStudio();
      bindFileTab();
      bindGhost();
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
      open: openPublishModal,
      blogHelpPlaces: blogHelpPlaces,
      publishToBlog: publishToBlog,
      publishToLinkedin: publishToLinkedin,
      copyAndOpenComposer: copyAndOpenComposer,
      renderChannelPreviews: renderChannelPreviews,
      refreshChannelPreviewsIfOpen: refreshChannelPreviewsIfOpen,
      channelPreviewNode: channelPreviewNode
    };
  }

  root.WriteOnPublishUi = { install: install };
})(typeof window !== 'undefined' ? window : globalThis);
