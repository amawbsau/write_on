'use strict';

var fs = require('fs');
var path = require('path');
var execFileSync = require('child_process').execFileSync;
var icons = require('./generate-icons.js');
var pagePolicy = require('./page-policy.js');

// These four go into the script as they are written here (Function.toString), so they use nothing outside
// themselves and nothing Scriptable's JavaScript lacks (it has no URL).

/** A value as JavaScript that can stand in an inline script: no `<`, and no line separator, as itself. */
function asScript(value) {
  return JSON.stringify(value === undefined ? null : value).replace(/[<\u2028\u2029]/g, function (c) {
    return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4);
  });
}

/** The page with `tag` at the end of its head, both as they were written ($ means nothing here). */
function withInHead(page, tag) {
  var at = page.indexOf('</head>');
  return at === -1 ? tag + page : page.slice(0, at) + tag + '\n' + page.slice(at);
}

/** Why the script won't fetch an address for the page, or '': electron/ipc-guard.js's rules, read without URL. */
function fetchRefusal(url) {
  var parts = /^https:\/\/([^/?#\\\s]+)(?:[/?#]|$)/i.exec(String(url));
  if (!parts) return 'Only https is allowed.';
  if (parts[1].indexOf('@') !== -1) return 'A URL with a name or password in it is refused.';
  var host = parts[1].normalize('NFKC').replace(/\u3002/g, '.').toLowerCase().replace(/:\d*$/, '').replace(/\.$/, '');
  if (/[%:[\]/@?#\\]/.test(host)) return 'Only a host\u2019s name is allowed, or an address like 192.0.2.1.';
  var isNumber = /(^|\.)(0x[0-9a-f]*|\d+)$/.test(host);
  if (isNumber && !/^(0|[1-9]\d{0,2})(\.(0|[1-9]\d{0,2})){3}$/.test(host)) return 'Only a host\u2019s name is allowed, or an address like 192.0.2.1.';
  if (/^169\.254\./.test(host) || host === 'metadata' || host === 'metadata.google.internal') return 'Link-local and metadata addresses are refused.';
  return '';
}

/** Whether a link may be handed to Safari: electron/navigation.js's kinds. */
function mayOpen(url) {
  return /^(https?:\/\/|mailto:)/i.test(String(url));
}

function buildScriptableScriptSource() {
  return [
    '// drafti.ng — Offline Serverless iPad Wrapper for Scriptable (https://scriptable.app)',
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
    asScript.toString(),
    withInHead.toString(),
    fetchRefusal.toString(),
    mayOpen.toString(),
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
    '    alert.message = "Pick your write_on.html file once. drafti.ng will copy it into iCloud Drive/Scriptable/Write_On/ for permanent offline use.";',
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
    '  // The drafts are read, or drafti.ng does not open: opened without them it would save over them.',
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
    '      unread.message = "drafti.ng can\u2019t read write_on_state.json in Scriptable/Write_On just now. It may still be downloading from iCloud. Nothing has been changed. If it can never be read, move that file somewhere safe and drafti.ng will start afresh.";',
    '      unread.addAction("Try again");',
    '      unread.addCancelAction("Close");',
    '      if ((await unread.presentAlert()) === -1) return;',
    '    }',
    '  }',
    '',
    '  var bridgeJs = [',
    '    "window.__WRITE_ON_SCRIPTABLE_BOOT__ = " + asScript(bootState) + ";",',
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
    '  var html = withInHead(rawHtml, injectedTag);',
    '',
    '  var wv = new WebView();',
    '  await wv.loadHTML(html);',
    '  function answer(id, ok, value) {',
    '    return wv.evaluateJavaScript("window.__woScriptableResolve(" + asScript(id) + ", " + ok + ", " + asScript(JSON.stringify(value)) + ")", false);',
    '  }',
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
    '            await answer(msg.id, true, true);',
    '          } else if (msg.type === "openExternal") {',
    '            if (!mayOpen(msg.payload.url)) throw new Error("Only web and mail links open.");',
    '            Safari.open(msg.payload.url);',
    '            await answer(msg.id, true, true);',
    '          } else if (msg.type === "exportFile") {',
    '            var p = msg.payload || {};',
    '            var tmpPath = fm.joinPath(fm.temporaryDirectory(), String(p.defaultName || "export.txt").replace(/[\\/\\\\]/g, "-"));',
    '            if (Array.isArray(p.bytes)) {',
    '              fm.write(tmpPath, Data.fromBytes(p.bytes));',
    '            } else {',
    '              fm.writeString(tmpPath, String(p.content || ""));',
    '            }',
    '            await ShareSheet.present([tmpPath]);',
    '            await answer(msg.id, true, true);',
    '          } else if (msg.type === "httpRequest") {',
    '            var refused = fetchRefusal(msg.payload.url);',
    '            if (refused) throw new Error(refused);',
    '            var hReq = new Request(msg.payload.url);',
    '            var moved = false; // a redirect is not followed, and an answer from beyond one not given',
    '            hReq.onRedirect = function () { moved = true; return null; };',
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
    '            if (moved && (status < 300 || status > 399)) throw new Error("A redirect is not followed.");',
    '            var resObj = {',
    '              ok: status >= 200 && status < 300,',
    '              status: status,',
    '              text: respText,',
    '              headers: respMeta.headers || {}',
    '            };',
    '            await answer(msg.id, true, resObj);',
    '          }',
    '        } catch (opErr) {',
    '          var errObj = { message: opErr && opErr.message ? opErr.message : String(opErr) };',
    '          await answer(msg.id, false, errObj);',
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
    '# Running drafti.ng Standalone on iPad (Zero Web Server Needed)',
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
    'From then on, tapping **Write_On** on your iPad Home Screen launches drafti.ng full-screen offline forever — no computer, no terminal, and no web server required.',
    '',
    '**Updating:** replace both `Write_On.scriptable` (import it again) and `write_on.html`. Publishing goes only to `https://` addresses, and a redirect is not followed.',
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
  pagePolicy.writeShipped(standalonePath, path.join(outDir, 'write_on.html'));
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
