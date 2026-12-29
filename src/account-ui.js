/*
 * Write_On's hosted-app account and sync places (docs/adr/0006, W4a and W4b; slice 7d of the app split,
 * stream #188): signing in, registering from an invitation, recovery codes, the account's settings, and the
 * sync of drafts, shelves and the writing log that runs while someone is signed in. A UI part
 * (docs/adr/0037-a-ui-part-per-place.md): app.js builds the app context and calls install(app) once; the
 * rules live in src/account.js, src/sync.js and src/shelf-sync.js. Opened as a file, or as the iPad's or the
 * desktop app's build, none of this shows and nothing is fetched.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Welcome = root.WriteOnWelcome;
  var Starting = root.WriteOnStarting;
  var Account = root.WriteOnAccount;
  var Transport = root.WriteOnTransport;
  var Pages = root.WriteOnPages;
  var Sync = root.WriteOnSync;
  var SourceText = root.WriteOnSourceText;
  var ShelfSync = root.WriteOnShelfSync;
  var Shelves = root.WriteOnShelves;
  var ProblemLog = root.WriteOnProblemLog;
  var Positioning = root.WriteOnPositioning;
  var LawWeek = root.WriteOnLawWeek;

  /**
   * The part, wired to the app context. Returns the account the rest of app.js reads (`account`), and the
   * calls it still makes: the failure and sign-out handlers every hosted call uses, the sync, the account's
   * opening, and the drafts' and sync books' readers.
   */
  function install(app) {
    var state = app.state;
    var el = app.el;
    var showToast = app.showToast;
    var hosted = app.hosted;
    var saveSettings = app.saveSettings;
    var saveToStorage = app.saveToStorage;
    var renderPageBlocks = app.renderPageBlocks;
    var renderSaveStatus = app.renderSaveStatus;
    var showSettingsSection = app.showSettingsSection;
    var syncSettingsModalFields = app.syncSettingsModalFields;
    var writeClipboard = app.writeClipboard;
    var toggleDraftsSidebar = app.toggleDraftsSidebar;
    var keepADraftShown = app.keepADraftShown;
    var forgetSnapshotArchive = app.forgetSnapshotArchive;
    var purgeDeletedDrafts = app.purgeDeletedDrafts;
    var afterShelfChange = app.afterShelfChange;
    var refreshStatsAndLabIndicators = app.refreshStatsAndLabIndicators;
    var whoseUi = app.whoseUi; // whose turn it is, and the sync books (src/whose-ui.js, ADR 0086)

    /* --------------------------------------------------------------------------
     * The hosted app: sign-in, registration from an invitation, recovery codes,
     * signing out and an admin's invitations (docs/adr/0006, W4a; logic in src/account.js).
     * Opened as a file, or as the iPad's or the desktop app's build, none of this shows and
     * nothing is fetched.
     * ------------------------------------------------------------------------*/

    // `links` holds the invitation links made since signing in, by invitation id: in memory only, for their rows' Copy (HO-03).
    // `draftsRead`: a pass has brought here all the account holds, since signing in (HE-06).
    // `passkeys` is the list as last read, and `renaming` the id of the one whose name is being typed (HO-09).
    var account = { hosted: false, user: null, api: null, invitation: null, codes: [], view: 'signedOut', confirm: null, links: {}, passkeys: [], renaming: null, draftsRead: false };

    function accountKeys() {
      var creds = typeof navigator !== 'undefined' ? navigator.credentials : undefined;
      return Account.passkeys(creds, window.PublicKeyCredential);
    }

    /** The same, for a change that may ask for the passkey again (docs/adr/0083): said on the change's own line, `id`, as it is asked. */
    function accountKeysSaid(id) {
      var keys = accountKeys();
      return {
        create: keys.create,
        get: function (options) {
          sayBeside(id, 'Use your passkey once more, to show it’s you…');
          return keys.get(options);
        }
      };
    }

    /*
     * Each result is said where it was asked for (HO-02, stream #259): a line beside the passkeys, the pages'
     * typeface, Sign out everywhere and the invitations, and one inside the confirmation, which stays open on a
     * refusal. The line at the top of the tab keeps signing in and out. One result shows at a time.
     */
    var ACCOUNT_LINES = ['accountStatus', 'accountPasskeysStatus', 'accountPagesStatus', 'accountSignOutEverywhereStatus', 'accountConfirmStatus', 'accountInviteStatus',
      'accountSignInError', 'accountRecoveryCodeError', 'accountNameError', 'accountRegisterError'];
    // The fields a sign-in or join failure can be about (HO-07; Account's `field`): each with the line under it.
    var ACCOUNT_FIELDS = { name: { input: 'accountName', line: 'accountNameError' }, code: { input: 'accountRecoveryCode', line: 'accountRecoveryCodeError' } };

    function sayBeside(id, message) {
      ACCOUNT_LINES.forEach(function (line) { el(line).textContent = ''; });
      Object.keys(ACCOUNT_FIELDS).forEach(function (name) { el(ACCOUNT_FIELDS[name].input).removeAttribute('aria-invalid'); });
      el(id).textContent = message || '';
      if (message) inSight(id);
    }

    /** A result is seen where it is said (HO-02): on a phone its line may be just under the edge. */
    function inSight(id) {
      if (typeof el(id).scrollIntoView === 'function') el(id).scrollIntoView({ block: 'nearest' });
    }

    /**
     * A sign-in or join failure (HO-07 C, stream #259): an error under the field it is about, which is marked
     * and takes the focus; one about no field goes on `line`, the form's own. Said once while the page already
     * says it is offline (DR12).
     */
    function formFailed(line) {
      return function (result) {
        var field = ACCOUNT_FIELDS[result.field];
        sayBeside(field ? field.line : line, Account.statusFor(result, pageKnowsOffline()));
        if (!field) return;
        el(field.input).setAttribute('aria-invalid', 'true');
        el(field.input).focus();
      };
    }

    /** Enter in a box of a form that isn't one submits it (HO-07). */
    function onEnter(run) {
      return function (ev) {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        run();
      };
    }

    function setAccountStatus(message) {
      sayBeside('accountStatus', message);
    }

    /** A failure said beside what was pressed, always in words; a session the server ended is said at the top, with the sign-in. */
    function failedAt(id) {
      return function (result) { sayBeside(result.signedOut ? 'accountStatus' : id, result.message); };
    }

    /**
     * The account in Settings, its last tab on the hosted app (slice U10: off the top bar), holding
     * the account itself (U11c); on phones More opens it too. Signed out, the tab's first line says
     * no one is; signed in, the signed-in view's own line says who.
     */
    function renderAccountButton() {
      ['settingsTab-account', 'mobileAccountBtn'].forEach(function (id) {
        el(id).classList.toggle('wo-hidden', !account.hosted);
      });
      el('settingsAccountWho').textContent = Account.button(account.user).who;
      showAccountWho();
      renderSaveStatus(); // its popout offers to sign in while no one is (HO-05)
      hosted.renderHistoryButton();
      hosted.renderAiKeys();
      hosted.renderGoals();
      hosted.renderPdf();
      hosted.renderReadwise();
    }

    /**
     * The save status's popout while no one is signed in on the hosted app (HO-05, stream #259): its line says
     * the draft is on this device only, and a button in it opens the Account tab. app.js calls this as it draws
     * the popout (`tip`) for `shown` (Toolbar.saveStatus); everywhere else it leaves the popout as it is.
     */
    var saveTip = { focused: false };

    function renderSaveTip(tip, shown) {
      var line = Account.saveLine(account, state.saveShown, shown);
      tip.classList.toggle('has-action', Boolean(line));
      if (!line) return;
      Array.prototype.forEach.call(tip.querySelectorAll(':scope > div:not(.wo-save-tip-foot)'), function (row) { row.remove(); });
      var row = document.createElement('div');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-save-tip-action';
      btn.textContent = line.action;
      btn.addEventListener('focus', function () { saveTip.focused = true; });
      // Leaving the button forgets it and lets the popout go; being redrawn away from under the focus does not.
      // Chromium blurs a button as it is taken out, while it still reads as connected: so look a moment later.
      btn.addEventListener('blur', function () {
        setTimeout(function () {
          if (!btn.isConnected) return;
          saveTip.focused = false;
          tip.parentNode.classList.remove('is-open');
        }, 0);
      });
      btn.addEventListener('click', openAccountFromSaveTip);
      row.append(line.text + ' · ', btn);
      tip.insertBefore(row, tip.firstChild);
      keepSaveTipFocus(tip, btn);
    }

    /** The popout is drawn again at every save and every few seconds: a button that held the focus keeps it, the popout held open for it. */
    function keepSaveTipFocus(tip, btn) {
      if (!saveTip.focused || document.activeElement !== document.body) return;
      tip.parentNode.classList.add('is-open');
      btn.focus();
    }

    /**
     * Tab from the nib reaches the popout's button: the popout shows by itself only while the nib holds the
     * focus, so it is held open as the focus crosses, and let go when the focus leaves the button.
     */
    function bindSaveTip() {
      el('saveNib').addEventListener('keydown', function (ev) {
        var wrap = el('saveNib').parentNode;
        var offers = el('saveStatusTip').classList.contains('has-action') && !wrap.classList.contains('is-shut');
        if (ev.key === 'Tab' && !ev.shiftKey && offers) wrap.classList.add('is-open');
      });
    }

    function openAccountFromSaveTip(ev) {
      ev.stopPropagation();
      saveTip.focused = false;
      el('saveNib').parentNode.classList.remove('is-open');
      openAccount();
    }

    /** "No one is signed in" leads the tab only while that is what it is: an invitation leads with its welcome (DR3). */
    function showAccountWho() {
      el('settingsAccountWho').classList.toggle('wo-hidden', Boolean(account.user) || account.view === 'register');
    }

    /** One view at a time; the account settings show with the signed-in view (data-account-with, U11c) and load as it shows. */
    function showAccountView(view) {
      account.view = view;
      showAccountWho();
      Array.prototype.forEach.call(document.querySelectorAll('[data-account-view], [data-account-with]'), function (section) {
        var of = section.getAttribute('data-account-view') || section.getAttribute('data-account-with');
        section.classList.toggle('wo-hidden', of !== view);
      });
      el('accountUserName').textContent = account.user ? account.user.name : '';
      var admin = view === 'signedIn' && Boolean(account.user && account.user.admin);
      el('accountAdmin').classList.toggle('wo-hidden', !admin);
      hideAccountConfirm();
      if (admin) loadInvitations();
      if (view === 'signedIn') showAccountSettings();
    }

    function defaultAccountView() {
      if (account.invitation) return 'register';
      return account.user ? 'signedIn' : 'signedOut';
    }

    /**
     * The account, in place in Settings' Account tab (U11c; the owner: "don't make people click again
     * for no reason"), opened by the palette, More, an invitation and the sync status.
     */
    function openAccount() {
      if (el('settingsModal').classList.contains('wo-hidden')) {
        app.modal.closePopovers();
        syncSettingsModalFields();
        app.modal.open('settingsModal', document.activeElement);
      }
      showSettingsSection(el('settingsTab-account'));
    }

    /** The Account tab as it opens: the view for now, unless recovery codes are still waiting to be kept. */
    function refreshAccountTab() {
      setAccountStatus('');
      showAccountView(account.view === 'codes' ? 'codes' : defaultAccountView());
    }

    /** Signed in (by passkey, registration or a code): the button and the view follow. */
    function becomeSignedIn(user, view) {
      whoseUi.arrive(user); // first: nothing of another account's is here when anything is sent (ADR 0086)
      account.user = user;
      renderAccountButton();
      showAccountView(view || 'signedIn');
      noteSync(null);
      startSync();
    }

    /** A failure on the account's status line: said once while the page already says it is offline. */
    function onAccountLine(result) {
      setAccountStatus(Account.statusFor(result, pageKnowsOffline()));
    }

    /** No passkey used (HO-07): the recovery code is opened beside the words that name it; the button to try again keeps the focus. */
    function signInFailed(r) {
      if (r.noPasskey) el('accountRecover').open = true;
      el('accountSignInBtn').focus();
      return serverFailed(r, formFailed('accountSignInError'));
    }

    /** The sync line already says the page is offline, or the browser does (DR12: the tab says it once). */
    function pageKnowsOffline() {
      var browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      return browserOffline || Boolean(state.syncShown && state.syncShown.status === 'offline');
    }

    function signInWithPasskey() {
      setAccountStatus('Waiting for your passkey…');
      return Account.signIn(account.api, accountKeys()).then(function (r) {
        if (!r.ok) return signInFailed(r);
        setAccountStatus('');
        becomeSignedIn(r.user);
        el('accountSettingsHeading').focus();
        showToast('Signed in as ' + r.user.name);
        return true;
      });
    }

    function registerFromInvitation() {
      setAccountStatus('Waiting for your passkey…');
      return Account.register(account.api, accountKeys(), account.invitation, el('accountName').value).then(function (r) {
        if (!r.ok) return serverFailed(r, formFailed('accountRegisterError'));
        account.invitation = null;
        showRecoveryCodes(r.recoveryCodes);
        setAccountStatus('Welcome, ' + r.user.name + '. Your passkey is made.');
        becomeSignedIn(r.user, 'codes');
        el('accountCodesHeading').focus();
        return true;
      });
    }

    /** Recovery codes, shown once (at registration, or when new ones are made) and never stored. */
    function showRecoveryCodes(codes) {
      account.codes = codes;
      el('accountCodesList').innerHTML = '';
      codes.forEach(function (code) {
        var li = document.createElement('li');
        li.textContent = code;
        el('accountCodesList').appendChild(li);
      });
    }

    /** The codes as a file to keep (HE-05): for whom, where and when, made here. */
    function recoveryCodesFile() {
      return Account.codesFile(account.codes, { name: account.user.name, host: location.host, now: Date.now() });
    }

    function downloadRecoveryCodes() {
      var file = recoveryCodesFile();
      app.download(file.name, file.text, 'text/plain;charset=utf-8');
      showToast('Recovery codes downloaded');
    }

    function sheetLine(tag, words) {
      var node = document.createElement(tag);
      node.textContent = words;
      return node;
    }

    /** The sheet that is printed: the codes and what they are for, a child of the body so the print style can show it alone. */
    function recoveryCodesSheet() {
      var file = recoveryCodesFile();
      var sheet = document.createElement('section');
      sheet.id = 'accountCodesSheet';
      sheet.className = 'wo-print-sheet';
      sheet.appendChild(sheetLine('h1', 'drafti.ng recovery codes'));
      file.lines.forEach(function (line) { sheet.appendChild(sheetLine('p', line)); });
      sheet.appendChild(sheetLine('p', Account.CODES_FOR));
      var list = document.createElement('ol');
      account.codes.forEach(function (code) { list.appendChild(sheetLine('li', code)); });
      sheet.appendChild(list);
      return sheet;
    }

    /** After printing, or when the codes are put away: the sheet is taken out of the page. */
    function clearRecoveryCodesSheet() {
      var sheet = el('accountCodesSheet');
      if (sheet) sheet.remove();
      document.documentElement.classList.remove('wo-print-codes');
    }

    function printRecoveryCodes() {
      clearRecoveryCodesSheet();
      document.body.appendChild(recoveryCodesSheet());
      document.documentElement.classList.add('wo-print-codes');
      window.print();
    }

    function forgetRecoveryCodes() {
      clearRecoveryCodesSheet();
      if (state.internalClipboard === Account.codesText(account.codes)) state.internalClipboard = '';
      account.codes = [];
      el('accountCodesList').innerHTML = '';
      setAccountStatus('');
      showAccountView('signedIn');
    }

    function recoverWithCode() {
      return Account.recover(account.api, el('accountRecoveryCode').value).then(function (r) {
        if (!r.ok) return serverFailed(r, formFailed('accountRecoveryCodeError'));
        el('accountRecoveryCode').value = '';
        setAccountStatus('Signed in with a recovery code; it won’t work again. ' + r.codesLeft + ' left.');
        becomeSignedIn(r.user);
        el('accountSettingsHeading').focus();
        return true;
      });
    }

    /** This page is signed out (by sign-out, sign-out everywhere, deletion or an ended session). */
    function signedOutHere(message) {
      whoseUi.leave();
      nobodySignedIn();
      setAccountStatus(message);
    }

    /** The page as it is with no one signed in. */
    function nobodySignedIn() {
      account.user = null;
      account.links = {};
      stopSync();
      renderAccountButton();
      noteSync(null);
      showAccountView('signedOut');
    }

    /** Another window signed someone in or out: this one is signed in as whoever it is now, or no one (ADR 0086). */
    function followSession() {
      if (!account.hosted) return Promise.resolve(null);
      nobodySignedIn();
      return account.api.get('/api/session').then(function (r) {
        var user = r.json && r.json.user;
        if (user && whoseUi.isTurnOf(user)) becomeSignedIn(user);
      });
    }

    function signOutOfAccount() {
      var remove = el('accountSignOutRemove').checked;
      return (remove ? allInAccount() : Promise.resolve(true)).then(function (ready) {
        if (!ready) {
          setAccountStatus(NOT_ALL_THERE);
          return false;
        }
        return Account.signOut(account.api).then(function (r) { return r.ok ? signedOutOf(remove) : serverFailed(r, onAccountLine); });
      });
    }

    /** Signed out: the drafts stay, or, asked to and nothing written since they were all sent, go from this device. */
    function signedOutOf(remove) {
      var user = account.user;
      var goes = remove && !stillWaiting();
      el('accountSignOutRemove').checked = false;
      signedOutHere(goes ? 'Signed out. Your drafts are in your account, and no longer on this device.' : 'Signed out. Your drafts are still here, on this device.');
      if (!goes) return true;
      return whoseUi.takeAway(user.id).then(function () { return true; });
    }

    var NOT_ALL_THERE = 'Not everything here has reached your account yet, so nothing was removed and you’re still signed in. Try again in a moment, or untick the box to sign out and leave your drafts here.';

    function stillWaiting() {
      return Sync.waiting(syncBooks()[account.user.id], syncItems()) || app.recoveryUi.isUnread();
    }

    /** Whether all that is here is in the account, after a pass, or a second where the first found a draft changed in both places. */
    function allInAccount() {
      setAccountStatus('Checking that everything is in your account…');
      app.settleTyping();
      app.windowsUi.noteEdits();
      function there(run) { return Boolean(run) && run.status === 'ok' && !run.failed && Boolean(account.user) && !stillWaiting(); }
      return syncNow().then(function (run) { return there(run) || syncNow().then(there); });
    }

    function rowButton(label, name, attr, id) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-btn wo-btn-plain wo-btn-xs';
      btn.textContent = label;
      btn.setAttribute(attr, id);
      btn.setAttribute('aria-label', label + ': ' + name);
      return btn;
    }

    /** One row per invitation; a waiting one carries its own Copy link (while this session holds the link) and Revoke (HO-03). */
    function renderInvitations(list) {
      var ul = el('accountInvitations');
      ul.innerHTML = '';
      Account.invitationRows(list, account.links, new Date()).forEach(function (row) {
        var li = document.createElement('li');
        var text = document.createElement('span');
        var actions = document.createElement('span');
        actions.className = 'wo-account-row-actions';
        text.textContent = row.label + ': ' + row.detail;
        if (row.canCopy) actions.appendChild(rowButton('Copy link', row.label + ', ' + row.detail, 'data-copy-invite', row.id));
        if (row.canRevoke) actions.appendChild(rowButton('Revoke', row.label + ', ' + row.detail, 'data-revoke', row.id));
        li.append(text, actions);
        ul.appendChild(li);
      });
    }

    /** The list as the server has it; a failure is said beside it, once while the page already says it is offline (DR12). */
    function loadInvitations() {
      return Account.invitations(account.api).then(function (r) {
        if (!r.ok) {
          return serverFailed(r, function (result) {
            sayBeside(result.signedOut ? 'accountStatus' : 'accountInviteStatus', Account.statusFor(result, pageKnowsOffline()));
          });
        }
        renderInvitations(r.invitations);
        return true;
      });
    }

    function makeInvitation() {
      return Account.invite(account.api, el('accountInviteAdmin').checked).then(function (r) {
        if (!r.ok) return serverFailed(r, failedAt('accountInviteStatus'));
        account.links[r.id] = r.url;
        sayBeside('accountInviteStatus', (r.admin ? 'An admin invitation' : 'An invitation') + ' is ready: copy its link below and send it to the person you’re inviting.');
        return loadInvitations();
      });
    }

    function copyInvitation(id) {
      return writeClipboard(account.links[id]).then(function () { sayBeside('accountInviteStatus', 'Invitation link copied.'); });
    }

    /** Revoked, its link is forgotten with its row; focus goes to the button above, not nowhere. */
    function revokeInvitation(id) {
      return Account.revoke(account.api, id).then(function (r) {
        if (!r.ok) return serverFailed(r, failedAt('accountInviteStatus'));
        delete account.links[id];
        sayBeside('accountInviteStatus', 'Revoked: that link no longer works.');
        return loadInvitations().then(function (loaded) {
          el('accountInviteBtn').focus();
          return loaded;
        });
      });
    }

    function onInvitationClick(ev) {
      var copy = ev.target.closest('[data-copy-invite]');
      var revoke = ev.target.closest('[data-revoke]');
      if (copy) return copyInvitation(copy.getAttribute('data-copy-invite'));
      return revoke ? revokeInvitation(revoke.getAttribute('data-revoke')) : null;
    }

    function bindAccount() {
      el('accountSignInBtn').addEventListener('click', signInWithPasskey);
      el('accountRegisterBtn').addEventListener('click', registerFromInvitation);
      el('accountRecoverBtn').addEventListener('click', recoverWithCode);
      el('accountName').addEventListener('keydown', onEnter(registerFromInvitation));
      el('accountRecoveryCode').addEventListener('keydown', onEnter(recoverWithCode));
      el('accountSignOutBtn').addEventListener('click', signOutOfAccount);
      el('accountCopyCodesBtn').addEventListener('click', function () {
        writeClipboard(Account.codesText(account.codes)).then(function () { showToast('Recovery codes copied'); });
      });
      el('accountDownloadCodesBtn').addEventListener('click', downloadRecoveryCodes);
      el('accountPrintCodesBtn').addEventListener('click', printRecoveryCodes);
      window.addEventListener('afterprint', clearRecoveryCodesSheet);
      el('accountCodesDoneBtn').addEventListener('click', forgetRecoveryCodes);
      el('accountInviteBtn').addEventListener('click', makeInvitation);
      el('accountInvitations').addEventListener('click', onInvitationClick);
    }

    /* Account settings (W8p; logic in src/account.js): the person's passkeys (adding one, W8q), new recovery codes,
     * the export, signing out everywhere and deleting the account. Each change that can't be undone
     * asks first in a row inside the dialog (#accountConfirm), focus on Cancel. */

    function rowActions(buttons) {
      var actions = document.createElement('div');
      actions.className = 'wo-account-row-actions';
      buttons.forEach(function (btn) { actions.appendChild(btn); });
      return actions;
    }

    /** A passkey's row: its name (or number) and dates, with Rename, and Remove unless it is the only one (HO-09). */
    function passkeyRow(row) {
      var text = document.createElement('span');
      var named = row.label + ', ' + row.detail;
      text.textContent = row.label + ': ' + row.detail;
      var buttons = [rowButton('Rename', named, 'data-rename-passkey', row.id)];
      if (row.canRemove) buttons.push(rowButton('Remove', named, 'data-remove-passkey', row.id));
      return [text, rowActions(buttons)];
    }

    /** The row while its name is typed: a box holding the name it has, Save and Cancel. */
    function passkeyRenameRow(row) {
      var box = document.createElement('input');
      box.type = 'text';
      box.className = 'wo-setting-textarea wo-account-passkey-name';
      box.maxLength = 40;
      box.value = row.name;
      box.placeholder = 'MacBook, 1Password…';
      box.autocomplete = 'off';
      box.setAttribute('aria-label', 'Name for ' + row.label);
      box.setAttribute('data-passkey-name', row.id);
      return [box, rowActions([rowButton('Save', 'the name for ' + row.label, 'data-save-passkey', row.id), rowButton('Cancel', 'naming ' + row.label, 'data-cancel-passkey', row.id)])];
    }

    function renderPasskeys(list) {
      var ul = el('accountPasskeys');
      account.passkeys = list || [];
      ul.innerHTML = '';
      Account.passkeyRows(account.passkeys).forEach(function (row) {
        var li = document.createElement('li');
        var parts = account.renaming === row.id ? passkeyRenameRow(row) : passkeyRow(row);
        li.append(parts[0], parts[1]);
        ul.appendChild(li);
      });
    }

    /** One passkey's row as the list has it now, or undefined once it is gone. */
    function passkeyRowOf(id) {
      return Account.passkeyRows(account.passkeys).filter(function (row) { return row.id === id; })[0];
    }

    /** Opens (an id) or closes (null) the name box on a row, and puts the focus where the writer goes on. */
    function showPasskeyRename(id, focusSelector) {
      account.renaming = id;
      renderPasskeys(account.passkeys);
      var next = el('accountPasskeys').querySelector(focusSelector);
      if (next) next.focus();
    }

    function renameButton(id) {
      return '[data-rename-passkey="' + id + '"]';
    }

    /** The typed name is kept with the passkey on the server; a refusal is said beside the list and the box stays. */
    function saveAccountPasskeyName(id) {
      var box = el('accountPasskeys').querySelector('input');
      return Account.renamePasskey(account.api, id, box.value).then(function (r) {
        if (!r.ok) return serverFailed(r, failedAt('accountPasskeysStatus'));
        account.renaming = null;
        sayBeside('accountPasskeysStatus', r.passkey.label ? 'Renamed to “' + r.passkey.label + '”.' : 'Name removed: it is listed by its number again.');
        return loadAccountSettings().then(function () {
          showPasskeyRename(null, renameButton(id));
          return true;
        });
      });
    }

    function onPasskeyClick(ev) {
      var hit = function (attr) {
        var btn = ev.target.closest('[' + attr + ']');
        return btn ? btn.getAttribute(attr) : null;
      };
      var remove = hit('data-remove-passkey');
      var rename = hit('data-rename-passkey');
      var save = hit('data-save-passkey');
      var cancel = hit('data-cancel-passkey');
      if (remove) return askAccountConfirm('passkey', remove);
      if (rename) return showPasskeyRename(rename, 'input');
      if (cancel) return showPasskeyRename(null, renameButton(cancel));
      return save ? saveAccountPasskeyName(save) : null;
    }

    /** In the name box, Enter saves and Escape leaves the name as it was; neither reaches Settings. */
    function onPasskeyKey(ev) {
      var id = ev.target.getAttribute('data-passkey-name');
      if (!id || (ev.key !== 'Enter' && ev.key !== 'Escape')) return null;
      ev.preventDefault();
      ev.stopPropagation();
      return ev.key === 'Enter' ? saveAccountPasskeyName(id) : showPasskeyRename(null, renameButton(id));
    }

    function loadAccountSettings() {
      return Account.settings(account.api).then(function (r) {
        if (r.offline) {
          showSyncStatus(Sync.message({ status: 'offline' })); // one line, the sync's own (DR3)
          return false;
        }
        if (!r.ok) return serverFailed(r, onAccountLine);
        renderPasskeys(r.passkeys);
        el('accountCodesLeft').textContent = Account.codesLeftText(r.recoveryCodesLeft);
        return true;
      });
    }

    /** The account settings, under the signed-in view: the export's link, then the passkeys and codes left as they load. */
    function showAccountSettings() {
      el('accountExportLink').setAttribute('href', Account.EXPORT_ROUTE);
      account.renaming = null;
      renderPasskeys([]);
      el('accountCodesLeft').textContent = '';
      hosted.loadPages();
      hosted.renderHolds();
      return loadAccountSettings();
    }

    /** Removed, the list is read again and focus goes back to the passkeys, where the result is said. */
    function removeAccountPasskey(id) {
      return Account.removePasskey(account.api, id, accountKeysSaid('accountConfirmStatus')).then(function (r) {
        if (!r.ok) return serverFailed(r, failedAt('accountConfirmStatus'));
        sayBeside('accountPasskeysStatus', 'Passkey removed: it no longer signs you in. Every other device is signed out; this one stays.');
        return loadAccountSettings().then(function () {
          el('accountAddPasskeyBtn').focus();
          return true;
        });
      });
    }

    /** Another passkey on this device (W8q), with the name typed for it (HO-09): a cancel by the person says nothing. */
    function addAccountPasskey() {
      var btn = el('accountAddPasskeyBtn');
      var name = el('accountPasskeyName').value.trim();
      btn.disabled = true;
      sayBeside('accountPasskeysStatus', 'Waiting for your passkey…');
      return Account.addPasskey(account.api, accountKeysSaid('accountPasskeysStatus'), name).then(function (r) {
        btn.disabled = false;
        if (!r.ok) return serverFailed(r, failedAt('accountPasskeysStatus'));
        el('accountPasskeyName').value = '';
        sayBeside('accountPasskeysStatus', (name ? '“' + name + '”' : 'Passkey') + ' added: it signs you in too.');
        return loadAccountSettings().then(function (loaded) {
          inSight('accountPasskeysStatus'); // the list above it has a row more
          return loaded;
        });
      });
    }

    function makeNewRecoveryCodes() {
      return Account.newRecoveryCodes(account.api, accountKeysSaid('accountConfirmStatus')).then(function (r) {
        if (!r.ok) return serverFailed(r, failedAt('accountConfirmStatus'));
        showRecoveryCodes(r.recoveryCodes);
        setAccountStatus('Your new recovery codes: the old ones no longer work.');
        showAccountView('codes');
        el('accountCodesHeading').focus();
        return true;
      });
    }

    function signOutEverywhere() {
      return Account.signOutEverywhere(account.api).then(function (r) {
        if (!r.ok) return serverFailed(r, failedAt('accountSignOutEverywhereStatus'));
        signedOutHere('Signed out everywhere, on this device too. Your drafts are still here.');
        el('accountSignInBtn').focus();
        return true;
      });
    }

    function deleteTheAccount(name) {
      return Account.deleteAccount(account.api, name, accountKeysSaid('accountConfirmStatus')).then(function (r) {
        if (!r.ok) return serverFailed(r, failedAt('accountConfirmStatus'));
        var gone = account.user.id;
        signedOutHere(Account.DELETED);
        whoseUi.forgetAccount(gone);
        el('accountSignInBtn').focus();
        return true;
      });
    }

    var ACCOUNT_CONFIRMS = {
      passkey: { text: function (id) { return Account.removePasskeyQuestion(passkeyRowOf(id)); }, action: 'Remove it', run: removeAccountPasskey },
      codes: { text: 'Make ten new recovery codes? The ones you have now stop working.', action: 'Make new codes', run: makeNewRecoveryCodes },
      // Deleting says all that goes, the published pages among it (HO-11): without a count until sayPagesGoing has read them.
      remove: { text: function () { return Account.deleteQuestion(null); }, action: 'Delete the account', run: deleteTheAccount, name: true }
    };

    /** The deletion's question counts the pages and names the @name (HO-11): read as it is asked, and said if the question is still the one open. */
    function sayPagesGoing(asked) {
      return Pages.load(account.api).then(function (res) {
        if (res.ok && account.confirm === asked) el('accountConfirmText').textContent = Account.deleteQuestion(res);
      });
    }

    function askAccountConfirm(kind, id) {
      var ask = ACCOUNT_CONFIRMS[kind];
      account.confirm = { kind: kind, id: id };
      setAccountStatus('');
      el('accountConfirmText').textContent = typeof ask.text === 'function' ? ask.text(id) : ask.text;
      el('accountConfirmBtn').textContent = ask.action;
      el('accountConfirmNameRow').classList.toggle('wo-hidden', !ask.name);
      el('accountConfirmExportRow').classList.toggle('wo-hidden', !ask.name);
      el('accountConfirmExport').setAttribute('href', Account.EXPORT_ROUTE);
      el('accountConfirmNameLabel').textContent = Account.confirmLabel(account.user);
      el('accountConfirmName').value = '';
      el('accountConfirmHint').textContent = '';
      el('accountConfirmBtn').disabled = Boolean(ask.name);
      el('accountConfirm').classList.remove('wo-hidden');
      el(ask.name ? 'accountConfirmName' : 'accountConfirmCancelBtn').focus();
      if (ask.name) sayPagesGoing(account.confirm);
    }

    function hideAccountConfirm() {
      account.confirm = null;
      el('accountConfirm').classList.add('wo-hidden');
      el('accountConfirmStatus').textContent = '';
    }

    /**
     * The confirmed change, one at a time. Done, the question closes; refused, it stays open with the reason
     * inside it (HO-02), what was typed kept, so the person sees the account is as it was.
     */
    function confirmAccountAction() {
      var asked = account.confirm;
      if (!asked) return Promise.resolve(false);
      var ask = ACCOUNT_CONFIRMS[asked.kind];
      el('accountConfirmBtn').disabled = true;
      return ask.run(ask.name ? el('accountConfirmName').value : asked.id).then(function (done) {
        el('accountConfirmBtn').disabled = false;
        if (done && account.confirm === asked) hideAccountConfirm();
        return done;
      });
    }

    function cancelAccountConfirm() {
      hideAccountConfirm();
      el('accountSettingsHeading').focus();
    }

    function bindAccountSettings() {
      el('accountPasskeys').addEventListener('click', onPasskeyClick);
      el('accountPasskeys').addEventListener('keydown', onPasskeyKey);
      el('accountAddPasskeyBtn').addEventListener('click', addAccountPasskey);
      el('accountNewCodesBtn').addEventListener('click', function () { askAccountConfirm('codes'); });
      el('accountSignOutEverywhereBtn').addEventListener('click', signOutEverywhere);
      el('accountDeleteBtn').addEventListener('click', function () { askAccountConfirm('remove'); });
      // The button waits for the name; the line under the box says why while what is typed isn't it (HO-10).
      el('accountConfirmName').addEventListener('input', function () {
        el('accountConfirmBtn').disabled = !Account.namesAccount(el('accountConfirmName').value, account.user);
        el('accountConfirmHint').textContent = Account.confirmHint(el('accountConfirmName').value, account.user);
      });
      el('accountConfirmBtn').addEventListener('click', confirmAccountAction);
      el('accountConfirmCancelBtn').addEventListener('click', cancelAccountConfirm);
    }

    /*
     * The first run's tour and an invitation (HO-06 A, stream #259): an invitation link is nearly always a first
     * visit, so the tour would open over the join form. With an invitation in the address the tour waits until it
     * is dealt with: joined and the codes kept, put aside, or found dead; whichever, Settings closing is the
     * moment, since the tour never shows over Settings. Where the page isn't Write_On's server nothing holds it.
     */
    var tourHold = { waiting: false, run: null };

    /** app.js hands the first launch's line here (once, the tour's start; FW-01): run now, or once the invitation in the address has been dealt with. */
    function afterInvitation(run) {
      if (tourHold.waiting) tourHold.run = run;
      else run();
    }

    function letTourStart() {
      var run = tourHold.run;
      tourHold.waiting = false;
      tourHold.run = null;
      if (run) run();
    }

    /** Settings was opened for the invitation: the tour is let go when it closes. */
    function holdTourWhileSettingsOpen() {
      var seen = new MutationObserver(function () {
        if (!el('settingsModal').classList.contains('wo-hidden')) return;
        seen.disconnect();
        letTourStart();
      });
      seen.observe(el('settingsModal'), { attributes: true, attributeFilter: ['class'] });
    }

    /** Is this Write_On's own server? Only then the account shows; an invitation link opens it. */
    function startAccount() {
      if (typeof fetch !== 'function' || typeof location === 'undefined') return null;
      tourHold.waiting = Account.invitationLink(location.hash) !== 'none';
      bindAccount();
      bindAccountSettings();
      bindSaveTip();
      hosted.bindHistory();
      hosted.bindAiKeys();
      account.api = makingRoom(whoseUi.apiFor(function () { return account.user; }));
      return Account.detect(account.api, location.protocol).then(function (found) {
        account.hosted = found.hosted;
        Transport.servedByWriteOn(found.hosted);
        if (found.user) whoseUi.arrive(found.user);
        else if (found.hosted) whoseUi.leave(); // the session ended while the page was closed
        account.user = found.user;
        renderAccountButton();
        if (found.user) startSync();
        if (found.hosted) window.addEventListener('hashchange', arriveByNewLink);
        if (found.hosted) return arriveAtAccount(found);
        letTourStart();
        return found;
      });
    }

    /**
     * An invitation link (HO-08, ADR 0050): the server is asked whether it is live before the join form shows, so
     * a used, revoked or expired one says so at once, and a damaged one says it is incomplete. Either way the
     * token leaves the address bar and the Account tab opens.
     */
    function arriveAtAccount(found) {
      return Account.arrive(account.api, location.hash).then(function (arrived) {
        if (!arrived.open) return found;
        history.replaceState(null, '', location.pathname + location.search);
        account.invitation = arrived.invitation;
        openAccount();
        setAccountStatus(arrived.message);
        holdTourWhileSettingsOpen();
        return found;
      });
    }

    /** An invitation link pasted into a tab that already shows the app (fq-41): only the address's end changes, so nothing reloads, and it is read here. */
    function arriveByNewLink() {
      if (Account.invitationLink(location.hash) === 'none') return;
      app.endTour(false); // the tour never shows over Settings
      arriveAtAccount(null);
    }

    /* --------------------------------------------------------------------------
     * The hosted app: syncing drafts and their meta (docs/adr/0006, W4b; logic in src/sync.js).
     * Only while someone is signed in on the hosted app. This device's storage stays the first
     * copy: a pass runs a few seconds after a save, every minute and when the page comes back,
     * and a draft changed here and elsewhere is kept as two drafts.
     * ------------------------------------------------------------------------*/

    var SYNC_AFTER_SAVE_MS = 3000;
    var SYNC_EVERY_MS = 60000;
    var sync = { running: null, again: false, soon: null, every: null, retry: null, limits: Sync.limits(), welcome: null, blank: null };

    function syncBody(doc) {
      return Sync.body(doc, Core.serializeWorkingMarkdown(doc, { omitImagePayloads: true }));
    }

    /** The sum of what a draft would send, to tell whether it changed: the same as an older app's (ADR 0074). */
    function syncSum(doc) {
      return Sync.sum(Sync.body(doc, Core.serializeWorkingMarkdown(doc, { omitImagePayloads: true, forComparing: true })));
    }

    function untouchedWelcome(text) {
      if (sync.welcome === null) sync.welcome = Core.serializeWorkingMarkdown(Welcome.createWelcomeDocument(), { omitImagePayloads: true });
      return text === sync.welcome;
    }

    /** An empty draft nobody has written in, as a first launch opens (FW-01): nothing to send yet. */
    function nothingWritten(text) {
      if (sync.blank === null) sync.blank = Core.serializeWorkingMarkdown(Starting.blankDraft(), { omitImagePayloads: true });
      return text === sync.blank;
    }

    function syncBooks() {
      return whoseUi.books();
    }

    function syncItems() {
      return state.docs.map(function (doc) {
        var sent = syncBody(doc);
        return { id: doc.id, body: sent, sum: syncSum(doc), skip: untouchedWelcome(sent.text) || nothingWritten(sent.text) };
      });
    }

    /** The page's draft from the server's: `old` itself brought up to date, all that only this device holds kept, or a new one. */
    function draftFromServer(draft, old) {
      var fresh = Core.storedDraft(Core.parseWorkingMarkdown(draft.text, { title: draft.title, meta: Sync.metaHere(draft.meta, old && old.meta) }));
      fresh.title = draft.title;
      var doc = old ? SourceText.takeIn(old, fresh) : fresh;
      doc.updatedAt = draft.updatedAt || Date.now();
      doc.editedAt = Math.max(doc.updatedAt, old && old.editedAt ? old.editedAt + 1 : 0); // later than here, though the server's clock is behind: another window takes it as the newer (ADR 0081)
      // Words written on another device aren't today's words here.
      state.seenDrafts[doc.id] = { text: Core.serializeWorkingMarkdown(doc, { forComparing: true }), at: doc.editedAt };
      return doc;
    }

    /** The same for a sync: another device's words are in no Undo step here (ADR 0035). */
    function draftFromSync(draft, old) {
      var was = old && JSON.stringify(old);
      var doc = draftFromServer(draft, old);
      if (old) app.stepsAfterSync(doc, was);
      return doc;
    }

    /**
     * The account's sync, under the name: what needs saying, or nothing; and when it last synced,
     * beside the name ("Signed in as Writer · synced at 04:43", DR3), kept while a pass fails.
     */
    function showSyncStatus(text, syncedAt) {
      el('accountSyncStatus').textContent = text;
      if (syncedAt !== undefined) el('accountSyncedAt').textContent = syncedAt ? ' · ' + syncedAt : '';
    }

    /** What the last pass asks of the writer, for the save status (slice U1): null while signed out by hand or not syncing. */
    function noteSync(shown) {
      state.syncShown = shown;
      renderSaveStatus();
    }

    /**
     * The server ended the session (any call answered 401): the drafts stay here, and the status says
     * so. The one way the page is signed out by the server; once signed out, a later 401 changes nothing.
     */
    function serverSignedOut() {
      if (!account.user) return;
      whoseUi.leave();
      account.user = null;
      account.links = {};
      stopSync();
      renderAccountButton();
      showAccountView('signedOut');
      noteSync({ status: 'signedOut', waiting: false, kept: [] });
    }

    /** A server call that failed: signed out by the server, the page signs out the one way; `say` shows the failure where the call was asked. */
    function serverFailed(result, say) {
      if (result.signedOut) serverSignedOut();
      say(result);
      return false;
    }

    /** A status that needs the writer, clicked: the account says more (and signs in); a draft kept twice shows the drafts. */
    function openWhatSyncNeeds(act) {
      if (act === 'account') {
        openAccount();
        return;
      }
      noteSync(Object.assign({}, state.syncShown, { kept: [] }));
      app.modal.closePopovers();
      toggleDraftsSidebar(true);
    }

    /** Source shows the words from before, or another window's words wait for the page: nothing to send or take just now. */
    function cannotTake() {
      return state.sourceMode || app.windowsUi.holding();
    }

    /** Whether Source, or a form of the draft's own, was opened meanwhile and shows the draft from before what came in. */
    function showsOlder() {
      return cannotTake() || app.windowsUi.midForm();
    }

    /** The pass under the name; the time beside it is the last pass that sent everything. */
    function sayPass(run) {
      var all = run.status === 'ok' && !run.full && !run.busy;
      showSyncStatus(Sync.message(run), all ? Sync.syncedAt(new Date()) : undefined);
      sendAgainAfter(run);
    }

    /** Whether this pass leaves here all the account holds: it was whole, every draft was fetched, and what came is taken now. */
    function noteDraftsRead(run) {
      if (run.status === 'ok' && !run.unread && !(run.changes.length && showsOlder())) account.draftsRead = true;
    }

    function afterSyncPass(user, run) {
      var book = syncBooks()[user.id];
      noteDraftsRead(run);
      if (showsOlder()) run.changes = []; // the next pass fetches them again
      var applied = Sync.apply(book, state.docs, run.changes, { sumOf: syncSum, make: draftFromSync });
      whoseUi.keep(user.id);
      sayPass(run);
      if (applied.touched.length || applied.dropped.length) {
        state.docs = applied.docs;
        applied.dropped.forEach(function (id) {
          app.forgetPlace(id);
          forgetSnapshotArchive(id);
        });
        keepADraftShown();
        app.finishUi.arrived(); // a finished draft changed on another device is taken as it comes (OQ-09, ADR 0065)
        renderPageBlocks();
        app.refreshBrief();
        saveToStorage();
      }
      if (applied.touched.length) app.tourAnswered(); // a writer whose account has drafts is not new (ADR 0067, amended)
      if (applied.kept.length) showToast('Changed here and on another device: both kept as drafts (' + applied.kept.join(', ') + ')');
      var kept = ((state.syncShown && state.syncShown.kept) || []).concat(applied.kept);
      noteSync({ status: run.status, waiting: run.status === 'offline' && Sync.waiting(book, syncItems()), kept: kept, at: new Date(), full: run.full > 0, busy: run.busy });
      hosted.renderHolds();
      if (run.status === 'signedOut') {
        serverSignedOut();
        showToast(Sync.message(run, new Date()));
      }
    }

    /** Saves waiting out the server's 429 go by themselves once its Retry-After has passed (ADR 0085). */
    function sendAgainAfter(run) {
      clearTimeout(sync.retry);
      if (run.busy) sync.retry = setTimeout(syncNow, Math.max(0, sync.limits.until - Date.now()));
    }

    /** `api`, telling the sync when something was deleted through it (a version, a draft's history, or older ones by a shorter retention), so a full account is tried again. */
    function makingRoom(api) {
      function watch(call) {
        return function (route, body) {
          return call(route, body).then(function (r) {
            if (r.status === 200) Sync.release(sync.limits);
            return r;
          });
        };
      }
      var del = watch(api.del);
      var put = watch(api.put);
      return Object.assign({}, api, {
        del: del,
        put: function (route, body) { return route === '/api/settings/history' ? put(route, body) : api.put(route, body); }
      });
    }

    /*
     * The shelves (CM12, ADR 0015; logic in src/shelf-sync.js): after the drafts, the proof shelf,
     * customer words and swipe file are merged with the account's and saved there. Only those three
     * lists go; the rest of the settings, the AI switch that sends the shelves to a provider among
     * them, stay on this device. What came in is merged with any change made here meanwhile.
     */
    var SHELF_SETTINGS = {
      proofShelf: Shelves.proofShelf, customerWords: Shelves.customerWords, swipeFile: Shelves.swipeFile,
      problemLog: ProblemLog.list, positioning: Positioning.list, lawWeek: LawWeek.list
    };

    function takeShelves(sent, merged) {
      var here = ShelfSync.pick(state.settings);
      var next = ShelfSync.merge(sent, here, merged);
      if (ShelfSync.same(next, here)) return;
      ShelfSync.NAMES.forEach(function (name) { state.settings[name] = SHELF_SETTINGS[name](next[name]); });
      saveSettings();
      refreshStatsAndLabIndicators();
      app.fields.listsCame();
    }

    function syncShelves(api, user, run) {
      var sent = ShelfSync.pick(state.settings);
      return ShelfSync.pass(api, Sync.book(syncBooks(), user.id), sent).then(function (shelved) {
        if (shelved.status === 'ok' && account.user === user) takeShelves(sent, shelved.shelves);
        run.status = shelved.status;
        return run;
      });
    }

    /** One pass now (or, while one runs, another straight after it). Resolves when it's done. */
    function syncNow() {
      if (!account.user) return Promise.resolve(null);
      if (sync.running) {
        sync.again = true;
        return sync.running;
      }
      if (state.sourceMode) return Promise.resolve(null);
      // One window at a time, each from what the last one stored: no older draft is sent, and none twice (ADR 0081).
      sync.running = app.windowsUi.oneAtATime(function () {
        return app.windowsUi.look().then(syncPass);
      }).then(function (run) {
        sync.running = null;
        if (!sync.again) return run;
        sync.again = false;
        return syncNow();
      });
      return sync.running;
    }

    function syncPass() {
      var user = account.user;
      if (!user || cannotTake() || !whoseUi.ready(user)) return null;
      if (purgeDeletedDrafts()) afterShelfChange();
      var book = Sync.book(syncBooks(), user.id);
      var api = whoseUi.apiFor(function () { return user; }); // this pass's, whoever signs in while it runs
      whoseUi.begun();
      return Sync.pass(api, book, syncItems(), sync.limits, Date.now()).then(function (run) {
        return run.status === 'ok' && account.user === user ? syncShelves(api, user, run) : run;
      }).then(function (run) {
        return run.status === 'ok' && account.user === user ? hosted.syncLog(user, run) : run;
      }).then(function (run) {
        app.windowsUi.meetStored(); // what another window wrote meanwhile is no draft the server's may be written over; nor is this one's turn, if that window signed them out
        if (account.user === user) afterSyncPass(user, run);
        return run;
      }).finally(function () { whoseUi.ended(user.id); });
    }

    /** After a save here, a pass a few seconds later (saves come with typing). */
    function syncSoon() {
      if (!account.user) return;
      clearTimeout(sync.soon);
      sync.soon = setTimeout(syncNow, SYNC_AFTER_SAVE_MS);
    }

    function syncWhenBack() {
      if (document.visibilityState !== 'hidden') syncNow();
    }

    function startSync() {
      if (!sync.every) {
        sync.every = setInterval(syncWhenBack, SYNC_EVERY_MS);
        window.addEventListener('online', syncNow);
        window.addEventListener('focus', syncWhenBack);
      }
      return syncNow();
    }

    function stopSync() {
      clearInterval(sync.every);
      clearTimeout(sync.soon);
      clearTimeout(sync.retry);
      account.draftsRead = false;
      sync.limits = Sync.limits();
      sync.every = null;
      window.removeEventListener('online', syncNow);
      window.removeEventListener('focus', syncWhenBack);
      showSyncStatus('', '');
    }

    return {
      account: account,
      startAccount: startAccount,
      openAccount: openAccount,
      afterInvitation: afterInvitation,
      refreshAccountTab: refreshAccountTab,
      renderAccountButton: renderAccountButton,
      renderSaveTip: renderSaveTip,
      setAccountStatus: setAccountStatus,
      sayPagesTypeface: function (message) { sayBeside('accountPagesStatus', message); },
      serverFailed: serverFailed,
      serverSignedOut: serverSignedOut,
      openWhatSyncNeeds: openWhatSyncNeeds,
      syncNow: syncNow,
      syncSoon: syncSoon,
      syncBooks: syncBooks,
      syncBody: syncBody,
      syncItems: syncItems,
      syncSum: syncSum,
      followSession: followSession,
      showSyncStatus: showSyncStatus,
      draftFromServer: draftFromServer
    };
  }

  root.WriteOnAccountUi = { install: install };
})(globalThis);
