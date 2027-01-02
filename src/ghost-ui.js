/*
 * Write_On's typing in ghosted words (ADR 0098, ADR 0037): which side of an edge the caret is on, and the look that
 * says so; Left and Right across an edge, one place at a time; letters typed over words chosen across one, or
 * deleted beside one; ghosted words emptied, or come to touch; the press that puts the caret in them and opens
 * their small menu; and what holds all this for an input method. In Write they are out of sight and nothing here
 * applies: src/paragraph-breaks-ui.js keeps what is typed and deleted there clear of them.
 * The places are src/ghost-places.js's, and how the words are written src/ghosts.js's.
 * A UI part: app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var GhostPlaces = root.WriteOnGhostPlaces;
  var LineNav = root.WriteOnLineNav;
  var Places = root.WriteOnWordPlaces;

  var ONE_LETTER = { deleteContentBackward: -1, deleteContentForward: 1 };
  var A_KEY_ALONE = /^(?:Shift|Control|Alt|Meta|CapsLock|AltGraph)$/;
  var MOVES = /^(?:Arrow|Home|End|Page|Backspace|Delete)/;
  var HOLD = '\u200B';
  var IN = 'is-in';

  /** The caret, where a paragraph has the focus: { box, place }; null for words chosen, or anywhere else. */
  function caretNow() {
    var sel = window.getSelection();
    var box = sel.rangeCount && sel.isCollapsed ? Places.placeOf(sel.focusNode) : null;
    return box && box === document.activeElement && box.classList.contains('wo-editable') ? { box: box, place: [sel.focusNode, sel.focusOffset] } : null;
  }

  function put(place) { window.getSelection().collapse(place[0], place[1]); }

  function isPlain(ev) { return !ev.shiftKey && !ev.ctrlKey && !ev.altKey && !ev.metaKey; }

  /** Letters put in where a range starts, in the text there or in one of their own: the range is then what follows them, and the place after them is returned. */
  function putAtStart(range, letters) {
    var node = range.startContainer;
    var at = range.startOffset;
    if (node.nodeType === 3) {
      node.insertData(at, letters);
      at += letters.length;
      range.setStart(node, at);
      return [node, at];
    }
    var end = [range.endContainer, range.endOffset];
    var text = document.createTextNode(letters);
    node.insertBefore(text, node.childNodes[at] || null);
    range.setStart(node, at + 1);
    range.setEnd(end[0], end[0] === node ? end[1] + 1 : end[1]);
    return [text, text.length];
  }

  function install(app) {
    var holds = []; // the texts given a hold for the caret (src/ghost-places.js)
    var loose = null; // { box, spot, at }: where ghosted words were emptied, until the caret leaves it
    var spared = 0; // the way a letter was being deleted by a keyboard that can't be stopped: it may take only a hold
    var locked = null; // whether the page's ghosted words are out of reach, as the view was last
    var composing = false;
    /** Whether ghosted words by the caret touched others when the word being composed was begun (ADR 0098, 6). */
    var metBefore = false;
    var pressing = false;

    function page() { return app.el('editorContainer'); }

    function menuIsOpen() { return !app.el('ghostPopover').classList.contains('wo-hidden'); }

    function closeMenu() { if (menuIsOpen()) app.closeAllPopoversExcept(null); }

    /* ---- The caret's side ---- */

    /** The ghosted words the caret is in have a look of their own. */
    function mark(ghost) {
      Array.from(page().querySelectorAll('.wo-ghost.' + IN)).forEach(function (other) { if (other !== ghost) other.classList.remove(IN); });
      if (ghost) ghost.classList.add(IN);
    }

    /** The caret held on the side of an edge it is on, holds no longer wanted taken out, and the look as it is. */
    function settle() {
      var at = caretNow();
      if (holds.length) holds = GhostPlaces.letGo(holds, at && at.place);
      at = caretNow(); // a hold gone from before it moves it
      var held = at && GhostPlaces.held(at.box, at.place, holds);
      if (held) put(held);
      mark(at && Places.ghostRound(at.place[0]));
    }

    /** Left or Right beside an edge of ghosted words. Whether it was. */
    function step(ev, editable) {
      var dir = isPlain(ev) ? LineNav.sideways(ev) : 0;
      var at = dir ? caretNow() : null;
      var to = at && GhostPlaces.step(editable, at.place, dir, holds);
      if (!to) return false;
      ev.preventDefault();
      put(to);
      settle();
      return true;
    }

    /** A key pressed, before anything answers it. One that chooses words, or goes by the word or the line, is the browser's, which knows nothing of a hold. */
    function onKey(ev) {
      pressing = false;
      if (A_KEY_ALONE.test(ev.key)) return;
      closeMenu();
      if (composing || ev.isComposing) return;
      if (MOVES.test(ev.key) && !isPlain(ev)) holds = GhostPlaces.letGo(holds, null);
      else settle();
    }

    /* ---- Letters typed and deleted ---- */

    /** The spaces beside ghosted words as they are now, when letters were typed in one (in Write it would hide them) or its words are gone. */
    function gapAgain(box) {
      var at = caretNow();
      var count = at && at.box === box ? GhostPlaces.counted(box, at.place) : null;
      holds = GhostPlaces.letGo(holds, null);
      app.inlineRenderUi.gapAgain(box);
      if (loose && loose.box === box) emptiedAt(box, GhostPlaces.found(box, { at: loose.at, inside: false }));
      if (count) put(GhostPlaces.found(box, count));
    }

    /** What an edit leaves: ghosted words with no letters go, those that `deleted` letters were between are one. Whether anything was changed; the caret keeps its place. */
    function tidy(box, deleted) {
      var at = caretNow();
      var ghosts = Places.openGhosts(box);
      var before = at ? at.place : [box, 0];
      var place = GhostPlaces.dropBlank(box, before, app.isGhostEdited);
      if (Places.openGhosts(box).length < ghosts.length) emptiedAt(box, place);
      place = (deleted && GhostPlaces.mended(box, place)) || place;
      if (at && (place[0] !== before[0] || place[1] !== before[1])) put(place);
      if (GhostPlaces.hasStaleGap(box)) gapAgain(box);
      return Places.openGhosts(box).length < ghosts.length;
    }

    function emptiedAt(box, place) {
      loose = { box: box, spot: Places.rangeOf(place[0], place[1], place[0], place[1]), at: GhostPlaces.counted(box, place).at };
    }

    /** The words of a range gone, `letters` in their place: they go where the first of them was, in ghosted words or not. */
    function replace(box, over, letters) {
      var range = GhostPlaces.fromFirst(box, over);
      var ghosts = Places.openGhosts(box);
      var place = letters ? putAtStart(range, letters) : null;
      if (place) {
        app.breaksUi.pastPieces(box, range).deleteContents(); // the elements the letters are in stay, with only a hold in them too
      } else {
        var first = [range.startContainer, range.startOffset];
        var left = app.breaksUi.takeOut(box, range);
        place = first[0].nodeType === 3 && box.contains(first[0]) ? first : [left.startContainer, left.startOffset]; // the range itself ends up beside what it cut into
      }
      if (ghosts.some(function (ghost) { return !ghost.isConnected; })) emptiedAt(box, place);
      put(place);
    }

    /** Nodes in place of a range in ghosted words, in them still, and the caret after them. */
    function putIn(box, range, nodes) {
      var last = nodes.nodeType === 11 ? nodes.lastChild : nodes;
      replace(box, range, HOLD);
      var hold = window.getSelection().focusNode;
      var at = window.getSelection().getRangeAt(0);
      at.insertNode(nodes);
      box.focus({ preventScroll: true });
      if (last) put([last.parentNode, Array.prototype.indexOf.call(last.parentNode.childNodes, last) + 1]);
      holds.push(hold);
    }

    /** The range a change is about to be made over that the browser isn't to be left to: one that meets ghosted words, or a letter deleted by an edge of them. */
    function rangeFor(ev, box, letters) {
      var at = caretNow();
      var dir = ONE_LETTER[ev.inputType];
      if (at && dir) {
        var beside = GhostPlaces.isByEdge(box, at.place) ? GhostPlaces.neighbour(box, at.place, dir) : null;
        return beside && beside.range;
      }
      var over = /^deleteBy/.test(ev.inputType) ? null : app.breaksUi.changedRange(ev, letters);
      return over && !over.collapsed && GhostPlaces.touches(box, over) ? over : null;
    }

    /** Letters are about to be typed or deleted. Whether it is done here. */
    function change(ev, box) {
      closeMenu();
      spared = ev.cancelable || ev.isComposing ? 0 : ONE_LETTER[ev.inputType] || 0;
      if (!ev.cancelable || ev.isComposing || !Places.openGhosts(box).length) return false;
      var letters = app.breaksUi.lettersOf(ev);
      var range = rangeFor(ev, box, letters);
      if (!range) return false;
      ev.preventDefault();
      replace(box, range, letters);
      app.breaksUi.told(box, ev.inputType, letters);
      return true;
    }

    /** An input method begins a word: over words chosen that meet ghosted ones, those go first, and the caret is held where the first was. */
    function composeBegins(box, blockId) {
      var sel = window.getSelection();
      var range = sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : null;
      closeMenu();
      if (!range || !box.contains(range.commonAncestorContainer) || !GhostPlaces.touches(box, range)) {
        settle();
        composing = true;
        var at = caretNow();
        metBefore = Boolean(at) && GhostPlaces.touching(box, at.place) !== -1;
        return;
      }
      composing = true;
      metBefore = false;
      app.caretUi.beforeTyping(blockId);
      replace(box, range, HOLD);
      holds.push(window.getSelection().focusNode);
      app.breaksUi.told(box, 'deleteContentBackward', null);
    }

    /** The word is done. Ghosted words that touched before it are as they were. */
    function composed(box) {
      composing = false;
      if (tidy(box, !metBefore)) app.breaksUi.told(box, 'deleteContentBackward', null);
      settle();
    }

    /** A phone's keyboard may say of a deletion only once it is done: where it took a hold for the letter, the letter goes now. */
    function deleteSpared(box) {
      var at = spared && holds.length ? caretNow() : null;
      var dir = spared;
      spared = 0;
      var block = at && app.findBlock(app.activeDoc(), box.getAttribute('data-block-id'));
      var letter = block && app.serializeEditable(box) === Core.shownVariant(block) ? GhostPlaces.neighbour(box, at.place, dir) : null;
      if (letter) replace(box, letter.range, '');
    }

    /** The paragraph was changed, and is about to be read. */
    function changed(ev, box) {
      if (!ev.isComposing) deleteSpared(box);
      if (!composing && !ev.isComposing && box.querySelector('.wo-ghost, .wo-ghost-gap')) tidy(box, /^delete/.test(ev.inputType || ''));
    }

    /**
     * Two spaces where ghosted words were emptied, or one before a full stop: the one over goes once the caret has
     * left it, or the paragraph (`left`), as until then a word may be typed between them.
     */
    function closeLoose(left) {
      var was = loose;
      var at = left ? null : caretNow();
      if (!was) return;
      var spot = [was.spot.startContainer, was.spot.startOffset];
      var here = was.box.isConnected && GhostPlaces.counted(was.box, spot).at === was.at;
      if (here && at && at.box === was.box && GhostPlaces.counted(at.box, at.place).at === was.at) return;
      loose = null;
      var space = here ? GhostPlaces.looseSpace(was.box, spot) : null;
      if (!space) return;
      space.deleteContents();
      app.breaksUi.told(was.box, 'deleteContentBackward', null);
    }

    /* ---- A press ---- */

    /** Whether any of the words chosen are in the ghosted ones: the press chose them, and the toolbar is for them. */
    function areChosen(ghost) {
      var sel = window.getSelection();
      return sel.rangeCount > 0 && !sel.isCollapsed && Boolean(GhostPlaces.shownOf(ghost, sel.getRangeAt(0)));
    }

    /** Pressed, ghosted words have the caret in them, where they were pressed, and their menu by it. */
    function pressed(blockId, ghost) {
      var at = caretNow();
      if (areChosen(ghost)) return closeMenu();
      if (at && at.box.contains(ghost) && Places.isOpenGhost(ghost) && Places.ghostRound(at.place[0]) !== ghost) {
        put(GhostPlaces.atEdge(ghost, GhostPlaces.compare(at.place, [ghost, 0]) < 0 ? -1 : 1, true, holds));
      }
      settle();
      app.openGhostPopover(blockId, ghost.getAttribute('data-ghost-id'), ghost);
    }

    /** A press beside ghosted words that the browser put the caret at the edge of: it is beside them. */
    function pressedBeside() {
      var at = caretNow();
      var ghost = at && Places.ghostRound(at.place[0]);
      var side = ghost && [-1, 1].find(function (dir) { return !GhostPlaces.edgeAhead(at.box, at.place, dir).text; });
      if (side) put(GhostPlaces.atEdge(ghost, side, false, holds));
      settle();
    }

    /* ---- The view ---- */

    /** Ghosted words as the view has them: in Write out of reach, as they are out of sight, and the caret out of them. */
    function follow() {
      var locks = app.currentViewMode() === 'write';
      if (locks === locked) return; // what is drawn from here on is drawn so
      locked = locks;
      var sel = window.getSelection();
      var inside = locks && sel.rangeCount && sel.focusNode.parentElement ? sel.focusNode.parentElement.closest('.wo-editable .wo-ghost') : null;
      if (inside) put(GhostPlaces.atEdge(inside, 1, false, holds));
      Array.from(page().querySelectorAll('.wo-editable .wo-ghost')).forEach(function (ghost) {
        if (locks) ghost.setAttribute('contenteditable', 'false');
        else ghost.removeAttribute('contenteditable');
      });
      new Set(Array.from(page().querySelectorAll('.wo-editable .wo-ghost, .wo-editable .wo-ghost-gap'), function (node) { return Places.placeOf(node); })).forEach(gapAgain);
      settle();
    }

    function onSelection() {
      if (composing || pressing) return;
      closeLoose();
      settle();
    }

    /** The paragraph is left, or the window: nothing says where the caret is, and nothing holds it. */
    function onLeave() {
      if (composing) return;
      holds = GhostPlaces.letGo(holds, null);
      mark(null);
      closeLoose(true);
    }

    function onRelease() {
      if (!pressing) return;
      pressing = false;
      onSelection();
    }

    function bind() {
      document.addEventListener('selectionchange', onSelection);
      page().addEventListener('pointerdown', function () { pressing = true; });
      ['pointerup', 'pointercancel', 'dragend'].forEach(function (type) { document.addEventListener(type, onRelease, true); });
      page().addEventListener('focusout', onLeave);
      page().addEventListener('focusin', function () { if (!composing && !pressing) settle(); });
      ['scroll', 'resize'].forEach(function (type) {
        window.addEventListener(type, function () { if (menuIsOpen()) app.placeGhostMenu(); }, true);
        if (window.visualViewport) window.visualViewport.addEventListener(type, function () { if (menuIsOpen()) app.placeGhostMenu(); });
      });
    }

    return {
      bind: bind, change: change, changed: changed, composeBegins: composeBegins, composed: composed, follow: follow,
      onKey: onKey, putIn: putIn, pressed: pressed, pressedBeside: pressedBeside, settle: settle, step: step
    };
  }

  root.WriteOnGhostUi = { install: install };
})(globalThis);
