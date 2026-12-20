/*
 * Write_On prompt cards and idea tools
 * Clear writing and marketing (issue #42, slice CM9): for getting ideas moving. A deck of prompt
 * cards in three groups (Clarity, Marketing, Stuck), with cards after Ogilvy, Sutherland,
 * Bernbach, Hopkins, Sharp and Kahneman, each tagged as the margin notes tag the same ideas;
 * frameworks as scaffolds (Problem, Agitate, Solve; AIDA; Before, After, Bridge) to insert as
 * headed blocks; a headline workshop that rates the heading's takes; and a shrink ladder, the
 * piece again in 100, 50, 25 and 10 words. The cards and prompts are Write_On's own wording.
 * Thinking and strategy (issue #147, TS1) adds a fourth group, Plans (pre-mortem cards after Gary
 * Klein, a red team, and Rumelt's questions), and the strategy kernel as a scaffold. Marketing laws
 * (issue #166, ML1) adds a fifth, Laws: Ries & Trout's 22 laws, each card the law's title, the app's
 * one line and its questions (src/marketing-laws.js), and a card drawn at random when stuck.
 * Pure: src/app.js shows them, only when the author opens them, and does what the author asks.
 */
(function (root) {
  'use strict';

  var Words = root.WriteOnWords || (typeof require === 'function' ? require('./words.js') : null);
  var Laws = root.WriteOnMarketingLaws || (typeof require === 'function' ? require('./marketing-laws.js') : null);

  function card(text, source) {
    return source ? { text: text, source: source } : { text: text };
  }

  /** The groups, in the order offered. Sources use the margin notes' names (src/margin-notes.js). */
  var DECKS = [
    {
      id: 'clarity', label: 'Clarity', cards: [
        card('Say it in one sentence to a friend at the door. Now make that sentence the opening.', 'Minto, point first'),
        card('Which sentence would you underline? Move it up to the top.', 'Minto, point first'),
        card('Who is reading, and what do they already know? Write the first line for them.'),
        card('Cut the first paragraph. Does the piece start better without it?'),
        card('Swap one abstract word for something the reader could see or touch.', 'Orwell'),
        card('Which word would your reader have to look up? Say it the way they would.', 'Orwell'),
        card('Read the headings alone. Do they tell the story?'),
        card('What should the reader remember tomorrow? Make that the last line.', 'Kahneman, peak-end')
      ]
    },
    {
      id: 'marketing', label: 'Marketing', cards: [
        card('Write a fact list: everything true and specific about it. The best line is often on the list.', 'Ogilvy'),
        card('What does the headline promise the reader? If it promises nothing, start again.', 'Ogilvy'),
        card('Write the captions first: people read the words under a picture before the text.', 'Ogilvy'),
        card('Reframe it: is this really about comfort, health or peace of mind, more than kilowatt-hours?', 'Sutherland'),
        card('What is the reader afraid of? Name it, then answer it.', 'Sutherland'),
        card('What costly signal shows you mean it: a guarantee, a measured result, an open visit?', 'Sutherland'),
        card('Admit the downside. What is the honest catch, and why is it worth it?', 'Bernbach'),
        card('What do you do that others do too but nobody says? Make the claim nobody makes.', 'Hopkins'),
        card('When does the reader need this? Name the moment: the boiler fails, the planning letter arrives.', 'Sharp'),
        card('End strong: the last thing they read is what they remember. What is the next step?', 'Kahneman, peak-end'),
        card('Start with the complaint. What did your reader say the day it went wrong?'),
        card('Describe the day after it worked, from the reader’s side.')
      ]
    },
    {
      id: 'stuck', label: 'Stuck', cards: [
        card('Write the opposite of what you believe, then argue back.'),
        card('Write the worst possible opening, on purpose. Then the second worst.'),
        card('Write it as an email to one person you know.'),
        card('Write the part you know best first, wherever it goes.'),
        card('Explain it to a twelve-year-old.'),
        card('What would a sceptic say? Answer them.'),
        card('List three questions the reader would ask. Answer the first.'),
        card('Tell it as a story: who, where, what went wrong, what happened next.')
      ]
    },
    {
      id: 'plans', label: 'Plans', cards: [
        card('It’s a year from now and this plan has failed. Write three reasons why. Which could you see coming now?', 'Klein, pre-mortem'),
        card('It failed because of something outside your control. What was it, and what would you do today to soften it?', 'Klein, pre-mortem'),
        card('It failed quietly: nobody noticed for six months. What would have told you sooner?', 'Klein, pre-mortem'),
        card('Red team: argue the strongest case against this plan, as a rival or a doubtful client would. Then answer it.', 'Red team'),
        card('Which assumption, if it is wrong, sinks the whole plan? How could you find out cheaply, before you commit?', 'Red team'),
        card('What is the obstacle? Name the hardest part of the problem in one sentence.', 'Rumelt'),
        card('What are you choosing not to do? If nothing, it isn’t a strategy yet.', 'Rumelt'),
        card('Take one action away. Does the plan still hold? If so, does that action follow from the policy?', 'Rumelt')
      ]
    },
    {
      id: 'laws', label: 'Laws', cards: Laws.LAWS.map(function (l) {
        return { text: l.line, source: Laws.source(l), title: l.title, questions: l.questions };
      })
    }
  ];

  function deck(id) {
    for (var i = 0; i < DECKS.length; i += 1) {
      if (DECKS[i].id === id) return DECKS[i];
    }
    return DECKS[0];
  }

  /** The card at `index` in a group, wrapping both ways, with its place and its line ("Stuck · 1 of 8"). */
  function cardAt(deckId, index) {
    var d = deck(deckId);
    var total = d.cards.length;
    var i = ((Math.trunc(Number(index)) || 0) % total + total) % total;
    var c = d.cards[i];
    var line = d.label + ' · ' + (i + 1) + ' of ' + total + (c.source ? ' · after ' + c.source : '');
    return {
      text: c.text, source: c.source || '', title: c.title || '', questions: c.questions || [],
      position: i + 1, total: total, index: i, line: line
    };
  }

  /** What a card leaves in Overflow to answer: a law's questions under its title, else the card. */
  function answerText(c) {
    if (!c.questions.length) return c.text;
    return c.title + ' (after ' + Laws.CREDIT + '): ' + c.questions.join(' ');
  }

  /** A card's place in a group drawn at random, `random` returning [0, 1) as Math.random does. */
  function randomIndex(deckId, random) {
    return Math.floor(random() * deck(deckId).cards.length);
  }

  /** The frameworks, in the order offered: each part's heading and its prompt. */
  var FRAMEWORKS = [
    {
      id: 'pas', label: 'Problem · Agitate · Solve', parts: [
        { heading: 'Problem', prompt: 'what is going wrong, in the reader’s words?' },
        { heading: 'Agitate', prompt: 'what does it cost them? Make it felt, not stated.' },
        { heading: 'Solve', prompt: 'how does it go away? One concrete step.' }
      ]
    },
    {
      id: 'aida', label: 'AIDA', parts: [
        { heading: 'Attention', prompt: 'what would stop this reader scrolling?' },
        { heading: 'Interest', prompt: 'what is in it for them, and why now?' },
        { heading: 'Desire', prompt: 'what will it feel like once it is theirs? Show it.' },
        { heading: 'Action', prompt: 'the one next step, and how easy it is.' }
      ]
    },
    {
      id: 'bab', label: 'Before · After · Bridge', parts: [
        { heading: 'Before', prompt: 'the reader’s world today, as they would tell it.' },
        { heading: 'After', prompt: 'their world once it is solved.' },
        { heading: 'Bridge', prompt: 'how they get from one to the other.' }
      ]
    },
    {
      id: 'kernel', label: 'Diagnosis · Policy · Actions', parts: [
        { heading: 'Diagnosis', prompt: 'what is the challenge? Name the obstacle that matters most.' },
        { heading: 'Guiding policy', prompt: 'the approach that deals with it, and what it rules out.' },
        { heading: 'Coherent actions', prompt: 'the steps that carry out the policy and support each other.' }
      ]
    }
  ];

  function framework(id) {
    for (var i = 0; i < FRAMEWORKS.length; i += 1) {
      if (FRAMEWORKS[i].id === id) return FRAMEWORKS[i];
    }
    return FRAMEWORKS[0];
  }

  var HEADINGS = ['h1', 'h2', 'h3'];

  /** One level below the heading above, h2 when there is none, never deeper than h3. */
  function scaffoldLevel(above) {
    var at = HEADINGS.indexOf(above);
    return at === -1 ? 'h2' : HEADINGS[Math.min(at + 1, 2)];
  }

  /** A framework as blocks: each part a heading carrying its prompt, then an empty paragraph to write in. */
  function scaffold(id, above) {
    var level = scaffoldLevel(above);
    var out = [];
    framework(id).parts.forEach(function (p) {
      out.push({ type: level, text: p.heading + ': ' + p.prompt });
      out.push({ type: 'p', text: '' });
    });
    return out;
  }

  function isHeading(b) {
    return Boolean(b) && /^h[1-6]$/.test(b.type);
  }

  /** The type of the nearest heading at or above a block, '' when there is none. */
  function headingAbove(blocks, blockId) {
    var list = blocks || [];
    var found = '';
    for (var i = 0; i < list.length; i += 1) {
      if (isHeading(list[i])) found = list[i].type;
      if (list[i].id === blockId) return found;
    }
    return '';
  }

  /** The heading the workshop works on: the caret's, if it is one, else the draft's first; null when none. */
  function workshopTarget(blocks, activeId) {
    var list = blocks || [];
    var heads = list.filter(isHeading);
    var atCaret = heads.filter(function (b) { return b.id === activeId; })[0];
    var chosen = atCaret || heads[0];
    return chosen ? chosen.id : null;
  }

  /** Opening words that put the reader's gain first: "you", "your", or a verb of doing. */
  var BENEFIT_FIRST = /^(?:you|your|yours|you’re|you're|how|why|never|stop|keep|save|get|cut|find|make|try|live|sleep|breathe|lose|end|beat|start|pay|spend|enjoy|feel|turn|halve|win|warm)\b/i;
  var YOU = /\byou(?:r|rs|’re|'re)?\b/i;

  /** A name: a capitalised word after the first. */
  var NAME = /\s[A-Z][\w’'-]*/;

  var LONGEST = 60;

  function benefit(text) {
    if (BENEFIT_FIRST.test(text)) return 'yes';
    return YOU.test(text) ? 'partly' : 'no';
  }

  function specific(text, claims) {
    if (claims && claims(text)) return 'claim';
    if (/\d/.test(text)) return 'yes';
    return NAME.test(text) ? 'fairly' : 'no';
  }

  /**
   * A take rated: its characters, whether it puts the reader's gain first ('yes', 'partly', 'no'),
   * whether it is specific ('yes' with a number, 'fairly' with a name, 'no', or 'claim' when
   * `opts.claims(text)` finds one), and whether it is over 60 characters, where a search result cuts it.
   */
  function rateTake(take, opts) {
    var text = String(take == null ? '' : take).trim();
    return {
      text: text,
      chars: text.length,
      benefit: benefit(text),
      specific: specific(text, (opts || {}).claims),
      long: text.length > LONGEST
    };
  }

  /** A heading's takes, rated, the one showing marked. */
  function takes(variants, active, opts) {
    return (variants || []).map(function (v, i) {
      var r = rateTake(v, opts);
      r.showing = i === active;
      return r;
    });
  }

  var LABELS = { yes: 'Yes', partly: 'Partly', no: 'No', fairly: 'Fairly', claim: 'Claim' };

  function ratingLabel(rating) {
    return LABELS[rating] || '';
  }

  function workshopNote(count) {
    if (count === 0) return 'Write 10 to 25 takes on the heading, then compare.';
    if (count < 10) return count + (count === 1 ? ' take' : ' takes') + '. Write 10 to 25, then compare.';
    if (count <= 25) return count + ' takes. Pick the one that does the most for the reader.';
    return count + ' takes. Plenty: pick one and move on.';
  }

  /** The shrink ladder's rungs, in words. */
  var RUNGS = [100, 50, 25, 10];

  function countWords(text) {
    return Words.countWords(Words.plainText(text == null ? '' : text));
  }

  /** A rung: its words against its limit, and a line to say so. */
  function rung(limit, text) {
    var words = countWords(text);
    var over = words > limit;
    var note = 'The piece in ' + limit + ' words';
    if (over) note = words + ' words: ' + (words - limit) + ' over ' + limit;
    else if (words) note = words + ' of ' + limit + ' words';
    return { limit: limit, words: words, over: over, note: note };
  }

  function ladderNote(pieceWords) {
    return 'Your piece is ' + pieceWords + (pieceWords === 1 ? ' word' : ' words') +
      '. Say it again in 100, then 50, 25 and 10: what survives is your message.';
  }

  var WriteOnPromptCards = {
    DECKS: DECKS,
    FRAMEWORKS: FRAMEWORKS,
    RUNGS: RUNGS,
    deck: deck,
    card: cardAt,
    answerText: answerText,
    randomIndex: randomIndex,
    framework: framework,
    scaffoldLevel: scaffoldLevel,
    scaffold: scaffold,
    headingAbove: headingAbove,
    workshopTarget: workshopTarget,
    rateTake: rateTake,
    takes: takes,
    ratingLabel: ratingLabel,
    workshopNote: workshopNote,
    countWords: countWords,
    rung: rung,
    ladderNote: ladderNote
  };

  root.WriteOnPromptCards = WriteOnPromptCards;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnPromptCards;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
