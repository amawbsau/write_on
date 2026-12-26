'use strict';

var fs = require('fs');
var path = require('path');
var execFileSync = require('child_process').execFileSync;
var icons = require('./generate-icons.js');

function buildScriptableScriptSource() {
  return [
    '// Write_On — Offline Serverless iPad Wrapper for Scriptable (https://scriptable.app)',
    '// Runs write_on.html offline with iCloud Drive persistence & CORS-free Ghost/LinkedIn HTTP bridge.',
    '',
    'function pickFileManager() {',
    '  try {',
    '    var icloud = FileManager.iCloud();',
    '    icloud.documentsDirectory();',
    '    return icloud;',
    '  } catch (_) {',
    '    return FileManager.local();',
    '  }',
    '}',
    '',
    'function delay(seconds) {',
    '  return new Promise(function (resolve) {',
    '    Timer.schedule(seconds, false, resolve);',
    '  });',
    '}',
    '',
    'async function run() {',
    '  var fm = pickFileManager();',
    '  var docsDir = fm.documentsDirectory();',
    '  var dataDir = fm.joinPath(docsDir, "Write_On");',
    '  if (!fm.fileExists(dataDir)) {',
    '    fm.createDirectory(dataDir, true);',
    '  }',
    '',
    '  var htmlInData = fm.joinPath(dataDir, "write_on.html");',
    '  var htmlInRoot = fm.joinPath(docsDir, "write_on.html");',
    '  var htmlPath = fm.fileExists(htmlInData) ? htmlInData : (fm.fileExists(htmlInRoot) ? htmlInRoot : null);',
    '',
    '  if (!htmlPath) {',
    '    var alert = new Alert();',
    '    alert.title = "Locate write_on.html";',
    '    alert.message = "Pick your write_on.html file once. Write_On will copy it into iCloud Drive/Scriptable/Write_On/ for permanent offline use.";',
    '    alert.addAction("Choose write_on.html");',
    '    alert.addCancelAction("Cancel");',
    '    var choice = await alert.presentAlert();',
    '    if (choice === -1) return;',
    '    var picked = await DocumentPicker.open(["public.html"]);',
    '    if (!picked || !picked.length) return;',
    '    if (fm.isFileStoredIniCloud && fm.isFileStoredIniCloud(picked[0]) && fm.downloadFileFromiCloud) {',
    '      await fm.downloadFileFromiCloud(picked[0]);',
    '    }',
    '    var importedHtml = fm.readString(picked[0]);',
    '    fm.writeString(htmlInData, importedHtml);',
    '    htmlPath = htmlInData;',
    '  } else if (fm.isFileStoredIniCloud && fm.isFileStoredIniCloud(htmlPath) && fm.downloadFileFromiCloud) {',
    '    await fm.downloadFileFromiCloud(htmlPath);',
    '  }',
    '',
    '  var statePath = fm.joinPath(dataDir, "write_on_state.json");',
    '  var bootState = null;',
    '  // The drafts are read, or Write_On does not open: opened without them it would save over them.',
    '  while (fm.fileExists(statePath) && !bootState) {',
    '    try {',
    '      if (fm.isFileStoredIniCloud && fm.isFileStoredIniCloud(statePath) && fm.downloadFileFromiCloud) {',
    '        await fm.downloadFileFromiCloud(statePath);',
    '      }',
    '      bootState = JSON.parse(fm.readString(statePath));',
    '      if (!bootState) throw new Error("empty");',
    '    } catch (_) {',
    '      bootState = null;',
    '      var unread = new Alert();',
    '      unread.title = "Your drafts couldn\u2019t be read";',
    '      unread.message = "Write_On can\u2019t read write_on_state.json in Scriptable/Write_On just now. It may still be downloading from iCloud. Nothing has been changed. If it can never be read, move that file somewhere safe and Write_On will start afresh.";',
    '      unread.addAction("Try again");',
    '      unread.addCancelAction("Close");',
    '      if ((await unread.presentAlert()) === -1) return;',
    '    }',
    '  }',
    '',
    '  var bridgeJs = [',
    '    "window.__WRITE_ON_SCRIPTABLE_BOOT__ = " + JSON.stringify(bootState) + ";",',
    '    "(function(){",',
    '    "  var q = []; var seq = 0; var pending = {};",',
    '    "  function callNative(type, payload){",',
    '    "    seq += 1; var id = \\"sc_\\" + seq;",',
    '    "    return new Promise(function(resolve, reject){",',
    '    "      pending[id] = { resolve: resolve, reject: reject };",',
    '    "      q.push({ id: id, type: type, payload: payload });",',
    '    "    });",',
    '    "  }",',
    '    "  window.__woScriptablePop = function(){",',
    '    "    if (!q.length) return \\"[]\\";",',
    '    "    var out = q.slice(); q.length = 0; return JSON.stringify(out);",',
    '    "  };",',
    '    "  window.__woScriptableResolve = function(id, ok, resultJson){",',
    '    "    var p = pending[id]; if (!p) return;",',
    '    "    delete pending[id];",',
    '    "    var val = null; try { val = JSON.parse(resultJson); } catch(_) { val = resultJson; }",',
    '    "    if (ok) p.resolve(val); else p.reject(new Error(val && val.message ? val.message : String(val)));",',
    '    "  };",',
    '    "  window.scriptableAPI = {",',
    '    "    saveState: function(data){ return callNative(\\"saveState\\", data); },",',
    '    "    httpRequest: function(url, options){ return callNative(\\"httpRequest\\", { url: url, options: options || {} }); },",',
    '    "    exportFile: function(payload){ return callNative(\\"exportFile\\", payload || {}); },",',
    '    "    openExternal: function(url){ return callNative(\\"openExternal\\", { url: url }); }",',
    '    "  };",',
    '    "})();"',
    '  ].join("\\n");',
    '',
    '  var rawHtml = fm.readString(htmlPath);',
    '  var injectedTag = "<sc" + "ript>\\n" + bridgeJs + "\\n<" + "/script>";',
    '  var headClose = "<" + "/head>";',
    '  var html = rawHtml.indexOf(headClose) !== -1 ? rawHtml.replace(headClose, injectedTag + "\\n" + headClose) : (injectedTag + rawHtml);',
    '',
    '  var wv = new WebView();',
    '  await wv.loadHTML(html);',
    '  var active = true;',
    '  wv.present(true).then(function () {',
    '    active = false;',
    '  });',
    '',
    '  while (active) {',
    '    try {',
    '      var poppedStr = await wv.evaluateJavaScript("window.__woScriptablePop ? window.__woScriptablePop() : \\"[]\\"", false);',
    '      var items = JSON.parse(poppedStr || "[]");',
    '      for (var i = 0; i < items.length; i += 1) {',
    '        var msg = items[i];',
    '        try {',
    '          if (msg.type === "saveState") {',
    '            fm.writeString(statePath, JSON.stringify(msg.payload));',
    '            await wv.evaluateJavaScript("window.__woScriptableResolve(" + JSON.stringify(msg.id) + ", true, \\"true\\")", false);',
    '          } else if (msg.type === "openExternal") {',
    '            Safari.open(msg.payload.url);',
    '            await wv.evaluateJavaScript("window.__woScriptableResolve(" + JSON.stringify(msg.id) + ", true, \\"true\\")", false);',
    '          } else if (msg.type === "exportFile") {',
    '            var p = msg.payload || {};',
    '            var tmpPath = fm.joinPath(fm.temporaryDirectory(), p.defaultName || "export.txt");',
    '            if (Array.isArray(p.bytes)) {',
    '              fm.write(tmpPath, Data.fromBytes(p.bytes));',
    '            } else {',
    '              fm.writeString(tmpPath, String(p.content || ""));',
    '            }',
    '            await ShareSheet.present([tmpPath]);',
    '            await wv.evaluateJavaScript("window.__woScriptableResolve(" + JSON.stringify(msg.id) + ", true, \\"true\\")", false);',
    '          } else if (msg.type === "httpRequest") {',
    '            var hReq = new Request(msg.payload.url);',
    '            var opts = msg.payload.options || {};',
    '            hReq.method = (opts.method || "GET").toUpperCase();',
    '            hReq.headers = opts.headers || {};',
    '            if (opts.bodyBase64) {',
    '              hReq.body = Data.fromBase64String(opts.bodyBase64);',
    '            } else if (opts.body != null) {',
    '              hReq.body = String(opts.body);',
    '            }',
    '            var respText = await hReq.loadString();',
    '            var respMeta = hReq.response || {};',
    '            var status = Number(respMeta.statusCode || 200);',
    '            var resObj = {',
    '              ok: status >= 200 && status < 300,',
    '              status: status,',
    '              text: respText,',
    '              headers: respMeta.headers || {}',
    '            };',
    '            await wv.evaluateJavaScript("window.__woScriptableResolve(" + JSON.stringify(msg.id) + ", true, " + JSON.stringify(JSON.stringify(resObj)) + ")", false);',
    '          }',
    '        } catch (opErr) {',
    '          var errObj = { message: opErr && opErr.message ? opErr.message : String(opErr) };',
    '          await wv.evaluateJavaScript("window.__woScriptableResolve(" + JSON.stringify(msg.id) + ", false, " + JSON.stringify(JSON.stringify(errObj)) + ")", false);',
    '        }',
    '      }',
    '    } catch (_) {',
    '      // ignore transient eval when view closes',
    '    }',
    '    await delay(0.15);',
    '  }',
    '}',
    '',
    'run();',
    ''
  ].join('\n');
}

function buildReadmeContent() {
  return [
    '# Running Write_On Standalone on iPad (Zero Web Server Needed)',
    '',
    'Because iPadOS Files opens local `.html` files in a restricted Quick Look preview that disables storage, **Scriptable** (free on the iPadOS App Store) runs `write_on.html` directly from iCloud Drive as a full-screen offline app — with drafts saved straight to **`iCloud Drive/Scriptable/Write_On/write_on_state.json`** and direct publishing to your Ghost blog & LinkedIn without CORS limits.',
    '',
    '---',
    '',
    '## Quick 4-Step Setup (Once)',
    '',
    '1. Install **Scriptable** (free) from the App Store on your iPad.',
    '2. Copy **`Write_On.scriptable`** and **`write_on.html`** (from this folder) into **`iCloud Drive/Scriptable/`** on your iPad (or AirDrop them from Windows/Mac -> Save to `iCloud Drive/Scriptable`).',
    '   - Optionally create a `Write_On` subfolder and put `write_on.html` inside `iCloud Drive/Scriptable/Write_On/write_on.html`.',
    '3. In Scriptable, tap **`Write_On.scriptable`** once to import it, then run **Write_On**.',
    '4. *(Optional Home Screen App Icon)*: Inside Scriptable, tap `...` on **Write_On** -> **Share -> Add to Home Screen** (choose **`Write_On-icon.png`** from this folder as the Home Screen icon).',
    '',
    'From then on, tapping **Write_On** on your iPad Home Screen launches Write_On full-screen offline forever — no computer, no terminal, and no web server required.',
    ''
  ].join('\n');
}

function buildIpadScriptable() {
  var rootDir = path.resolve(__dirname, '..');
  var distDir = path.join(rootDir, 'dist');
  var outDir = path.join(distDir, 'Write_On-ipad-scriptable');
  var standalonePath = path.join(rootDir, 'write_on.html');

  if (!fs.existsSync(standalonePath)) {
    throw new Error('write_on.html missing — run build:html first.');
  }

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  var scriptSource = buildScriptableScriptSource();
  var scriptableJson = {
    always_run_in_app: true,
    icon: {
      color: 'orange',
      glyph: 'pen-fancy'
    },
    name: 'Write_On',
    script: scriptSource,
    share_sheet_inputs: []
  };

  fs.writeFileSync(path.join(outDir, 'Write_On.js'), scriptSource, 'utf8');
  fs.writeFileSync(path.join(outDir, 'Write_On.scriptable'), JSON.stringify(scriptableJson, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(outDir, 'Write_On-icon.png'), icons.generateIconPngBuffer(512));
  fs.copyFileSync(standalonePath, path.join(outDir, 'write_on.html'));
  fs.writeFileSync(path.join(outDir, 'README-iPad-Scriptable.md'), buildReadmeContent(), 'utf8');

  var zipPath = path.join(distDir, 'Write_On-ipad-scriptable.zip');
  if (fs.existsSync(zipPath)) {
    fs.unlinkSync(zipPath);
  }
  execFileSync('python3', ['-m', 'zipfile', '-c', 'Write_On-ipad-scriptable.zip', 'Write_On-ipad-scriptable'], {
    cwd: distDir,
    stdio: 'inherit'
  });

  console.log('Built iPad Scriptable standalone bundle:', outDir);
  console.log('Created iPad Scriptable archive:', zipPath);
}

if (require.main === module) {
  buildIpadScriptable();
}

module.exports = {
  buildIpadScriptable: buildIpadScriptable,
  buildScriptableScriptSource: buildScriptableScriptSource
};
