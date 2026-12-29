/*
 * Write_On Account
 * Signing in to the hosted app (docs/adr/0006, decision 3; slice W4a): whether the page is served
 * by Write_On's own server, the invitation in a link, the server's sign-in API (with the header its
 * CSRF check asks for), the passkey ceremonies, recovery codes, signing out, and an admin's
 * invitations; and the account's own settings (slice W8p): its passkeys (adding one, W8q), new recovery codes, signing
 * out everywhere, the export and deleting the account. Pure: the page passes in fetch and the browser's passkeys, so Node tests it all.
 * Opened as a file the page asks nothing (mayBeHosted), and it never names an origin: every call is
 * to the page's own.
 */
(function (root) {
  'use strict';

  var Bytes = root.WriteOnBytes || require('./bytes.js');
  var Days = root.WriteOnDays || require('./days.js');

  var INVITATION = /^#invite=([A-Za-z0-9_-]{16,200})$/;
  var INVITATION_START = /^#invite=/;
  // The save status's line while signed out on the hosted app (HO-05), by the save's state.
  var SAVE_LINES = { saved: 'Saved on this device only', saving: 'Saving…' };

  var FAILURES = {
    offline: 'Can’t reach drafti.ng’s server. Check the connection and try again.',
    too_many_requests: 'Too many tries. Wait a minute, then try again.',
    ceremony_expired: 'That took too long. Try again.',
    name_required: 'Type your name, then press “Make a passkey and join”.',
    invitation_invalid: 'This invitation has been used, revoked or has expired. Ask for a new one.',
    registration_failed: 'The passkey couldn’t be made. Try again.',
    sign_in_failed: 'That passkey isn’t known here. Try another, or use a recovery code.',
    recovery_failed: 'That recovery code doesn’t work. Check it against your list, or try the next one: each works once.',
    code_required: 'Type one of your recovery codes first.',
    admin_only: 'Only an admin can do that.',
    not_signed_in: 'You’ve been signed out. Sign in again.',
    invitation_used: 'That invitation has been used, so it stays as the record of who joined.',
    last_passkey: 'That’s your only passkey, so it stays: without it you could sign in only with a recovery code.',
    last_admin: 'You’re the only admin, so the account stays: invite another admin first.',
    confirm_required: 'Type your name exactly as it shows here to delete the account.',
    invitation_damaged: 'This invitation link is incomplete. Ask for it again.',
    bad_label: 'A passkey’s name is one line of up to 40 characters.',
    // A change that needs the passkey again (docs/adr/0083).
    check_again: 'Show it’s you with your passkey, then try again.',
    check_failed: 'Nothing was changed: that passkey isn’t one of this account’s.',
    check_cancelled: 'Nothing was changed: your passkey wasn’t used. If you signed in with a recovery code, add a passkey first.',
    press_again: 'That’s you. Press “Add a passkey” once more to make the new one.',
    NotAllowedError: 'The passkey was cancelled or timed out.',
    InvalidStateError: 'This device already has a passkey for this account.',
    NotSupportedError: 'This browser can’t use passkeys here.',
    passkey: 'The browser couldn’t use a passkey here. Try again, or use a recovery code.',
    // What to do next when the browser's passkey sheet ends with none used (HO-07): it gives one answer for cancelled, timed out and no passkey here.
    no_passkey: 'No passkey was used. If this device has none for this site, use a recovery code, or sign in on the device that has it and add a passkey for this one.',
    passkey_not_made: 'The passkey wasn’t made: it was cancelled or timed out. Press “Make a passkey and join” to try again.'
  };

  // The field a failure is about (HO-07): the page says it under that field and puts the focus there.
  var FIELDS = { name_required: 'name', code_required: 'code', recovery_failed: 'code' };
  var DELETED = 'Your account is deleted, with its drafts and published pages on the server. The drafts on this device are still here and belong to no account: the next one to sign in here takes them.';

  /** Only a page served over http or https can be the hosted app; a file, the iPad's and Electron's builds never are. */
  function mayBeHosted(protocol) {
    return protocol === 'http:' || protocol === 'https:';
  }

  /** The invitation token in a link's fragment (`#invite=<token>`), or null. */
  function invitationIn(hash) {
    var match = INVITATION.exec(String(hash || ''));
    return match ? match[1] : null;
  }

  /** What a link's fragment is (HO-08): 'whole' (an invitation's token), 'damaged' (it starts as one but isn't), or 'none'. */
  function invitationLink(hash) {
    if (invitationIn(hash)) return 'whole';
    return INVITATION_START.test(String(hash || '')) ? 'damaged' : 'none';
  }

  /** Whether the server says the invitation is live (ADR 0050): true, false, or null when it couldn't be asked. The token goes in the body. */
  function checkInvitation(api, token) {
    return api.post('/api/invitations/check', { invitation: token }).then(function (r) {
      return r.status === 200 && r.json && typeof r.json.live === 'boolean' ? r.json.live : null;
    });
  }

  /**
   * Arriving at the hosted app (HO-08): { open, invitation, message }. A whole invitation is checked
   * before its form shows: live (or not known, so joining itself still checks) gives `invitation`;
   * dead gives the words to say at once. A damaged link says so and asks nothing. `open` says
   * whether the Account tab opens.
   */
  function arrive(api, hash) {
    var kind = invitationLink(hash);
    if (kind === 'none') return Promise.resolve({ open: false, invitation: null, message: '' });
    if (kind === 'damaged') return Promise.resolve({ open: true, invitation: null, message: FAILURES.invitation_damaged });
    var token = invitationIn(hash);
    return checkInvitation(api, token).then(function (live) {
      if (live === false) return { open: true, invitation: null, message: FAILURES.invitation_invalid };
      return { open: true, invitation: token, message: '' };
    });
  }

  /**
   * The save status's line while no one is signed in on the hosted app (HO-05): the draft is on this
   * device only, and signing in syncs it; while a save is under way the offer stays beside "Saving…". Null
   * everywhere else, and when the status already asks something of the writer. `save` is the page's
   * saveShown, `shown` Toolbar.saveStatus's.
   */
  function saveLine(account, save, shown) {
    var calm = Boolean(save) && Boolean(shown) && shown.tone === 'calm' && Object.prototype.hasOwnProperty.call(SAVE_LINES, save.state);
    if (!account.hosted || account.user || !calm) return null;
    return { text: SAVE_LINES[save.state], action: 'Sign in to sync' };
  }

  function parseJson(text) {
    try {
      return JSON.parse(text);
    } catch (_) {
      return null;
    }
  }

  /**
   * The server's API through `fetchImpl`: each call resolves to { status, json }, status 0 when
   * the server can't be reached and json null when the answer isn't JSON. Changes carry
   * X-Write-On and a JSON object body, as the server's CSRF check and body reader ask.
   */
  function client(fetchImpl) {
    function settle(res, binary) {
      if (binary && res.status === 200) {
        return res.arrayBuffer().then(function (buf) { return { status: 200, json: null, bytes: new Uint8Array(buf) }; });
      }
      return res.text().then(function (text) {
        var out = { status: res.status, json: parseJson(text) };
        if (binary) out.bytes = null;
        var wait = res.headers ? res.headers.get('Retry-After') : null;
        if (wait) out.retryAfter = wait; // how long a refusal asks the page to wait, when it says (Readwise's pause, ADR 0070)
        return out;
      });
    }
    function call(method, route, body, binary) {
      var init = { method: method, credentials: 'same-origin', cache: 'no-store', headers: {} };
      if (method !== 'GET') {
        init.headers = { 'Content-Type': 'application/json', 'X-Write-On': '1' };
        init.body = JSON.stringify(body || {});
      }
      return Promise.resolve()
        .then(function () { return fetchImpl(route, init); })
        .then(function (res) { return settle(res, binary); })
        .catch(function () { return binary ? { status: 0, json: null, bytes: null } : { status: 0, json: null }; });
    }
    return {
      get: function (route) { return call('GET', route); },
      post: function (route, body) { return call('POST', route, body); },
      /** A POST whose 200 answer is bytes (a PDF): { status, json, bytes } with bytes a Uint8Array only for a 200. */
      postBinary: function (route, body) { return call('POST', route, body, true); },
      put: function (route, body) { return call('PUT', route, body); },
      del: function (route, body) { return call('DELETE', route, body); }
    };
  }

  function isHealth(result) {
    return result.status === 200 && Boolean(result.json) && result.json.status === 'ok';
  }

  /** { hosted, user }: asks /api/health only over http(s), then who is signed in. */
  function detect(api, protocol) {
    if (!mayBeHosted(protocol)) return Promise.resolve({ hosted: false, user: null });
    return api.get('/api/health').then(function (health) {
      if (!isHealth(health)) return { hosted: false, user: null };
      return api.get('/api/session').then(function (session) {
        return { hosted: true, user: (session.json && session.json.user) || null };
      });
    });
  }

  /** What a failed call says to the person. */
  function failure(result) {
    if (result.status === 0) return FAILURES.offline;
    if (result.status === 429) return FAILURES.too_many_requests;
    var code = result.json && result.json.error;
    return FAILURES[code] || 'Something went wrong (' + result.status + '). Try again.';
  }

  /** A failure in words; `code` (the server's, or the page's own) says which field it is about, if any. */
  function failed(message, code) {
    var r = { ok: false, message: message };
    if (FIELDS[code]) r.field = FIELDS[code];
    return r;
  }

  /**
   * A call read once: { ok: true, json } when it answered `want` (a status, or a list of them) with a
   * body, else { ok: false, offline, signedOut, code }: unreachable (0), ended session (401), the
   * server's error code.
   */
  function answer(result, want) {
    if ([].concat(want).indexOf(result.status) !== -1 && result.json) return { ok: true, json: result.json };
    return {
      ok: false,
      offline: result.status === 0,
      signedOut: result.status === 401,
      code: (result.json && result.json.error) || ''
    };
  }

  /** What ends a pass of calls: 'offline' (unreachable), 'signedOut' (401), else null. */
  function halt(result) {
    var a = answer(result, -1);
    if (a.offline) return 'offline';
    return a.signedOut ? 'signedOut' : null;
  }

  function wordsFor(messages, result, a) {
    if (a.signedOut && messages.signedOut) return messages.signedOut;
    if (a.offline) return messages.offline;
    if (messages.rateLimited && result.status === 429) return messages.rateLimited;
    var coded = messages.codes && messages.codes[a.code];
    if (coded) return coded;
    return typeof messages.other === 'function' ? messages.other(result.status) : messages.other;
  }

  /**
   * A module's failure reader, from its own words: { offline, other, signedOut?, rateLimited?, codes? }.
   * A 401 says `signedOut` when given, unreachable says `offline`, a 429 says `rateLimited` when given,
   * then the server's error code is looked up in `codes`, else `other` (a text, or a function of the
   * status). Gives { ok: false, signedOut, message }.
   */
  function failureWith(messages) {
    return function (result) {
      var a = answer(result, -1);
      return { ok: false, signedOut: a.signedOut, message: wordsFor(messages, result, a) };
    };
  }

  /** An answer of 200 whose JSON has `field`, as { ok: true, <field> }; anything else, `fail`'s reading of it. */
  function expect(field, fail) {
    return function (result) {
      var a = answer(result, 200);
      if (!a.ok || !(field in a.json)) return fail(result);
      var out = { ok: true };
      out[field] = a.json[field];
      return out;
    };
  }

  /** { ok: true, ...json } when the call answered `want`, else { ok: false, message }, `offline` when unreachable. */
  function outcome(result, want) {
    if (result.status === want && result.json) return Object.assign({ ok: true }, result.json);
    var r = failed(failure(result), result.json && result.json.error);
    if (result.status === 0) r.offline = true;
    return r;
  }

  /**
   * The account's status line for a failed call (DR12): nothing for an unreachable server while
   * the page already says it is offline (the sync line, DR3), so the tab says it once.
   */
  function statusFor(r, knownOffline) {
    return r.offline && knownOffline ? '' : r.message;
  }

  /** What a passkey failure from the browser says; `notAllowed` are a ceremony's own words for a sheet that ended with no passkey. */
  function passkeyFailure(err, notAllowed) {
    var name = err && err.name;
    return failed((name === 'NotAllowedError' && notAllowed) || FAILURES[name] || FAILURES.passkey);
  }

  /** Joining: a cancelled sheet says how to try again. */
  function joinKeyFailure(err) {
    return passkeyFailure(err, FAILURES.passkey_not_made);
  }

  /** Signing in: any failure of the passkey leads to the recovery code (`noPasskey`), and says what else to do. */
  function signInKeyFailure(err) {
    return Object.assign(passkeyFailure(err, FAILURES.no_passkey), { noPasskey: true });
  }

  /** A ceremony: begin, use the passkey with the options, finish with the credential; `keyFailed` reads the browser's failure. */
  function ceremony(api, route, beginBody, useKey, want, keyFailed) {
    return api.post(route + '/begin', beginBody).then(function (begun) {
      if (begun.status !== 200 || !begun.json) return outcome(begun, -1);
      return useKey(begun.json.options).then(function (credential) {
        return api.post(route + '/finish', { ceremony: begun.json.ceremony, response: credential })
          .then(function (finished) { return outcome(finished, want); });
      }, keyFailed);
    });
  }

  /** Registration from an invitation: { ok, user, recoveryCodes } (the codes shown once, never kept). */
  function register(api, keys, invitation, name) {
    var trimmed = String(name || '').trim();
    if (!trimmed) return Promise.resolve(failed(FAILURES.name_required, 'name_required'));
    return ceremony(api, '/api/auth/register', { invitation: invitation, name: trimmed }, keys.create, 201, joinKeyFailure);
  }

  /** Sign-in with a passkey: { ok, user }. */
  function signIn(api, keys) {
    return ceremony(api, '/api/auth/signin', {}, keys.get, 200, signInKeyFailure);
  }

  /** Sign-in with a recovery code, which is spent: { ok, user, codesLeft }. */
  function recover(api, code) {
    var trimmed = String(code || '').trim();
    if (!trimmed) return Promise.resolve(failed(FAILURES.code_required, 'code_required'));
    return api.post('/api/auth/recover', { code: trimmed }).then(function (r) { return outcome(r, 200); });
  }

  function signOut(api) {
    return api.post('/api/auth/signout').then(function (r) { return outcome(r, 200); });
  }

  /** An admin's new invitation: { ok, id, url, admin, expiresAt }. Only `true` makes an admin. */
  function invite(api, admin) {
    return api.post('/api/invitations', { admin: admin === true }).then(function (r) { return settled(r, 201); });
  }

  function invitations(api) {
    return api.get('/api/invitations').then(function (r) { return settled(r, 200); });
  }

  function revoke(api, id) {
    return api.del('/api/invitations/invitation?id=' + encodeURIComponent(id)).then(function (r) { return settled(r, 200); });
  }

  /**
   * The account in Settings (slice U10, off the top bar): who is signed in, and its button's words,
   * "Sign in" or "Account settings"; either opens the account dialog.
   */
  function button(user) {
    if (!user) return { text: 'Sign in', who: 'No one is signed in on this device.', title: 'Your drafti.ng account: sign in, sign out, account settings, invitations' };
    return { text: 'Account settings', who: 'Signed in as ' + user.name + '.', title: 'Your drafti.ng account: sign out, account settings, invitations' };
  }

  // What the codes are for, on the file and the printed sheet.
  var CODES_FOR = 'Each code signs you in once if you lose your passkey. Keep them somewhere safe: anyone who has one can sign in as you.';

  /** The recovery codes as text to copy or keep. */
  function codesText(codes) {
    return 'drafti.ng recovery codes (each works once)\n\n' + codes.join('\n') + '\n';
  }

  /** Part of a file's name from any words: lower case, accents dropped, hyphens for the rest. */
  function namePart(words) {
    return String(words || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^[-.]+|[-.]+$/g, '');
  }

  /**
   * The recovery codes as a text file to keep (HE-05, docs/adr/0054): { name, text, lines }. Named for the site
   * and the writer; it says who and where the codes are for, when they were made and what they do, then the
   * codes, numbered. `lines` are the for-and-when lines alone, which the printed sheet shows too. `o` is
   * { name, host, now }. Made in the page: nothing is stored or sent.
   */
  function codesFile(codes, o) {
    var who = [o.name && 'For ' + o.name, o.host && 'at ' + o.host].filter(Boolean).join(' ');
    var lines = (who ? [who] : []).concat(['Made ' + day(o.now)]);
    var parts = ['drafting-recovery-codes', namePart(String(o.host || '').replace(/:\d+$/, '')), namePart(o.name)].filter(Boolean);
    return {
      name: parts.join('-') + '.txt',
      lines: lines,
      text: ['drafti.ng recovery codes'].concat(lines).join('\n') + '\n\n' + CODES_FOR + '\n\n' +
        codes.map(function (code, i) { return (i + 1) + '. ' + code; }).join('\n') + '\n'
    };
  }

  /** "14 Dec 2026", as the save status writes a day (DR3). */
  function day(ms) {
    return Days.dateLabel(new Date(ms), true);
  }

  /** When an invitation was made, to tell two waiting ones apart (HO-03), as an entry in a series says it (ADR 0042): "made today at 09:05; ". */
  function madeAt(item, now) {
    return item.createdAt ? 'made ' + Days.when(new Date(item.createdAt), now, 'moment') + '; ' : '';
  }

  function invitationDetail(item, now) {
    if (item.state === 'used') return 'used by ' + (item.usedBy || 'a deleted account') + ' on ' + day(item.usedAt);
    if (item.state === 'expired') return madeAt(item, now) + 'expired ' + day(item.expiresAt);
    return madeAt(item, now) + 'waiting; expires ' + day(item.expiresAt);
  }

  /**
   * The admin's list: one row per invitation; a used one stays as the record of who joined. `links` holds the
   * links made in this session, by id: only a waiting invitation whose link is still held can be copied (HO-03).
   * `now` is the moment the rows are shown.
   */
  function invitationRows(list, links, now) {
    return (list || []).map(function (item) {
      return {
        id: item.id,
        label: item.admin ? 'Admin invitation' : 'Invitation',
        detail: invitationDetail(item, now),
        canRevoke: item.state !== 'used',
        canCopy: item.state === 'pending' && Boolean(links && links[item.id])
      };
    });
  }

  // Account settings (W8p; server/README.md, "Account and admin"). A failure also says whether the
  // session has ended (401), so the page can fall back to signed out.

  var EXPORT_ROUTE = '/api/account/export';

  function settled(result, want) {
    var r = outcome(result, want);
    if (r.ok) return r;
    r.signedOut = result.status === 401;
    if (result.json && result.json.error === 'check_again') r.checkAgain = true;
    return r;
  }

  function checkKeyFailure(err) {
    return passkeyFailure(err, FAILURES.check_cancelled);
  }

  /**
   * A change the server may ask a passkey for again (docs/adr/0083: one last used in this session more than five
   * minutes ago): `change` is tried and, if it is asked for, tried once more when the passkey has been used.
   */
  function shown(api, keys, change) {
    return change().then(function (r) {
      if (!r.checkAgain) return r;
      return ceremony(api, '/api/auth/check', {}, keys.get, 200, checkKeyFailure).then(function (check) {
        if (!check.ok) return Object.assign({ signedOut: false }, check);
        return change().then(function (after) { return Object.assign(after, after.cancelled && { message: FAILURES.press_again }); });
      });
    });
  }

  /** { ok, user, passkeys: [{ id, createdAt, usedAt }], recoveryCodesLeft }. */
  function settings(api) {
    return api.get('/api/account').then(function (r) { return settled(r, 200); });
  }

  /** Removes one passkey, which signs every other device out: { ok, passkeys (how many are left), signedOut (how many sessions ended) }; never the last. */
  function removePasskey(api, id, keys) {
    return shown(api, keys, function () {
      return api.del('/api/account/passkey?id=' + encodeURIComponent(id)).then(function (r) { return settled(r, 200); });
    });
  }

  /** Ten new codes, the old ones gone: { ok, recoveryCodes }, shown once and never kept. */
  function newRecoveryCodes(api, keys) {
    return shown(api, keys, function () {
      return api.post('/api/account/recovery-codes').then(function (r) { return settled(r, 200); });
    });
  }

  /** Ends every session of the person, this one too: { ok, signedOut }. */
  function signOutEverywhere(api) {
    return api.post('/api/account/signout-everywhere').then(function (r) { return settled(r, 200); });
  }

  /** Deletes the account and its drafts on the server, confirmed by the account's name: { ok, deleted }. */
  function deleteAccount(api, name, keys) {
    var trimmed = String(name || '').trim();
    if (!trimmed) return Promise.resolve(Object.assign(failed(FAILURES.confirm_required), { signedOut: false }));
    return shown(api, keys, function () {
      return api.del('/api/account', { confirm: trimmed }).then(function (r) { return settled(r, 200); });
    });
  }

  /** What a browser failure while adding a passkey says; a cancel by the person says nothing. */
  function addFailed(err) {
    var r = Object.assign(passkeyFailure(err), { signedOut: false });
    if (err && err.name === 'NotAllowedError') return Object.assign(r, { message: '', cancelled: true });
    return r;
  }

  /** A passkey's name as typed, trimmed; the body that carries it, empty when there is none. */
  function labelBody(label) {
    var trimmed = String(label || '').trim();
    return trimmed ? { label: trimmed } : {};
  }

  /** Names a passkey (HO-09): { ok, passkey: { id, label } }; an empty name goes back to its number. */
  function renamePasskey(api, id, label) {
    return api.put('/api/account/passkey?id=' + encodeURIComponent(id), { label: String(label || '').trim() }).then(function (r) { return settled(r, 200); });
  }

  /** The ceremony that makes another passkey. */
  function makePasskey(api, keys, label) {
    return api.post('/api/auth/passkeys/begin', labelBody(label)).then(function (begun) {
      if (begun.status !== 200 || !begun.json) return settled(begun, 200);
      return keys.create(begun.json.options).then(function (credential) {
        return api.post('/api/auth/passkeys/finish', { ceremony: begun.json.ceremony, response: credential })
          .then(function (finished) { return settled(finished, 200); });
      }, addFailed);
    });
  }

  /** Another passkey on this device or password manager (W8q), with the name its writer gave it (HO-09): { ok, passkeys } (how many there are now). */
  function addPasskey(api, keys, label) {
    return shown(api, keys, function () { return makePasskey(api, keys, label); });
  }

  /** Whether what was typed names the account, so deleting it may go ahead. */
  function namesAccount(typed, user) {
    return Boolean(user) && String(typed || '').trim() === user.name;
  }

  /** The label of the box that confirms deleting the account: it shows the name to type (HO-10). */
  function confirmLabel(user) {
    return 'Type ' + user.name + ' to confirm';
  }

  /** Under that box as it is typed in: why the button is still off, once something is typed that isn't the name (HO-10). */
  function confirmHint(typed, user) {
    return String(typed || '').trim() && !namesAccount(typed, user) ? 'Doesn’t match yet' : '';
  }

  // What deleting does to their addresses, and to the @name (docs/adr/0088).
  var NAMES_GO = ': their addresses stop working at once, and no one, you included, can claim the @name again';

  /** The writer's published pages as deleting the account takes them (HO-11); `kept` is { handle, pages } as the page last read them, null when it hasn't. */
  function pagesGoing(kept) {
    if (!kept) return ', and any published pages with their index, feed and @name' + NAMES_GO;
    if (!kept.handle) return '';
    var n = kept.pages.length;
    var pages = n > 1 ? 'your ' + n + ' published pages, ' : 'your published page, ';
    return ', and ' + (n ? pages : '') + 'your index, its feed and your @name, @' + kept.handle + NAMES_GO;
  }

  /** What deleting the account asks, saying all that goes (HO-11). */
  function deleteQuestion(kept) {
    return 'Delete your account? Everything of it on the server goes: your passkeys, every draft and version' + pagesGoing(kept) + '. This can’t be undone.';
  }

  function passkeyDetail(item) {
    return 'made ' + day(item.createdAt) + '; ' + (item.usedAt ? 'last used ' + day(item.usedAt) : 'not used yet');
  }

  /** The passkeys by the name their writer gave them (HO-09), else by number, and dates (their ids mean nothing to a person); the only one can't be removed. */
  function passkeyRows(list) {
    var all = list || [];
    return all.map(function (item, i) {
      var name = item.label || '';
      return { id: item.id, name: name, label: name || 'Passkey ' + (i + 1), detail: passkeyDetail(item), canRemove: all.length > 1 };
    });
  }

  /** What Remove asks of one row, naming the passkey so the writer knows which goes (HO-09). */
  function removePasskeyQuestion(row) {
    var which = row.name ? '“' + row.name + '”' : row.label + ' (' + row.detail + ')';
    return 'Remove ' + which + '? The device or password manager that holds it won’t sign you in any more, and every device but this one is signed out.';
  }

  function codesLeftText(n) {
    if (!n) return 'No recovery codes left: make new ones, or you can sign in only with a passkey.';
    return n + (n === 1 ? ' recovery code left.' : ' recovery codes left.');
  }

  // WebAuthn's JSON forms. Browsers with PublicKeyCredential.parse*FromJSON and toJSON use them;
  // for those without, base64url from src/bytes.js (ADR 0006: no library in the page).

  function toBase64url(buffer) {
    return Bytes.toBase64Url(buffer);
  }

  function fromBase64url(text) {
    return Bytes.fromBase64Url(text).buffer;
  }

  function descriptors(list) {
    if (!list) return undefined;
    return list.map(function (d) { return Object.assign({}, d, { id: fromBase64url(d.id) }); });
  }

  function creationOptions(json, PKC) {
    if (PKC && typeof PKC.parseCreationOptionsFromJSON === 'function') return PKC.parseCreationOptionsFromJSON(json);
    return Object.assign({}, json, {
      challenge: fromBase64url(json.challenge),
      user: Object.assign({}, json.user, { id: fromBase64url(json.user.id) }),
      excludeCredentials: descriptors(json.excludeCredentials)
    });
  }

  function requestOptions(json, PKC) {
    if (PKC && typeof PKC.parseRequestOptionsFromJSON === 'function') return PKC.parseRequestOptionsFromJSON(json);
    return Object.assign({}, json, { challenge: fromBase64url(json.challenge), allowCredentials: descriptors(json.allowCredentials) });
  }

  function attestationJson(r) {
    return {
      clientDataJSON: toBase64url(r.clientDataJSON),
      attestationObject: toBase64url(r.attestationObject),
      transports: typeof r.getTransports === 'function' ? r.getTransports() : []
    };
  }

  function assertionJson(r) {
    return {
      clientDataJSON: toBase64url(r.clientDataJSON),
      authenticatorData: toBase64url(r.authenticatorData),
      signature: toBase64url(r.signature),
      userHandle: r.userHandle ? toBase64url(r.userHandle) : null
    };
  }

  function credentialJson(cred) {
    if (typeof cred.toJSON === 'function') return cred.toJSON();
    var r = cred.response;
    return {
      id: cred.id,
      rawId: toBase64url(cred.rawId),
      type: cred.type,
      authenticatorAttachment: cred.authenticatorAttachment || null,
      clientExtensionResults: typeof cred.getClientExtensionResults === 'function' ? cred.getClientExtensionResults() : {},
      response: r.attestationObject ? attestationJson(r) : assertionJson(r)
    };
  }

  function unsupported() {
    var err = new Error('Passkeys are not available');
    err.name = 'NotSupportedError';
    return Promise.reject(err);
  }

  /** The browser's passkeys as { create(optionsJSON), get(optionsJSON) }, each giving the credential's JSON. */
  function passkeys(credentials, PKC) {
    if (!credentials) return { create: unsupported, get: unsupported };
    return {
      create: function (json) { return credentials.create({ publicKey: creationOptions(json, PKC) }).then(credentialJson); },
      get: function (json) { return credentials.get({ publicKey: requestOptions(json, PKC) }).then(credentialJson); }
    };
  }

  var WriteOnAccount = {
    mayBeHosted: mayBeHosted,
    statusFor: statusFor,
    invitationIn: invitationIn,
    invitationLink: invitationLink,
    arrive: arrive,
    saveLine: saveLine,
    client: client,
    detect: detect,
    failure: failure,
    answer: answer,
    halt: halt,
    expect: expect,
    failureWith: failureWith,
    register: register,
    signIn: signIn,
    recover: recover,
    signOut: signOut,
    invite: invite,
    invitations: invitations,
    revoke: revoke,
    button: button,
    codesText: codesText,
    codesFile: codesFile,
    CODES_FOR: CODES_FOR,
    invitationRows: invitationRows,
    EXPORT_ROUTE: EXPORT_ROUTE,
    settings: settings,
    removePasskey: removePasskey,
    addPasskey: addPasskey,
    renamePasskey: renamePasskey,
    removePasskeyQuestion: removePasskeyQuestion,
    newRecoveryCodes: newRecoveryCodes,
    signOutEverywhere: signOutEverywhere,
    deleteAccount: deleteAccount,
    namesAccount: namesAccount,
    confirmLabel: confirmLabel,
    confirmHint: confirmHint,
    deleteQuestion: deleteQuestion,
    DELETED: DELETED,
    passkeyRows: passkeyRows,
    codesLeftText: codesLeftText,
    creationOptions: creationOptions,
    requestOptions: requestOptions,
    credentialJson: credentialJson,
    passkeys: passkeys
  };

  root.WriteOnAccount = WriteOnAccount;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnAccount;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
