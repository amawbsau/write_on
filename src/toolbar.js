/*
 * Write_On Toolbar
 * Pure decisions behind the toolbar (docs/reviews/2026-12-11-ui-slices.md, slice 3): what the
 * word pill says and how full its meter is towards the target, and whether the File menu offers
 * the system share sheet; and (slice T2, issue #63) where a floating toolbar goes and how far the
 * on-screen keyboard lifts the phone's bottom bar; and (slice U1, issue #21) whether the save status
 * stays calm or comes forward, and how far to scroll to keep the caret in view above the keyboard.
 */
(function (root) {
  'use strict';

  var Days = root.WriteOnDays || (typeof require === 'function' ? require('./days.js') : null);

  /** A whole number of at least zero, or 0 for anything else. */
  function wholeCount(value) {
    var n = Math.floor(Number(value));
    return n > 0 ? n : 0;
  }

  /**
   * The word pill: "160 words", and with a target "of 450" and the share of it reached
   * (0 to 1, full once past it).
   */
  function wordPill(words, target) {
    var count = wholeCount(words);
    var cap = wholeCount(target);
    var label = count + (count === 1 ? ' word' : ' words');
    if (!cap) return { label: label, target: '', fraction: 0, over: false };
    return { label: label, target: 'of ' + cap, fraction: Math.min(1, count / cap), over: count > cap };
  }

  /** True where the system share sheet exists (iPad, phones), so File offers to share. */
  function canShare(nav) {
    return Boolean(nav) && typeof nav.share === 'function';
  }

  var GUTTER = 12;

  /** A measured size, or `fallback` where it is missing or zero. */
  function sizeOr(value, fallback) {
    return Number(value) > 0 ? Number(value) : fallback;
  }

  /**
   * Where a floating node of `size` ({ width, height }) goes beside `rect` (the selection or its
   * anchor) in a viewport of `view` ({ width, height }): from the rect's left edge, kept inside the
   * 12 px gutters; above it (by its own height) when `preferAbove` and there is room, else below,
   * risen to stay on screen near the foot. Returns { left, top } in whole pixels.
   */
  function floatingPosition(rect, size, view, preferAbove) {
    var s = size || {};
    var v = view || {};
    var width = sizeOr(s.width, 320);
    var height = sizeOr(s.height, 34);
    var vw = sizeOr(v.width, 1024);
    var vh = sizeOr(v.height, 768);
    var left = Math.max(GUTTER, Math.min(rect.left, vw - width - GUTTER));
    var top = preferAbove ? rect.top - height - 8 : rect.bottom + 8;
    if (top < 60) top = rect.bottom + 8;
    if (top + 220 > vh && !preferAbove) top = Math.max(60, vh - 260);
    return { left: Math.round(left), top: Math.round(top) };
  }

  /**
   * Where the selection toolbar goes by touch (slice M1): above the selection, starting a little
   * left of it; when there is no room above, below it, 32 px down to clear the phone's selection
   * handles; kept inside the visual viewport ({ width, height, top }), which the keyboard shrinks.
   */
  function touchPosition(rect, size, view) {
    var s = size || {};
    var v = view || {};
    var width = sizeOr(s.width, 320);
    var height = sizeOr(s.height, 34);
    var vw = sizeOr(v.width, 1024);
    var vTop = Number(v.top) || 0;
    var vBottom = vTop + sizeOr(v.height, 768);
    var left = Math.max(GUTTER, Math.min(rect.left - 22, vw - width - GUTTER));
    var top = rect.top - height - 10;
    if (top < vTop + GUTTER) top = rect.bottom + 32;
    if (top + height > vBottom - GUTTER) top = Math.max(vTop + GUTTER, vBottom - height - GUTTER);
    return { left: Math.round(left), top: Math.round(top) };
  }

  /**
   * Where a small menu goes by a line of the text (ADR 0098), never over it: under it, or, `above`, over it, as a
   * phone hangs the caret's handle under the line; the other side when there is no room in `view` ({ top, bottom, width }).
   */
  function besideLine(rect, size, view, above) {
    var over = rect.top - size.height - 8;
    var under = rect.bottom + (above ? 32 : 8);
    var fitsOver = over >= view.top;
    var fitsUnder = under + size.height <= view.bottom;
    var goesOver = above ? fitsOver || !fitsUnder : fitsOver && !fitsUnder;
    return {
      left: Math.round(Math.max(GUTTER, Math.min(rect.left - 22, view.width - size.width - GUTTER))),
      top: Math.round(goesOver ? over : under)
    };
  }

  /**
   * How far the on-screen keyboard covers the layout viewport's foot: the window's height less the
   * visual viewport's bottom edge. Where the keyboard resizes the page itself (Chromium on Android,
   * with `interactive-widget=resizes-content`), the two match and nothing is added; iPad Safari
   * shrinks only the visual viewport, so the bar rises by the keyboard's height.
   */
  function keyboardOffset(innerHeight, visualViewport) {
    if (!visualViewport) return 0;
    var bottom = (Number(visualViewport.height) || 0) + (Number(visualViewport.offsetTop) || 0);
    return Math.max(0, Math.round((Number(innerHeight) || 0) - bottom));
  }

  var SYNC_NEEDS = {
    signedOut: {
      text: 'Signed out: not syncing',
      title: 'The server signed you out, so your drafts stay on this device. Click to sign in again.',
      act: 'account'
    },
    offline: {
      text: 'Offline: changes waiting',
      title: 'Your changes are saved on this device and will sync when the server can be reached.',
      act: 'account'
    },
    full: {
      text: 'Account full: not all synced',
      title: 'Nothing is lost: your writing is on this device. Deleting drafts or old history in your account makes room.',
      act: 'account'
    }
  };
  var BUSY_TITLE = 'The server is getting saves too quickly, so this will be sent again by itself shortly.';

  function needs(text, title, act) {
    var detail = title && title !== text ? [text, title] : [text];
    return { tone: 'needs', text: text, title: title || '', act: act || null, detail: detail };
  }

  /** What the sync asks of the writer, or null: signed out, a draft kept twice, a full account, offline with changes waiting. */
  function syncNeeds(sync) {
    if (!sync) return null;
    var kept = sync.kept || [];
    var known = SYNC_NEEDS[sync.status];
    if (sync.status === 'signedOut') return needs(known.text, known.title, known.act);
    if (kept.length) {
      var text = kept.length === 1 ? 'Kept twice: ' + kept[0] : kept.length + ' drafts kept twice';
      return needs(text, 'Changed here and on another device, so both versions are kept as drafts. Click to open the Library.', 'drafts');
    }
    if (sync.full) return needs(SYNC_NEEDS.full.text, SYNC_NEEDS.full.title, SYNC_NEEDS.full.act);
    if (sync.status === 'offline' && sync.waiting) return needs(known.text, known.title, known.act);
    return null;
  }

  /** When, in plain time (slice U10, ADR 0042): "just now", "5 minutes ago" up to an hour, "today at 21:20", "12 Dec at 21:20". */
  function plainTime(at, now) {
    return Days.when(at, now);
  }

  /** Saved here, but the sync hasn't caught up: its last pass failed (it tries again), or the save came after it. */
  function syncBehind(save, sync) {
    if (!sync || sync.status === 'offline') return false;
    if (sync.status === 'failed' || sync.busy) return true;
    return Boolean(save.at && sync.at && save.at > sync.at.getTime());
  }

  /**
   * The calm line once saved (slice U10): when, in plain time, naming the file it is kept in. Every word the status
   * says of a file is here. `save.file` only where Write_On writes that file; `save.fileElsewhere` for a draft
   * opened from one it can't write (a browser, the iPad): the words are on this device, and no file is claimed (fq-09).
   */
  function savedLine(save, sync, now) {
    if (syncBehind(save, sync)) return 'Saved on this device, not yet synced';
    // A draft kept in a file whose file doesn't hold these words (EL-02, EL-03; src/file-status.js).
    if (save.file && save.fileBehind) return 'Saved on this device · ' + save.file + ' ' + save.fileBehind;
    var where = save.file ? 'Saved to ' + save.file : save.fileElsewhere ? 'Saved on this device' : 'Saved';
    return save.at ? where + ' ' + plainTime(save.at, now) : where;
  }

  /** Why saves are waiting, when the server asked them to (ADR 0085). */
  function busyTitle(sync) {
    return sync && sync.busy ? BUSY_TITLE : '';
  }

  function calm(text, title) {
    return { tone: 'calm', text: text, title: title, act: null, detail: [text, title].filter(Boolean) };
  }

  /**
   * The save status beside the title (slice U1). `save` is { state: 'saving' | 'saved' |
   * 'recovery' | 'failed', text, title, at, file, fileBehind, fileElsewhere }; `sync` is the last pass, { status, waiting,
   * kept, at, full, busy }, or null; `now` is the time to say it at (ms). While all is well it is calm, one
   * muted state with one short line, the same in its popout (slice U10): "Saved 5 minutes ago",
   * or "Saved on this device, not yet synced". A failed save, a full store (saved only to the
   * recovery store) or what the sync asks of the writer comes forward with its own words. Gives
   * { tone: 'calm' | 'needs', text, title, act: 'retry' | 'account' | 'drafts' | null, detail }.
   */
  function saveStatus(save, sync, now) {
    var s = save || {};
    if (s.state === 'failed') return needs(s.text, s.title, 'retry');
    if (s.state === 'recovery') return needs(s.text, s.title, null);
    var text = s.state === 'saved' ? savedLine(s, sync, Number(now) || Date.now()) : (s.text || '');
    return syncNeeds(sync) || calm(text, busyTitle(sync) || s.title || '');
  }

  /**
   * How the pen nib draws the save status (slice U12, the owner's option D): 'calm' for every
   * state that asks nothing of the writer (saving, saved, not yet synced), the logo as it always
   * is; 'needs' only when `shown` (from saveStatus) asks the writer to act, the exclamation mark in the nib's slit.
   */
  function nibLook(shown) {
    return shown && shown.tone === 'needs' ? 'needs' : 'calm';
  }

  /**
   * How far to scroll (px, down when positive) so the caret's `rect` sits inside `view`
   * ({ top, bottom }: below the top bar, above the keyboard and the bar over it) with `margin` to
   * spare; 0 when it already does or the caret wasn't measured. A caret too tall to fit keeps its foot.
   */
  function caretScroll(rect, view, margin) {
    if (!rect || !(rect.bottom > 0)) return 0;
    var low = view.bottom - margin;
    if (rect.bottom > low) return Math.ceil(rect.bottom - low);
    var high = view.top + margin;
    if (rect.top < high) return Math.floor(rect.top - high);
    return 0;
  }

  /**
   * What Quote (U5) turns the paragraphs under the caret or selection into, from their types:
   * a paragraph when every one is already a quote, else a quote; null when there are only rules.
   */
  function quoteToggle(types) {
    return blockToggle(types, 'quote');
  }

  /**
   * What a block control (Quote, a list) turns the paragraphs under the caret or selection into:
   * a paragraph when every one is already `target`, else `target`; null when there are only rules.
   */
  function blockToggle(types, target) {
    var text = (types || []).filter(function (t) { return t !== 'hr'; });
    if (text.length === 0) return null;
    return text.every(function (t) { return t === target; }) ? 'p' : target;
  }

  var WriteOnToolbar = {
    quoteToggle: quoteToggle,
    blockToggle: blockToggle,
    wordPill: wordPill,
    canShare: canShare,
    floatingPosition: floatingPosition,
    touchPosition: touchPosition,
    besideLine: besideLine,
    keyboardOffset: keyboardOffset,
    saveStatus: saveStatus,
    nibLook: nibLook,
    caretScroll: caretScroll
  };

  root.WriteOnToolbar = WriteOnToolbar;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnToolbar;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
