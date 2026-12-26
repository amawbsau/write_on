'use strict';

// What the main process will do for the page (design review items 4 and 5). The page is the app's
// own, but a compromised renderer can ask main for anything, so main checks: a request goes only to
// an https address (http only to this computer, for Ollama), never to link-local or metadata
// addresses, never with credentials in the URL and never through a redirect nobody checked
// (net-request.js sends it, to the address checkAddress passed); a save goes without a dialog only
// to a Markdown path that an open or save dialog returned this session.

var path = require('path');
var net = require('net');

var METADATA_HOSTS = ['metadata.google.internal', 'metadata'];
// Link-local, and the fixed addresses cloud providers answer metadata on: [address, prefix].
var REFUSED_V4 = [['169.254.0.0', 16], ['100.100.100.200', 32], ['168.63.129.16', 32], ['192.0.0.192', 32]];
var REFUSED_V6 = [['fe80::', 10], ['fd00:ec2::254', 128], ['fd20:ce::254', 128]];

/** An IPv4 address as the two hex groups an IPv6 address holds it in. */
function hexGroups(v4) {
  var b = v4.split('.').map(Number);
  return ((b[0] << 8) | b[1]).toString(16) + ':' + ((b[2] << 8) | b[3]).toString(16);
}

// A BlockList also reads an IPv4-mapped address (::ffff:a.b.c.d) as the IPv4 one. The other IPv6
// forms that hold an IPv4 address are listed: IPv4-compatible, NAT64 (64:ff9b::/96) and 6to4 (2002::/16).
var refused = new net.BlockList();
REFUSED_V4.forEach(function (row) {
  var hex = hexGroups(row[0]);
  refused.addSubnet(row[0], row[1], 'ipv4');
  refused.addSubnet('::' + hex, 96 + row[1], 'ipv6');
  refused.addSubnet('64:ff9b::' + hex, 96 + row[1], 'ipv6');
  refused.addSubnet('2002:' + hex + '::', 16 + row[1], 'ipv6');
});
REFUSED_V6.forEach(function (row) { refused.addSubnet(row[0], row[1], 'ipv6'); });

var thisComputer = new net.BlockList();
thisComputer.addAddress('127.0.0.1', 'ipv4');
thisComputer.addAddress('::1', 'ipv6');

function parse(url) {
  if (typeof url !== 'string') return null;
  try {
    return new URL(url);
  } catch (_) {
    return null;
  }
}

function inList(list, address) {
  var plain = String(address).replace(/%.*$/, ''); // a scoped address (fe80::1%eth0) without its scope
  var family = net.isIP(plain);
  return family !== 0 && list.check(plain, family === 6 ? 'ipv6' : 'ipv4');
}

/**
 * The host a parsed URL names, however it was written: without the root's trailing dot, and an IPv6
 * address without its brackets. URL has already lower-cased it and read a numeric address as the
 * dotted one.
 */
function hostOf(parsed) {
  return parsed.hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '');
}

function isThisComputer(host) {
  return host === 'localhost' || inList(thisComputer, host);
}

function refusal(reason) {
  return { ok: false, reason: reason };
}

function schemeAllows(parsed) {
  if (parsed.protocol === 'https:') return true;
  return parsed.protocol === 'http:' && isThisComputer(hostOf(parsed));
}

/** { ok: true } for an address main may connect to, or { ok: false, reason }. `localOnly` is an http request's: this computer alone. */
function checkAddress(address, localOnly) {
  if (inList(refused, address)) return refusal('Link-local and metadata addresses are refused.');
  if (localOnly && !inList(thisComputer, address)) return refusal('Only https is allowed (http only for this computer).');
  return { ok: true };
}

/** { ok: true } for a URL main may fetch, or { ok: false, reason }. */
function checkFetchUrl(url) {
  var parsed = parse(url);
  if (!parsed) return refusal('Not a URL.');
  if (!schemeAllows(parsed)) return refusal('Only https is allowed (http only for this computer).');
  if (parsed.username || parsed.password) return refusal('A URL with a name or password in it is refused.');
  var host = hostOf(parsed);
  if (METADATA_HOSTS.indexOf(host) !== -1) return refusal('Link-local and metadata addresses are refused.');
  return checkAddress(host, false);
}

function isMarkdownPath(p) {
  return typeof p === 'string' && p !== '' && path.extname(p).toLowerCase() === '.md';
}

/** The paths the open and save dialogs returned this session, and the saves they allow. */
function createApprovedPaths() {
  var approved = {};
  return {
    approve: function (p) {
      if (isMarkdownPath(p)) approved[path.resolve(p)] = true;
    },
    allows: function (p) {
      return isMarkdownPath(p) && approved[path.resolve(p)] === true;
    }
  };
}

/**
 * The answer to the page when a file could not be read or written (EL-03, ADR 0043's amendment):
 * { ok: false, reason, filePath }. `reason` is Node's error code (ENOENT, EACCES, ENOSPC, EBUSY…)
 * or UNKNOWN; the page says it in plain words (src/file-status.js). Nothing else of the error is passed on.
 */
function fileFailure(err, filePath) {
  var code = err && typeof err.code === 'string' && /^[A-Z0-9_]+$/.test(err.code) ? err.code : 'UNKNOWN';
  return { ok: false, reason: code, filePath: typeof filePath === 'string' ? filePath : '' };
}

function opensOn(filePath, isListed) {
  if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) return false;
  return !/^[\\/]{2}/.test(filePath) || Boolean(isListed && isListed(filePath));
}

/** A file's name alone, whatever folder or computer it came with; `otherwise` when there is none. */
function fileName(name, otherwise) {
  return (typeof name === 'string' && path.win32.basename(name)) || otherwise;
}

/**
 * Where the Save dialog opens (EL-04): on the draft's own file when it has a full path, so Enter
 * and the system's "Replace?" keep one file (a file of another kind is offered beside itself as
 * .md); else on the name made from the title. The dialog still asks: this only fills it in. A path
 * on another computer (a network share) is opened on only when `isListed` says main's own Open Recent
 * list has it.
 */
function saveDialogPath(payload, isListed) {
  var p = payload || {};
  if (opensOn(p.filePath, isListed)) {
    if (isMarkdownPath(p.filePath)) return p.filePath;
    var at = path.parse(p.filePath);
    return path.join(at.dir, at.name + '.md');
  }
  return fileName(p.defaultName, 'draft.md');
}

module.exports = {
  fileFailure: fileFailure,
  fileName: fileName,
  saveDialogPath: saveDialogPath,
  checkFetchUrl: checkFetchUrl,
  checkAddress: checkAddress,
  createApprovedPaths: createApprovedPaths
};
