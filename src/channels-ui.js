/*
 * Write_On's channel copies of a draft (ADR 0037; stream #188, app-split step 6 part 17): the
 * Lab's Channels section, which makes them, checks where they disagree and previews each.
 * A UI part: app.js builds the app context and calls install(app) once, before the Lab drawer's.
 */
(function (root) {
  'use strict';

  var Brief = root.WriteOnBrief;
  var ChannelPreview = root.WriteOnChannelPreview;
  var Channels = root.WriteOnChannels;
  var Core = root.WriteOnCore;
  var DraftLists = root.WriteOnDraftLists;
  var Drafts = root.WriteOnDrafts;

  /** The part, wired to the app context. Returns what app.js calls. */
  function install(app) {
    var activeDoc = app.activeDoc;
    var activeMeta = app.activeMeta;
    var bodyParagraphs = app.bodyParagraphs;
    var draftKind = app.draftKind;
    var el = app.el;
    var focusAndPulseBlock = app.focusAndPulseBlock;
    var labButton = app.labButton;
    var renderDraftsList = app.renderDraftsList;
    var scheduleSave = app.scheduleSave;
    var showToast = app.showToast;
    var state = app.state;
    var switchDraft = app.switchDraft;
    var toggleSourceMode = app.toggleSourceMode;

    /*
     * One idea, many channels (issue #147, slice TS4, src/channels.js): channel copies of a draft
     * for LinkedIn, an email, a web page and a case study. Each is a draft of its own; the link is a
     * group and a channel in each one's own record (doc.meta.sibling, the owner's decision of
     * 15 December 2026). Shown only while the draft has the checks on, for a marketing piece, a
     * draft with no kind or one already linked. The check across the group asks where a figure, a
     * claim or the call to action disagrees; each sibling shows its channel's previews (CM8).
     * ------------------------------------------------------------------------*/

    /** The draft's group, deleted drafts left out; [] while it has no link. */
    function draftSiblings(doc) {
      var link = Channels.linkOf(doc.meta);
      return link ? Channels.members(DraftLists.live(state.docs), link.group) : [];
    }

    function channelOfDraft(doc) {
      var link = Channels.linkOf(doc.meta);
      return link ? link.channel : '';
    }

    function setDraftChannel(doc, channel) {
      doc.meta.sibling = { group: Channels.groupFor(doc), channel: channel };
      scheduleSave();
    }

    /** A linked copy of the draft for a channel, with its brief, kind, folder and tags; opened at once. */
    function makeSibling(channel) {
      if (state.sourceMode) toggleSourceMode();
      var doc = activeDoc();
      var meta = doc.meta;
      if (!Channels.linkOf(meta)) setDraftChannel(doc, '');
      var title = Channels.siblingTitle(doc.title, channel);
      var copy = Core.parseWorkingMarkdown(Core.serializeWorkingMarkdown(doc), { meta: { images: meta.images } });
      if (copy.blocks[0].type === 'h1') copy.blocks[0] = Core.createBlock('h1', [title]);
      copy.title = title;
      copy.createdAt = Date.now();
      Object.assign(copy.meta, Drafts.copiedToSibling(meta));
      copy.meta.sibling = { group: Channels.linkOf(meta).group, channel: channel };
      state.docs.unshift(copy);
      switchDraft(copy.id);
      renderDraftsList();
      showToast('Channel copy made: ' + title);
      return copy;
    }

    function leaveSiblings() {
      delete activeMeta().sibling;
      scheduleSave();
      renderChannels();
      showToast('This draft is no longer linked to its channel copies');
    }

    /** Open a sibling (or stay) and show the words a question is about. */
    function showSiblingPlace(pl) {
      if (pl.docId !== state.activeDocId) switchDraft(pl.docId);
      focusAndPulseBlock(pl.blockId);
    }

    function siblingItem(d) {
      var li = document.createElement('li');
      li.setAttribute('data-doc-id', d.id);
      var name = document.createElement('span');
      name.textContent = Channels.channelOf(channelOfDraft(d)).label + ': ' + DraftLists.title(d.title);
      li.appendChild(name);
      li.appendChild(document.createTextNode(' '));
      li.appendChild(labButton('Open', 'wo-btn-plain', function () { switchDraft(d.id); }));
      return li;
    }

    function channelQuestion(f) {
      var li = document.createElement('li');
      li.setAttribute('data-kind', f.kind);
      var said = document.createElement('span');
      said.textContent = f.question;
      li.appendChild(said);
      f.places.forEach(function (pl) {
        li.appendChild(document.createTextNode(' '));
        var btn = labButton(Channels.channelOf(pl.channel).label, 'wo-btn-plain wo-channels-place', function () { showSiblingPlace(pl); });
        btn.title = 'Show “' + pl.words + '”';
        li.appendChild(btn);
      });
      return li;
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

    /** One channel's places, as a linked copy's card shows them. */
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

    /** What this draft shows in its channel's places (CM8): a LinkedIn post its fold, an email its inbox row. */
    function renderSiblingPreview(doc) {
      var ids = Channels.channelOf(channelOfDraft(doc)).previews;
      var list = el('channelsPreview');
      list.innerHTML = '';
      list.classList.toggle('wo-hidden', !ids.length);
      var body = bodyParagraphs(doc);
      ChannelPreview.previews({
        title: doc.title,
        linkedin: body.map(function (p) { return p.text; }).join('\n\n'),
        opening: ChannelPreview.opening(body),
        brief: Brief.forChecks(doc.meta)
      }).channels.filter(function (c) { return ids.indexOf(c.id) !== -1; })
        .forEach(function (c) { list.appendChild(channelPreviewNode(c)); });
    }

    function renderChannelGroup(doc, group) {
      var others = group.filter(function (d) { return d.id !== doc.id; });
      var list = el('channelsSiblings');
      list.innerHTML = '';
      others.forEach(function (d) { list.appendChild(siblingItem(d)); });
      var makers = el('channelsMake');
      makers.innerHTML = '';
      Channels.missing(group.length ? group : [doc]).forEach(function (c) {
        makers.appendChild(labButton('+ ' + c.label, 'wo-btn-outline', function () { makeSibling(c.id); }));
      });
      var found = Channels.compare(group.map(function (d) {
        return { id: d.id, channel: channelOfDraft(d), paragraphs: bodyParagraphs(d) };
      }));
      var questions = el('channelsQuestions');
      questions.innerHTML = '';
      found.forEach(function (f) { questions.appendChild(channelQuestion(f)); });
      el('labChannelsCount').textContent = String(found.length);
      el('labChannelsCount').classList.toggle('wo-hidden', !found.length);
      el('channelsNote').textContent = others.length
        ? 'Where these channel copies disagree on a figure, a claim or the call to action:' + (found.length ? '' : ' nowhere, so far.')
        : 'Make a channel copy for another channel, and the Lab asks where they disagree.';
    }

    /** The Channels section, only while the draft has the checks on and its kind offers channels. */
    function renderChannels() {
      var doc = activeDoc();
      var meta = doc ? doc.meta : {};
      var on = Boolean(doc) && Brief.checksOn(meta) && Channels.offered(draftKind(doc), meta);
      el('labChannels').classList.toggle('wo-hidden', !on);
      if (!on) return;
      el('channelsThisSelect').value = channelOfDraft(doc);
      el('channelsLeaveBtn').classList.toggle('wo-hidden', !Channels.linkOf(meta));
      renderChannelGroup(doc, draftSiblings(doc));
      renderSiblingPreview(doc);
    }

    function bind() {
      var pick = el('channelsThisSelect');
      [Channels.ORIGINAL].concat(Channels.CHANNELS).forEach(function (c) {
        var option = document.createElement('option');
        option.value = c.id;
        option.textContent = c.label;
        pick.appendChild(option);
      });
      pick.addEventListener('change', function () {
        setDraftChannel(activeDoc(), pick.value);
        renderChannels();
      });
      el('channelsLeaveBtn').addEventListener('click', leaveSiblings);
    }

    return {
      bind: bind,
      renderChannels: renderChannels
    };
  }

  root.WriteOnChannelsUi = { install: install };
})(globalThis);
