'use strict';

// A draft that names pictures and pages kept elsewhere, in every place a draft can hold one, for
// tests/draft-loads-nothing.journey.test.js and the Electron journey (docs/adr/0084). `origin` is a
// server of the test's own, which must hear nothing.
var http = require('node:http');

var EMBEDS = ['iframe', 'embeddable', 'magicframe'];

/** A server that answers with a picture and keeps what it was asked for. */
async function listener() {
  var asked = [];
  var server = http.createServer(function (req, res) {
    asked.push(req.url);
    res.writeHead(200, { 'Content-Type': 'image/png' });
    res.end();
  });
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  return { origin: 'http://127.0.0.1:' + server.address().port, asked: asked, close: function () { server.close(); } };
}

function addresses(origin) {
  return [
    origin + '/plain.png', origin.replace('http:', 'HTTP:') + '/capitals.png', origin.replace('http:', '') + '/no-scheme.png',
    'https://pictures.invalid/secure.png', 'file:///pictures/a-file.png', 'beside.png', './beside-too.png', '/from-the-root.png', 'data:text/html,page'
  ];
}

function element(type, id, more) {
  return Object.assign({
    id: id, type: type, x: 20, y: 20, width: 160, height: 90, angle: 0, strokeColor: '#1b1b1f', backgroundColor: 'transparent', fillStyle: 'solid',
    strokeWidth: 1, strokeStyle: 'solid', roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1,
    isDeleted: false, boundElements: null, updated: 1, link: null, locked: false
  }, more);
}

/** A scene with a box, a frame of every kind, and a picture kept elsewhere; the box was in the magic frame, and links to `origin`. */
function scene(origin) {
  return {
    elements: [element('rectangle', 'box', { frameId: 'magicframe1', link: origin + '/followed' })].concat(EMBEDS.map(function (type) {
      return element(type, type + '1', { x: 220, link: origin + '/' + type, name: 'Frame', customData: { generationData: { status: 'done', html: '<img src="' + origin + '/inside.png">' } } });
    }), [element('image', 'photo', { y: 160, fileId: 'far', status: 'saved', scale: [1, 1] })]),
    files: { far: { id: 'far', mimeType: 'image/png', dataURL: origin + '/in-a-drawing.png', created: 1 } }
  };
}

/** A stored drawing that carries the scene, as Excalidraw's older files write it. */
function drawing(origin) {
  var held = JSON.stringify(Object.assign({ type: 'excalidraw', version: 2, source: 'test', appState: {} }, scene(origin)));
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60" width="100" height="60"><!-- svg-source:excalidraw --><metadata>' +
    '<!-- payload-type:application/vnd.excalidraw+json --><!-- payload-version:1 --><!-- payload-start -->' +
    Buffer.from(held).toString('base64') + '<!-- payload-end --></metadata><defs></defs><rect x="0" y="0" width="100" height="60" fill="#ffffff"></rect>' +
    '<image href="' + origin + '/in-the-svg.png" width="10" height="10"/></svg>';
}

/** { markdown, images, board }: `seed` puts them together in the page. */
function draft(origin) {
  var list = addresses(origin);
  var picture = function (name) { return '![' + name + '](' + origin + '/' + name + '.png)'; };
  var stored = list.concat(origin + '/stored.png').map(function (address, i) { return { id: 'far' + i, address: address }; });
  var body = ['# On pictures ' + picture('title')].concat(
    list.map(function (address, i) { return 'Picture ' + i + ' ![caption ' + i + '](' + address + ') here.'; }),
    stored.map(function (image) { return '![stored](wo-img://' + image.id + ')'; }),
    [
      '![a drawing](wo-img://drawn)', '## A heading ' + picture('heading'), '- an item ' + picture('item'), '> a quotation ' + picture('quotation'),
      '| One | Two |\n| --- | --- |\n| ' + picture('cell') + ' | ![stored](wo-img://far0) |',
      'Words^[A note ' + picture('note') + '] and [linked ' + picture('linked') + '](https://example.invalid/).',
      '~~struck ' + picture('struck') + '~~.'
    ]).join('\n\n');
  return {
    markdown: body + '\n\n<!-- overflow -->\n\nA card ' + picture('card') + '\n',
    images: stored.map(function (image) { return { id: image.id, filename: 'a.png', dataUri: image.address }; })
      .concat({ id: 'drawn', filename: 'drawing-1.svg', dataUri: 'data:image/svg+xml;base64,' + Buffer.from(drawing(origin)).toString('base64') }),
    board: { v: 1, scene: scene(origin), order: [], leads: {} },
    feature: origin + '/feature.png'
  };
}

/** Opens the draft in a page of the app that has loaded; the variants, ghost and board are the page's own shapes. */
function seed(page, origin) {
  return page.evaluate(function (given) {
    var Core = window.WriteOnCore;
    var doc = Core.parseWorkingMarkdown(given.markdown, { title: 'On pictures' });
    doc.meta.images = {};
    given.images.forEach(function (image) { doc.meta.images[image.id] = image; });
    doc.meta.board = given.board;
    doc.meta.featureImageRef = given.feature;
    var far = given.images[0].dataUri;
    doc.blocks.push(Core.createBlock('p', ['One way ![x](' + far + ')', 'Another way ![x](' + far + ')']));
    doc.blocks.push(Core.createBlock('p', [Core.serializeInlineTokens([
      { kind: 'text', value: 'Some ' },
      { kind: 'alt', id: 'far-alt', active: 0, options: ['words ![x](' + far + ')', 'others ![x](' + far + ')'] },
      { kind: 'ghost', text: ' and set aside ![x](' + far + ')' }
    ])]));
    doc.blocks.push(Object.assign(Core.createBlock('p', ['Set aside ![x](' + far + ')']), { ghosted: true }));
    window.WriteOnApp.getState().docs.unshift(doc);
    window.WriteOnApp.switchDraft(doc.id);
  }, draft(origin));
}

module.exports = { listener: listener, addresses: addresses, scene: scene, drawing: drawing, seed: seed, EMBEDS: EMBEDS };
