/*
 * Write_On page (issue #158, PP1 and PP2; docs/adr/0023, 0024; logic in src/pages.js): Publish's
 * third tab, on the hosted app with someone signed in. The @name is claimed at the first publish; the
 * page's address shows with a copy button; Publish again and Unpublish; its images go with it. PP2:
 * "Hide from search engines", changing the page's address or the @name (old ones lead on), and the
 * list of my pages. PP3 (docs/adr/0025): the index of my pages at /@name, with its feed, off until
 * turned on. PP5 (docs/adr/0028): the typeface of every page and the index, kept with the account, here
 * and in the account's settings. Stream #259, slice H3 (docs/adr/0054), for readers and writers: the
 * line that says when a published page is behind its draft (HE-01), the name on the writer's pages
 * (HE-02), and a preview of the draft as its page, made here in a frame that can run nothing, before
 * anything is sent, as on a desk or a phone (HE-04). Nothing is sent until a control is used, and only
 * to this app's own server. Slice H5 (docs/adr/0061): Publish opens on this tab for a draft that has a page,
 * or a writer with an @name and no blog (HO-12); before a draft's first publish the tab says where its
 * page will be, its last part the writer's to change (HO-13); and a draft is synced once before its first
 * publish, so its page is kept under the id every device knows it by. Slice Q5: the preview asks the server nothing
 * (the pages' shell is in the build, WriteOnPageShell: OQ-14), and a first publish at one of the writer's own old
 * addresses is asked about first (OQ-13). Opened as a file, as the desktop app or signed out, the tab doesn't show
 * and nothing is asked. A UI part (docs/adr/0037): app.js calls install(app) once, then bind().
 */
(function (root) {
  'use strict';

  var Pages = root.WriteOnPages;
  var Notes = root.WriteOnNotes;
  var Drawings = root.WriteOnDrawings;
  var Core = root.WriteOnCore;
  var Publish = root.WriteOnPublish;
  var DraftLists = root.WriteOnDraftLists;
  var Sync = root.WriteOnSync;

  var TYPEFACE_SAMPLE = 'Words on the page, and a note in the margin.';
  var PAGE_CONTROLS = ['pagePublishBtn', 'pageUnpublishBtn', 'pageHideCheck', 'pageSlugBtn', 'pageRenameBtn', 'pageIndexCheck', 'pageTypefaceRow', 'pageNameBtn', 'pagePreviewBtn'];

  function install(app) {
    var el = app.el;
    // My pages as the server has them, and the name as the field last showed it from the server.
    var pagesKept = { handle: null, name: '', index: false, typeface: 'serif', pages: [], oldSlugs: [] };
    var shownName = null;
    // The last part of a new page's address as the writer typed it, and the draft it was typed for (HO-13).
    var chosen = { docId: null, slug: null };

    function account() {
      return app.accountUi.account;
    }

    /** The draft's article as a publish sends it: its images by their ids in the draft. */
    function articleSent(doc) {
      return Notes.article(doc, Core, Publish.renderHtmlRuns, { keepImageRefs: true });
    }

    /** Whether the draft has changed since its page was published (HE-01). */
    function behind(doc) {
      return Boolean(doc) && Pages.behind(doc, articleSent(doc));
    }

    /** After a publish: the mark of what was sent is kept with the draft, on this device and with the account. */
    function published(doc) {
      Pages.sent(doc, articleSent(doc));
      return app.saveToStorage();
    }

    /** The name's field: shown once there is an @name; what the server has, unless something else is being typed. */
    function renderName(kept) {
      ['pageNameRow', 'pageNameNote'].forEach(function (id) { el(id).classList.toggle('wo-hidden', !kept.handle); });
      if (kept.name === shownName) return;
      shownName = kept.name;
      el('pageNameInput').value = kept.name;
    }

    /** As the tab is drawn: what its parts for readers show of `view`, which Pages.view says of the draft's page. */
    function renderReaderParts(view) {
      el('pageStatusLine').classList.toggle('is-behind', view.behind);
      renderName(pagesKept);
    }

    /** The name on every page and the index, at once; the result is said where the tab says its others. */
    async function saveName() {
      var res = await Pages.setName(account().api, el('pageNameInput').value);
      if (!res.ok) {
        el('pageNameInput').focus();
        return app.accountUi.serverFailed(res, onPagePanel);
      }
      pagesKept.name = res.name;
      shownName = res.name;
      el('pageNameInput').value = res.name;
      return pageResult(Pages.nameSetLine(res.name, pagesKept.handle));
    }

    /** The frame a preview is shown in: no script, no forms, an origin of its own; made for each preview. */
    function previewFrame(html) {
      var frame = document.createElement('iframe');
      frame.id = 'pagePreviewFrame';
      frame.className = 'wo-page-preview-frame';
      frame.setAttribute('sandbox', '');
      frame.setAttribute('referrerpolicy', 'no-referrer');
      frame.title = 'This draft as its page';
      frame.setAttribute('srcdoc', html);
      return frame;
    }

    /** The preview shown with `html` as its page, or put away (null): the frame leaves the document with it. */
    function showPreview(html) {
      var on = html !== null;
      el('pubPanelPage').classList.toggle('is-previewing', on);
      el('pagePreview').classList.toggle('wo-hidden', !on);
      el('pagePreviewBtn').classList.toggle('wo-hidden', on);
      el('pagePreviewStage').replaceChildren.apply(el('pagePreviewStage'), on ? [previewFrame(html)] : []);
    }

    /** The app's own stylesheet, which embeds the typefaces a page may be set in. */
    function appCss() {
      return Array.prototype.map.call(document.querySelectorAll('head style'), function (style) { return style.textContent; }).join('\n');
    }

    /**
     * The draft as its page (HE-04, OQ-14): the pages' own shell, which the build carries (WriteOnPageShell), headed
     * from what the server last said of my pages, around the article made here, its images from the draft (a drawing
     * as its page would carry it: the SVG the page turns for a dark page, around its PNG; Q6, ADR 0077) and its
     * typeface from the app's own files. Nothing is asked of the server.
     */
    async function openPreview() {
      var doc = app.activeDoc();
      var shown = await app.exportDoc('page', doc);
      var made = Pages.previewDoc(root.WriteOnPageShell, pagesKept, { page: activePage(), origin: location.origin, now: Date.now(), css: appCss(),
        images: (shown.meta || {}).images, pictures: Drawings.pagePictures(doc) }, Notes.article(shown, Core, Publish.renderScreenRuns));
      var address = Pages.previewAddress(activePage(), location.origin, addressShown());
      el('pagePreviewAddress').textContent = address;
      el('pagePreviewAddress').classList.toggle('wo-hidden', !address);
      showPreview(made.html);
      el('pagePreviewFaceNote').classList.toggle('wo-hidden', made.faceShown);
      return el('pagePreviewHeading').focus();
    }

    /** The preview as on a desk (the notes in the margin) or as on a phone. */
    function previewAs(phone) {
      el('pagePreview').classList.toggle('is-phone', phone);
      el('pagePreviewDeskBtn').setAttribute('aria-pressed', String(!phone));
      el('pagePreviewPhoneBtn').setAttribute('aria-pressed', String(phone));
    }

    function closePreview() {
      showPreview(null);
      el('pagePreviewBtn').focus();
    }

    function onNameKey(e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      el('pageNameBtn').click();
    }

    /** What the server says of my pages, kept for the tab and the account's settings. */
    function keepPagesLoaded(res) {
      pagesKept = { handle: res.handle, name: res.name, index: res.index, typeface: res.typeface, pages: res.pages, oldSlugs: res.oldSlugs, site: res.site, siteFor: res.siteFor };
    }

    /** A radio per typeface, named and previewed in its own face (the app embeds each), built once (PP5). */
    function buildTypefaceChoices(boxId, name) {
      var box = el(boxId);
      if (box.childElementCount) return;
      Pages.TYPEFACES.forEach(function (face) {
        var label = document.createElement('label');
        label.className = 'wo-typeface-choice';
        var input = document.createElement('input');
        input.type = 'radio';
        input.name = name;
        input.value = face.id;
        var text = app.draftSpan('wo-typeface-text', '');
        var sample = app.draftSpan('wo-typeface-sample', TYPEFACE_SAMPLE);
        sample.style.fontFamily = face.family;
        text.append(app.draftSpan('wo-typeface-name', face.label), sample, app.draftSpan('wo-typeface-note', face.note));
        label.append(input, text);
        box.append(label);
      });
    }

    function renderTypefaceChoices(boxId) {
      Array.prototype.forEach.call(el(boxId).querySelectorAll('input'), function (input) { input.checked = input.value === pagesKept.typeface; });
    }

    /** The typeface's line once it is set: the face's name, as the setting shows it. */
    function typefaceSetLine(id) {
      var face = Pages.TYPEFACES.filter(function (f) { return f.id === id; })[0];
      var name = id === 'serif' ? 'the reader’s own serif' : face.label;
      return 'Your pages and index are now set in ' + name + '.';
    }

    /** Sets my pages' typeface; either place shows what the server now has, and the line goes where it was asked. */
    async function changeTypeface(id, say) {
      var res = await Pages.setTypeface(account().api, id);
      if (res.ok) pagesKept.typeface = res.typeface;
      renderTypefaceChoices('pageTypefaceChoices');
      renderAccountTypeface();
      if (!res.ok && res.signedOut) app.accountUi.serverSignedOut();
      say(res.ok ? typefaceSetLine(res.typeface) : res.message);
    }

    /** In the account's settings, on the hosted app: the typeface once there is an @name, else where it starts. */
    function renderAccountTypeface() {
      var loaded = Boolean(app.state.accountPagesLoaded);
      el('accountPagesHeading').classList.toggle('wo-hidden', !loaded);
      el('accountTypefaceRow').classList.toggle('wo-hidden', !(loaded && pagesKept.handle));
      el('accountTypefaceNone').classList.toggle('wo-hidden', !loaded || Boolean(pagesKept.handle));
      renderTypefaceChoices('accountTypefaceChoices');
    }

    /** As the account's settings show: my pages' typeface, from the server, where pages can be published. */
    function loadAccountPages() {
      app.state.accountPagesLoaded = false;
      renderAccountTypeface();
      if (!Pages.available(account())) return null;
      buildTypefaceChoices('accountTypefaceChoices', 'accountTypeface');
      app.state.accountPagesReady = Pages.load(account().api).then(function (res) {
        if (res.ok) keepPagesLoaded(res);
        app.state.accountPagesLoaded = res.ok;
        renderAccountTypeface();
        app.hosted.renderHolds();
      });
      return app.state.accountPagesReady;
    }

    /** The id a draft's page is kept under: the server's once synced, so every device keeps one address (Pages.idFor). */
    function pageDraftId(doc) {
      var entry = Sync.book(app.accountUi.syncBooks(), account().user.id).map[doc.id];
      return Pages.idFor(pagesKept.pages, entry ? entry.id : doc.id, doc.id);
    }

    function pageResult(message) {
      el('pagePublishResult').textContent = message || '';
      el('pagePublishResult').classList.toggle('wo-hidden', !message);
    }

    /** The draft among this device's (not deleted) whose page is kept under `draftId`, if it is here (HO-01). */
    function draftOfPage(draftId) {
      if (!account().user) return null;
      return DraftLists.live(app.state.docs).filter(function (d) { return pageDraftId(d) === draftId; })[0] || null;
    }

    function renderPageList() {
      app.hostedUi.pageList.render(Pages.listView(pagesKept.pages, location.origin, draftOfPage));
    }

    /** The draft's page as kept, or null before its first publish. */
    function activePage() {
      var doc = app.activeDoc();
      return doc ? Pages.pageOf(pagesKept.pages, pageDraftId(doc)) : null;
    }

    /** Where the open draft's page will be, before its first publish: Pages.newAddress, from what is kept and typed. */
    function addressShown() {
      var doc = app.activeDoc();
      return Pages.newAddress(pagesKept, doc, { origin: location.origin, typed: el('pageHandleInput').value, chosen: chosen.docId === doc.id ? chosen.slug : null });
    }

    /** What is wrong with the new page's address, under its field; '' takes it away. */
    function showAddressProblem(message) {
      el('pageNewSlugProblem').textContent = message;
      el('pageNewSlugProblem').classList.toggle('wo-hidden', !message);
      el('pageNewSlugInput').setAttribute('aria-invalid', String(Boolean(message)));
    }

    /** The question before a first publish at one of my own old addresses (OQ-13); '' takes it away. */
    function askOldAddress(question) {
      el('pageOldAddressQuestion').textContent = question;
      el('pageOldAddressAsk').classList.toggle('wo-hidden', !question);
      if (question) el('pageOldAddressNoBtn').focus();
    }

    /** Another address, then: the question goes and the field takes the focus. */
    function keepOldAddress() {
      askOldAddress('');
      el('pageNewSlugInput').focus();
    }

    /** The address a new page will have (HO-13): shown until the draft has a page, its last part as typed or as its title gives. */
    function renderNewAddress(page) {
      askOldAddress('');
      ['pageNewAddressRow', 'pageNewSlugNote'].forEach(function (id) { el(id).classList.toggle('wo-hidden', Boolean(page)); });
      if (page) return showAddressProblem('');
      var v = addressShown();
      el('pageNewAddressPrefix').textContent = v.prefix;
      if (el('pageNewSlugInput').value !== v.slug) el('pageNewSlugInput').value = v.slug;
      el('pageNewSlugNote').textContent = v.note;
      return showAddressProblem(v.problem);
    }

    /** The last part, typed: kept for this draft, and checked as it is typed. */
    function onNewSlugTyped() {
      chosen = { docId: app.activeDoc().id, slug: el('pageNewSlugInput').value };
      renderNewAddress(null);
    }

    /** The address refused, by its form here or by the server: said under its field, which takes the focus. */
    function addressRefused(message) {
      showAddressProblem(message);
      el('pageNewSlugInput').focus();
      return false;
    }

    /** Whether Publish opens on this tab (HO-12): Pages.startsOnPage, of the open draft and what is kept. */
    function opensFirst() {
      if (!Pages.available(account())) return false;
      var doc = app.activeDoc();
      return Pages.startsOnPage({ available: true, page: activePage(), marked: Boolean(Pages.metaFields(doc.meta).pageMark),
        handle: pagesKept.handle, blog: Boolean(app.state.settings.ghost.siteUrl) });
    }

    /** The Publish… button says the page too, where one can be published (HO-12). */
    function renderPublishButton() {
      ['publishModalBtn', 'mobilePublishBtn'].forEach(function (id) {
        el(id).setAttribute('title', Pages.publishTitle(Pages.available(account()), el(id).getAttribute('title')));
      });
    }

    /** Hide from search engines, the address and the @name: what the page now has. */
    function renderPageSettings(page) {
      if (page) el('pageHideCheck').checked = page.hideFromSearch;
      if (page) el('pageSlugInput').value = page.slug;
      el('pageSlugDetails').classList.toggle('wo-hidden', !page);
      el('pageRenameDetails').classList.toggle('wo-hidden', !pagesKept.handle);
      el('pageRenameInput').placeholder = pagesKept.handle || '';
    }

    /** The typeface of my pages: shown once there is an @name, as the index is. */
    function renderPageTypeface() {
      el('pageTypefaceRow').classList.toggle('wo-hidden', !pagesKept.handle);
      renderTypefaceChoices('pageTypefaceChoices');
    }

    /** The index of my pages: shown once there is an @name; its address and feed while on. */
    function renderPageIndex() {
      var v = Pages.indexView(pagesKept.handle, pagesKept.index, location.origin, pagesKept.site);
      ['pageIndexRow', 'pageIndexNote'].forEach(function (id) { el(id).classList.toggle('wo-hidden', !v.show); });
      el('pageIndexCheck').checked = v.on;
      el('pageIndexLinks').classList.toggle('wo-hidden', !v.on);
      el('pageIndexLink').textContent = v.address;
      el('pageIndexLink').setAttribute('href', v.address || '#');
      el('pageFeedLink').setAttribute('href', v.feed || '#');
    }

    function renderPagePanel() {
      var page = activePage();
      var v = Pages.view(page, location.origin, behind(app.activeDoc()));
      renderReaderParts(v);
      ['pageHandleRow', 'pageHandleNote'].forEach(function (id) { el(id).classList.toggle('wo-hidden', Boolean(pagesKept.handle)); });
      el('pageStatusLine').textContent = v.line;
      el('pageAddressRow').classList.toggle('wo-hidden', !v.address);
      el('pageAddressLink').textContent = v.address;
      if (v.address) el('pageAddressLink').setAttribute('href', v.address);
      renderNewAddress(page);
      el('pagePublishBtn').textContent = v.publish;
      el('pageUnpublishBtn').classList.toggle('wo-hidden', !v.canUnpublish);
      renderPageSettings(page);
      renderPageTypeface();
      renderPageIndex();
      renderPageList();
    }

    function onPagePanel(res) {
      pageResult(res.message);
    }

    /** As Publish opens: the tab only where it can publish, then the @name and pages from the server. */
    function openPagePanel() {
      var on = Pages.available(account());
      el('pubTabPage').classList.toggle('wo-hidden', !on);
      pageResult('');
      if (!on) return null;
      showPreview(null);
      el('pageHideCheck').checked = false;
      buildTypefaceChoices('pageTypefaceChoices', 'pageTypeface');
      renderPagePanel();
      app.state.pagesReady = Pages.load(account().api).then(function (res) {
        if (!res.ok) return app.accountUi.serverFailed(res, onPagePanel);
        keepPagesLoaded(res);
        return renderPagePanel();
      });
      return app.state.pagesReady;
    }

    function keepPage(page, message) {
      pagesKept.oldSlugs = Pages.oldSlugsAfter(pagesKept, page);
      pagesKept.pages = [page].concat(pagesKept.pages.filter(function (p) { return p.draftId !== page.draftId; }));
      renderPagePanel();
      pageResult(message);
    }

    async function claimHandleFirst() {
      if (pagesKept.handle) return true;
      var res = await Pages.claim(account().api, el('pageHandleInput').value);
      if (!res.ok) {
        el('pageHandleInput').focus();
        return app.accountUi.serverFailed(res, onPagePanel);
      }
      pagesKept.handle = res.handle;
      pagesKept.site = res.site;
      return true;
    }

    /**
     * The draft once the account has it: a draft never synced is synced first, so its page is kept under the id
     * every device knows it by and no other device publishes a second page. A sync may replace the draft's object:
     * the one now among the drafts is given. Where the sync couldn't be made, the draft as it is (Pages.idFor).
     */
    async function syncedFirst(doc) {
      if (Sync.book(app.accountUi.syncBooks(), account().user.id).map[doc.id]) return doc;
      await app.accountUi.syncNow();
      return app.state.docs.filter(function (d) { return d.id === doc.id; })[0] || doc;
    }

    /** A publish that failed: what the server refused of the address goes under its field, anything else where the tab says its results. */
    function publishFailed(res) {
      if (res.about !== 'address') return app.accountUi.serverFailed(res, onPagePanel);
      renderPagePanel();
      return addressRefused(res.message);
    }

    /**
     * Publishes `draft`, hidden from search engines or not, at `slug` if it is its first publish (a page stays where it
     * is); `takeOld` when the writer has said that one of their own old addresses is to lead here now (OQ-13).
     */
    async function publishPage(draft, hide, slug, takeOld) {
      if (!draft || !(await claimHandleFirst())) return;
      var doc = await syncedFirst(draft);
      var sent = await app.exportDoc('page', doc);
      var article = Notes.article(sent, Core, Publish.renderHtmlRuns, { keepImageRefs: true });
      var res = await Pages.publish(account().api, Pages.body(sent, article, pageDraftId(doc), { hideFromSearch: hide, slug: slug, takeOld: takeOld, drawings: Drawings.pagePictures(doc) }));
      if (!res.ok) return publishFailed(res);
      chosen = { docId: null, slug: null };
      // Undo may have replaced the draft's object while the publish was away (stream #188): the one now among the drafts is marked.
      await published(app.draftById(doc.id) || doc);
      keepPage(res.page, Pages.publishedLine(res.created, res.plainDrawings));
      if (doc.id === app.state.activeDocId) app.wentOut({ kind: 'page' }); // the end is offered after a publish (FW-15, ADR 0065)
    }

    /**
     * The open draft: at the address shown for a first publish, which is checked before anything is sent, the @name
     * included. One of my own old addresses is asked about first (OQ-13), and taken only once `agreed`.
     */
    function publishOpenDraft(agreed) {
      var page = activePage();
      var shown = page ? { slug: page.slug, problem: '', old: '' } : addressShown();
      if (shown.problem) return addressRefused(shown.problem);
      if (shown.old && agreed !== true) return askOldAddress(shown.old);
      return publishPage(app.activeDoc(), el('pageHideCheck').checked, shown.slug, Boolean(shown.old));
    }

    async function unpublishPage(draftId) {
      var res = await Pages.unpublish(account().api, draftId);
      if (!res.ok) return app.accountUi.serverFailed(res, onPagePanel);
      keepPage(res.page, Pages.unpublishedLine(Boolean(draftOfPage(draftId))));
    }

    function unpublishOpenDraft() {
      return unpublishPage(pageDraftId(app.activeDoc()));
    }

    /** A row of Your pages (HO-01): its page taken down, or published again from its draft with the search setting it has. */
    function pageRowAction(kind, draftId) {
      return pageAction(function () {
        if (kind === 'unpublish') return unpublishPage(draftId);
        var page = Pages.pageOf(pagesKept.pages, draftId);
        return publishPage(draftOfPage(draftId), page.hideFromSearch, page.slug);
      })();
    }

    /** A published page's address or search setting changed at once; before its first publish, the setting goes with it. */
    async function changePage(wanted, message) {
      var page = activePage();
      if (!page) return;
      var res = await Pages.change(account().api, page.draftId, Object.assign({ slug: page.slug, hideFromSearch: page.hideFromSearch }, wanted));
      if (!res.ok) {
        renderPagePanel();
        return app.accountUi.serverFailed(res, onPagePanel);
      }
      keepPage(res.page, message);
    }

    function changeHidden() {
      var hide = el('pageHideCheck').checked;
      return changePage({ hideFromSearch: hide }, hide ? 'Hidden from search engines.' : 'Search engines may list it.');
    }

    function changeAddress() {
      return changePage({ slug: el('pageSlugInput').value }, 'Address changed. The old one sends readers to the new.');
    }

    /** A new @name: every page moves to it, so the list is read again. */
    async function renameHandle() {
      var res = await Pages.claim(account().api, el('pageRenameInput').value);
      if (!res.ok) {
        el('pageRenameInput').focus();
        return app.accountUi.serverFailed(res, onPagePanel);
      }
      var loaded = await Pages.load(account().api);
      if (!loaded.ok) return app.accountUi.serverFailed(loaded, onPagePanel);
      keepPagesLoaded(loaded);
      el('pageRenameInput').value = '';
      renderPagePanel();
      pageResult('Your @name is now @' + res.handle + '. Old addresses send readers on.');
    }

    /** The index of my pages on or off, at once. */
    async function changeIndex() {
      var res = await Pages.setIndex(account().api, el('pageIndexCheck').checked);
      if (!res.ok) {
        renderPageIndex();
        return app.accountUi.serverFailed(res, onPagePanel);
      }
      pagesKept.index = res.index;
      renderPageIndex();
      pageResult(res.index ? 'Your index is on: anyone can see your published pages listed at its address.' : 'Your index is off: your pages are reached only by their links.');
    }

    /** One change at a time: the controls wait while it is sent. */
    function pageAction(fn) {
      return function () {
        PAGE_CONTROLS.forEach(function (id) { el(id).disabled = true; });
        pageResult('');
        app.state.pageSent = Promise.resolve(fn()).finally(function () {
          PAGE_CONTROLS.forEach(function (id) { el(id).disabled = false; });
        });
        return app.state.pageSent;
      };
    }

    function bind() {
      el('pagePublishBtn').addEventListener('click', pageAction(publishOpenDraft));
      el('pageUnpublishBtn').addEventListener('click', pageAction(unpublishOpenDraft));
      app.hostedUi.pageList.bind(pageRowAction);
      el('pageHideCheck').addEventListener('change', pageAction(changeHidden));
      el('pageSlugBtn').addEventListener('click', pageAction(changeAddress));
      el('pageRenameBtn').addEventListener('click', pageAction(renameHandle));
      el('pageIndexCheck').addEventListener('change', pageAction(changeIndex));
      el('pageTypefaceChoices').addEventListener('change', function (e) {
        return pageAction(function () { return changeTypeface(e.target.value, pageResult); })();
      });
      el('accountTypefaceChoices').addEventListener('change', function (e) {
        el('accountTypefaceRow').disabled = true;
        app.state.accountTypefaceSent = changeTypeface(e.target.value, app.accountUi.sayPagesTypeface).finally(function () { el('accountTypefaceRow').disabled = false; });
      });
      el('pageCopyBtn').addEventListener('click', function () { app.copyToClipboard(el('pageAddressLink').textContent, 'Address copied'); });
      el('pageNameBtn').addEventListener('click', pageAction(saveName));
      el('pageNameInput').addEventListener('keydown', onNameKey);
      el('pagePreviewBtn').addEventListener('click', pageAction(openPreview));
      el('pagePreviewCloseBtn').addEventListener('click', closePreview);
      el('pagePreviewDeskBtn').addEventListener('click', function () { previewAs(false); });
      el('pagePreviewPhoneBtn').addEventListener('click', function () { previewAs(true); });
      el('pageNewSlugInput').addEventListener('input', onNewSlugTyped);
      el('pageOldAddressNoBtn').addEventListener('click', keepOldAddress);
      el('pageOldAddressYesBtn').addEventListener('click', pageAction(function () { return publishOpenDraft(true); }));
      el('pageHandleInput').addEventListener('input', function () { renderNewAddress(activePage()); });
    }

    return {
      bind: bind,
      open: openPagePanel,
      opensFirst: opensFirst,
      renderPublishButton: renderPublishButton,
      loadAccount: loadAccountPages,
      /** My pages as the server last said, or null before the account's settings have read them. */
      held: function () { return app.state.accountPagesLoaded ? pagesKept : null; }
    };
  }

  root.WriteOnPagesUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
