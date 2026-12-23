/*
 * Write_On page, the parts added for readers and writers (stream #259, slice H3; docs/adr/0054): in
 * Publish's third tab, the line that says when a published page is behind its draft (HE-01), the name
 * on the writer's pages, beside the typeface (HE-02), and a preview of the draft as its page, made
 * here in a frame that can run nothing, before anything is sent, as on a desk or a phone (HE-04). A UI part (docs/adr/0037):
 * app.js calls install(app) once, then bind(ties) with what it still owns of the tab: the pages as
 * the server has them, a draft's id for its page, where a result is said, and its one-change-at-a-time
 * wrapper. The rules are in pages.js.
 */
(function (root) {
  'use strict';

  var Pages = root.WriteOnPages;
  var Notes = root.WriteOnNotes;
  var Core = root.WriteOnCore;
  var Publish = root.WriteOnPublish;

  function install(app) {
    var el = app.el;
    // What app.js owns of the tab (bind), and the name as the field last showed it from the server.
    var ties = null;
    var shownName = null;

    function api() {
      return app.accountUi.account.api;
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

    /** As the tab is drawn: `kept` is the pages as the server has them, `view` what Pages.view says of the draft's page. */
    function render(kept, view) {
      el('pageStatusLine').classList.toggle('is-behind', view.behind);
      renderName(kept);
    }

    /** The name on every page and the index, at once; the result is said where the tab says its others. */
    async function saveName() {
      var kept = ties.kept();
      var res = await Pages.setName(api(), el('pageNameInput').value);
      if (!res.ok) {
        el('pageNameInput').focus();
        return app.accountUi.serverFailed(res, ties.failed);
      }
      kept.name = res.name;
      shownName = res.name;
      el('pageNameInput').value = res.name;
      return ties.say(Pages.nameSetLine(res.name, kept.handle));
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

    /**
     * The draft as its page (HE-04): the server's own page with no article, asked for by the draft's id alone,
     * around the article made here, its images from the draft (a drawing as the PNG its page would carry).
     */
    async function openPreview() {
      var doc = app.activeDoc();
      var frame = await Pages.frame(api(), ties.draftId(doc));
      if (!frame.ok) return app.accountUi.serverFailed(frame, ties.failed);
      var shown = await ties.exportDoc(doc);
      showPreview(Pages.previewDoc(frame, Notes.article(shown, Core, Publish.renderHtmlRuns)));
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

    function bind(given) {
      ties = given;
      el('pageNameBtn').addEventListener('click', ties.action(saveName));
      el('pageNameInput').addEventListener('keydown', onNameKey);
      el('pagePreviewBtn').addEventListener('click', ties.action(openPreview));
      el('pagePreviewCloseBtn').addEventListener('click', closePreview);
      el('pagePreviewDeskBtn').addEventListener('click', function () { previewAs(false); });
      el('pagePreviewPhoneBtn').addEventListener('click', function () { previewAs(true); });
    }

    return {
      bind: bind,
      render: render,
      behind: behind,
      published: published,
      /** As Publish opens: on its settings, with no preview left from before. */
      opened: function () { showPreview(null); }
    };
  }

  root.WriteOnPagesUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
