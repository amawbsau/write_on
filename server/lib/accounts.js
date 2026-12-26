'use strict';

// Accounts (docs/adr/0006, decision 4): invitations made by an admin, registration with one,
// sign-in, recovery codes and adding a passkey, all through whichever provider the settings
// chose. Users are keyed by the app's own random id; a provider only gives (provider, subject).
// A ceremony (begin, then finish) keeps its state here, on the server, for five minutes, once.
var tokens = require('./tokens.js');
var HttpError = require('./http.js').HttpError;

var INVITATION_TTL_MS = 7 * 86400000;
var CEREMONY_TTL_MS = 5 * 60000;
var RECOVERY_CODES = 10;
var NAME_MAX = 80;
var LABEL_MAX = 40;
var PRUNE_ABOVE = 1000;

/** Makes an invitation: the link to send (its token only in the fragment, never in a log). */
function invite(db, request) {
  var token = tokens.randomToken();
  var expiresAt = request.now + INVITATION_TTL_MS;
  var id = tokens.hashToken(token);
  db.createInvitation({ tokenHash: id, admin: request.admin === true, createdBy: request.createdBy || null, now: request.now, expiresAt: expiresAt });
  // `id` is the one the admin's list gives (the token's hash), so the page can put the link on its row (HO-03).
  return { id: id, url: request.origin + '/#invite=' + token, admin: request.admin === true, expiresAt: new Date(expiresAt).toISOString() };
}

/** A display name: one line, trimmed, 1 to 80 characters; '' when it isn't one. */
function cleanName(raw) {
  var name = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  // eslint-disable-next-line no-control-regex
  return name.length <= NAME_MAX && !/[\u0000-\u001f\u007f]/.test(name) ? name : '';
}

/** A passkey's name as its writer gave it (ADR 0050): one line, trimmed, at most 40 characters, '' for none; null when it isn't one. */
function cleanLabel(raw) {
  if (raw === undefined) return '';
  var label = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : null;
  // eslint-disable-next-line no-control-regex
  return label !== null && label.length <= LABEL_MAX && !/[\u0000-\u001f\u007f]/.test(label) ? label : null;
}

/** Ten new recovery codes, to be shown once and stored only as hashes. */
function newRecoveryCodes() {
  var codes = [];
  for (var i = 0; i < RECOVERY_CODES; i += 1) codes.push(tokens.recoveryCode());
  return codes;
}

function createCeremonies(clock) {
  var pending = new Map();
  return {
    keep: function (kind, state, extra) {
      var now = clock();
      if (pending.size > PRUNE_ABOVE) pending.forEach(function (c, id) { if (now >= c.expires) pending.delete(id); });
      var id = tokens.randomToken();
      pending.set(id, { kind: kind, state: state, extra: extra || {}, expires: now + CEREMONY_TTL_MS });
      return id;
    },
    take: function (id, kind) {
      var ceremony = pending.get(id);
      pending.delete(id);
      if (!ceremony || ceremony.kind !== kind || clock() >= ceremony.expires) throw new HttpError(400, 'ceremony_expired');
      return ceremony;
    }
  };
}

function createAccounts(options) {
  var db = options.db;
  var provider = options.provider;
  var clock = options.clock || Date.now;
  var log = options.log;
  var ceremonies = createCeremonies(clock);

  async function beginRegistration(body) {
    var token = typeof body.invitation === 'string' ? body.invitation : '';
    var invitation = token ? db.invitation(tokens.hashToken(token), clock()) : null;
    if (!invitation) throw new HttpError(400, 'invitation_invalid');
    var name = cleanName(body.name);
    if (!name) throw new HttpError(400, 'name_required');
    var begun = await provider.beginRegistration({ subject: tokens.randomToken(), userName: name, exclude: [] });
    var extra = { tokenHash: tokens.hashToken(token), name: name, admin: invitation.admin };
    return { ceremony: ceremonies.keep('register', begun.state, extra), options: begun.options };
  }

  async function finishRegistration(body) {
    var ceremony = ceremonies.take(body.ceremony, 'register');
    var done = await provider.finishRegistration(ceremony.state, body.response);
    var userId = tokens.randomToken(16);
    var codes = newRecoveryCodes();
    var now = clock();
    db.transaction(function () {
      db.createUser({ id: userId, name: ceremony.extra.name, admin: ceremony.extra.admin, now: now });
      if (!db.useInvitation(ceremony.extra.tokenHash, userId, now)) throw new HttpError(400, 'invitation_invalid');
      db.addIdentity({ provider: provider.name, subject: done.subject, userId: userId, now: now });
      done.commit(now);
      db.replaceRecoveryCodes(userId, codes.map(tokens.hashCode), now);
    });
    log.info('account created', { userId: userId, admin: ceremony.extra.admin, provider: provider.name });
    return { user: db.user(userId), recoveryCodes: codes };
  }

  async function beginSignIn() {
    var begun = await provider.beginSignIn();
    return { ceremony: ceremonies.keep('signin', begun.state), options: begun.options };
  }

  async function finishSignIn(body) {
    var ceremony = ceremonies.take(body.ceremony, 'signin');
    var done = await provider.finishSignIn(ceremony.state, body.response);
    var userId = db.identityUser(provider.name, done.subject);
    if (!userId) throw new HttpError(401, 'sign_in_failed');
    db.transaction(function () { done.commit(clock()); });
    log.info('signed in', { userId: userId, provider: provider.name });
    return db.user(userId);
  }

  /** Signs in with a recovery code, which is then spent. */
  function recover(body) {
    var code = tokens.normaliseCode(body.code);
    var userId = code ? db.useRecoveryCode(tokens.hashToken(code), clock()) : null;
    if (!userId) throw new HttpError(401, 'recovery_failed');
    log.info('recovery code used', { userId: userId });
    return { user: db.user(userId), codesLeft: db.recoveryCodesLeft(userId) };
  }

  /** Whether a token is a live invitation's (HO-08, ADR 0050): unused and unexpired. Nothing else of it is told. */
  function invitationLive(token) {
    return typeof token === 'string' && token !== '' && db.invitation(tokens.hashToken(token), clock()) !== null;
  }

  async function beginAddPasskey(user, body) {
    var label = cleanLabel((body || {}).label);
    if (label === null) throw new HttpError(400, 'bad_label');
    var subject = db.identityOf(user.id, provider.name) || tokens.randomToken();
    var exclude = db.passkeysOf(user.id).map(function (p) { return p.id; });
    var begun = await provider.beginRegistration({ subject: subject, userName: user.name, exclude: exclude });
    return { ceremony: ceremonies.keep('add', begun.state, { userId: user.id, label: label }), options: begun.options };
  }

  async function finishAddPasskey(user, body) {
    var ceremony = ceremonies.take(body.ceremony, 'add');
    if (ceremony.extra.userId !== user.id) throw new HttpError(400, 'ceremony_expired');
    var done = await provider.finishRegistration(ceremony.state, body.response);
    var now = clock();
    db.transaction(function () {
      if (!db.identityUser(provider.name, done.subject)) db.addIdentity({ provider: provider.name, subject: done.subject, userId: user.id, now: now });
      done.commit(now, ceremony.extra.label);
    });
    log.info('passkey added', { userId: user.id });
    return { passkeys: db.passkeysOf(user.id).length };
  }

  /** Asks a signed-in person for one of their own passkeys again (ADR 0083). */
  async function beginCheck(user) {
    var own = db.passkeysOf(user.id).map(function (p) { return { id: p.id, transports: p.transports }; });
    var begun = await provider.beginSignIn(own);
    return { ceremony: ceremonies.keep('check', begun.state, { userId: user.id }), options: begun.options };
  }

  /** The answer: refused as 403, never the 401 that says the session has ended. */
  async function finishCheck(user, body) {
    var ceremony = ceremonies.take(body.ceremony, 'check');
    var done = await provider.finishSignIn(ceremony.state, body.response).catch(function (err) {
      throw err.code === 'sign_in_failed' ? new HttpError(403, 'check_failed') : err;
    });
    if (ceremony.extra.userId !== user.id || db.identityUser(provider.name, done.subject) !== user.id) throw new HttpError(403, 'check_failed');
    db.transaction(function () { done.commit(clock()); });
    return { checked: true };
  }

  return {
    beginCheck: beginCheck,
    finishCheck: finishCheck,
    invite: function (request) { return invite(db, Object.assign({ now: clock(), origin: options.origin }, request)); },
    invitationLive: invitationLive,
    beginRegistration: beginRegistration,
    finishRegistration: finishRegistration,
    beginSignIn: beginSignIn,
    finishSignIn: finishSignIn,
    recover: recover,
    beginAddPasskey: beginAddPasskey,
    finishAddPasskey: finishAddPasskey
  };
}

module.exports = { createAccounts: createAccounts, invite: invite, cleanName: cleanName, cleanLabel: cleanLabel, newRecoveryCodes: newRecoveryCodes };
