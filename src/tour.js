/*
 * Write_On Tour
 * The tour of the controls (issue #21, "Tutorial", slice T1): a short first-run walk through the
 * app's controls, one card at a time. Which steps show and with what words, from the context
 * (touch or keys, the build) and which controls are visible; the tour's state; and where its card
 * goes beside its control. The app draws the card and ring, and keeps focus.
 */
(function (root) {
  'use strict';

  var MORE = 'mobileMoreBtn';
  var MARGIN = 8; // the card's distance from the viewport's edges
  var GAP = 12; // and from its control
  var SIDES = ['below', 'above', 'right', 'left'];

  function exportsList(ctx) {
    return 'Markdown, Word, LaTeX, HTML' + (ctx.pdf ? ', PDF' : '');
  }

  function shareLine(ctx) {
    return ctx.canShare ? ' Share sends a copy to another app.' : '';
  }

  function settingsHolds(ctx) {
    return 'themes' + (ctx.desktop ? ' (or Match the system)' : '') + (ctx.hosted ? ', shortcuts and your account' : ' and shortcuts');
  }

  function viewsText(ctx, via) {
    return (via ? 'Under More, three views. ' : '') +
      'Write shows the text only, Edits your takes and ghosts, Review everything. Hiding a mark never removes it. ' +
      'Board, with them, plans the piece as cards.';
  }

  /** Tools' own step; under More (which has no Find, and fewer things to insert) the step is More's. */
  function toolsTitle(ctx, via) {
    return via ? 'More' : 'Tools';
  }

  function toolsText(ctx, via) {
    if (via) return 'More holds the rest: Time-Lapse, read aloud and Focus mode. Insert, in it, adds an image, an equation or a drawing. Help is at its foot.';
    return 'Tools holds Time-Lapse, read aloud and Find. Insert, in it, adds an image, a table, a drawing or a citation. Help is at its foot.';
  }

  function fileText(ctx, via) {
    return (via ? 'Under More: Open, save & export, for ' : 'File opens, saves and exports ') + exportsList(ctx) + '.' + shareLine(ctx);
  }

  /** Where Publish sends: a Write_On page too, signed in on the hosted app. */
  function sendsTo(ctx) {
    return ctx.pages ? 'your blog, LinkedIn or a Write_On page' : 'your blog or LinkedIn';
  }

  function publishText(ctx, via) {
    return fileText(ctx, via) + ' ' + (via ? 'Publish' : 'Publish…') + ' copies the finished text or sends it to ' + sendsTo(ctx) +
      ', and says first what’s still open. Settings holds ' + settingsHolds(ctx) + '.';
  }

  function commandsControls(ctx) {
    return ctx.touch ? ['mobileFormatBtn', null] : [null];
  }

  function commandsTitle(ctx) {
    return ctx.touch ? 'Bold, takes and ghosts' : 'Any command';
  }

  function commandsText(ctx, via, control) {
    var again = ' Take the tour again from Settings › Writing.';
    if (!ctx.touch) return (ctx.mac ? '⌘K' : 'Ctrl+K') + ' finds any command by its name.' + again;
    return (control ? 'Select words, or tap Format, ' : 'Select words ') + 'for Bold, a take or a ghost.' + again;
  }

  function fixed(text) {
    return function () { return text; };
  }

  /** The tour's steps, in order: each names its controls, best first, and its words by context. */
  var STEPS = [
    { id: 'page', title: 'Your draft', controls: ['docTitleInput'], also: ['saveNib'],
      text: fixed('This is your draft. Write here; it saves as you go. The pen nib by the title shows a red exclamation mark only when something needs you.') },
    { id: 'views', title: 'Three views', controls: ['viewModeSwitch', MORE], text: viewsText },
    { id: 'drafts', title: 'Library', controls: ['draftsMenuBtn'],
      text: fixed('Your Library keeps every draft you start. Switch, search or start a new one.') },
    { id: 'lab', title: 'The Lab', controls: ['labToggleBtn', 'mobileBarLabBtn', MORE],
      text: fixed('The Lab lists what’s worth a look: long sentences, repeats, filler. It changes nothing until you choose.') },
    { id: 'overflow', title: 'Overflow and Sources', controls: ['overflowToggleBtn', 'mobileBarOverflowBtn', MORE], also: ['sourcesToggleBtn'],
      text: fixed('Sweep a passage out and it waits here as a card, out of the count, until you bring it back. Sources, in the same panel, keeps passages from your reading.') },
    { id: 'tools', title: toolsTitle, controls: ['toolsMenuBtn', MORE], text: toolsText },
    { id: 'publish', title: 'File, Publish and Settings', controls: ['publishModalBtn', MORE], also: ['fileMenuBtn', 'settingsBtn'], text: publishText },
    { id: 'commands', title: commandsTitle, controls: commandsControls, text: commandsText }
  ];

  function valueOf(field, ctx) {
    return typeof field === 'function' ? field(ctx) : field;
  }

  /** The first of `ids` that `visible` says shows; null stands for the page, always there. */
  function firstShown(ids, visible) {
    for (var i = 0; i < ids.length; i += 1) {
      if (ids[i] === null || visible(ids[i])) return { control: ids[i], best: i === 0 };
    }
    return null;
  }

  function stepFor(step, ctx, visible) {
    var found = firstShown(valueOf(step.controls, ctx), visible);
    if (!found) return null;
    var via = found.control === MORE && !found.best;
    return {
      id: step.id,
      title: typeof step.title === 'function' ? step.title(ctx, via) : step.title,
      text: step.text(ctx, via, found.control),
      control: found.control,
      also: found.best ? (step.also || []).filter(visible) : [],
      last: false
    };
  }

  /**
   * The steps to show, from ctx `{ touch, hosted, pages, desktop, file, mac, canShare, pdf }` and
   * `visible(id)`: each pointed at its first visible control, left out when none is.
   */
  function steps(ctx, visible) {
    var out = STEPS.map(function (step) { return stepFor(step, ctx, visible); }).filter(Boolean);
    if (out.length) out[out.length - 1].last = true;
    return out;
  }

  function at(s, index) {
    return { index: index, steps: s.steps, done: false };
  }

  function start(list) {
    return { index: 0, steps: list, done: list.length === 0 };
  }

  function current(s) {
    return s.done ? null : s.steps[s.index];
  }

  function next(s) {
    return s.index >= s.steps.length - 1 ? skip(s) : at(s, s.index + 1);
  }

  function back(s) {
    return at(s, Math.max(0, s.index - 1));
  }

  function skip(s) {
    return { index: s.index, steps: s.steps, done: true };
  }

  /** "2 of 8". */
  function count(s) {
    return (s.index + 1) + ' of ' + s.steps.length;
  }

  /** The same step in a new list of steps (the controls moved), or the nearest one left. */
  function refresh(s, list) {
    if (s.done || list.length === 0) return { index: 0, steps: list, done: true };
    var id = current(s).id;
    var index = list.map(function (step) { return step.id; }).indexOf(id);
    return { index: index === -1 ? Math.min(s.index, list.length - 1) : index, steps: list, done: false };
  }

  function clamp(value, low, high) {
    return Math.round(Math.max(low, Math.min(value, high)));
  }

  function inBounds(pos, card, b) {
    return {
      left: clamp(pos.left, b.left + MARGIN, b.left + b.width - card.width - MARGIN),
      top: clamp(pos.top, b.top + MARGIN, b.top + b.height - card.height - MARGIN),
      side: pos.side
    };
  }

  function roomBySide(rect, b) {
    return { below: b.top + b.height - rect.bottom, above: rect.top - b.top, right: b.left + b.width - rect.right, left: rect.left - b.left };
  }

  function chooseSide(card, room) {
    var need = { below: card.height, above: card.height, right: card.width, left: card.width };
    var fits = SIDES.filter(function (side) { return room[side] >= need[side] + GAP + MARGIN; })[0];
    if (fits) return fits;
    return SIDES.reduce(function (best, side) { return room[side] - need[side] > room[best] - need[best] ? side : best; }, SIDES[0]);
  }

  function hits(pos, card, area) {
    return pos.left < area.right && pos.left + card.width > area.left && pos.top < area.bottom && pos.top + card.height > area.top;
  }

  /** Moved down out of `avoid` (Windows' caption buttons, over the title bar) when it would sit under it. */
  function clearOf(pos, card, avoid, bounds) {
    if (!avoid || !hits(pos, card, avoid)) return pos;
    return inBounds({ left: pos.left, top: avoid.bottom + MARGIN, side: pos.side }, card, bounds);
  }

  /**
   * Where the card goes: below, above, right or left of the control's rect, the first with room,
   * clamped inside `bounds` (the viewport, or what the on-screen keyboard leaves of it) and clear of
   * `avoid` if given (the caption buttons on Windows). With no control (the page), centred at the foot.
   */
  function place(card, rect, bounds, avoid) {
    if (!rect) {
      return inBounds({ left: bounds.left + (bounds.width - card.width) / 2, top: bounds.top + bounds.height, side: 'foot' }, card, bounds);
    }
    var side = chooseSide(card, roomBySide(rect, bounds));
    var pos = {
      below: { left: rect.left, top: rect.bottom + GAP },
      above: { left: rect.left, top: rect.top - GAP - card.height },
      right: { left: rect.right + GAP, top: rect.top },
      left: { left: rect.left - GAP - card.width, top: rect.top }
    }[side];
    pos.side = side;
    return clearOf(inBounds(pos, card, bounds), card, avoid, bounds);
  }

  var WriteOnTour = {
    STEPS: STEPS,
    steps: steps,
    start: start,
    current: current,
    next: next,
    back: back,
    skip: skip,
    count: count,
    refresh: refresh,
    place: place
  };

  root.WriteOnTour = WriteOnTour;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnTour;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
