/*
 * Write_On Publish UI part (docs/adr/0037-a-ui-part-per-place.md): the dialog that makes a draft a
 * drafti.ng page, opened only where one can be (the hosted app, signed in), with the channel previews
 * and the "still open" line. The page tab itself is pages-ui.js. Posting to Ghost and LinkedIn was cut
 * (docs/CUT.md): nothing is posted elsewhere. A UI part: app.js calls install(app) once, then bind().
 */
(function (root) {
  'use strict';

  var Publish = root.WriteOnPublish;
  var Pages = root.WriteOnPages;
  var Brief = root.WriteOnBrief;
  var ChannelPreview = root.WriteOnChannelPreview;
  var Preflight = root.WriteOnPreflight;

  function install(app) {
    var el = app.el;

    function on(id, type, run) {
      var node = el(id);
      if (node) node.addEventListener(type, run);
    }

    /**
     * Publish's channel previews (issue #42, CM8; src/channel-preview.js): where the title,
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
        title: doc.title,
        linkedin: Publish.formatDraftForLinkedin(doc).text,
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

    /** One channel's places, as Publish and a linked copy's card show them. */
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

    /** The previews again after the brief changes, while Publish is open beneath it. */
    function refreshChannelPreviewsIfOpen() {
      if (!el('publishModal').classList.contains('wo-hidden')) renderChannelPreviews();
    }

    /** Fold or unfold the list under the line above Send. */
    function foldPublishPreflight(folded) {
      el('publishPreflightMore').classList.toggle('wo-hidden', folded);
      el('publishPreflightReviewBtn').setAttribute('aria-expanded', String(!folded));
    }

    /** Publish's line of what is still open, above its button, while anything is (DR5); Review unfolds the list. */
    function renderPublishPreflight(doc) {
      var items = app.preflightItems(doc);
      el('publishPreflight').classList.toggle('wo-hidden', !items.length);
      el('publishPreflightSummary').textContent = Preflight.line(items);
      app.renderPreflightList('publishPreflightList', items, 'publishModal');
      foldPublishPreflight(true);
    }

    function pageOffered() {
      return Pages.available(app.accountUi.account);
    }

    /** Publish opens only where a page can be published, and with a draft. */
    function openPublishModal() {
      app.settleTyping();
      var doc = app.activeDoc();
      if (!doc || !pageOffered()) return;
      app.modal.closePopovers();
      renderPublishPreflight(doc);
      renderChannelPreviews();
      app.openPagePanel();
      app.modal.open('publishModal', document.activeElement);
    }

    function bind() {
      on('closePublishModalBtn', 'click', function () { app.modal.close('publishModal'); });
      on('publishPreflightReviewBtn', 'click', function () {
        foldPublishPreflight(el('publishPreflightReviewBtn').getAttribute('aria-expanded') === 'true');
      });
      on('publishPreflightGoBtn', 'click', function () {
        el('publishPreflight').classList.add('wo-hidden');
        el('publishHeading').focus();
      });
    }

    return {
      bind: bind,
      open: openPublishModal,
      offered: pageOffered,
      renderChannelPreviews: renderChannelPreviews,
      refreshChannelPreviewsIfOpen: refreshChannelPreviewsIfOpen,
      channelPreviewNode: channelPreviewNode
    };
  }

  root.WriteOnPublishUi = { install: install };
})(typeof window !== 'undefined' ? window : globalThis);
