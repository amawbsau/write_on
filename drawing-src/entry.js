// The drawing bundle's entry (docs/adr/0044): Excalidraw and React behind a small bridge,
// `window.WriteOnDrawing`. The page is plain JavaScript and never imports React: it loads this
// one file when a drawing is opened and talks to the bridge.
//
//   WriteOnDrawing.open({ host, svg, theme, labels, background, confirmCancel })
//     -> Promise of { svg, width, height, shapes }, or null when the writer cancels
//     (confirmCancel() is asked first when the drawing has changed; false keeps it open)
//   WriteOnDrawing.toPng(svg, { scale }) -> Promise of a PNG Blob (for Word and LaTeX)
//   WriteOnDrawing.sceneOf(svg) -> Promise of the scene the SVG carries ({ elements, files, appState })
//   WriteOnDrawing.isDrawing(svg) -> whether the SVG carries a scene
//   WriteOnDrawing.openBoard({ host, scene, renames, theme, labels, onChange })
//     -> Promise of the Board's canvas (docs/adr/0052): { setCards, move, scene, fit, close }
//
// A drawing is one SVG that carries its own scene (exportEmbedScene), so `open` needs nothing else.
// The Board is a scene the page stores itself; its cards are the page's, made and moved here.
import { createElement, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Excalidraw, MainMenu, exportToBlob, exportToSvg, loadFromBlob, hashElementsVersion, FONT_FAMILY,
  convertToExcalidrawElements, newElementWith, CaptureUpdateAction
} from '@excalidraw/excalidraw';
import css from '@excalidraw/excalidraw/index.css';

var STYLE_ID = 'woDrawingStyle';
var OWN_CSS = [
  '.wo-drawing{position:relative;display:flex;flex-direction:column;width:100%;height:100%;min-height:320px;background:#fff;color:#1b1b1f}',
  '.wo-drawing--dark{background:#121212;color:#e3e3e8}',
  '.wo-drawing--overlay{position:fixed;inset:0;z-index:2147483000}',
  // Done and Cancel have a bar of their own: Excalidraw's toolbar has no room for them on a phone.
  '.wo-drawing__bar{display:flex;justify-content:flex-end;gap:8px;padding:8px 12px;flex:none}',
  '.wo-drawing__bar button{font:inherit;padding:6px 14px;border-radius:8px;border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer;min-height:36px}',
  '.wo-drawing__bar button[data-wo-drawing="done"]{background:#1b1b1f;color:#fff;border-color:#1b1b1f}',
  '.wo-drawing--dark .wo-drawing__bar button[data-wo-drawing="done"]{background:#e3e3e8;color:#121212;border-color:#e3e3e8}',
  '.wo-drawing__canvas{position:relative;flex:1 1 auto;min-height:0}',
  // Nothing in the canvas leads off the page (docs/adr/0048): the Library, whose "Browse libraries"
  // is a link to libraries.excalidraw.com, and the Help dialog's links to Excalidraw's own sites.
  '.wo-drawing .default-sidebar-trigger,.wo-drawing .library-menu-browse-button,.excalidraw .HelpDialog__header{display:none!important}'
].join('\n');

function ensureStyle(doc) {
  if (doc.getElementById(STYLE_ID)) return;
  var style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = css + '\n' + OWN_CSS;
  doc.head.appendChild(style);
}

function svgBlob(svg) {
  return new Blob([svg], { type: 'image/svg+xml' });
}

/** The scene an SVG carries: its elements, files and the background it was drawn on. */
function sceneOf(svg) {
  return loadFromBlob(svgBlob(svg), null, null);
}

function exportOptions(scene, background) {
  return {
    elements: scene.elements.filter(function (el) { return !el.isDeleted; }),
    files: scene.files,
    appState: {
      exportEmbedScene: true,
      exportBackground: background !== false,
      exportWithDarkMode: false,
      viewBackgroundColor: (scene.appState && scene.appState.viewBackgroundColor) || '#ffffff'
    }
  };
}

function toSvg(scene, background) {
  var options = exportOptions(scene, background);
  return exportToSvg(options).then(function (node) {
    return {
      shapes: options.elements.length,
      svg: new XMLSerializer().serializeToString(node),
      width: Number(node.getAttribute('width')) || 0,
      height: Number(node.getAttribute('height')) || 0
    };
  });
}

// Excalidraw's canvases have no accessible name (the review of 23 December 2026): give them one.
function nameCanvases(host, label) {
  host.querySelectorAll('canvas').forEach(function (canvas) {
    if (!canvas.getAttribute('aria-label')) canvas.setAttribute('aria-label', label);
  });
}

// Excalidraw's Help dialog opens with focus on its first link, which is hidden here, so Esc would
// not reach it: put the keyboard in an open dialog that does not have it.
function focusDialog(doc) {
  var dialog = doc.querySelector('.excalidraw-modal-container .Modal');
  if (!dialog || dialog.contains(doc.activeElement)) return;
  var first = dialog.querySelector('button, .Modal__content');
  if (first) first.focus();
}

function Surface(props) {
  var apiState = useState(null);
  var api = apiState[0];
  // What the scene was when the writer first touched it, so Cancel can tell whether anything changed.
  var first = useState(function () { return { hash: null }; })[0];
  function sceneHash() { return hashElementsVersion(api.getSceneElementsIncludingDeleted()); }
  function touched() { if (api && first.hash === null) first.hash = sceneHash(); }
  function changed() { return Boolean(api) && first.hash !== null && first.hash !== sceneHash(); }
  function finish(done) {
    if (!done && props.confirmCancel && changed() && !props.confirmCancel()) return;
    props.onFinish(api, done);
  }
  var canvas = createElement(Excalidraw, {
    excalidrawAPI: function (made) {
      apiState[1](made);
      if (props.onApi) props.onApi(made);
    },
    onChange: props.onChange,
    initialData: props.initialData,
    theme: props.theme,
    langCode: 'en',
    name: props.labels.name,
    aiEnabled: false,
    validateEmbeddable: false,
    autoFocus: true,
    UIOptions: {
      canvasActions: { loadScene: false, saveToActiveFile: false, export: false, saveAsImage: false, toggleTheme: false },
      tools: { image: props.bar !== false }
    },
    onLinkOpen: function (element, event) { event.preventDefault(); }
  },
  // A menu of our own: Excalidraw's has links to its sites and socials.
  createElement(MainMenu, null,
    createElement(MainMenu.DefaultItems.SearchMenu),
    createElement(MainMenu.DefaultItems.Help),
    createElement(MainMenu.DefaultItems.ClearCanvas),
    createElement(MainMenu.DefaultItems.ChangeCanvasBackground)));
  // The Board has a bar of the page's own, and no pictures (bar: false).
  return createElement('div', { className: 'wo-drawing__frame', style: { display: 'contents' } },
    props.bar !== false && createElement('div', { className: 'wo-drawing__bar' },
      createElement('button', { type: 'button', 'data-wo-drawing': 'cancel', onClick: function () { finish(false); } }, props.labels.cancel),
      createElement('button', { type: 'button', 'data-wo-drawing': 'done', onClick: function () { finish(true); } }, props.labels.done)),
    createElement('div', { className: 'wo-drawing__canvas', onPointerDownCapture: touched, onKeyDownCapture: touched }, canvas));
}

function labelsOf(options) {
  var given = options.labels || {};
  return {
    done: given.done || 'Done',
    cancel: given.cancel || 'Cancel',
    name: given.name || 'Drawing',
    canvas: given.canvas || 'Drawing canvas'
  };
}

function makeHost(options) {
  var doc = (options.host && options.host.ownerDocument) || document;
  var el = doc.createElement('div');
  el.className = 'wo-drawing' + (options.host ? '' : ' wo-drawing--overlay') + (options.theme === 'dark' ? ' wo-drawing--dark' : '');
  (options.host || doc.body).appendChild(el);
  return el;
}

var openNow = null;

/** Open a drawing for editing. Resolves with the SVG that carries its scene, or null on cancel. */
function open(options) {
  options = options || {};
  if (openNow) return Promise.reject(new Error('A drawing is already open'));
  var labels = labelsOf(options);
  var loading = options.svg ? sceneOf(options.svg) : Promise.resolve({ elements: [], files: {}, appState: {} });
  openNow = loading.then(function (scene) {
    return new Promise(function (resolve, reject) {
      var el = makeHost(options);
      ensureStyle(el.ownerDocument);
      var root = createRoot(el);
      var namer = setInterval(function () {
        nameCanvases(el, labels.canvas);
        focusDialog(el.ownerDocument);
      }, 250);
      function close() {
        clearInterval(namer);
        root.unmount();
        el.remove();
      }
      function onFinish(api, done) {
        if (!done || !api) { close(); resolve(null); return; }
        var current = { elements: api.getSceneElements(), files: api.getFiles(), appState: api.getAppState() };
        toSvg(current, options.background).then(function (result) { close(); resolve(result); }, function (err) { close(); reject(err); });
      }
      root.render(createElement(Surface, {
        initialData: {
          elements: scene.elements,
          files: scene.files,
          // Virgil is the hand-drawn face the bundle ships (Excalifont's licence is not established).
          appState: {
            viewBackgroundColor: (scene.appState && scene.appState.viewBackgroundColor) || '#ffffff',
            currentItemFontFamily: FONT_FAMILY.Virgil
          },
          scrollToContent: true
        },
        theme: options.theme === 'dark' ? 'dark' : 'light',
        labels: labels,
        confirmCancel: options.confirmCancel,
        onFinish: onFinish
      }));
    });
  });
  var settle = function () { openNow = null; };
  openNow.then(settle, settle);
  return openNow;
}

/* The Board (docs/adr/0052) -------------------------------------------------------------------- */

// A card or a column's heading is a rectangle with its words bound inside it, marked
// customData.woBoard = { kind, block (the draft's block id), faded }. The page says which there
// are and what they say (setCards) and where they go when the draft and the board disagree (move);
// the writer moves them freely, and draws, connects and pins notes around them.
var CARD_WIDTH = 260;
var CARD_LOOKS = {
  heading: { backgroundColor: '#f1efe9', strokeColor: '#cfcabd', locked: true, verticalAlign: 'middle' },
  card: { backgroundColor: '#ffffff', strokeColor: '#cfcabd', locked: false, verticalAlign: 'top' }
};

function boardData(element) {
  return (!element.isDeleted && element.customData && element.customData.woBoard) || null;
}

function makeCard(item, old) {
  var look = CARD_LOOKS[item.kind];
  var made = convertToExcalidrawElements([{
    type: 'rectangle',
    id: old ? old.id : undefined,
    x: old ? old.x : 0,
    y: old ? old.y : 0,
    width: old ? old.width : CARD_WIDTH,
    backgroundColor: look.backgroundColor,
    strokeColor: look.strokeColor,
    fillStyle: 'solid',
    strokeWidth: 1,
    roughness: 0,
    roundness: { type: 3, value: 10 },
    opacity: item.faded ? 45 : 100,
    locked: look.locked,
    customData: { woBoard: { kind: item.kind, block: item.id, faded: Boolean(item.faded) } },
    label: { text: item.text, fontSize: 16, fontFamily: FONT_FAMILY.Nunito, textAlign: 'left', verticalAlign: look.verticalAlign, strokeColor: '#1b1b1f' }
  }], { regenerateIds: false });
  var rect = made[0];
  // The words keep one id per card, and the card keeps the arrows the writer tied to it.
  var label = Object.assign({}, made[1], { id: rect.id + '-words', opacity: rect.opacity });
  var arrows = ((old && old.boundElements) || []).filter(function (bound) { return bound.type !== 'text'; });
  return [Object.assign({}, rect, { boundElements: [{ type: 'text', id: label.id }].concat(arrows) }), label];
}

/** An arrow whose end was tied to something now gone is tied to nothing there. */
function untied(element, gone) {
  var change = {};
  if (element.startBinding && gone[element.startBinding.elementId]) change.startBinding = null;
  if (element.endBinding && gone[element.endBinding.elementId]) change.endBinding = null;
  return Object.keys(change).length ? newElementWith(element, change) : element;
}

/** The scene with exactly these cards: each made, or made again where it was; a card not listed is taken away. */
function withCards(current, items) {
  var wanted = {};
  items.forEach(function (item) { wanted[item.id] = item; });
  var olds = {};
  var gone = {};
  var copies = {};
  current.forEach(function (element) {
    var data = boardData(element);
    if (!data) return;
    var item = wanted[data.block];
    if (!item || item.kind !== data.kind) gone[element.id] = true;
    else if (olds[data.block]) copies[element.id] = true;
    else olds[data.block] = element;
  });
  var ours = {};
  Object.keys(olds).forEach(function (block) { ours[olds[block].id] = block; });
  var fresh = {};
  var next = [];
  current.forEach(function (element) {
    if (gone[element.id] || (element.type === 'text' && (gone[element.containerId] || ours[element.containerId]))) return;
    if (ours[element.id]) return next.push.apply(next, makeCard(wanted[ours[element.id]], element));
    // A copy the writer made of a card is a shape of theirs, not a second card.
    next.push(untied(copies[element.id] ? newElementWith(element, { customData: {} }) : element, gone));
  });
  items.forEach(function (item) {
    if (olds[item.id]) return;
    fresh[item.id] = true;
    next.push.apply(next, makeCard(item, null));
  });
  return { elements: next, fresh: fresh };
}

function shifted(point, by, share) {
  return [point[0] + by.dx * share, point[1] + by.dy * share];
}

/** An arrow tied to a card that moved: its tied end goes with the card. */
function movedArrow(arrow, delta) {
  var none = { dx: 0, dy: 0 };
  var start = (arrow.startBinding && delta[arrow.startBinding.elementId]) || none;
  var end = (arrow.endBinding && delta[arrow.endBinding.elementId]) || none;
  if (start === none && end === none) return arrow;
  var stretch = { dx: end.dx - start.dx, dy: end.dy - start.dy };
  var last = Math.max(1, arrow.points.length - 1);
  var points = arrow.points.map(function (point, i) { return shifted(point, stretch, i / last); });
  var xs = points.map(function (point) { return point[0]; });
  var ys = points.map(function (point) { return point[1]; });
  return newElementWith(arrow, {
    x: arrow.x + start.dx,
    y: arrow.y + start.dy,
    points: points,
    width: Math.max.apply(null, xs) - Math.min.apply(null, xs),
    height: Math.max.apply(null, ys) - Math.min.apply(null, ys)
  });
}

/** The scene with each card of `moves` ([{ id, x, y }]) put there, its words and its arrows with it. */
function withMoves(current, moves) {
  var to = {};
  moves.forEach(function (move) { to[move.id] = move; });
  var delta = {};
  current.forEach(function (element) {
    var data = boardData(element);
    if (data && to[data.block]) delta[element.id] = { dx: to[data.block].x - element.x, dy: to[data.block].y - element.y };
  });
  return current.map(function (element) {
    var own = delta[element.id] || (element.type === 'text' && delta[element.containerId]);
    if (own) return newElementWith(element, { x: element.x + own.dx, y: element.y + own.dy });
    return element.type === 'arrow' && !element.isDeleted ? movedArrow(element, delta) : element;
  });
}

function placesOf(elements, fresh) {
  var places = [];
  elements.forEach(function (element) {
    var data = boardData(element);
    if (!data) return;
    places.push({ id: data.block, kind: data.kind, x: element.x, y: element.y, width: element.width, height: element.height, fresh: Boolean(fresh[data.block]) });
  });
  return places;
}

// The cards' words are measured as they are made, so their face has to be there first. Excalidraw
// lists its faces a moment after it starts: ask until the face is one of them (two seconds at most).
function cardFace(doc, tries) {
  return doc.fonts.load('16px Nunito', 'Aa ¶ ·').then(function (faces) {
    if (faces.length || tries <= 0) return null;
    return new Promise(function (resolve) { setTimeout(resolve, 50); }).then(function () { return cardFace(doc, tries - 1); });
  });
}

/** A stored scene whose cards are told their blocks' new ids. */
function renamed(scene, renames) {
  var elements = (scene.elements || []).map(function (element) {
    var data = element.customData && element.customData.woBoard;
    if (!data || !renames[data.block]) return element;
    return Object.assign({}, element, { customData: { woBoard: Object.assign({}, data, { block: renames[data.block] }) } });
  });
  return { elements: elements, files: scene.files || {}, background: scene.background };
}

/**
 * Open the Board's canvas in `host` on a stored scene (or none). Resolves, once the canvas is
 * up, with its handle:
 *   setCards(items) -> places   the cards and headings there must be ([{ id, kind, text, faded }])
 *   move(moves)     -> places   put cards somewhere ([{ id, x, y }])
 *   scene()         -> { elements, files, background }, to store
 *   fit()           show the whole board
 *   close()
 * A place is { id, kind, x, y, width, height, fresh }. onChange(places) is called when the writer
 * changes the board, not when the page does.
 */
function openBoard(options) {
  if (openNow) return Promise.reject(new Error('A drawing is already open'));
  var labels = labelsOf(options);
  var stored = renamed(options.scene || {}, options.renames || {});
  var opening = new Promise(function (resolve) {
    var el = makeHost(options);
    ensureStyle(el.ownerDocument);
    var root = createRoot(el);
    var api = null;
    var lastHash = null;
    var namer = setInterval(function () {
      nameCanvases(el, labels.canvas);
      focusDialog(el.ownerDocument);
      // Where the board is scrolled and zoomed to (a point of the scene is at (x + scrollX) * zoom
      // from the canvas's corner): for the journeys, which move cards as a writer does.
      var view = api && api.getAppState();
      if (view) el.setAttribute('data-wo-view', [view.scrollX, view.scrollY, view.zoom.value].join(' '));
    }, 250);
    function all() { return api.getSceneElementsIncludingDeleted(); }
    // The page's own changes are not the writer's: not in the canvas's undo, and not told back.
    function put(elements, fresh) {
      api.updateScene({ elements: elements, captureUpdate: CaptureUpdateAction.NEVER });
      lastHash = hashElementsVersion(all());
      return placesOf(all(), fresh || {});
    }
    var handle = {
      setCards: function (items) {
        var next = withCards(all(), items);
        return put(next.elements, next.fresh);
      },
      move: function (moves) { return put(withMoves(all(), moves)); },
      places: function () { return placesOf(all(), {}); },
      scene: function () {
        return JSON.parse(JSON.stringify({ elements: api.getSceneElements(), files: api.getFiles(), background: api.getAppState().viewBackgroundColor }));
      },
      fit: function () { api.scrollToContent(api.getSceneElements(), { fitToViewport: true, viewportZoomFactor: 0.9, maxZoom: 1, animate: false }); },
      close: function () {
        clearInterval(namer);
        root.unmount();
        el.remove();
        openNow = null;
      }
    };
    function onApi(made) {
      if (api || !made) return;
      api = made;
      var ready = function () { resolve(handle); };
      cardFace(el.ownerDocument, 40).then(ready, ready);
    }
    function onChange(elements) {
      var hash = hashElementsVersion(elements);
      var first = lastHash === null;
      if (hash === lastHash) return;
      lastHash = hash;
      if (!first && options.onChange) options.onChange(placesOf(elements, {}));
    }
    root.render(createElement(Surface, {
      initialData: {
        elements: stored.elements,
        files: stored.files,
        appState: { viewBackgroundColor: stored.background || '#faf8f4', currentItemFontFamily: FONT_FAMILY.Virgil },
        scrollToContent: true
      },
      theme: options.theme === 'dark' ? 'dark' : 'light',
      labels: labels,
      bar: false,
      onApi: onApi,
      onChange: onChange
    }));
  });
  openNow = opening;
  return opening;
}

/** A PNG of a stored drawing, from the scene its SVG carries (Word and LaTeX take no SVG). */
function toPng(svg, options) {
  options = options || {};
  return sceneOf(svg).then(function (scene) {
    var opts = exportOptions(scene, options.background);
    opts.appState.exportEmbedScene = false;
    opts.mimeType = 'image/png';
    opts.getDimensions = function (width, height) {
      var scale = options.scale || 2;
      return { width: Math.round(width * scale), height: Math.round(height * scale), scale: scale };
    };
    return exportToBlob(opts);
  });
}

/** Whether an SVG is a drawing this bundle can reopen. */
function isDrawing(svg) {
  return typeof svg === 'string' && svg.indexOf('payload-type:application/vnd.excalidraw+json') !== -1;
}

window.WriteOnDrawing = {
  engine: 'excalidraw',
  engineVersion: process.env.WO_EXCALIDRAW_VERSION,
  open: open,
  openBoard: openBoard,
  toPng: toPng,
  sceneOf: sceneOf,
  isDrawing: isDrawing
};
