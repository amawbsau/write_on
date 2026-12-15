/*
 * Write_On pages
 * Publishing a draft as a public, read-only page on the hosted Write_On (issue #158, PP1;
 * docs/adr/0023): the Publish dialog's third tab, shown only on the hosted app with someone signed
 * in. The page renders the article as the HTML-with-margin-notes export does (WriteOnNotes.article)
 * and sends it with the draft's id, title and an address from its title; the server rebuilds it from
 * its allowlist and serves it at /@name/slug with no script. The @name is claimed at the first
 * publish. Pure: the page passes in the API client (WriteOnAccount.client).
 */
(function (root) {
  'use strict';

  var ROUTE = '/api/pages';
  var SLUG_MAX = 80;
  var HANDLE = /^[a-z0-9][a-z0-9-]{0,28}[a-z0-9]$/;
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  var HANDLE_FORM = 'An @name is 2 to 30 letters (a to z), digits or hyphens, not starting or ending with a hyphen.';
  var MESSAGES = {
    bad_handle: HANDLE_FORM,
    reserved_handle: 'That @name is kept for the site. Try another.',
    handle_taken: 'That @name is taken. Try another.',
    handle_set: 'You already have an @name.',
    no_handle: 'Choose your @name first: it’s part of the page’s address.',
    bad_page: 'This draft couldn’t be published as it is.',
    too_large: 'This draft is too long to publish as one page.',
    too_many_requests: 'That’s a lot of publishing for one minute. Wait a moment and try again.',
    not_found: 'This draft’s page isn’t published.'
  };
  var OFFLINE = 'Can’t reach Write_On’s server just now. Nothing was changed.';
  var SIGNED_OUT = 'You’ve been signed out. Sign in again to publish.';
  var FAILED = 'The page couldn’t be changed just now. Try again.';

  /** Only on the hosted app, signed in: the offline page and the desktop app never publish. */
  function available(account) {
    return Boolean(account && account.hosted && account.user);
  }

  /** The address a title gives: lower case, accents dropped, hyphens between words, at most 80. */
  function slugFor(title) {
    var slug = String(title || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').slice(0, SLUG_MAX).replace(/^-+|-+$/g, '');
    return slug || 'untitled';
  }

  /** An @name as the server keeps it: trimmed, without its @, lower case. */
  function handleOf(text) {
    return String(text || '').trim().replace(/^@/, '').toLowerCase();
  }

  /** Why an @name can't be one, or '' when it can (the server also refuses names kept for the site). */
  function handleProblem(text) {
    return HANDLE.test(handleOf(text)) ? '' : HANDLE_FORM;
  }

  /**
   * What a publish sends: the draft's id (the server's, once synced, so every device publishes it at
   * the same address; else this device's), its title, the address its title gives, the article.
   */
  function body(doc, article, draftId) {
    var title = String((doc && doc.title) || '').trim() || 'Untitled';
    return { draftId: String(draftId || doc.id), title: title, slug: slugFor(title), html: article.html };
  }

  function failure(result) {
    if (result.status === 401) return { ok: false, signedOut: true, message: SIGNED_OUT };
    if (result.status === 0) return { ok: false, signedOut: false, message: OFFLINE };
    var code = result.json && result.json.error;
    return { ok: false, signedOut: false, message: MESSAGES[code] || FAILED };
  }

  /** The answer as { ok: true, …picked } when it carries `key`, else a failure. */
  function answer(key, pick) {
    return function (result) {
      var ok = (result.status === 200 || result.status === 201) && result.json && key in result.json;
      return ok ? Object.assign({ ok: true }, pick(result)) : failure(result);
    };
  }

  function load(api) {
    return api.get(ROUTE).then(answer('pages', function (r) { return { handle: r.json.handle, pages: r.json.pages }; }));
  }

  function claim(api, text) {
    if (handleProblem(text)) return Promise.resolve({ ok: false, signedOut: false, message: HANDLE_FORM });
    return api.put(ROUTE + '/handle', { handle: handleOf(text) }).then(answer('handle', function (r) { return { handle: r.json.handle }; }));
  }

  function publish(api, sent) {
    return api.post(ROUTE, sent).then(answer('page', function (r) { return { page: r.json.page, created: r.status === 201 }; }));
  }

  function unpublish(api, draftId) {
    return api.del(ROUTE + '/page?draftId=' + encodeURIComponent(draftId)).then(answer('page', function (r) { return { page: r.json.page }; }));
  }

  function pageOf(pages, draftId) {
    return (pages || []).filter(function (p) { return p.draftId === draftId; })[0] || null;
  }

  function dateOf(ms) {
    var d = new Date(ms);
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  /** What the tab says of a draft's page, and which buttons it offers. */
  function view(page, origin) {
    if (!page) {
      return { state: 'none', address: '', publish: 'Publish', canUnpublish: false,
        line: 'Not published. Publishing makes this draft a public page that anyone with its address can read.' };
    }
    var address = origin + page.path;
    if (page.state !== 'published') {
      return { state: 'gone', address: address, publish: 'Publish again', canUnpublish: false,
        line: 'Unpublished: its address answers “gone” until you publish again.' };
    }
    return { state: 'published', address: address, publish: 'Publish again', canUnpublish: true,
      line: 'Published ' + dateOf(page.updatedAt) + '. It changes only when you publish again.' };
  }

  var WriteOnPages = {
    available: available,
    slugFor: slugFor,
    handleOf: handleOf,
    handleProblem: handleProblem,
    body: body,
    load: load,
    claim: claim,
    publish: publish,
    unpublish: unpublish,
    pageOf: pageOf,
    view: view
  };

  root.WriteOnPages = WriteOnPages;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnPages;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
