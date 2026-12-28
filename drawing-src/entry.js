// The drawing bundle's entry (docs/adr/0044): Excalidraw and React behind a small bridge,
// `window.WriteOnDrawing`. The page is plain JavaScript and never imports React: it loads this
// one file when a drawing is opened and talks to the bridge.
//
//   WriteOnDrawing.open({ host, svg, theme, labels, background, confirmCancel, openLink, onLeftOut })
//     -> Promise of { svg, width, height, shapes }, or null when the writer cancels
//     (confirmCancel() is asked first when the drawing has changed; false keeps it open)
//     (a drawing whose canvas has no colour of its own is drawn on what is behind the canvas, the
//     page's paper, and stored on white: docs/adr/0071)
//     (openLink(href) is asked to open a shape's link; onLeftOut() is called if the drawing held
//     something that would load from elsewhere, which is left out of it: docs/adr/0084)
//   WriteOnDrawing.toPng(svg, { scale }) -> Promise of a PNG Blob (for Word and LaTeX)
//   WriteOnDrawing.sceneOf(svg) -> Promise of the scene the SVG carries ({ elements, files, appState })
//   WriteOnDrawing.isDrawing(svg) -> whether the SVG carries a scene
//   WriteOnDrawing.openBoard({ host, scene, renames, theme, labels, onChange })
//     -> Promise of the Board's canvas (docs/adr/0052): { setCards, move, addCard, setWords,
//        remove, adopt, busy, scene, fit, close, leftOut }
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
  // A card of the Board looks as the page says: Excalidraw's panel of strokes and fills is not
  // shown while only cards are selected, where it would cover the first column.
  '.wo-drawing--cards .selected-shape-actions{display:none!important}',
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

// The elements that show another page in a frame. None is opened, kept or drawn (docs/adr/0084).
var EMBEDS = ['iframe', 'embeddable', 'magicframe'];

function isEmbed(element) {
  return EMBEDS.indexOf(element.type) !== -1;
}

/** Whether a picture may be drawn: the page's one rule (src/shown-images.js), which is there before this bundle is. */
function drawable(file) {
  var rule = window.WriteOnShownImages;
  return Boolean(rule && file) && rule.drawable(file.dataURL);
}

/** An element no longer tied to, or inside, anything in `gone`. */
function freed(element, gone) {
  var next = untied(element, gone);
  return next.frameId && gone[next.frameId] ? newElementWith(next, { frameId: null }) : next;
}

/** A scene with nothing in it that would load from elsewhere, and whether anything was left out; the rest as it was. */
function selfContained(scene) {
  var gone = {};
  var files = {};
  var all = scene.files || {};
  (scene.elements || []).forEach(function (element) { if (isEmbed(element)) gone[element.id] = true; });
  Object.keys(all).forEach(function (id) { if (drawable(all[id])) files[id] = all[id]; });
  return Object.assign({}, scene, {
    elements: (scene.elements || []).filter(function (element) { return !isEmbed(element); }).map(function (element) { return freed(element, gone); }),
    files: files,
    leftOut: Object.keys(gone).length > 0 || Object.keys(files).length < Object.keys(all).length
  });
}

/** The scene an SVG carries: its elements, files and the background it was drawn on. */
function sceneOf(svg) {
  return loadFromBlob(svgBlob(svg), null, null).then(selfContained);
}

// The canvas as it comes is white; white, transparent or nothing is "no colour of its own"
// (docs/adr/0071): such a drawing is stored on white, as it always was, drawn on a canvas that
// lets the page's paper through, and shown by the page on its paper. Any other colour was chosen.
var NO_GROUND = ['#fff', '#ffffff', 'white', 'transparent'];

/** The colour the writer gave the canvas, or null for the canvas as it comes. */
function groundOf(scene) {
  var colour = scene.appState && scene.appState.viewBackgroundColor;
  return !colour || NO_GROUND.indexOf(String(colour).toLowerCase()) !== -1 ? null : colour;
}

function exportOptions(scene, background) {
  return {
    elements: scene.elements.filter(function (el) { return !el.isDeleted && !isEmbed(el); }),
    files: scene.files,
    appState: {
      exportEmbedScene: true,
      exportBackground: background !== false,
      exportWithDarkMode: false,
      viewBackgroundColor: groundOf(scene) || '#ffffff'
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

/** A middle click on a link's box would open it past onLinkOpen. */
function noNewTab(event) {
  if (event.target.closest('a[href]')) event.preventDefault();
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
    // The page opens a shape's link as it opens its own; the canvas never does.
    onLinkOpen: function (element, event) {
      event.preventDefault();
      if (props.openLink) props.openLink(element.link);
    }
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
    createElement('div', { className: 'wo-drawing__canvas', onPointerDownCapture: touched, onKeyDownCapture: touched, onAuxClickCapture: noNewTab }, canvas));
}

function labelsOf(options) {
  var given = options.labels || {};
  return {
    done: given.done || 'Done',
    cancel: given.cancel || 'Cancel',
    name: given.name || 'Drawing',
    canvas: given.canvas || 'Drawing canvas',
    newCard: given.newCard || 'new'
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
    if (scene.leftOut && options.onLeftOut) options.onLeftOut();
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
          // New words are in Excalifont; a drawing's own words keep the face they were made in.
          appState: {
            viewBackgroundColor: groundOf(scene) || 'transparent',
            currentItemFontFamily: FONT_FAMILY.Excalifont
          },
          scrollToContent: true
        },
        theme: options.theme === 'dark' ? 'dark' : 'light',
        labels: labels,
        confirmCancel: options.confirmCancel,
        openLink: options.openLink,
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
// A card "not written yet" (slice G4) is the writer's own: customData.woBoard = { kind: 'new' },
// known to the page as NEW_CARD + its element's id, its words the writer's to edit. Once Apply has
// made it a paragraph it is that block's card and keeps its line ({ kind: 'card', block, line })
// until the paragraph has words; if the paragraph goes first, it is a new card again.
var CARD_WIDTH = 260;
var NEW_CARD = 'wo-board-new-';
var INK = '#1b1b1f';
var QUIET_INK = '#6b675f';
var CARD_LOOKS = {
  heading: { backgroundColor: '#f1efe9', strokeColor: '#cfcabd', locked: true, verticalAlign: 'middle' },
  card: { backgroundColor: '#ffffff', strokeColor: '#cfcabd', locked: false, verticalAlign: 'top' },
  new: { backgroundColor: '#ffffff', strokeColor: '#cfcabd', locked: false, verticalAlign: 'top' }
};
var PLANNED_LOOK = { strokeStyle: 'dashed', ink: QUIET_INK };
// A ghosted paragraph's card: faint, its words grey (the review's mock-up).
var FADED_LOOK = { opacity: 45, wordsOpacity: 70, ink: QUIET_INK };
// The one card whose move waits: the page's accent, twice the line.
var MOVED_LOOK = { strokeColor: '#b4571a', strokeWidth: 2 };

function boardData(element) {
  return (!element.isDeleted && element.customData && element.customData.woBoard) || null;
}

/** The id the page knows a card by: its block's, or for a card not written yet, one from its element. */
function blockOf(element, data) {
  return data.kind === 'new' ? NEW_CARD + element.id : data.block;
}

function lookOf(item) {
  var look = Object.assign({ strokeWidth: 1, strokeStyle: 'solid', ink: INK, opacity: 100, wordsOpacity: 100 }, CARD_LOOKS[item.kind]);
  if (item.planned || item.kind === 'new') Object.assign(look, PLANNED_LOOK);
  if (item.faded) Object.assign(look, FADED_LOOK);
  if (item.moved) Object.assign(look, MOVED_LOOK);
  return look;
}

function dataOf(item) {
  if (item.kind === 'new') return { kind: 'new' };
  var data = { kind: item.kind, block: item.id, faded: Boolean(item.faded) };
  if (item.planned) data.line = item.words || '';
  return data;
}

function makeCard(item, old) {
  var look = lookOf(item);
  var made = convertToExcalidrawElements([{
    type: 'rectangle',
    id: old ? old.id : undefined,
    x: old ? old.x : 0,
    y: old ? old.y : 0,
    width: old ? old.width : CARD_WIDTH,
    backgroundColor: look.backgroundColor,
    strokeColor: look.strokeColor,
    fillStyle: 'solid',
    strokeWidth: look.strokeWidth,
    strokeStyle: look.strokeStyle,
    roughness: 0,
    roundness: { type: 3, value: 10 },
    opacity: look.opacity,
    locked: look.locked,
    customData: { woBoard: dataOf(item) },
    label: { text: item.text, fontSize: 16, fontFamily: FONT_FAMILY.Nunito, textAlign: 'left', verticalAlign: look.verticalAlign, strokeColor: look.ink }
  }], { regenerateIds: false });
  var rect = made[0];
  // The words keep one id per card, and the card keeps the arrows the writer tied to it.
  var label = Object.assign({}, made[1], { id: rect.id + '-words', opacity: look.wordsOpacity });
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

/**
 * The scene with exactly these cards: each made, or made again where it was; a card not listed is
 * taken away. The writer's cards not written yet stay as they are; one that had become a paragraph
 * which is no longer in the draft is a card not written yet again (`newTag` is its first line).
 */
function withCards(current, items, newTag) {
  var wanted = {};
  items.forEach(function (item) { wanted[item.id] = item; });
  var olds = {};
  var gone = {};
  var copies = {};
  var back = {};
  current.forEach(function (element) {
    var data = boardData(element);
    if (!data || data.kind === 'new') return;
    var item = wanted[data.block];
    if (!item && typeof data.line === 'string') back[element.id] = data.line;
    else if (!item || item.kind !== data.kind) gone[element.id] = true;
    else if (olds[data.block]) copies[element.id] = true;
    else olds[data.block] = element;
  });
  var ours = {};
  Object.keys(olds).forEach(function (block) { ours[olds[block].id] = block; });
  var fresh = {};
  var next = [];
  current.forEach(function (element) {
    if (gone[element.id] || (element.type === 'text' && (gone[element.containerId] || ours[element.containerId] || element.containerId in back))) return;
    if (element.id in back) return next.push.apply(next, makeCard({ kind: 'new', text: newTag + '\n' + back[element.id] }, element));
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
    var move = data && to[blockOf(element, data)];
    if (move) delta[element.id] = { dx: move.x - element.x, dy: move.y - element.y };
  });
  return current.map(function (element) {
    var own = delta[element.id] || (element.type === 'text' && delta[element.containerId]);
    if (own) return newElementWith(element, { x: element.x + own.dx, y: element.y + own.dy });
    return element.type === 'arrow' && !element.isDeleted ? movedArrow(element, delta) : element;
  });
}

/** The scene with the cards `pick` names (by the page's id for them) each replaced by what `change` gives: elements, or none. */
function withEach(current, pick, change) {
  var chosen = {};
  current.forEach(function (element) {
    var data = boardData(element);
    if (data && pick(blockOf(element, data))) chosen[element.id] = blockOf(element, data);
  });
  var next = [];
  current.forEach(function (element) {
    if (element.type === 'text' && chosen[element.containerId]) return;
    if (!chosen[element.id]) return next.push(element);
    next.push.apply(next, change(element, chosen[element.id], current.filter(function (e) { return e.containerId === element.id; })[0]));
  });
  return next;
}

function placesOf(elements, fresh) {
  var words = {};
  elements.forEach(function (element) {
    if (element.type === 'text' && element.containerId && !element.isDeleted) words[element.containerId] = element.originalText || element.text || '';
  });
  var places = [];
  elements.forEach(function (element) {
    var data = boardData(element);
    if (!data) return;
    var id = blockOf(element, data);
    var place = { id: id, kind: data.kind, x: element.x, y: element.y, width: element.width, height: element.height, fresh: Boolean(fresh[id]) };
    // A card not written yet says its own words: they are the writer's.
    if (data.kind === 'new') place.text = words[element.id] || '';
    places.push(place);
  });
  return places;
}

/** Whether only cards of the Board are selected (their look is the page's, so the canvas's panel of looks is not shown). */
function onlyCardsSelected(elements, appState) {
  var picked = (appState && appState.selectedElementIds) || {};
  var some = false;
  var all = elements.every(function (element) {
    if (!picked[element.id] || element.isDeleted) return true;
    some = true;
    return Boolean(boardData(element));
  });
  return some && all;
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
  return selfContained({ elements: elements, files: scene.files, background: scene.background });
}

/**
 * Open the Board's canvas in `host` on a stored scene (or none). Resolves, once the canvas is
 * up, with its handle:
 *   setCards(items) -> places   the cards and headings there must be ([{ id, kind, text, faded }])
 *   move(moves)     -> places   put cards somewhere ([{ id, x, y }])
 *   addCard(card)   -> places   a card not written yet, the writer's ({ text, x, y })
 *   setWords(id, text) -> places   a card not written yet says this
 *   remove(id)      -> places   a card not written yet is taken away
 *   adopt(list)     the cards not written yet that are now paragraphs ([{ from, block, line }])
 *   busy()          whether the writer is in the middle of something (a drag, typing in a card)
 *   scene()         -> { elements, files, background }, to store
 *   fit()           show the whole board
 *   close()
 *   leftOut         whether something that would load from elsewhere was left out of the stored scene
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
      leftOut: stored.leftOut,
      setCards: function (items) {
        var next = withCards(all(), items, labels.newCard);
        return put(next.elements, next.fresh);
      },
      move: function (moves) { return put(withMoves(all(), moves)); },
      addCard: function (card) {
        return put(all().concat(makeCard({ kind: 'new', text: card.text }, { x: card.x, y: card.y, width: CARD_WIDTH })));
      },
      setWords: function (id, text) {
        return put(withEach(all(), function (card) { return card === id; }, function (element) {
          return makeCard({ kind: 'new', text: text }, element);
        }));
      },
      remove: function (id) {
        return put(withEach(all(), function (card) { return card === id; }, function (element, card, words) {
          return [element].concat(words || []).map(function (e) { return newElementWith(e, { isDeleted: true }); });
        }));
      },
      adopt: function (list) {
        var to = {};
        list.forEach(function (a) { to[a.from] = a; });
        put(withEach(all(), function (card) { return Boolean(to[card]); }, function (element, card, words) {
          var data = { kind: 'card', block: to[card].block, faded: false, line: to[card].line };
          return [newElementWith(element, { customData: { woBoard: data } })].concat(words || []);
        }));
      },
      busy: function () {
        var state = api.getAppState();
        return state.cursorButton === 'down' || Boolean(state.editingTextElement);
      },
      places: function () { return placesOf(all(), {}); },
      scene: function () {
        return JSON.parse(JSON.stringify({ elements: api.getSceneElements().filter(function (e) { return !isEmbed(e); }), files: api.getFiles(), background: api.getAppState().viewBackgroundColor }));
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
    function onChange(elements, appState) {
      el.classList.toggle('wo-drawing--cards', onlyCardsSelected(elements, appState));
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
        appState: { viewBackgroundColor: stored.background || '#faf8f4', currentItemFontFamily: FONT_FAMILY.Excalifont },
        scrollToContent: true
      },
      theme: options.theme === 'dark' ? 'dark' : 'light',
      labels: labels,
      bar: false,
      onApi: onApi,
      openLink: options.openLink,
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
