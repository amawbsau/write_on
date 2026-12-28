/*
 * Write_On's files in and out (ADR 0037; stream #188, app-split step 6 part 15): opening and saving
 * the working .md, the check before an export, every file export and share, and the hosted app's PDF.
 * Downloads, the share sheet and the desktop bridge are used from here. What the desktop app does
 * with a draft's file once it has one is src/file-ui.js.
 * A UI part: app.js builds the app context and calls install(app) once, before the other parts'.
 */
(function (root) {
  'use strict';

  var Bytes = root.WriteOnBytes;
  var Core = root.WriteOnCore;
  var Critic = root.WriteOnCritic;
  var Docx = root.WriteOnDocx;
  var Latex = root.WriteOnLatex;
  var LatexBundle = root.WriteOnLatexBundle;
  var Notes = root.WriteOnNotes;
  var Preflight = root.WriteOnPreflight;
  var Publish = root.WriteOnPublish;
  var Quotes = root.WriteOnQuotes;
  var Slips = root.WriteOnSlips;
  var SourceText = root.WriteOnSourceText;
  var Tags = root.WriteOnTags;

  /** The part, wired to the app context. Returns what app.js calls. */
  function install(app) {
    var el = app.el;
    var state = app.state;
    var showToast = app.showToast;
    var activeDoc = app.activeDoc;
    var modal = app.modal;
    var closePopovers = app.modal.closePopovers;
    var baseName = app.baseName;
    var draftOutline = app.draftOutline;
    var focusAndPulseBlock = app.focusAndPulseBlock;
    var plainParagraphs = app.plainParagraphs;
    var renderPageBlocks = app.renderPageBlocks;
    var safeFilename = app.safeFilename;
    var saveToStorage = app.saveToStorage;
    var settleTyping = app.settleTyping;
    var toggleSourceMode = app.toggleSourceMode;

    var MD_MIME = 'text/markdown;charset=utf-8';
    var TEX_MIME = 'application/x-tex;charset=utf-8';
    var DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

    function triggerBrowserDownload(filename, dataOrBlob, mimeType) {
      var blob = dataOrBlob instanceof Blob ? dataOrBlob : new Blob([dataOrBlob], { type: mimeType });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 500);
    }

    function isStandaloneWebApp() {
      return Boolean(typeof navigator !== 'undefined' && navigator.standalone === true);
    }

    /** Whether there is a share sheet to hand a file to. */
    function hasShareSheet() {
      return typeof File === 'function' && typeof navigator !== 'undefined' && typeof navigator.share === 'function';
    }

    /** Opens the share sheet on the file, or returns null when it takes no such file. */
    function openShareSheet(filename, blob, mimeType) {
      var file = new File([blob], filename, { type: mimeType });
      if (navigator.canShare && !navigator.canShare({ files: [file] })) return null;
      return { done: navigator.share({ files: [file], title: filename }) };
    }

    /** A share that was called off says so; any other failure leaves the download to do. */
    function calledOff(err) {
      if (!err || err.name !== 'AbortError') return false;
      showToast('Share canceled');
      return true;
    }

    /** Shares the file or downloads it: 'shared', 'downloaded', or false when the share was called off. */
    async function shareFileOrDownload(filename, dataOrBlob, mimeType, forceShare) {
      var blob = dataOrBlob instanceof Blob ? dataOrBlob : new Blob([dataOrBlob], { type: mimeType });
      var shouldShare = Boolean(forceShare || isStandaloneWebApp());
      if (shouldShare && hasShareSheet()) {
        try {
          var sheet = openShareSheet(filename, blob, mimeType);
          if (sheet) {
            await sheet.done;
            return 'shared';
          }
        } catch (err) {
          if (calledOff(err)) return false;
        }
      }
      triggerBrowserDownload(filename, blob, mimeType);
      return 'downloaded';
    }

    /** The installed app's way out for a file with no finished line: says which way it went, and hands that back. */
    async function shareAndSay(filename, data, mimeType, downloadedWords) {
      var how = await shareFileOrDownload(filename, data, mimeType, false);
      if (how) showToast(how === 'shared' ? 'Shared ' + filename : downloadedWords);
      return how;
    }

    async function openWorkingMarkdown() {
      closePopovers();
      function byInput() { el('browserFileInput').click(); }
      if (!app.fileUi.opens()) return byInput();
      var res = await app.fileUi.open(byInput);
      if (!res || res.canceled) return;
      await app.fileUi.opened(res); // a new draft, or the draft that already has this file (EL-05)
    }

    /** A working .md's text as a draft: its front matter's tags with it. `asBefore`: as 1.0.0 read it, only for comparing. */
    function parseOpenedMarkdown(content, filePath, asBefore) {
      var front = Tags.readFrontMatter(content);
      var doc = Core.parseWorkingMarkdown(front.text, { filePath: filePath || null, asBefore: asBefore });
      Tags.addTo(doc, front.tags.join(','));
      return doc;
    }

    /**
     * Show a working .md's text as a draft: a new one, or, given `into` (a draft kept in that file
     * with no changes of its own, ADR 0058), that draft brought up to date where it is, keeping what
     * the file doesn't hold as Source view does. Source is left first, with what was typed there.
     * A file with a reviewer's CriticMarkup is a new draft with the marks read, kept in no file: Save
     * would write over the reviewer's copy (ADR 0079). Gives the draft shown.
     */
    function loadOpenedMarkdown(content, filePath, into) {
      if (state.sourceMode) toggleSourceMode();
      var review = app.reviewUi.read(content);
      var reviewed = app.reviewUi.found(review);
      var doc = parseOpenedMarkdown(review.text, reviewed ? null : filePath);
      app.reviewUi.noted(doc, review);
      if (reviewed) into = null;
      if (state.docs.indexOf(into) === -1) {
        state.docs.unshift(doc);
      } else {
        app.replaceDraftText(into, SourceText.shown(into, SourceText.textOf(into)), doc, 'Before loading the changed file');
        Tags.addTo(into, Tags.tagsOf(doc).join(','));
        doc = into;
      }
      state.activeDocId = doc.id;
      state.trimProposals = [];
      renderPageBlocks();
      app.fileUi.written(doc);
      saveToStorage();
      showToast('Opened ' + (filePath ? baseName(filePath) : doc.title));
      app.reviewUi.opened(doc, review, parseOpenedMarkdown(review.marked, null));
      return doc;
    }

    async function saveWorkingMarkdown(saveAs) {
      settleTyping();
      closePopovers();
      if (state.sourceMode) toggleSourceMode();
      var doc = activeDoc();
      if (!doc) return null;
      var content = Core.serializeWorkingMarkdown(doc);
      var defaultName = safeFilename(doc.title, 'md');
      state.lastExport = { kind: 'working-md', filename: defaultName, data: content };

      function download(why) {
        triggerBrowserDownload(defaultName, content, MD_MIME);
        showToast('Downloaded working file ' + defaultName + why);
      }

      if (app.fileUi.writes(doc, saveAs)) {
        var res = await app.fileUi.save(doc, {
          filePath: saveAs ? null : doc.filePath,
          defaultName: defaultName,
          content: content
        }, saveAs, function () { download(': this browser can’t ask where to save here'); });
        if (res && !res.canceled && res.filePath) {
          doc.filePath = res.filePath;
          saveToStorage();
          showToast('Saved ' + baseName(res.filePath));
        }
        return content;
      }

      if (isStandaloneWebApp()) await shareAndSay(defaultName, content, MD_MIME, 'Downloaded working file ' + defaultName);
      else download('');
      saveToStorage();
      return content;
    }

    /**
     * The check before export or publish (writing help, item 9): what is still open in the draft,
     * each with its paragraph. It lists and asks; it never changes the draft or stops an export.
     */
    function preflightItems(doc) {
      if (!doc) return [];
      var clean = plainParagraphs(doc);
      return Preflight.find({ blocks: doc.blocks, tokens: Core.parseInlineTokens, clean: clean, slips: Slips.slips(clean, Quotes.withoutQuotes) });
    }

    /** The items as lines, each with Show me: it closes the dialog the list is in and goes to the paragraph. */
    function renderPreflightList(listId, items, modalId) {
      var list = el(listId);
      var ids = Preflight.numbered(activeDoc().blocks); // ¶ numbers as the Lab's (DR4)
      list.innerHTML = '';
      items.forEach(function (item) {
        var li = document.createElement('li');
        li.className = 'wo-preflight-item';
        var text = document.createElement('span');
        text.className = 'wo-preflight-text';
        text.textContent = Preflight.describe(item, ids);
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wo-btn wo-btn-plain wo-btn-xs';
        btn.textContent = 'Show me';
        btn.addEventListener('click', function () {
          modal.close(modalId);
          focusAndPulseBlock(item.blockId);
        });
        li.appendChild(text);
        li.appendChild(btn);
        list.appendChild(li);
      });
    }

    var pendingExport = null;

    /** An export that lists what is still open first, if anything is; "Export anyway" goes on. */
    function exportAfterCheck(run) {
      return function () {
        if (state.sourceMode) toggleSourceMode();
        var items = preflightItems(activeDoc());
        if (!items.length) return run();
        closePopovers();
        pendingExport = run;
        el('preflightSummary').textContent = Preflight.summary(items);
        renderPreflightList('preflightList', items, 'preflightModal');
        modal.open('preflightModal', document.activeElement);
        return null;
      };
    }

    function exportAnyway() {
      var run = pendingExport;
      pendingExport = null;
      modal.close('preflightModal');
      if (run) run();
    }

    /**
     * One LaTeX target (article, book or handout) with the draft's images (writing help 14d):
     * { tex, texName, zip, holds }, where zip is there only when the draft shows images (in images/) or
     * cites its references (references.bib, ADR 0055). For the server's PDF (`forPdf`), which takes
     * the .tex and images alone, the bibliography is written into the .tex instead.
     */
    function latexMade(doc, kind, forPdf) {
      var found = LatexBundle.collect(doc, Core);
      var bib = forPdf ? null : LatexBundle.bibFile(doc, Core);
      var opts = { images: found.paths, bibliography: forPdf ? 'inline' : 'file' };
      var made = { tex: kind === 'article' ? Latex.exportLatex(doc, opts) : Notes.tufteLatex(doc, Core, kind, opts), texName: safeFilename(doc.title, 'tex') };
      var files = found.files.concat(bib || []);
      made.holds = LatexBundle.contents(found.files.length, bib);
      if (files.length) made.zip = Bytes.buildStoredZip(LatexBundle.entries(made.texName, made.tex, files));
      return made;
    }

    /** The pieces of a LaTeX export: the .tex alone, or the zip with images/ when the draft shows images. */
    function latexFile(kind, label) {
      return function (doc) {
        var made = latexMade(doc, kind);
        if (!made.zip) return { data: made.tex };
        var zipLabel = label + ' with ' + made.holds;
        return { filename: safeFilename(doc.title, 'zip'), format: 'zip', mime: 'application/zip', label: zipLabel, saved: zipLabel, data: made.zip };
      };
    }

    /**
     * Writes text or bytes out as a file: the share sheet when asked to share, else Electron's save
     * dialog, the share sheet in the installed app, or a download. file.saved, when given, is what the
     * toast names after the save dialog (it has no file name to add).
     */
    async function exportTextFile(file) {
      state.lastExport = { kind: file.kind, filename: file.filename, data: file.data };
      var desktop = !file.share && window.electronAPI && typeof window.electronAPI.exportFile === 'function';
      if (desktop) {
        var payload = { format: file.format, defaultName: file.filename };
        if (typeof file.data === 'string') payload.content = file.data;
        else payload.bytes = Array.from(file.data);
        var res = await app.fileUi.exportFile(payload);
        if (res && !res.canceled) app.finishUi.saved(file, res.filePath);
      } else if (file.share || isStandaloneWebApp()) {
        var how = await shareFileOrDownload(file.filename, file.data, file.mime, file.share);
        if (how) app.finishUi.saved(file, null, how);
      } else {
        triggerBrowserDownload(file.filename, file.data, file.mime);
        app.finishUi.saved(file);
      }
      return file.data;
    }

    /**
     * Every file export, keyed by the desktop menu's action id: its kind (recorded as the last
     * export), file extension, the format Electron's dialog filters by, its type, what the toast calls
     * it (saved: after the save dialog, when that differs), the File menu item (and Share item) that
     * runs it, what it hands back with no draft open, and make(doc), the file's pieces ({ data } at
     * least; LaTeX with images replaces the name, format, type and label with the zip's).
     */
    var EXPORTS = {
      'export-clean-md': {
        kind: 'clean-md', ext: 'clean.md', format: 'md', mime: MD_MIME, label: 'Clean Markdown', menu: 'menuExportCleanMd', shareMenu: 'menuShareCleanMd', none: '',
        make: function (doc) { return { data: Tags.frontMatter(Tags.tagsOf(doc)) + Core.serializeCleanMarkdown(doc) }; }
      },
      'export-docx': {
        kind: 'docx', ext: 'docx', format: 'docx', mime: DOCX_MIME, label: 'Microsoft Word', saved: 'Microsoft Word (.docx)', menu: 'menuExportDocx', shareMenu: 'menuShareDocx', none: null,
        make: function (doc) { return { data: Docx.exportDocxBytes(doc) }; }
      },
      'export-tex': {
        kind: 'tex', ext: 'tex', format: 'tex', mime: TEX_MIME, label: 'LaTeX', saved: 'LaTeX (.tex)', menu: 'menuExportLatex', none: '',
        make: latexFile('article', 'LaTeX')
      },
      'export-tufte-book': {
        kind: 'tex-tufte-book', ext: 'tex', format: 'tex', mime: TEX_MIME, label: 'LaTeX, Tufte book', menu: 'menuExportTufteBook', none: '',
        make: latexFile('book', 'LaTeX, Tufte book')
      },
      'export-tufte-handout': {
        kind: 'tex-tufte-handout', ext: 'tex', format: 'tex', mime: TEX_MIME, label: 'LaTeX, Tufte handout', menu: 'menuExportTufteHandout', none: '',
        make: latexFile('handout', 'LaTeX, Tufte handout')
      },
      // One HTML page with the notes in its margin (writing help 14).
      'export-html': {
        kind: 'html', ext: 'html', format: 'html', mime: 'text/html;charset=utf-8', label: 'HTML', menu: 'menuExportHtml', none: '',
        make: function (doc) { return { data: Notes.html(doc, Core, Publish.renderHtmlRuns) }; }
      },
      // The draft with what is still open in it as CriticMarkup (writing help WH14c): alternatives,
      // ghosted words, and side, margin and paragraph notes, for review in a tool that reads it.
      'export-critic-md': {
        kind: 'critic-md', ext: 'critic.md', format: 'md', mime: MD_MIME, label: 'CriticMarkup', menu: 'menuExportCritic', none: '',
        make: function (doc) { return { data: Critic.markdown(doc, Core, { paragraphNotes: draftOutline(doc).notes }) }; }
      }
    };

    /**
     * The one road out for a draft (EXPORTS): leave Source view, build the file, record it and write
     * it (exportTextFile). With share, it goes to the share sheet (kind "share-…") wherever it runs.
     */
    async function exportDraft(id, options) {
      settleTyping();
      var entry = EXPORTS[id];
      var share = Boolean(options && options.share);
      closePopovers();
      if (state.sourceMode) toggleSourceMode();
      var doc = activeDoc();
      if (!doc) return entry.none;
      // Word and LaTeX take a drawing as its PNG: only then is there anything to wait for.
      var made = app.drawingUi.exportDoc(id, doc);
      if (made !== doc) made = await made;
      var file = Object.assign({}, entry, { filename: safeFilename(doc.title, entry.ext), share: share }, entry.make(made));
      if (share) file.kind = 'share-' + entry.kind;
      return exportTextFile(file);
    }

    function exportFor(id, options) {
      return function () { return exportDraft(id, options); };
    }

    function exportCleanMarkdown() { return exportDraft('export-clean-md'); }
    function exportDocxFile() { return exportDraft('export-docx'); }
    function exportLatexFile() { return exportDraft('export-tex'); }
    function shareCleanMarkdown() { return exportDraft('export-clean-md', { share: true }); }
    function shareDocxFile() { return exportDraft('export-docx', { share: true }); }

    /*
     * PDF on the hosted app (writing help 14d; docs/adr/0006, "PDF from LaTeX"): signed in, and only
     * while GET /api/pdf says a compile worker answers, File offers PDF beside the LaTeX exports. The
     * page sends the same export (the .tex, or the zip with images/) and saves the PDF it gets back.
     * Opened as a file, signed out, or as the desktop or iPad build, none of it shows or is asked.
     */
    var pdfOffer = { userId: null, available: false };

    function showPdfOffer() {
      el('filePdfSection').classList.toggle('wo-hidden', !(pdfOffer.available && app.accountUi.account.user));
    }

    function renderPdfForAccount() {
      var userId = app.accountUi.account.user ? app.accountUi.account.user.id : null;
      if (userId === pdfOffer.userId) return showPdfOffer();
      pdfOffer.userId = userId;
      pdfOffer.available = false;
      showPdfOffer();
      if (!userId) return null;
      state.pdfReady = LatexBundle.pdfAvailable(app.accountUi.account.api).then(function (yes) {
        pdfOffer.available = yes;
        showPdfOffer();
      });
      return state.pdfReady;
    }

    async function exportPdfFile(kind) {
      closePopovers();
      var doc = activeDoc();
      if (!doc) return null;
      var made = latexMade(doc, kind, true);
      showToast('Making the PDF…');
      var got = await LatexBundle.requestPdf(fetch.bind(window), LatexBundle.pdfBody(made));
      if (!got.ok) {
        if (got.status === 401) app.accountUi.serverSignedOut();
        showToast(got.message);
        return null;
      }
      return exportTextFile({
        kind: 'pdf', filename: LatexBundle.pdfName(made.texName, kind), format: 'pdf', mime: 'application/pdf', label: 'PDF', data: got.pdf
      });
    }

    return {
      EXPORTS: EXPORTS,
      exportAfterCheck: exportAfterCheck,
      exportAnyway: exportAnyway,
      exportCleanMarkdown: exportCleanMarkdown,
      exportDocxFile: exportDocxFile,
      exportDraft: exportDraft,
      exportFor: exportFor,
      exportLatexFile: exportLatexFile,
      exportPdfFile: exportPdfFile,
      isStandaloneWebApp: isStandaloneWebApp,
      loadOpenedMarkdown: loadOpenedMarkdown,
      openWorkingMarkdown: openWorkingMarkdown,
      parseOpenedMarkdown: parseOpenedMarkdown,
      preflightItems: preflightItems,
      renderPdfForAccount: renderPdfForAccount,
      renderPreflightList: renderPreflightList,
      saveWorkingMarkdown: saveWorkingMarkdown,
      shareCleanMarkdown: shareCleanMarkdown,
      shareDocxFile: shareDocxFile,
      shareAndSay: shareAndSay,
      triggerBrowserDownload: triggerBrowserDownload
    };
  }

  root.WriteOnExportUi = { install: install };
})(globalThis);
