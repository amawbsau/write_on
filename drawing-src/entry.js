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
//
// A drawing is one SVG that carries its own scene (exportEmbedScene), so `open` needs nothing else.
import { createElement, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Excalidraw, MainMenu, exportToBlob, exportToSvg, loadFromBlob, hashElementsVersion, FONT_FAMILY } from '@excalidraw/excalidraw';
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
    excalidrawAPI: apiState[1],
    initialData: props.initialData,
    theme: props.theme,
    langCode: 'en',
    name: props.labels.name,
    aiEnabled: false,
    validateEmbeddable: false,
    autoFocus: true,
    UIOptions: {
      canvasActions: { loadScene: false, saveToActiveFile: false, export: false, saveAsImage: false, toggleTheme: false },
      tools: { image: true }
    },
    onLinkOpen: function (element, event) { event.preventDefault(); }
  },
  // A menu of our own: Excalidraw's has links to its sites and socials.
  createElement(MainMenu, null,
    createElement(MainMenu.DefaultItems.SearchMenu),
    createElement(MainMenu.DefaultItems.Help),
    createElement(MainMenu.DefaultItems.ClearCanvas),
    createElement(MainMenu.DefaultItems.ChangeCanvasBackground)));
  return createElement('div', { className: 'wo-drawing__frame', style: { display: 'contents' } },
    createElement('div', { className: 'wo-drawing__bar' },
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
  toPng: toPng,
  sceneOf: sceneOf,
  isDrawing: isDrawing
};
