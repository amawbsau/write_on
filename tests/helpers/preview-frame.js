'use strict';

// The preview's frame (docs/adr/0054), read in Chromium journeys. It is sandboxed and runs no script, so nothing
// can be asked of it by script: its document is read through the browser's own tools.
var assert = require('node:assert/strict');

/**
 * Every text in the preview's frame (`w` is { page, context, cdp: a session on the page }), read through the browser's own tools: the frame can run nothing, so
 * nothing can be asked of it by script. A sandboxed frame has a process of its own, and its own session.
 */
async function frameTexts(w) {
  return inFrame(w, async function (cdp, root) {
    var texts = [];
    (function walk(node) {
      if (node.nodeType === 3 && node.nodeValue.trim()) texts.push(node.nodeValue.trim());
      (node.children || []).forEach(walk);
    })(root);
    return texts;
  });
}

/** The preview's <iframe> in the page's own DOM tree, as the browser's tools give it. */
function previewNode(root) {
  var found = null;
  (function walk(node) {
    if (node.nodeName === 'IFRAME' && (node.attributes || []).indexOf('pagePreviewFrame') !== -1) found = node;
    (node.children || []).forEach(walk);
  })(root);
  return found;
}

/**
 * Reads the frame's document with `read(cdp, root)`. A browser may keep a sandboxed frame in the page's process (its
 * document is then in the page's tree, under the <iframe>) or give it a process and a session of its own: either way
 * the document is read through the browser's tools, never by a script in the frame.
 */
async function inFrame(w, read) {
  // The browser makes the frame's page a moment after the frame is put in: wait for it, not for a time.
  await w.page.waitForFunction(function () { return document.getElementById('pagePreviewFrame') !== null; });
  var frame = null;
  for (var tries = 0; !frame && tries < 300; tries += 1) {
    frame = w.page.frames().filter(function (f) { return f.url() === 'about:srcdoc'; })[0] || null;
    if (!frame) await new Promise(function (resolve) { setTimeout(resolve, 50); });
  }
  assert.ok(frame, 'the frame holds a page');
  var inPage = previewNode((await w.cdp.send('DOM.getDocument', { depth: -1, pierce: true })).root);
  if (inPage && inPage.contentDocument) return read(w.cdp, inPage.contentDocument);
  var cdp = await w.context.newCDPSession(frame);
  var out = await read(cdp, (await cdp.send('DOM.getDocument', { depth: -1, pierce: true })).root);
  await cdp.detach();
  return out;
}

module.exports = { inFrame: inFrame, frameTexts: frameTexts };
