/*
 * Write_On pages
 * Publishing a draft as a public, read-only page on the hosted Write_On (issue #158, PP1 and PP2;
 * docs/adr/0023, 0024): the Publish dialog's third tab, shown only on the hosted app with someone
 * signed in. The page renders the article as the HTML-with-margin-notes export does (WriteOnNotes.article)
 * and sends it with the draft's id, title, an address from its title, the images it shows and whether
 * search engines may list it; the server rebuilds it from its allowlist, keeps the images, and serves it
 * at /@name/slug with no script. The @name is claimed at the first publish and can be changed, as can a
 * page's address: old ones lead to the new. PP3 (docs/adr/0025): an index of the writer's pages at /@name,
 * with an RSS feed, off until they turn it on. PP5 (docs/adr/0028): the typeface of every page and the index,
 * the writer's setting kept with their account. Stream #259, H3 (docs/adr/0054): the name on the writer's pages; a mark
 * in the draft's meta of what its page was published from (meta.pageMark), so the tab can say when the page is behind
 * the draft; and a preview made here, in the server's own page, before anything is sent. Stream #259, H5 (docs/adr/0061):
 * where Publish opens, and the address a new page will have, shown before its first publish with its last part the
 * writer's to change. Q5: that address may be one of the writer's own old ones, once they say so (OQ-13); and the
 * preview asks the server nothing: the pages' shell is in the build (WriteOnPageShell, the server's own file, copied by
 * scripts/build-single-html.js) and is passed in here (OQ-14). Pure: the page passes in the API client (WriteOnAccount.client).
 */
(function (root) {
  'use strict';

  var Days = root.WriteOnDays || (typeof require === 'function' ? require('./days.js') : null);
  var Account = root.WriteOnAccount || (typeof require === 'function' ? require('./account.js') : null);
  var FileStatus = root.WriteOnFileStatus || (typeof require === 'function' ? require('./file-status.js') : null);

  var ROUTE = '/api/pages';
  var SLUG_MAX = 80;
  var NAME_MAX = 60;
  var HANDLE = /^[a-z0-9][a-z0-9-]{0,28}[a-z0-9]$/;
  var SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  var IMAGE_REF = /<img src="wo-img:\/\/([^"]+)"/g;
  var IMAGE_TAG = /<img src="([^"]*)"[^>]*>/g;

  // The typefaces a writer's pages may be set in, in the server's order (server/lib/page-fonts.js): the
  // reader's own serif first, the default, then the app's embedded faces that suit reading (src/fonts.css).
  // `family` is for the setting's preview, in the app, which has every one of them.
  var TYPEFACES = [
    { id: 'serif', label: 'Reader’s own serif', note: 'The serif already on each reader’s device: nothing to fetch.',
      family: 'Charter, \'Iowan Old Style\', \'Sitka Text\', \'Palatino Linotype\', Georgia, serif' },
    { id: 'alegreya-sans', label: 'Alegreya Sans', note: 'The app’s own humanist sans: warm, open and easy on a screen.',
      family: '\'Alegreya Sans\', \'Gill Sans\', \'Gill Sans MT\', Calibri, sans-serif' },
    { id: 'ibm-plex-mono', label: 'IBM Plex Mono', note: 'A typewriter’s even letters, as in the Midnight theme.',
      family: '\'IBM Plex Mono\', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' }
  ];
  var DEFAULT_TYPEFACE = 'serif';

  var HANDLE_FORM = 'An @name is 2 to 30 letters (a to z), digits or hyphens, not starting or ending with a hyphen.';
  var NAME_FORM = 'A name for your pages is one line of up to 60 characters.';
  var SLUG_FORM = 'An address is up to 80 letters (a to z) and digits, with single hyphens between words.';
  var MESSAGES = {
    bad_handle: HANDLE_FORM,
    reserved_handle: 'That @name is kept for the site. Try another.',
    handle_taken: 'That @name is taken. Try another.',
    // A writer keeps three old @names (docs/adr/0088).
    old_names_kept: 'Your three old @names still lead readers to your pages, so you can’t take a new one. You can go back to one of them.',
    too_many_names: 'You’ve changed your @name three times in a week. Try again in a few days, or go back to one you had.',
    slug_taken: 'Another of your pages has that address. Try another.',
    bad_slug: SLUG_FORM,
    bad_image: 'An image in this draft isn’t a PNG, JPEG, GIF or WebP, so it can’t go on a page.',
    image_too_large: 'An image in this draft is over 5 MB. Make it smaller and publish again.',
    images_too_large: 'This draft’s images are too many or too large for one page: at most 40 images, 15 MB in all.',
    no_handle: 'Choose your @name first: it’s part of the page’s address.',
    bad_name: NAME_FORM,
    bad_typeface: 'That isn’t one of the typefaces drafti.ng offers for pages.',
    bad_page: 'This draft couldn’t be published as it is.',
    too_large: 'This draft is too long to publish as one page.',
    too_many_requests: 'That’s a lot of publishing for one minute. Wait a moment and try again.',
    not_found: 'This draft’s page isn’t published.'
  };
  var OFFLINE = 'Can’t reach drafti.ng’s server just now. Nothing was changed.';
  var SIGNED_OUT = 'You’ve been signed out. Sign in again to publish.';
  var FAILED = 'The page couldn’t be changed just now. Try again.';
  // A new page can't take an address one of the writer's pages has, nor one it had unless they say so (the server's rule, docs/adr/0061).
  var SLUG_USED = 'One of your pages has that address, or had it before. Try another.';
  var OLD_ASK = 'This address used to point at another page of yours. Use it here? Readers who follow the old link will then get this page; the other page keeps the address it has now.';
  // A typeface's rule for one of its files, as the pages' stylesheet asks the server for it (server/lib/page-shell.js).
  var FACE_FILE = /@font-face\{[^}]*url\(\/@\/fonts\/([a-z0-9.-]+)\)[^}]*\}\n?/g;
  // What a refused publish says of the address, which the tab says under its field.
  var ABOUT_ADDRESS = ['slug_taken', 'bad_slug'];
  var ADDRESS_NOTE = 'The last part is yours to change before you publish. Afterwards it can still be changed: the old address then sends readers to the new one.';
  var UNTITLED_NOTE = 'This draft has no title yet, so its page would be headed “Untitled”. Give the draft a title, or choose the address here. ';
  var PUBLISH_TITLE = 'Publish to your blog or LinkedIn';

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

  /** An address as typed, as the server keeps it: trimmed, lower case. */
  function slugOf(text) {
    return String(text || '').trim().toLowerCase();
  }

  /** Why an address can't be one, or '' when it can. */
  function slugProblem(text) {
    var slug = slugOf(text);
    return slug.length <= SLUG_MAX && SLUG.test(slug) ? '' : SLUG_FORM;
  }

  /**
   * The address a new page is offered (HO-13): the one wanted, or the first of wanted-2, wanted-3… that no page of
   * the writer's has or had (`oldSlugs`, which still lead to their pages).
   */
  function freeSlug(wanted, pages, oldSlugs) {
    var taken = (pages || []).map(function (p) { return p.slug; }).concat(oldSlugs || []);
    var slug = wanted;
    for (var n = 2; taken.indexOf(slug) !== -1; n += 1) slug = wanted.slice(0, SLUG_MAX - 6) + '-' + n;
    return slug;
  }

  /** What to ask before a first publish at `slug` (OQ-13): the question when it is one of the writer's own old addresses, else ''. */
  function oldAsk(oldSlugs, slug) {
    return (oldSlugs || []).indexOf(slugOf(slug)) !== -1 ? OLD_ASK : '';
  }

  /** Where the writer's pages are or, before an @name is claimed, will be: a subdomain where the server writes theirs so (fq-42, ADR 0029). */
  function siteBefore(kept, o) {
    if (kept.site) return kept.site;
    var name = kept.handle || handleOf(o.typed) || 'yourname';
    return kept.siteFor ? kept.siteFor.before + name + kept.siteFor.after : o.origin + '/@' + name;
  }

  /**
   * Before a draft's first publish (HO-13): where its page will be. `kept` is what the server says of my pages
   * ({ handle, site, siteFor, pages, oldSlugs }); `o.typed` the @name being typed before one is claimed, `o.chosen` the last
   * part as the writer has typed it (null until they do). Gives { prefix, slug, problem, note, old }: `old` is the
   * question to ask before publishing at one of their own old addresses (OQ-13), '' for any other.
   */
  function newAddress(kept, doc, o) {
    var title = String((doc && doc.title) || '').trim();
    var chosen = typeof o.chosen === 'string';
    var slug = chosen ? o.chosen : freeSlug(slugFor(title), kept.pages, kept.oldSlugs);
    return {
      prefix: siteBefore(kept, o) + '/',
      slug: slug,
      old: oldAsk(kept.oldSlugs, slug),
      problem: chosen ? slugProblem(o.chosen) : '',
      note: (title ? '' : UNTITLED_NOTE) + ADDRESS_NOTE
    };
  }

  /**
   * Whether Publish opens on the Write_On page tab (HO-12): where the tab shows, for a draft that has a page (`page`,
   * or before the list has come the mark its publish left, `marked`), or a writer with an @name and no blog connected.
   */
  function startsOnPage(o) {
    if (!o.available) return false;
    return Boolean(o.page || o.marked || (o.handle && !o.blog));
  }

  /** What the Publish… button says it does: the page too, where one can be published; the shortcut at the end of `was` is kept. */
  function publishTitle(canPublishPage, was) {
    var keys = / \([^)]*\)$/.exec(String(was || ''));
    var words = canPublishPage ? PUBLISH_TITLE.replace(' or LinkedIn', ', LinkedIn or a drafti.ng page') : PUBLISH_TITLE;
    return words + (keys ? keys[0] : '');
  }

  /** The images an article shows, as the draft keeps them: { id: data URI }. */
  function imagesOf(doc, html) {
    var kept = (doc && doc.meta && doc.meta.images) || {};
    var images = {};
    String(html).replace(IMAGE_REF, function (all, id) {
      if (kept[id] && kept[id].dataUri) images[id] = kept[id].dataUri;
      return all;
    });
    return images;
  }

  /** The drawings among the images sent, each as its page shows it ({ id: { svg, dark? } }, WriteOnDrawings.pagePictures), or null for none. */
  function drawingsOf(images, pictures) {
    var ids = Object.keys(pictures || {}).filter(function (id) { return Object.prototype.hasOwnProperty.call(images, id); });
    if (!ids.length) return null;
    var drawings = {};
    ids.forEach(function (id) { drawings[id] = pictures[id]; });
    return drawings;
  }

  /**
   * What a publish sends: the draft's id (the server's, once synced, so every device publishes it at
   * the same address; else this device's), its title, the address chosen for it (`options.slug`, HO-13; the one
   * its title gives when none was; a page already published stays where it is), the article (its
   * images as the draft's wo-img://id: WriteOnNotes.article with keepImageRefs), the images it shows,
   * and whether search engines may list it; and, only when the writer has said so (`options.takeOld`, OQ-13),
   * that the address is one of their own old ones, to be taken for this page. A drawing it shows goes twice (Q6,
   * docs/adr/0077): in `images` as its PNG, as before, and in `drawings` as the SVG the page shows (`options.drawings`).
   */
  function body(doc, article, draftId, options) {
    var o = options || {};
    var title = String((doc && doc.title) || '').trim() || 'Untitled';
    var sent = {
      draftId: String(draftId || doc.id), title: title, slug: typeof o.slug === 'string' ? slugOf(o.slug) : slugFor(title), html: article.html,
      images: imagesOf(doc, article.html), hideFromSearch: Boolean(o.hideFromSearch)
    };
    var drawings = drawingsOf(sent.images, o.drawings);
    if (drawings) sent.drawings = drawings;
    if (o.takeOld) sent.takeOldSlug = true;
    return sent;
  }

  var failure = Account.failureWith({ offline: OFFLINE, signedOut: SIGNED_OUT, codes: MESSAGES, other: FAILED });
  var publishFailure = Account.failureWith({ offline: OFFLINE, signedOut: SIGNED_OUT, codes: Object.assign({}, MESSAGES, { slug_taken: SLUG_USED }), other: FAILED });

  /** The answer as { ok: true, …picked } when it carries `key`, else a failure. */
  function answer(key, pick) {
    return function (result) {
      var a = Account.answer(result, [200, 201]);
      return a.ok && key in a.json ? Object.assign({ ok: true }, pick(result)) : failure(result);
    };
  }

  /** A typeface the setting offers, or the default for anything else. */
  function typefaceOf(id) {
    return TYPEFACES.some(function (f) { return f.id === id; }) ? id : DEFAULT_TYPEFACE;
  }

  /** With the writer's site, when the server gives one (their subdomain's address, issue #175), or how one is written before their @name is claimed. */
  function withSite(out, json) {
    var around = json.siteFor || {};
    if (json.site) out.site = json.site;
    if (typeof around.before === 'string' && typeof around.after === 'string') out.siteFor = { before: around.before, after: around.after };
    return out;
  }

  /** The writer's old addresses as the server lists them: [] from one that doesn't. */
  function slugsOf(list) {
    return Array.isArray(list) ? list.filter(function (slug) { return typeof slug === 'string'; }) : [];
  }

  function load(api) {
    return api.get(ROUTE).then(answer('pages', function (r) {
      return withSite({ handle: r.json.handle, name: typeof r.json.name === 'string' ? r.json.name : '', index: r.json.index === true, typeface: typefaceOf(r.json.typeface), pages: r.json.pages, oldSlugs: slugsOf(r.json.oldSlugs) }, r.json);
    }));
  }

  /** Sets the typeface of every page and the index, at once: the face now chosen, or why not. */
  function setTypeface(api, id) {
    if (typefaceOf(id) !== id) return Promise.resolve({ ok: false, signedOut: false, message: MESSAGES.bad_typeface });
    return api.put(ROUTE + '/typeface', { typeface: id }).then(answer('typeface', function (r) { return { typeface: typefaceOf(r.json.typeface) }; }));
  }

  /** A name as the server keeps it: one line, trimmed, its spaces closed up. */
  function nameOf(text) {
    return String(text || '').replace(/\s+/g, ' ').trim();
  }

  /** Sets the name on every page and the index ('' for the @name), at once: the name now kept, or why not. */
  function setName(api, text) {
    var name = nameOf(text);
    if (name.length > NAME_MAX) return Promise.resolve({ ok: false, signedOut: false, message: NAME_FORM });
    return api.put(ROUTE + '/name', { name: name }).then(answer('name', function (r) { return { name: nameOf(r.json.name) }; }));
  }

  /** The line once the name is set: what readers now see above each page. */
  function nameSetLine(name, handle) {
    return name ? 'Your pages now carry the name ' + name + '.' : 'Your pages now carry your @name, @' + handle + '.';
  }

  /** What a publish of this draft sends that a reader would see: a mark of it, never the words (file-status.js). */
  function markOf(doc, article) {
    return FileStatus.fingerprint(String(doc.title || '') + '\n' + article.html);
  }

  /** Notes that the draft's page now holds `article`: its mark goes in the draft's meta (HE-01). Gives the draft. */
  function sent(doc, article) {
    if (!doc) return null;
    if (!doc.meta) doc.meta = {};
    doc.meta.pageMark = markOf(doc, article);
    return doc;
  }

  /** Whether the draft has changed since its page was published: only where a mark of that publish is kept. */
  function behind(doc, article) {
    var mark = doc && doc.meta && doc.meta.pageMark;
    return typeof mark === 'string' && mark !== markOf(doc, article);
  }

  /** The field this module keeps in a draft's meta (kept through Source view, src/drafts.js). */
  function metaFields(meta) {
    return meta && typeof meta.pageMark === 'string' ? { pageMark: meta.pageMark } : {};
  }

  /**
   * The typefaces' files in a page's head, from the app's own (OQ-14): each rule that asks the server for a file
   * (/@/fonts/…) is given that file as the app's stylesheet (`css`) embeds it, so the frame asks for nothing; a
   * rule whose file the app doesn't hold is left out. Gives { html, all }: `all` false when any was left out.
   */
  function withFaces(shell, before, css) {
    var from = before.indexOf('<style>');
    var to = before.indexOf('</style>', from);
    var held = shell.embedded(css);
    var all = true;
    var style = before.slice(from, to).replace(FACE_FILE, function (rule, name) {
      var has = Object.prototype.hasOwnProperty.call(held, name);
      if (!has) all = false;
      return has ? rule.replace('/@/fonts/' + name, 'data:font/woff2;base64,' + held[name]) : '';
    });
    return { html: before.slice(0, from) + style + before.slice(to), all: all };
  }

  /** Where a writer's pages link home, as the server has it: '' at the root of their own subdomain, else under /@name. */
  function homeOf(kept, origin) {
    return kept.site && kept.site !== origin + '/@' + kept.handle ? '' : undefined;
  }

  /**
   * An article with each drawing written as its page will show it (Q6, docs/adr/0077): the shell's own picture, as the
   * server writes it, around the image whose data is the drawing's PNG (`images`: the draft as exported for a page).
   */
  function withDrawings(shell, html, images, pictures) {
    var byPng = {};
    Object.keys(pictures || {}).forEach(function (id) {
      if (images[id]) byPng[images[id].dataUri] = pictures[id];
    });
    return html.replace(IMAGE_TAG, function (tag, src) {
      var has = Object.prototype.hasOwnProperty.call(byPng, src);
      return has ? shell.drawing(tag, byPng[src].svg, byPng[src].dark) : tag;
    });
  }

  /**
   * The preview's whole document (HE-04, OQ-14): the pages' own shell (`shell`: WriteOnPageShell, the server's file
   * as the build carries it) around the draft's article (WriteOnNotes.article, images embedded), headed as the
   * server would head it from what it last said of my pages (`kept`), with nothing asked of it. `o` is
   * { page: the draft's page if it has one, origin, now, css: the app's stylesheet, for its typefaces, and, for its
   * drawings (Q6), images: the exported draft's, and pictures: WriteOnDrawings.pagePictures }.
   * Gives { html, faceShown }: `faceShown` false when the page's typeface isn't in the app to show.
   */
  function previewDoc(shell, kept, o, article) {
    var first = o.page && o.page.publishedAt;
    var parts = shell.frame({ handle: kept.handle, name: kept.name, index: kept.index, typeface: kept.typeface, home: homeOf(kept, o.origin),
      publishedAt: first || o.now, updatedAt: o.now });
    var head = withFaces(shell, parts.before, o.css);
    return { html: head.html + withDrawings(shell, article.html, o.images || {}, o.pictures) + parts.after, faceShown: head.all };
  }

  /** Turns the index of my pages on or off: whether it now is, or why not. */
  function setIndex(api, on) {
    return api.put(ROUTE + '/index', { on: Boolean(on) }).then(answer('index', function (r) { return { index: r.json.index === true }; }));
  }

  /** What the tab says of the index: shown once there is an @name; its address (the site the server gives, if any) and feed while on. */
  function indexView(handle, on, origin, site) {
    var live = Boolean(handle && on);
    var address = live ? site || origin + '/@' + handle : '';
    return { show: Boolean(handle), on: live, address: address, feed: live ? address + '/feed.xml' : '' };
  }

  function claim(api, text) {
    if (handleProblem(text)) return Promise.resolve({ ok: false, signedOut: false, message: HANDLE_FORM });
    return api.put(ROUTE + '/handle', { handle: handleOf(text) }).then(answer('handle', function (r) { return withSite({ handle: r.json.handle }, r.json); }));
  }

  /** A publish's failure in words; `about: 'address'` when it is the address the server refused (HO-13). */
  function publishFailed(result) {
    var failed = publishFailure(result);
    if (ABOUT_ADDRESS.indexOf(Account.answer(result, -1).code) !== -1) failed.about = 'address';
    return failed;
  }

  /** What the tab says once published: a drawing that went as the plain PNG, its SVG not one the server keeps, is said too (docs/adr/0077). */
  function publishedLine(created, plain) {
    var line = created ? 'Published. Anyone with the address can read it.' : 'Published again, at the same address.';
    if (!plain) return line;
    return line + (plain === 1 ? ' One drawing went as a plain picture, so it won’t' : ' ' + plain + ' drawings went as plain pictures, so they won’t') + ' follow a reader’s dark mode.';
  }

  /** Publishes: { ok, page, created, plainDrawings? }, or why not. An address that can't be one isn't sent. */
  function publish(api, sent) {
    if (slugProblem(sent.slug)) return Promise.resolve({ ok: false, signedOut: false, about: 'address', message: SLUG_FORM });
    return api.post(ROUTE, sent).then(function (result) {
      var a = Account.answer(result, [200, 201]);
      if (!a.ok || !('page' in a.json)) return publishFailed(result);
      return Object.assign({ ok: true, page: a.json.page, created: result.status === 201 }, a.json.plainDrawings ? { plainDrawings: a.json.plainDrawings } : {});
    });
  }

  function unpublish(api, draftId) {
    return api.del(ROUTE + '/page?draftId=' + encodeURIComponent(draftId)).then(answer('page', function (r) { return { page: r.json.page }; }));
  }

  /** Changes a page's address and whether search engines may list it: the page as it now is, or why not. */
  function change(api, draftId, wanted) {
    var problem = slugProblem(wanted.slug);
    if (problem) return Promise.resolve({ ok: false, signedOut: false, message: problem });
    var sent = { slug: slugOf(wanted.slug), hideFromSearch: Boolean(wanted.hideFromSearch) };
    return api.put(ROUTE + '/page?draftId=' + encodeURIComponent(draftId), sent).then(answer('page', function (r) { return { page: r.json.page }; }));
  }

  /**
   * The id a draft's page is kept under. `synced` is the server's id for the draft (this device's until its first
   * sync), so every device publishes it at one address; but a page published before that first sync is kept under
   * this device's id (`local`), and stays the draft's page: found, published again and taken down under that id.
   */
  function idFor(pages, synced, local) {
    return !pageOf(pages, synced) && pageOf(pages, local) ? local : synced;
  }

  /**
   * My old addresses once `page` is as the server now has it (OQ-13): the address it has is old no longer, and the
   * one it had before, if it moved, now is. So the tab knows which to ask about without asking the server again.
   */
  function oldSlugsAfter(kept, page) {
    var was = pageOf(kept.pages, page.draftId);
    var moved = was && was.slug !== page.slug ? [was.slug] : [];
    return (kept.oldSlugs || []).concat(moved).filter(function (slug) { return slug !== page.slug; });
  }

  function pageOf(pages, draftId) {
    return (pages || []).filter(function (p) { return p.draftId === draftId; })[0] || null;
  }

  function dateOf(ms) {
    var d = new Date(ms);
    return d.getDate() + ' ' + Days.MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  /** A page's address: the server's, when it gives one (a writer's subdomain, issue #175), else its path here. */
  function addressOf(page, origin) {
    return page.address || origin + page.path;
  }

  /** Above the preview (fq-42): the page's address, or the one a first publish would have (`shown`: newAddress); '' while that can't be one. */
  function previewAddress(page, origin, shown) {
    if (page) return (page.state === 'published' ? 'Published at ' : 'Will be published at ') + addressOf(page, origin);
    return shown.problem ? '' : 'Will be published at ' + shown.prefix + slugOf(shown.slug);
  }

  /** What the tab says of a draft's page, and which buttons it offers; `changed` is whether the draft has moved on since (HE-01). */
  function view(page, origin, changed) {
    if (!page) {
      return { state: 'none', address: '', publish: 'Publish', canUnpublish: false, behind: false,
        line: 'Not published. Publishing makes this draft a public page that anyone with its address can read.' };
    }
    var address = addressOf(page, origin);
    if (page.state !== 'published') {
      return { state: 'gone', address: address, publish: 'Publish again', canUnpublish: false, behind: false,
        line: 'Unpublished: its address answers “gone” until you publish again.' };
    }
    return { state: 'published', address: address, publish: 'Publish again', canUnpublish: true, behind: Boolean(changed),
      line: 'Published ' + dateOf(page.updatedAt) + (changed ? '. The draft has changed since: Publish again to update the page.' : '. It changes only when you publish again.') };
  }

  function stateOf(page) {
    if (page.state !== 'published') return 'Unpublished: its address answers “gone”';
    return page.hideFromSearch ? 'Published, hidden from search engines' : 'Published';
  }

  var NO_DRAFT_ASK = 'This page’s draft isn’t among the drafts on this device, so once taken down it can’t be published again from here.';

  /**
   * What a row of the list offers (HO-01): a live page can be taken down, whatever happened to its draft (asking
   * first when the draft isn't here, since it then can't come back); one taken down is published again from its
   * draft, where this device has it. `named` is the page's title, or its address once taken down.
   */
  function rowAction(page, named, here) {
    if (page.state === 'published') {
      return { kind: 'unpublish', label: here ? 'Unpublish' : 'Unpublish…', name: 'Unpublish: ' + named, ask: here ? '' : NO_DRAFT_ASK };
    }
    return here ? { kind: 'publish', label: 'Publish again', name: 'Publish again: ' + named, ask: '' } : null;
  }

  /** What taking a page down says: how it comes back, or that from here it can't. */
  function unpublishedLine(here) {
    return 'Unpublished: the page is gone. ' + (here ? 'Publishing again brings it back at the same address.'
      : 'Its draft isn’t on this device, so it can’t be published again from here.');
  }

  /**
   * The list of my pages as the tab shows it, in the server's order (the latest changed first); `here(draftId)`
   * says whether this device has the page's draft.
   */
  function listView(pages, origin, here) {
    return (pages || []).map(function (p) {
      var address = addressOf(p, origin);
      return { draftId: p.draftId, title: p.title || '(unpublished)', address: address, state: stateOf(p),
        action: rowAction(p, p.title || address, Boolean(here && here(p.draftId))) };
    });
  }

  var WriteOnPages = {
    available: available,
    slugFor: slugFor,
    handleOf: handleOf,
    handleProblem: handleProblem,
    slugProblem: slugProblem,
    freeSlug: freeSlug,
    newAddress: newAddress,
    startsOnPage: startsOnPage,
    publishTitle: publishTitle,
    body: body,
    load: load,
    setIndex: setIndex,
    indexView: indexView,
    TYPEFACES: TYPEFACES,
    typefaceOf: typefaceOf,
    setTypeface: setTypeface,
    NAME_MAX: NAME_MAX,
    setName: setName,
    nameSetLine: nameSetLine,
    sent: sent,
    behind: behind,
    metaFields: metaFields,
    previewDoc: previewDoc,
    previewAddress: previewAddress,
    publishedLine: publishedLine,
    claim: claim,
    publish: publish,
    unpublish: unpublish,
    change: change,
    pageOf: pageOf,
    idFor: idFor,
    oldSlugsAfter: oldSlugsAfter,
    view: view,
    unpublishedLine: unpublishedLine,
    listView: listView
  };

  root.WriteOnPages = WriteOnPages;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnPages;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
