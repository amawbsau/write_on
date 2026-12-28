/*
 * Write_On's takes (ADR 0037; stream #188, app-split step 6 part 8): what a writer does with the
 * open take. Adding takes, asking for more (an AI provider or the offline generator), clearing the
 * suggested ones, linking choices, the Word, Sentence and Paragraph tabs, blind A/B, removing a
 * take and keeping one. A UI part: app.js builds the app context and calls install(app) once; the
 * takes list is takes-list-ui.js and app.js: drawing, opening and cycling are still app.js's.
 */
(function (root) {
  'use strict';

  var Alternatives = root.WriteOnAlternatives;
  var AiProviders = root.WriteOnAiProviders;
  var Audio = root.WriteOnAudio;
  var Core = root.WriteOnCore;
  var FeedbackOnly = root.WriteOnFeedbackOnly;
  var Guides = root.WriteOnGuides;
  var Links = root.WriteOnLinks;
  var OfflineTakes = root.WriteOnOfflineTakes;

  /** The part, wired to the app context. Returns the actions app.js's buttons, menus and keys run. */
  function install(app) {
    var el = app.el;
    var state = app.state;
    var showToast = app.showToast;
    var key = app.normalizeOptionKey;

    function closeTakes() {
      el('altPopover').classList.add('wo-hidden');
      state.altTarget = null;
    }

    function wordContext(target) {
      return app.getAltTokenContext(target.blockId, target.altId);
    }

    function paragraph(target) {
      return app.findBlock(app.activeDoc(), target.blockId);
    }

    /** The open take's list: a word's (with its context) or a paragraph's, and the one showing. */
    function readTarget(target) {
      if (target.mode === 'inline') {
        var ctx = wordContext(target);
        if (!ctx) return null;
        var options = ctx.token.options;
        return { ctx: ctx, takes: options.slice(), current: options[ctx.token.active] || options[0] || '' };
      }
      var blk = paragraph(target);
      if (!blk) return null;
      return { blk: blk, takes: blk.variants.slice(), current: blk.variants[blk.activeVariant] || blk.variants[0] || '' };
    }

    function spaced(text) {
      return String(text == null ? '' : text).replace(/\s+/g, ' ').trim().toLowerCase();
    }

    /** The typed takes not already there, each once. */
    function newTypedTakes(items, existing) {
      var seen = {};
      existing.forEach(function (take) {
        if (spaced(take)) seen[spaced(take)] = true;
      });
      var fresh = [];
      items.forEach(function (item) {
        var text = String(item == null ? '' : item).trim();
        var k = spaced(text);
        if (text && k && !seen[k]) {
          seen[k] = true;
          fresh.push(text);
        }
      });
      return fresh;
    }

    /** Whether a word's takes, were they `options`, could hold the one in `place` (Core.takeHolds). */
    function holds(ctx, options, place) {
      var tokens = ctx.tokens.slice();
      tokens[ctx.tokenIndex] = Object.assign({}, ctx.token, { options: options });
      return Core.takeHolds(tokens, ctx.tokenIndex, place, options[place]);
    }

    /** Those of `takes` that a word's list can hold. */
    function thoseHeld(ctx, takes) {
      var options = ctx.token.options;
      var there = Alternatives.isUntouched(options, ctx.token.chordGroup) ? [options[0]] : options;
      return takes.reduce(function (list, take) {
        var next = list.concat(take);
        return holds(ctx, next, next.length - 1) ? next : list;
      }, there).slice(there.length);
    }

    /** What a take of linked words is given, linked as they are, so that choosing it keeps their address. */
    function linkedAs(read) {
      var href = read.ctx ? Links.wholeHref(read.takes[0]) : '';
      return function (take) {
        var words = String(take == null ? '' : take).trim();
        return href && words && !/[[\]~]/.test(words) ? Links.markdown(words, href) : take;
      };
    }

    /** The new takes the open list takes: none it has already, and none a word's list can't hold. */
    function acceptedTakes(items, read, source) {
      var newItems = items.map(linkedAs(read));
      var fresh = source
        ? OfflineTakes.filterDistinctAlternatives(newItems, read.current, read.takes, newItems.length)
        : newTypedTakes(newItems, read.takes);
      return read.ctx ? thoseHeld(read.ctx, fresh) : fresh;
    }

    /** Whether `left` can stand as a word's takes: the first can't begin as a link or a ghost does. */
    function canStand(ctx, left) {
      if (left.length < 2 || holds(ctx, left, 0)) return true;
      showToast('Not removed: “' + left[0] + '” can’t be the first take');
      return false;
    }

    /** Record in the draft who suggested each take, so it keeps its source. */
    function noteSources(takes, source) {
      var meta = app.activeDoc().meta;
      takes.forEach(function (take) {
        if (take) meta.botOptions[String(take).trim()] = source === true ? 'ai' : source;
      });
    }

    function pushNew(list, takes) {
      takes.forEach(function (take) {
        if (take && list.indexOf(take) === -1) list.push(take);
      });
    }

    function addToWord(target, ctx, takes, activateFirstNew) {
      var token = ctx.token;
      if (Alternatives.isUntouched(token.options, token.chordGroup)) {
        token.options.pop();
        token.active = 0;
      }
      var start = token.options.length;
      pushNew(token.options, takes);
      if (token.options.length < 2) token.options.push(token.options[0] || '');
      var shows = activateFirstNew && token.options.length > start && start > 0;
      if (shows) token.active = start;
      (shows ? app.commitChosenTake : app.commitInlineTokens)(target.blockId, ctx.tokens, ctx.domOrder);
    }

    function addToParagraph(target, blk, takes, activateFirstNew) {
      if (Alternatives.isUntouched(blk.variants)) {
        blk.variants.pop();
        blk.activeVariant = 0;
      }
      var start = blk.variants.length;
      pushNew(blk.variants, takes);
      if (activateFirstNew && blk.variants.length > start) blk.activeVariant = start;
      app.renderSingleBlock(target.blockId);
      app.scheduleSave();
    }

    /**
     * Add takes to the open one. `source` is who suggested them ('ai' or 'offline'; true reads as
     * 'ai'), recorded in the draft so each take keeps its source; falsy for the writer's own.
     */
    function appendAltOptions(newItems, activateFirstNew, source) {
      var target = state.altTarget;
      if (!target || !Array.isArray(newItems) || newItems.length === 0) return [];
      var read = readTarget(target);
      if (!read) return [];
      var accepted = acceptedTakes(newItems, read, source);
      if (!accepted.length) return [];
      app.pushUndoSnapshot();
      if (source) noteSources(accepted, source);
      if (read.ctx) addToWord(target, read.ctx, accepted, activateFirstNew);
      else addToParagraph(target, read.blk, accepted, activateFirstNew);
      if (Audio) Audio.playTick(accepted.length);
      app.renderAltPopoverContent();
      return accepted;
    }

    /** Run one of a take's actions from a menu: on that take, with the popovers closed. */
    function runOnTakes(target, action) {
      app.modal.closePopovers();
      if (!target) return;
      state.altTarget = target;
      action();
      if (el('altPopover').classList.contains('wo-hidden')) state.altTarget = null;
    }

    /** The takes nobody suggested, or the first one when every take was suggested. */
    function writersOwn(takes) {
      var suggested = app.activeDoc().meta.botOptions || {};
      var kept = takes.filter(function (take) {
        return !suggested[String(take || '').trim()];
      });
      return kept.length ? kept : [takes[0] || ''];
    }

    function clearFromWord(target) {
      var ctx = wordContext(target);
      if (!ctx) return false;
      var kept = writersOwn(ctx.token.options);
      if (!canStand(ctx, kept)) return false;
      if (kept.length === 1) return giveUp(ctx, kept[0]);
      app.pushUndoSnapshot();
      // A linked choice shows what it did, if that is kept (stream #188, linked-remove).
      var showing = ctx.token.chordGroup ? kept.indexOf(ctx.token.options[ctx.token.active]) : 0;
      ctx.token.options = kept;
      ctx.token.active = Math.max(0, showing);
      app.commitInlineTokens(target.blockId, ctx.tokens, ctx.domOrder);
      app.renderAltPopoverContent();
      return true;
    }

    function clearFromParagraph(target) {
      var blk = paragraph(target);
      if (!blk) return false;
      app.pushUndoSnapshot();
      blk.variants = writersOwn(blk.variants);
      blk.activeVariant = 0;
      app.renderSingleBlock(target.blockId);
      app.saveToStorage();
      if (blk.variants.length <= 1) closeTakes();
      else app.renderAltPopoverContent();
      return true;
    }

    function clearBotAlternatives() {
      var target = state.altTarget;
      if (!target) return false;
      var cleared = target.mode === 'inline' ? clearFromWord(target) : clearFromParagraph(target);
      if (cleared) showToast('Cleared AI suggestions');
      return cleared;
    }

    function linkInlineChords(explicitGroup) {
      var target = state.altTarget;
      if (!target || target.mode !== 'inline') return false;
      var ctx = wordContext(target);
      if (!ctx) return false;

      app.pushUndoSnapshot();
      var unlink = ctx.token.chordGroup && !explicitGroup;
      var group = explicitGroup || '1';
      if (unlink) {
        delete ctx.token.chordGroup;
      } else {
        ctx.token.chordGroup = group;
        ctx.tokens.forEach(function (t) {
          if (t.kind === 'alt' && !t.chordGroup) t.chordGroup = group;
        });
      }
      app.commitChosenTake(target.blockId, ctx.tokens, ctx.domOrder);
      app.renderAltPopoverContent();
      showToast(unlink ? 'Unlinked chord' : 'Linked chord #' + group + ' across paired takes');
      return true;
    }

    /** The Word tab: a word's takes as they are, or the paragraph's first word with takes. */
    function openWordTab(target) {
      state.altSentenceOffer = false;
      if (target.mode !== 'block') {
        app.renderAltPopoverContent();
        return;
      }
      var blockEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + target.blockId + '"]');
      var firstAlt = blockEl ? blockEl.querySelector('.wo-alt') : null;
      if (firstAlt) app.openInlineAltPopover(target.blockId, firstAlt.getAttribute('data-alt-id'), firstAlt);
      else showToast('Select any word and press + Take for its takes');
    }

    function openSentenceTab(target) {
      if (target.mode !== 'inline') {
        app.openBlockAltPopover(target.blockId);
        return;
      }
      // Opening the tab never changes the draft (slice U11a): a word's sentence is offered as one
      // take, made a second only by "Write another take".
      if (!el('altTabSentence').classList.contains('is-active')) state.altSentenceOffer = true;
      app.renderAltPopoverContent();
    }

    function switchAltGranularityTab(tab) {
      var target = state.altTarget;
      if (!target) return;
      if (tab === 'paragraph') app.openBlockAltPopover(target.blockId);
      else if (tab === 'word') openWordTab(target);
      else if (tab === 'sentence') openSentenceTab(target);
    }

    /** The words a token shows on the page: ghosted text and notes show none. */
    function shownTokenText(t) {
      if (t.kind === 'alt') return t.options[t.active] || '';
      return { text: t.value, newthought: t.text }[t.kind] || '';
    }

    function shownText(tokens) {
      return tokens.map(shownTokenText).join('');
    }

    /** The words the tokens show as one text: touching bold runs joined, one space where a ghost leaves two. */
    function joinShown(tokens) {
      return tokens.reduce(function (out, t) {
        var words = shownTokenText(t);
        return Core.joinMarkdownSegments(out, / $/.test(out) ? words.replace(/^ /, '') : words);
      }, '');
    }

    function runWords(md) {
      return Core.parseInlineRuns(md).map(function (run) { return run.text; }).join('');
    }

    /** Whether a token can be cut at an offset: only text, and not inside bold, a link or other marks. */
    function canCut(t, at) {
      return t.kind === 'text' && runWords(t.value.slice(0, at)) + runWords(t.value.slice(at)) === runWords(t.value);
    }

    /**
     * The tokens either side of `at`, an offset in the words they show, or null where that would
     * break one. A token showing no words just there goes left or right as `emptyLeft` says.
     */
    function cutTokens(tokens, at, emptyLeft) {
      var cut = { left: [], right: [] };
      var from = 0;
      var whole = tokens.every(function (t) {
        var words = shownTokenText(t);
        var start = from;
        from += words.length;
        if (start >= at && (words || start > at || !emptyLeft)) cut.right.push(t);
        else if (from <= at) cut.left.push(t);
        else if (canCut(t, at - start)) {
          cut.left.push({ kind: 'text', value: words.slice(0, at - start) });
          cut.right.push({ kind: 'text', value: words.slice(at - start) });
        } else return false;
        return true;
      });
      return whole ? cut : null;
    }

    /** The cut at the first of `places` that breaks no token. */
    function firstCut(tokens, places, emptyLeft) {
      return places.map(function (at) { return cutTokens(tokens, at, emptyLeft); }).find(Boolean);
    }

    /** Where each match of `pattern` ends in `text`. */
    function endsOf(text, pattern) {
      return Array.from(text.matchAll(pattern), function (m) { return m.index + m[0].length; });
    }

    /**
     * The sentence around a word's take, as tokens: those before and after the word in it, and those
     * outside it either side (`head`, `tail`). What shows no words at its edges stays outside.
     */
    function sentenceParts(ctx) {
      var before = ctx.tokens.slice(0, ctx.tokenIndex);
      var after = ctx.tokens.slice(ctx.tokenIndex + 1);
      var rest = shownText(after);
      var start = firstCut(before, endsOf(shownText(before), /(?:^|[.!?] )\s*/g).reverse().concat(0), true);
      var end = firstCut(after, endsOf(rest, /[.!?](?=\s|$)/g).concat(rest.trimEnd().length, rest.length), false);
      return { head: start.left, before: start.right, after: end.left, tail: end.right };
    }

    function sentenceWith(parts, word) {
      return joinShown(parts.before.concat({ kind: 'text', value: word }, parts.after));
    }

    /** The sentence around a word's take as it shows, which the Sentence tab offers. */
    function shownSentence(ctx) {
      return sentenceWith(sentenceParts(ctx), shownTokenText(ctx.token));
    }

    var SET_ASIDE = { alt: 'other takes', ghost: 'ghosted text', note: 'notes' };

    /** What a token holds that a sentence's take can't: its takes but those in `kept`, a ghost's text, a note's. */
    function notHeld(t, kept) {
      if (t.kind !== 'alt') return SET_ASIDE[t.kind] ? [t.text] : [];
      var keys = kept.map(cardText);
      return t.options.filter(function (take) { return keys.indexOf(cardText(take)) === -1; });
    }

    /** That goes to Overflow as cards, each wording once; what kinds went, in words. */
    function setAsideFromSentence(parts, token) {
      var seen = new Set();
      var went = {};
      parts.before.concat(token, parts.after).forEach(function (t) {
        var kept = t === token ? [token.options[0], shownTokenText(token)] : [shownTokenText(t)];
        if (stash(notHeld(t, kept), seen)) went[t.kind] = true;
      });
      return Object.keys(SET_ASIDE).filter(function (kind) { return went[kind]; }).map(function (kind) { return SET_ASIDE[kind]; });
    }

    /**
     * The word's take becomes the sentence's: its first take and the showing one (slice 7). False, and
     * nothing changes, when the sentence has words a take can't hold.
     */
    function makeSentenceTakes() {
      var target = state.altTarget;
      var ctx = wordContext(target);
      if (!ctx) return true;
      var parts = sentenceParts(ctx);
      var first = sentenceWith(parts, ctx.token.options[0]);
      var second = shownSentence(ctx);
      var take = { kind: 'alt', options: [first, second], active: first === second ? 0 : 1 };
      var tokens = parts.head.concat(take, parts.tail);
      if (!Core.newTakesHold(tokens)) {
        showToast(Alternatives.refusedNote(second));
        return false;
      }
      app.pushUndoSnapshot();
      var went = setAsideFromSentence(parts, ctx.token);
      var headTakes = parts.head.filter(function (t) { return t.kind === 'alt'; }).length;
      app.commitInlineTokens(target.blockId, tokens, headTakes);
      app.refreshStatsAndLabIndicators();
      app.renderAltPopoverContent();
      if (went.length) showToast('This sentence’s ' + went.join(', ').replace(/, ([^,]*)$/, ' and $1') + ' moved to Overflow');
      return true;
    }

    function copyTokens(tokens) {
      return tokens.map(function (t) {
        return Object.assign({}, t, t.options ? { options: t.options.slice() } : {});
      });
    }

    /** Choices linked to the one being compared show beside it the take they would switch to. */
    function alignLinked(tokens, context, takeIdx) {
      if (!context.chordGroup || typeof takeIdx !== 'number') return;
      tokens.forEach(function (t, k) {
        if (k !== context.tokenIndex && t.kind === 'alt' && t.chordGroup === context.chordGroup) {
          t.active = Alternatives.linkedPlace(tokens[context.tokenIndex].options, takeIdx, t.options, t.active);
        }
      });
    }

    /** The paragraph's text with the take at `context.tokenIndex` marked off by \uE000 and \uE001. */
    function markedText(cand, context, takeIdx) {
      var tokens = copyTokens(context.tokens);
      var at = context.tokenIndex;
      if (tokens[at]) {
        alignLinked(tokens, context, takeIdx);
        tokens[at] = { kind: 'alt', options: [cand], active: 0 };
        tokens = Guides.syncArticlesInTokens(tokens, at).tokens;
        tokens[at] = { kind: 'text', value: '\uE000' + cand + '\uE001' };
      }
      return Core.resolveInlineClean(Core.serializeInlineTokens(tokens))
        .replace(/[ \t]+\uE000[ \t]+/g, ' \uE000')
        .replace(/[ \t]+\uE001[ \t]+/g, '\uE001 ')
        .replace(/[ \t]*\uE001[ \t]*([,.;:!?)\]])/g, '\uE001$1');
    }

    /** At most 90 characters of the paragraph either side of the take. */
    function around(full) {
      var from = full.indexOf('\uE000');
      var to = full.indexOf('\uE001');
      if (from === -1 || to < from) return null;
      var prefix = full.slice(0, from);
      var suffix = full.slice(to + 1);
      if (prefix.length > 90) prefix = '…' + prefix.slice(-90).replace(/^\S*[ \t]/, '');
      if (suffix.length > 90) suffix = suffix.slice(0, 90).replace(/[ \t]\S*$/, '') + '…';
      return { prefix: prefix, mid: full.slice(from + 1, to), suffix: suffix };
    }

    function blindPreview(candidateText, context, takeIdx) {
      var cand = Core.resolveInlineClean(candidateText);
      var parts = context ? around(markedText(cand, context, takeIdx)) : null;
      return parts || { prefix: '', mid: cand, suffix: '' };
    }

    function fillBlindCard(cardEl, round, takeIdx) {
      cardEl.innerHTML = '';
      var parts = blindPreview(round.options[takeIdx] || '', round.inlineContext, takeIdx);
      if (!round.inlineContext) {
        app.appendFormattedRuns(cardEl, parts.mid);
        return;
      }
      if (parts.prefix) app.appendFormattedRuns(cardEl, parts.prefix);
      var spot = document.createElement('strong');
      spot.className = 'wo-blind-spot';
      app.appendFormattedRuns(spot, parts.mid);
      cardEl.appendChild(spot);
      if (parts.suffix) app.appendFormattedRuns(cardEl, parts.suffix);
    }

    /** The winner shows; the others stay as takes, or move to Overflow when that was ticked. */
    function keepWinner(round, winner) {
      var stash = el('blindStashLosersCheck') ? el('blindStashLosersCheck').checked : false;
      state.altTarget = Object.assign({}, round.target);
      if (stash) {
        app.activateAltIndex(winner);
        settleActiveAlt(true);
        return;
      }
      app.pushUndoSnapshot();
      app.activateAltIndex(winner);
      app.markSessionActivity(round.target.blockId, 'flipped');
      app.recordHistorySnapshot('Selected Blind A/B winner');
      app.refreshStatsAndLabIndicators();
      app.saveToStorage();
      showToast('Blind A/B winner selected — the other takes kept');
    }

    function finishBlind(round) {
      keepWinner(round, round.leftIdx);
      app.modal.close('blindSettleModal');
      state.blindState = null;
      // Started from a menu (slice 15e), no takes list is open: leave no take as the open one.
      if (el('altPopover').classList.contains('wo-hidden')) state.altTarget = null;
    }

    function renderBlindRound() {
      var round = state.blindState;
      if (!round) return;
      if (round.leftIdx === null && round.queue.length > 0) round.leftIdx = round.queue.shift();
      if (round.rightIdx === null && round.queue.length > 0) round.rightIdx = round.queue.shift();
      if (round.leftIdx !== null && round.rightIdx === null) {
        finishBlind(round);
        return;
      }
      el('blindRoundLabel').textContent = 'Round ' + round.round + ' · Order shuffled & provenance hidden';
      fillBlindCard(el('blindCardLeft'), round, round.leftIdx);
      fillBlindCard(el('blindCardRight'), round, round.rightIdx);
    }

    /** What blind A/B would compare for the open take, or null when there are not two. */
    function blindChoices(target) {
      if (target.mode !== 'inline') {
        var blk = paragraph(target);
        if (!blk || blk.variants.length < 2) return null;
        return { target: Object.assign({}, target), options: blk.variants.slice(), active: blk.activeVariant || 0, inlineContext: null };
      }
      var ctx = wordContext(target);
      if (!ctx || ctx.token.options.length < 2) return null;
      return {
        target: Object.assign({}, target, { domOrder: ctx.domOrder }),
        options: ctx.token.options.slice(),
        active: ctx.token.active || 0,
        inlineContext: { tokens: copyTokens(ctx.tokens), tokenIndex: ctx.tokenIndex, chordGroup: ctx.token.chordGroup || null }
      };
    }

    /** One index per distinct wording (the showing take's where it repeats): never two the same. */
    function distinctTakes(options, active) {
      var indices = [];
      var seen = new Map();
      options.forEach(function (option, idx) {
        var k = key(option);
        if (!k) return;
        if (!seen.has(k)) {
          seen.set(k, indices.length);
          indices.push(idx);
        } else if (idx === active) {
          indices[seen.get(k)] = idx;
        }
      });
      return indices;
    }

    function shuffle(list) {
      for (var s = list.length - 1; s > 0; s -= 1) {
        var r = Math.floor(Math.random() * (s + 1));
        var tmp = list[s];
        list[s] = list[r];
        list[r] = tmp;
      }
      return list;
    }

    function startBlindSettle() {
      var target = state.altTarget;
      var choices = target ? blindChoices(target) : null;
      if (!choices) return false;
      if (el('blindStashLosersCheck')) el('blindStashLosersCheck').checked = false;
      var queue = distinctTakes(choices.options, choices.active);
      if (queue.length < 2) {
        showToast('Add or edit a second distinct variation before running Blind A/B');
        if (el('altNewInput')) el('altNewInput').focus();
        return false;
      }
      state.blindState = {
        target: choices.target,
        options: choices.options,
        inlineContext: choices.inlineContext,
        queue: shuffle(queue),
        leftIdx: null,
        rightIdx: null,
        round: 1
      };
      renderBlindRound();
      if (el('blindSettleModal')) app.modal.open('blindSettleModal', document.activeElement);
      return true;
    }

    function chooseBlindCandidate(side) {
      var round = state.blindState;
      if (!round) return false;
      round.leftIdx = side === 'right' ? round.rightIdx : round.leftIdx;
      round.rightIdx = null;
      round.round += 1;
      renderBlindRound();
      return true;
    }

    /** Asked before a word's take is only `words`: what to call after, or null when it can't be (src/review-ui.js, ADR 0079). */
    function becoming(ctx, words) {
      return app.reviewUi.choosing(ctx.block.id, Core.serializeInlineTokens(ctx.tokens.map(function (tok) {
        return tok === ctx.token ? { kind: 'text', value: words } : tok;
      })));
    }

    /** A word's take given up for `words`, as one undo step; its list closes. Whether it was. */
    function giveUp(ctx, words) {
      var after = becoming(ctx, words);
      if (!after) return false;
      app.pushUndoSnapshot();
      app.commitWords(ctx, words);
      after();
      closeTakes();
      return true;
    }

    /** The take showing once the one at `idx` has gone: the same one, or, when it was that, the next or the last. */
    function showingWithout(idx, showing, left) {
      return Math.max(0, Math.min(idx < showing ? showing - 1 : showing, left - 1));
    }

    function removeFromWord(target, idx) {
      var ctx = wordContext(target);
      if (!ctx || ctx.token.options.length <= 1) return;
      var token = ctx.token;
      if (idx === 0 && !canStand(ctx, token.options.slice(1))) return;
      if (token.options.length === 2) return void giveUp(ctx, token.options[1 - idx]);
      app.pushUndoSnapshot();
      token.options.splice(idx, 1);
      token.active = showingWithout(idx, token.active, token.options.length);
      app.commitInlineTokens(target.blockId, ctx.tokens, ctx.domOrder);
      app.renderAltPopoverContent();
    }

    function removeFromParagraph(target, idx) {
      var blk = paragraph(target);
      if (!blk || blk.variants.length <= 1) return;
      app.pushUndoSnapshot();
      blk.variants.splice(idx, 1);
      blk.activeVariant = showingWithout(idx, blk.activeVariant, blk.variants.length);
      app.renderSingleBlock(target.blockId);
      app.scheduleSave();
      if (blk.variants.length === 1) closeTakes();
      else app.renderAltPopoverContent();
    }

    function removeAltOption(idx) {
      var target = state.altTarget;
      if (!target) return;
      if (target.mode === 'inline') removeFromWord(target, idx);
      else removeFromParagraph(target, idx);
    }

    /** What a wording's card holds, which tells one from another: its Markdown, formatting, links and all. */
    function cardText(wording) {
      return wording.trim();
    }

    /** Wordings go to Overflow as cards, each not in `seen` once. Whether any went. */
    function stash(wordings, seen) {
      var fresh = wordings.filter(function (wording) {
        var k = cardText(wording);
        var isNew = k && !seen.has(k);
        seen.add(k);
        return isNew;
      });
      fresh.forEach(function (wording) {
        app.activeDoc().overflow.unshift({ id: Core.nextId('ov'), text: cardText(wording), createdAt: Date.now() });
      });
      return fresh.length > 0;
    }

    /** The takes not kept go to Overflow as cards, each wording once. */
    function stashOthers(takes, chosen) {
      stash(takes, new Set([cardText(chosen)]));
    }

    function keepWordTake(target, stashUnused) {
      var ctx = wordContext(target);
      if (!ctx) return false;
      var chosen = ctx.token.options[ctx.token.active] || '';
      if (stashUnused) stashOthers(ctx.token.options, chosen);
      app.commitWords(ctx, chosen, ctx.domOrder);
      return true;
    }

    function keepParagraphTake(target, stashUnused) {
      var blk = paragraph(target);
      if (!blk) return false;
      var chosen = blk.variants[blk.activeVariant] || '';
      if (stashUnused) stashOthers(blk.variants, chosen);
      blk.variants = [chosen];
      blk.activeVariant = 0;
      app.renderSingleBlock(target.blockId);
      app.saveToStorage();
      return true;
    }

    function settleActiveAlt(stashUnused) {
      var target = state.altTarget;
      if (!target) return false;
      var ctx = target.mode === 'inline' ? wordContext(target) : null;
      var after = ctx ? becoming(ctx, ctx.token.options[ctx.token.active] || '') : function () {};
      if (!after) return false;
      app.pushUndoSnapshot();
      var kept = target.mode === 'inline' ? keepWordTake(target, stashUnused) : keepParagraphTake(target, stashUnused);
      if (!kept) return false;
      after();
      app.markSessionActivity(target.blockId, 'settled');
      app.recordHistorySnapshot('Kept a take');
      app.refreshStatsAndLabIndicators();
      if (Audio) Audio.playSettle();
      closeTakes();
      showToast(stashUnused ? 'Kept the take showing & stashed the others' : 'Kept the take showing');
      return true;
    }

    /**
     * Whether ?? has a take to offer for text (writing help item 6, the owner's decision of 13
     * December 2026: nothing is shown that isn't available): an AI provider is set up, or the
     * offline generator has a take not already among existing.
     */
    function suggestOffered(text, existing) {
      var clean = Core.stripMarkdownFormatting(String(text || '').trim());
      var offline = clean ? OfflineTakes.suggestOfflineAlternatives(clean, '', '', existing || [clean]).alternatives : [];
      return Alternatives.canSuggest(FeedbackOnly.wordingSettings(state.settings), offline);
    }

    /** What a word's take asks for: the word showing, its takes and the text around it. */
    function wordRequest(target) {
      var ctx = wordContext(target);
      if (!ctx) return null;
      var text = ctx.token.options[ctx.token.active] || ctx.token.options[0] || '';
      return {
        targetText: text,
        existingOptions: ctx.token.options.slice(),
        level: OfflineTakes.inferAlternativeLevel(text, 'inline'),
        blockType: ctx.block.type || 'p',
        surroundingText: OfflineTakes.buildAlternativeContext(app.activeDoc(), {
          blockId: target.blockId, mode: 'inline', targetText: text, tokens: ctx.tokens, tokenIndex: ctx.tokenIndex
        })
      };
    }

    function paragraphRequest(target) {
      var blk = paragraph(target);
      if (!blk) return null;
      var text = Core.resolveInlineClean(blk.variants[blk.activeVariant]);
      return {
        targetText: text,
        existingOptions: blk.variants.map(function (v) { return Core.resolveInlineClean(v); }),
        level: 'paragraph',
        blockType: blk.type || 'p',
        surroundingText: OfflineTakes.buildAlternativeContext(app.activeDoc(), {
          blockId: target.blockId, mode: 'block', targetText: text
        })
      };
    }

    function collapseWordPair(target) {
      var ctx = wordContext(target);
      if (!ctx || !Alternatives.isUntouched(ctx.token.options, ctx.token.chordGroup)) return;
      app.takeCopyAway(function () { app.commitWords(ctx, ctx.token.options[0], ctx.domOrder); });
      closeTakes();
    }

    function collapseParagraphPair(target) {
      var blk = paragraph(target);
      if (!blk || !Alternatives.isUntouched(blk.variants)) return;
      app.takeCopyAway(function () {
        blk.variants.pop();
        blk.activeVariant = 0;
      });
      app.renderSingleBlock(target.blockId);
      app.scheduleSave();
      closeTakes();
    }

    /** Nothing came: a take made only to hold suggestions is taken away again. */
    function collapseUntouched(target, opts) {
      if (!opts.collapsePlaceholderOnEmpty) return;
      if (target.mode === 'inline') collapseWordPair(target);
      else collapseParagraphPair(target);
    }

    async function askProvider(request, steer) {
      var wording = FeedbackOnly.wordingSettings(state.settings);
      app.desktopUi.askedAi(wording.provider);
      return FeedbackOnly.alternatives(await AiProviders.requestAiAlternatives({
        provider: wording.provider,
        apiKey: app.aiKeyParam(),
        model: state.settings.model,
        baseUrl: state.settings.baseUrl,
        azure: app.aiAzure(),
        targetText: request.targetText,
        surroundingText: request.surroundingText,
        existingOptions: request.existingOptions,
        level: request.level,
        blockType: request.blockType,
        steer: steer || ''
      }, app.aiTransport()), state.settings);
    }

    /** A word that is wholly bold or italic keeps that on each suggestion that has no mark of its own. */
    function keepEmphasis(takes, targetText) {
      var runs = Core.parseInlineRuns(targetText);
      if (runs.length !== 1) return takes;
      var mark = (runs[0].bold ? '**' : '') + (runs[0].italic ? '*' : '');
      if (!mark) return takes;
      return takes.map(function (take) {
        return take && take.indexOf('*') === -1 ? mark + take + mark : take;
      });
    }

    function suggestionsFrom(res, request, target) {
      var takes = OfflineTakes.filterDistinctAlternatives(
        res && Array.isArray(res.alternatives) ? res.alternatives : [],
        request.targetText,
        request.existingOptions,
        3
      );
      return target.mode === 'inline' && takes.length ? keepEmphasis(takes, request.targetText) : takes;
    }

    function sayNothingNew(res, targetText) {
      showToast(res && res.source === 'offline'
        ? 'No offline synonyms for "' + Core.stripMarkdownFormatting(targetText) + '" — connect AI in Settings or type your own'
        : 'No new distinct takes found');
    }

    async function suggestFor(target, request, steer, opts) {
      try {
        var res = await askProvider(request, steer);
        var added = appendAltOptions(suggestionsFrom(res, request, target), true, Alternatives.suggestionSource(res));
        if (added.length === 0) {
          collapseUntouched(target, opts);
          sayNothingNew(res, request.targetText);
          return [];
        }
        showToast('Added ' + added.length + ' ' + res.source + ' take' + (added.length === 1 ? '' : 's'));
        return added;
      } catch (err) {
        collapseUntouched(target, opts);
        showToast(err && err.message ? err.message : 'Suggestion failed');
        return [];
      }
    }

    async function triggerSuggestForCurrentAlt(steer, opts) {
      var target = state.altTarget;
      if (!target) return [];
      var request = target.mode === 'inline' ? wordRequest(target) : paragraphRequest(target);
      if (!request) return [];
      var button = el('altAiSuggestBtn');
      var label = button.textContent;
      button.disabled = true;
      button.textContent = 'Thinking…';
      try {
        return await suggestFor(target, request, steer, opts || {});
      } finally {
        button.disabled = false;
        button.textContent = label;
      }
    }

    return {
      appendAltOptions: appendAltOptions,
      chooseBlindCandidate: chooseBlindCandidate,
      clearBotAlternatives: clearBotAlternatives,
      linkInlineChords: linkInlineChords,
      makeSentenceTakes: makeSentenceTakes,
      removeAltOption: removeAltOption,
      runOnTakes: runOnTakes,
      settleActiveAlt: settleActiveAlt,
      shownSentence: shownSentence,
      startBlindSettle: startBlindSettle,
      suggestOffered: suggestOffered,
      switchAltGranularityTab: switchAltGranularityTab,
      triggerSuggestForCurrentAlt: triggerSuggestForCurrentAlt
    };
  }

  root.WriteOnTakesUi = { install: install };
})(globalThis);
