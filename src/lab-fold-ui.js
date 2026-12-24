/*
 * Write_On's Lab folded to one card on a phone (ADR 0037; the focused-writing review's FW-10, stream
 * #259, F2). The Lab fills a phone's screen, so a finding's place in the page was behind it: choosing
 * a card now folds the Lab to that card above the bar ("1 of 7", its remedy, Ignore, All 7, Next),
 * with the page above it. A UI part: app.js builds the app context and calls install(app) once. Which
 * finding is shown, where it is among them and what follows are src/lab-view.js's (foldPlace,
 * foldNext, foldKept); the layout is src/styles/lab.css's, at a phone's width only.
 */
(function (root) {
  'use strict';

  var LabView = root.WriteOnLabView;

  /** The part, wired to the app context. Returns fold, unfold and refresh, and whether it is folded. */
  function install(app) {
    var el = app.el;
    var state = app.state;

    /** The finding the fold shows: its key and its place among those worth a look; null while unfolded. */
    var shown = null;

    function foldButton(label, className, onClick) {
      var btn = app.cardButton(label, onClick);
      btn.classList.add(className);
      return btn;
    }

    /** Draw the one card: the finding's own card, its place ("2 of 7"), All and Next. */
    function draw(f, place) {
      var box = el('labFold');
      box.innerHTML = '';
      box.setAttribute('aria-label', 'Finding ' + place.label);
      var count = document.createElement('span');
      count.className = 'wo-lab-folded-count';
      count.textContent = place.label;
      var card = app.labFindingCard(f);
      var acts = card.querySelector('.wo-card-actions');
      acts.appendChild(foldButton(place.all, 'wo-lab-folded-all', showAll));
      var next = foldButton('Next ›', 'wo-lab-folded-next', showNext);
      next.setAttribute('aria-label', 'Next finding');
      next.disabled = place.total < 2;
      acts.appendChild(next);
      card.insertBefore(count, card.firstChild);
      box.appendChild(card);
      shown = { key: f.key, index: place.index };
      el('labDrawer').classList.add('is-folded');
      box.classList.remove('wo-hidden');
    }

    /** The focus goes to Next, or with one finding (Next has nowhere to go) to All. */
    function focusNext() {
      var next = el('labFold').querySelector('.wo-lab-folded-next');
      (next.disabled ? el('labFold').querySelector('.wo-lab-folded-all') : next).focus();
    }

    /**
     * Fold the Lab to f's card: only on a phone, with the Lab open (a card in the review ink's notes
     * folds nothing). The focus goes to Next. False when it does not fold.
     */
    function fold(f) {
      if (!state.labOpen || !app.phoneWidth()) return false;
      if (shown && shown.key === f.key) return true;
      var place = LabView.foldPlace(app.labWorthALook(), f.key);
      if (!place) return false;
      draw(f, place);
      focusNext();
      return true;
    }

    function unfold() {
      shown = null;
      el('labDrawer').classList.remove('is-folded');
      el('labFold').classList.add('wo-hidden');
      el('labFold').innerHTML = '';
    }

    /** All: the whole list again, at the card that was folded, with the focus on its first button. */
    function showAll() {
      var key = shown.key;
      unfold();
      var cards = el('labFindingsList').querySelectorAll('.wo-finding-card');
      var card = Array.prototype.filter.call(cards, function (c) { return c.getAttribute('data-key') === key; })[0];
      if (typeof card.scrollIntoView === 'function') card.scrollIntoView({ block: 'center' });
      card.querySelector('button').focus();
    }

    /** Next: choose the finding after this one, as a tap on its card would. */
    function showNext() {
      app.chooseLabFinding(LabView.foldNext(app.labWorthALook(), shown.key));
    }

    /**
     * The findings were asked for again (a remedy acted, the writer typed): keep the fold on its
     * finding, or on the one now in its place; with none left, or off a phone, the list comes back.
     */
    function refresh() {
      if (!shown) return;
      var findings = app.labWorthALook();
      var f = app.phoneWidth() ? LabView.foldKept(findings, shown.key, shown.index) : null;
      if (!f) {
        unfold();
        return;
      }
      var focused = el('labFold').contains(document.activeElement);
      draw(f, LabView.foldPlace(findings, f.key));
      if (focused) focusNext();
    }

    return {
      fold: fold,
      unfold: unfold,
      refresh: refresh,
      isFolded: function () { return Boolean(shown); }
    };
  }

  root.WriteOnLabFoldUi = { install: install };
})(globalThis);
