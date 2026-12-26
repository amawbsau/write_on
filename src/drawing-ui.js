/*
 * Write_On's drawing place (docs/adr/0048, stream #259 slice G2): a figure drawn inside a piece.
 * Tools › Insert › Drawing… (and the palette, the right-click menu and the phone's More menu)
 * opens it; the draft steps aside and the canvas has the window; Done puts the figure in the text
 * as an image, with a caption; "Edit drawing" on a selected figure opens it again. A UI part
 * (docs/adr/0037): app.js calls install(app) once. The canvas is the drawing bundle beside the
 * page (docs/adr/0044), asked for as one script the first time it is needed; a copy of the app
 * without it shows the figure and says where drawings are made. The rules are in drawings.js.
 */
(function (root) {
  'use strict';

  var Drawings = root.WriteOnDrawings;
  var FocusLoop = root.WriteOnFocusLoop;
  var Links = root.WriteOnLinks;

  var OPENING = 'Opening the canvas…';
  var LEAVE = 'Leave without keeping what you changed in this drawing?';
  var NOTHING_NEW = 'Nothing was drawn, so nothing was added.';
  var NOTHING_LEFT = 'The drawing was left empty, so the figure is as it was. Remove takes it out.';

  function install(app) {
    var state = app.state;
    var el = app.el;
    // The script being asked for, and the figure being drawn ({ blockId, imgId, svg }) while the place is open.
    var asking = null;
    var drawing = null;

    function bridge() {
      return root.WriteOnDrawing;
    }

    /** The canvas: there already, or asked for as the one script beside the page. Refused where it is not shipped. */
    function loadBundle() {
      if (bridge()) return Promise.resolve(bridge());
      if (!asking) {
        asking = new Promise(function (resolve, reject) {
          var script = document.createElement('script');
          script.src = Drawings.bundleUrl(document.baseURI);
          script.onload = function () { resolve(bridge()); };
          script.onerror = function () {
            script.remove();
            asking = null;
            reject(new Error(Drawings.WHERE));
          };
          document.head.appendChild(script);
        });
      }
      return asking;
    }

    function setNote(words, urgent) {
      el('drawingNote').setAttribute('role', urgent ? 'alert' : 'status');
      el('drawingNote').textContent = words;
    }

    function showPlace(editing) {
      var doc = app.activeDoc();
      el('drawingTitle').textContent = Drawings.placeTitle(doc.title, editing);
      setNote(OPENING, false);
      document.body.classList.add('wo-drawing-open');
      el('drawingView').classList.remove('wo-hidden');
      el('drawingTitle').focus();
    }

    function hidePlace() {
      el('drawingView').classList.add('wo-hidden');
      document.body.classList.remove('wo-drawing-open');
      setNote('', false);
      drawing = null;
    }

    function figureSpan(imgId) {
      return el('editorContainer').querySelector('.wo-inline-image[data-img-id="' + imgId + '"]');
    }

    /** The figure selected, as a click selects an image: its popover open, and the keyboard in it. */
    function selectFigure(at, fresh) {
      var span = figureSpan(at.imgId);
      if (!span) return;
      if (typeof span.scrollIntoView === 'function') span.scrollIntoView({ block: 'center' });
      app.openImagePopover(at.blockId, span);
      if (!fresh) return el('imgEditDrawingBtn').focus();
      el('imgCaptionInput').focus();
      el('imgCaptionInput').select();
    }

    /** Back in the draft with nothing changed: on the figure that was open, or in the paragraph the caret was in. */
    function backTo(at) {
      if (at.imgId) selectFigure(at, false);
      else if (at.blockId) app.focusBlock(at.blockId);
    }

    function storedImage(imgId) {
      var doc = app.activeDoc();
      return (imgId && doc && doc.meta.images[imgId]) || null;
    }

    /** The figure kept in the draft: a new image where the caret was, or the open one drawn again. */
    function keep(at, svg) {
      var uri = Drawings.dataUri(svg);
      var image = storedImage(at.imgId);
      if (image) {
        app.pushUndoSnapshot();
        image.dataUri = uri;
        app.renderSingleBlock(at.blockId);
        app.saveToStorage();
        return selectFigure(at, false);
      }
      var doc = app.activeDoc();
      var made = app.insertImageDataUri(uri, Drawings.fileName(doc), Drawings.caption(doc), at.blockId, 'Drawing added');
      selectFigure({ imgId: made.id, blockId: made.blockId }, true);
    }

    function leftEmpty(at) {
      app.showToast(at.imgId ? NOTHING_LEFT : NOTHING_NEW);
      backTo(at);
    }

    /** What Done or Cancel gave: too large is drawn again with the reason shown; else the place closes. */
    function finish(canvas, result) {
      if (result && Drawings.tooLarge(result.svg)) return draw(canvas, result.svg, Drawings.sizeWords(result.svg));
      var at = drawing;
      hidePlace();
      if (!result) return backTo(at);
      if (result.shapes === 0) return leftEmpty(at);
      keep(at, result.svg);
    }

    function confirmLeave() {
      return root.confirm(LEAVE);
    }

    /** A shape's link opens as a link of the draft does: only an address that is safe to follow, outside the app. */
    function openLink(href) {
      app.openExternalUrl(Links.safeHref(href));
    }

    function draw(canvas, svg, alert) {
      setNote(alert || '', Boolean(alert));
      return canvas.open({
        host: el('drawingHost'),
        svg: svg || null,
        theme: Drawings.theme(document.documentElement.dataset.scheme),
        labels: Drawings.labels(),
        confirmCancel: confirmLeave,
        openLink: openLink,
        onLeftOut: function () { app.showToast(Drawings.LEFT_OUT, null, Drawings.LEFT_OUT_MS); }
      }).then(function (result) { return finish(canvas, result); });
    }

    /** No canvas in this copy of the app: back in the draft, told where drawings are made. */
    function noCanvas() {
      var at = drawing;
      hidePlace();
      backTo(at);
      app.showToast(Drawings.WHERE, null, 9000);
      if (!at.imgId) return;
      el('imgDrawingNote').textContent = Drawings.WHERE;
      el('imgDrawingNote').classList.remove('wo-hidden');
    }

    /** Open the place on a new figure ({ blockId }) or a stored one ({ blockId, imgId, svg }). */
    function begin(at) {
      if (drawing || !app.activeDoc() || app.finishUi.refuses()) return Promise.resolve(); // nothing is drawn into a finished draft (OQ-09)
      if (state.sourceMode) app.toggleSourceMode();
      app.modal.closePopovers();
      drawing = at;
      showPlace(Boolean(at.imgId));
      return loadBundle().then(function (canvas) { return draw(canvas, at.svg); }, noCanvas);
    }

    function insert(blockId) {
      return begin({ blockId: blockId || state.activeBlockId });
    }

    /** "Edit drawing" on the selected figure. */
    function editSelected() {
      var target = state.imageTarget;
      var image = target && storedImage(target.imgId);
      if (!image) return Promise.resolve();
      return begin({ blockId: target.blockId, imgId: target.imgId, svg: Drawings.svgOf(image.dataUri) });
    }

    /* On the page (docs/adr/0071) -------------------------------------------------------------- */

    // What each stored drawing was last shown as, so a paragraph drawn again does not read its SVG again.
    var looks = new WeakMap();

    function darkPage() {
      return Drawings.theme(document.documentElement.dataset.scheme) === 'dark';
    }

    function lookOf(image, dark) {
      var had = image && looks.get(image);
      if (had && had.from === image.dataUri && had.dark === dark) return had.look;
      var look = Drawings.look(image, dark);
      if (look) looks.set(image, { from: image.dataUri, dark: dark, look: look });
      return look;
    }

    function dress(span, img, image, dark) {
      var look = img && lookOf(image, dark);
      if (!look) return;
      span.setAttribute('data-drawing', look.ground);
      if (img.getAttribute('src') !== look.uri) img.src = look.uri;
    }

    /**
     * A figure of the text as the page shows it: a drawing on the theme's paper (its own canvas
     * background not shown, unless the writer gave it a colour), any other image as it is.
     */
    function show(span, img, image) {
      dress(span, img, image, darkPage());
    }

    /** Every drawing on the page shown for this page: dark or light. */
    function showAll(dark) {
      Array.prototype.forEach.call(el('editorContainer').querySelectorAll('.wo-inline-image[data-drawing]'), function (span) {
        dress(span, span.querySelector('img'), storedImage(span.getAttribute('data-img-id')), dark);
      });
    }

    /** The theme changed with figures on the page; and print is dark ink on white whatever the theme. */
    function followPage() {
      new root.MutationObserver(function () { showAll(darkPage()); })
        .observe(document.documentElement, { attributes: true, attributeFilter: ['data-scheme'] });
      root.addEventListener('beforeprint', function () { showAll(false); });
      root.addEventListener('afterprint', function () { showAll(darkPage()); });
    }

    /** The image popover's drawing controls, for the image it has opened on. */
    function syncFigureControls(image) {
      el('imgEditDrawingBtn').classList.toggle('wo-hidden', !Drawings.isDrawing(image));
      el('imgDrawingNote').classList.add('wo-hidden');
    }

    // Esc on the canvas is the canvas's own key (it lets go of a shape, ends a line of text); on the
    // place's title or its bar it is Cancel, and goes no further: the page's own Esc would close the
    // figure's popover the moment it opened.
    // Tab stays in the place: from its last control to its first, and back (src/focus-loop.js).
    function onKeydown(ev) {
      if (FocusLoop.keep(ev, el('drawingView'))) return;
      if (ev.key !== 'Escape' || !ev.target.closest('.wo-drawing-title, .wo-drawing__bar')) return;
      var cancel = el('drawingHost').querySelector('[data-wo-drawing="cancel"]');
      if (!cancel) return;
      ev.stopPropagation();
      cancel.click();
    }

    /* Exports ---------------------------------------------------------------------------------- */

    function blobDataUri(blob) {
      return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function () { resolve(String(reader.result)); };
        reader.onerror = function () { reject(reader.error); };
        reader.readAsDataURL(blob);
      });
    }

    /** The SVG drawn to a canvas, for a copy of the app with no drawing bundle. */
    function rasterise(svg) {
      return new Promise(function (resolve, reject) {
        var img = new root.Image();
        img.onload = function () {
          try {
            var size = Drawings.rasterSize(img.naturalWidth, img.naturalHeight);
            var canvas = document.createElement('canvas');
            canvas.width = size.width;
            canvas.height = size.height;
            canvas.getContext('2d').drawImage(img, 0, 0, size.width, size.height);
            resolve(canvas.toDataURL('image/png'));
          } catch (err) {
            reject(err);
          }
        };
        img.onerror = function () { reject(new Error('The drawing could not be drawn.')); };
        img.src = Drawings.dataUri(svg);
      });
    }

    /** A drawing's PNG as a data URL: from its scene where the canvas is, else from its SVG; null when neither works. */
    function pngOf(svg) {
      return loadBundle()
        .then(function (canvas) { return canvas.toPng(svg, { scale: Drawings.PNG_SCALE }).then(blobDataUri); })
        .catch(function () { return rasterise(svg); })
        .catch(function () { return null; });
    }

    /**
     * The draft as an export takes it: itself, or, for Word, LaTeX and a published page (which take
     * no SVG), a promise of a copy with each drawing as its PNG. The draft keeps its SVG.
     */
    function exportDoc(exportId, doc) {
      var ids = Drawings.needsPng(exportId) ? Drawings.idsIn(doc) : [];
      if (!ids.length) return doc;
      return Promise.all(ids.map(function (id) { return pngOf(Drawings.svgOf(doc.meta.images[id].dataUri)); })).then(function (pngs) {
        var made = {};
        ids.forEach(function (id, i) { if (pngs[i]) made[id] = pngs[i]; });
        return Drawings.withPngs(doc, made);
      });
    }

    function bind() {
      el('insertDrawingBtn').addEventListener('click', function () { insert(); });
      el('imgEditDrawingBtn').addEventListener('click', editSelected);
      el('drawingView').addEventListener('keydown', onKeydown);
      followPage();
    }

    return {
      bind: bind,
      insert: insert,
      loadBundle: loadBundle,
      openLink: openLink,
      isOpen: function () { return Boolean(drawing); },
      syncFigureControls: syncFigureControls,
      show: show,
      exportDoc: exportDoc
    };
  }

  root.WriteOnDrawingUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
