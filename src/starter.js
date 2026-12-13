/*
 * Write_On Starter
 * Something to write, only when the author asks (slice K6 of the Keep writing stream, issue #26).
 * A deal is three cards that mix sources: the built-in list, the author's own unfinished drafts,
 * passages they set aside in Overflow (K6b), the time of year, and usually one question for the
 * author. Since K6c, the reader's own words the author keeps in Clear writing (customer words,
 * CM10) come back as cards too, never sent to AI. With a key set, and only when asked, AI deals three more in the same shape (K6b): the
 * prompt and the reading of the reply are here; the network is at the edge, in WriteOnCore. Rules, not AI, turn an answer into a
 * starter of a fitting kind: a question into a post, a disagreement into a thinking piece, a lesson
 * into a checklist or case study. Kinds: work and marketing, thinking pieces, personal writing and
 * playful warm-ups; never fiction. Starters the author keeps are a short book on the device,
 * { kept: [starter] }, with the answer only when the starter came from one. Pure: `today` and
 * `random` are passed in.
 */
(function (root) {
  'use strict';

  var KINDS = ['work', 'thinking', 'personal', 'warm-up'];
  var KIND_LABEL = { work: 'work', thinking: 'thinking piece', personal: 'personal', 'warm-up': 'warm-up' };
  var LIMIT = 30;
  var TITLE_ANSWER_LIMIT = 80;
  var QUESTION_SHARE = 0.85;
  var YOURS_SHARE = 0.5;
  var SEASON_SHARE = 0.4;
  var SET_ASIDE_SHARE = 0.35;
  var SET_ASIDE_MIN_WORDS = 5;
  var CUSTOMER_SHARE = 0.35;
  var ASKING = /^(can|could|will|would|is|are|am|do|does|did|how|what|why|when|where|who|which|should|shall|may|might|have|has)\b/i;
  var AI_FIELD_LIMIT = 240;
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var FIELDS = ['title', 'topic', 'why', 'angle', 'first', 'shape', 'tag', 'becomes', 'keptOn', 'answer', 'question', 'draftId'];

  function card(source, tagLabel, id, kind, body) {
    var c = { id: id, source: source, kind: kind, tag: tagLabel + ' · ' + KIND_LABEL[kind] };
    Object.keys(body).forEach(function (k) { c[k] = body[k]; });
    return c;
  }

  function builtIn(id, kind, title, topic, why, angle, first, shape) {
    return card('built-in', 'Built-in', 'b-' + id, kind, { title: title, topic: topic, why: why, angle: angle, first: first, shape: shape });
  }

  var BUILT_IN = [
    builtIn('asked-most', 'work', 'The question I answer every week', 'The question clients ask you most, answered once, properly.', 'Answer it once and you can send the link for years.', 'Answer it as you would across the table.', 'I get asked this every week, so here is the whole answer.', 'Their question → why they ask → the plain answer → what to do next'),
    builtIn('mistake', 'work', 'The mistake I see most', 'The mistake you see people make most in your line of work.', 'Readers come for the warning and stay for the fix.', 'Name it, then show the cheaper way.', 'Nearly every project I see makes the same mistake.', 'The mistake → why it happens → what it costs → the fix'),
    builtIn('before-after', 'work', 'Before and after', 'One piece of work, before and after: what changed and why it mattered.', 'A single case says more than a list of services.', 'Tell it from the client’s side.', 'When we started, the client had one worry.', 'Before → the decision → after → what it meant for them'),
    builtIn('jargon', 'work', 'What we mean when we say it', 'A term from your field that clients nod at but don’t follow.', 'Plain words win trust.', 'Explain it with one everyday comparison.', 'Clients hear this word from us all the time. Here is what it means.', 'The word → what it means → why it matters → one example'),
    builtIn('checklist', 'work', 'Five things to ask first', 'Five questions someone should ask before they hire anyone like you.', 'A checklist gets saved and shared.', 'Write it for the client, not for your peers.', 'Before you hire anyone, ask these five things.', 'Why ask → five questions, one line each → what good answers sound like'),
    builtIn('stopped-believing', 'thinking', 'What I stopped believing', 'Something everyone in your field says that you’ve stopped believing.', 'Opinion pieces get read and argued with.', 'Say what changed your mind.', 'For years I said the same thing as everyone else. I was wrong.', 'What we say → why → what changed → what I think now'),
    builtIn('overrated', 'thinking', 'Overrated, underrated', 'One thing in your field that’s overrated, and one that’s underrated.', 'A pair makes a clear argument in little space.', 'Be fair to the overrated one.', 'Everyone talks about one of these. Nobody talks about the other.', 'Overrated: why → underrated: why → what I’d do instead'),
    builtIn('ten-years', 'thinking', 'Ten years from now', 'What will people in your field find odd about how we work today, ten years from now?', 'Looking ahead shows how you think.', 'Pick one habit, not the whole future.', 'In ten years someone will laugh at how we do this.', 'Today’s habit → why it lasts → what replaces it → what to start now'),
    builtIn('trade-off', 'thinking', 'The trade-off nobody mentions', 'A trade-off in your work that people pretend isn’t there.', 'Honesty about costs builds trust.', 'Admit the downside first.', 'There is a cost to this, and we should say so.', 'The promise → the hidden cost → when it’s worth it → when it isn’t'),
    builtIn('rule', 'thinking', 'A rule I break', 'A rule of thumb in your field that you break, on purpose.', 'Exceptions show judgement.', 'Give the rule its due before you break it.', 'The rule is sound. Here is when I ignore it.', 'The rule → why it exists → when I break it → what happens'),
    builtIn('first-job', 'personal', 'My first job', 'What your first job taught you that you still use.', 'For you first; publish only if you want to.', 'One lesson, one scene.', 'On my first day, someone told me one thing.', 'The scene → the lesson → where it shows up now'),
    builtIn('a-place', 'personal', 'A place I keep going back to', 'A place you keep going back to, and why.', 'Writing about a place slows you down.', 'Describe it first; explain it last.', 'I have been going back there for years.', 'The place → a moment there → why I return'),
    builtIn('changed-week', 'personal', 'This week', 'One small thing that changed this week.', 'Small things are easy to start.', 'Stay with the detail.', 'Nothing much happened this week, except one thing.', 'What happened → what I noticed → what it means to me'),
    builtIn('thanks', 'personal', 'A thank-you I never sent', 'A thank-you you never sent.', 'For you; nobody needs to read it.', 'Write it to them, then decide.', 'I never thanked you properly.', 'What you did → what it meant → where it led'),
    builtIn('ten-year-old', 'warm-up', 'Explained to a ten-year-old', 'Explain what you do to a ten-year-old in five sentences.', 'Five minutes. Gets the pen moving.', 'No numbers, no terms.', 'Every day I help people with one thing.', 'Five sentences. Stop at five.'),
    builtIn('six-words', 'warm-up', 'Six words', 'Your week in six words. Then six more.', 'Two minutes. Short is hard, and fun.', 'Write ten versions; keep one.', 'Six words, no more:', 'Ten lines of six words; star the best'),
    builtIn('list-ten', 'warm-up', 'Ten things', 'Ten things on your desk, and the story of one.', 'A list warms you up without trying.', 'Be specific: brand, colour, age.', 'On my desk right now:', 'A list of ten → one of them, in a paragraph'),
    builtIn('letter-client', 'warm-up', 'The honest email', 'The email you’d send a client if you could say exactly what you think. (Don’t send it.)', 'Five minutes of honesty clears the head.', 'Then write the polite one.', 'Dear client, here is what I really think.', 'The honest one → the one you’d send')
  ];

  function question(id, kind, rule, topic, why, example) {
    return card('question', 'A question for you', 'q-' + id, kind, { rule: rule, topic: topic, why: why, example: example, asks: true });
  }

  var QUESTIONS = [
    question('asked', 'work', 'asked', 'What did someone ask you this week?', 'Answer it once, properly, and you have a post.', '“Will we need radiators upstairs?”'),
    question('disagreed', 'thinking', 'disagreed', 'What did you disagree with recently?', 'A disagreement is an argument waiting to be written.', 'That Passivhaus is only for new builds'),
    question('learnt', 'work', 'learnt', 'What do you know now that you wish a client had known a year ago?', 'Your hard-won lessons are someone else’s shortcut.', 'Decide the ventilation route before the stairs'),
    question('changed', 'thinking', 'changed', 'What have you changed your mind about?', 'A change of mind is a story with a point.', 'Open-plan kitchens'),
    question('bet', 'thinking', 'bet', 'What would you bet on in your field, five years out?', 'A clear prediction is easy to argue with, and to read.', 'Heat pumps in every new house'),
    question('ban', 'thinking', 'ban', 'What would you ban from your field tomorrow?', 'Strong views, kindly put, get read.', 'Value engineering at tender stage'),
    question('noticed', 'personal', 'noticed', 'What did you notice this week that nobody else seemed to?', 'Noticing is where writing starts.', 'The light in the stairwell at four'),
    question('missed', 'personal', 'missed', 'What do you miss?', 'For you; publish only if you want to.', 'The drawing board'),
    question('proud', 'personal', 'proud', 'What are you quietly proud of this year?', 'Nobody else will write it down.', 'Saying no to the wrong client'),
    question('warm', 'warm-up', 'warm', 'What’s the best thing you ate this week? Five minutes, then stop.', 'A warm-up, nothing more.', 'Toast, standing up, in the sun')
  ];

  /** The answer as it was given, trimmed, without a trailing full stop. */
  function plain(answer) {
    return String(answer).trim().replace(/\.+$/, '');
  }

  function capitalise(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function clip(text) {
    if (text.length <= TITLE_ANSWER_LIMIT) return text;
    var cut = text.slice(0, TITLE_ANSWER_LIMIT);
    var space = cut.lastIndexOf(' ');
    return (space > 0 ? cut.slice(0, space) : cut) + '…';
  }

  /** A question, in quotes, capitalised and asked. */
  function asQuestion(answer) {
    var q = capitalise(clip(plain(answer).replace(/^["“”'‘’]+|["“”'‘’]+$/g, '').trim()));
    return '“' + (/[?？]$/.test(q) ? q : q + '?') + '”';
  }

  /** A claim, without the "that" it was given with. */
  function asClaim(answer) {
    return clip(plain(answer).replace(/^that\s+/i, ''));
  }

  function asPhrase(answer) {
    return capitalise(clip(plain(answer)));
  }

  function rule(kind, becomes, shapeAnswer, title, angle, first, shape) {
    return { kind: kind, becomes: becomes, shapeAnswer: shapeAnswer, title: title, angle: angle, first: first, shape: shape };
  }

  var RULES = {
    asked: rule('work', 'a post', asQuestion, '%s The short answer, and why', 'Answer it as you would across the table.', 'I get asked this on every project, so here’s the answer once.', 'Their question → why they worry → the plain answer → next step'),
    disagreed: rule('thinking', 'a thinking piece', asClaim, 'Why I don’t agree that %s', 'Be fair to the other side first.', 'I heard it again last week, and I still don’t agree.', 'What they said → why it’s believed → what’s true → an example'),
    learnt: rule('work', 'a checklist or case study', asPhrase, '%s: the lesson, and the story behind it', 'The lesson first, then the job that taught it.', 'If I could go back to the first meeting, I’d say one thing.', 'The lesson → the story behind it → what to do instead'),
    changed: rule('thinking', 'a thinking piece', asClaim, 'Why I changed my mind about %s', 'Say what you believed, and what moved you.', 'I used to be sure about this.', 'What I thought → what happened → what I think now'),
    bet: rule('thinking', 'a thinking piece', asPhrase, '%s: why I’d bet on it', 'Make the prediction plain, then the reasons.', 'Here is a prediction I’m willing to be held to.', 'The bet → three reasons → what would prove me wrong'),
    ban: rule('thinking', 'a thinking piece', asClaim, 'If I could ban one thing: %s', 'Keep it kind and specific.', 'If I could change one habit in our field tomorrow, it would be this.', 'The habit → what it costs → what to do instead'),
    noticed: rule('personal', 'a personal piece', asPhrase, 'Something I noticed: %s', 'Describe it before you explain it.', 'Nobody else seemed to see it.', 'What I saw → where I was → why it stayed with me'),
    missed: rule('personal', 'a personal piece', asPhrase, 'What I miss: %s', 'One memory, told closely.', 'I didn’t know I’d miss it.', 'Then → now → what I’d keep'),
    proud: rule('personal', 'a personal piece', asPhrase, 'Quietly proud: %s', 'Say why it was hard.', 'Nobody saw this, but I’m proud of it.', 'What I did → why it was hard → what it changed'),
    warm: rule('warm-up', 'a warm-up', asPhrase, '%s', 'Five minutes, every sense you can.', 'It was nothing special, and it was the best thing all week.', 'Five minutes. Then stop.')
  };

  function slug(text) {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  }

  /** The starter an answer to question card `q` becomes, by its rule; null for a blank answer. */
  function fromAnswer(q, answer) {
    var r = RULES[q.rule];
    var given = typeof answer === 'string' ? answer.trim() : '';
    if (!r || !given) return null;
    var title = r.title.replace('%s', r.shapeAnswer(given));
    return {
      id: 'a-' + q.rule + '-' + slug(given),
      source: 'answer',
      kind: r.kind,
      tag: 'Your answer · ' + r.becomes,
      becomes: r.becomes,
      title: title,
      topic: title,
      angle: r.angle,
      first: r.first,
      shape: r.shape,
      answer: given,
      question: q.topic
    };
  }

  function season(id, kind, title, topic, angle, first, shape) {
    return card('season', 'Time of year', 's-' + id, kind, { title: title, topic: topic, why: 'Seasonal: it’s on people’s minds now.', angle: angle, first: first, shape: shape });
  }

  var SEASONS = [
    season('jan', 'thinking', 'One thing to stop this year', 'One thing your field should stop doing this year.', 'Pick one; make the case.', 'Most new-year lists add things. This one takes one away.', 'The habit → what it costs → what to do instead'),
    season('feb', 'work', 'The coldest week', 'What the coldest week of the year shows about a building, or a plan.', 'One cold morning, from the client’s side.', 'The coldest week tells you the truth.', 'The cold → what it showed → what to check'),
    season('mar', 'work', 'Before the busy season', 'What clients should sort out before the busy season starts.', 'A short list, in order.', 'Spring is when everyone calls at once.', 'Why now → three things → who to call'),
    season('apr', 'personal', 'Spring', 'Something that’s come back this spring.', 'One detail, closely seen.', 'It came back this week, as it does every year.', 'What came back → what it reminded me of'),
    season('may', 'thinking', 'Halfway', 'Halfway to the summer: what’s working, what isn’t?', 'Be honest about one plan.', 'In January I said I would do this.', 'The plan → what happened → what changes now'),
    season('jun', 'warm-up', 'The longest day', 'Everything you did on the longest day, in ten lines.', 'Ten lines, no more.', 'It started early.', 'Ten lines, one each'),
    season('jul', 'work', 'Overheating', 'What a hot week teaches about the places we live and work.', 'Start with one hot room.', 'By three in the afternoon, the room was unbearable.', 'The room → why it overheats → what fixes it'),
    season('aug', 'personal', 'Away', 'What being away showed you about your work.', 'Distance first, then the lesson.', 'It took a week away to see it.', 'Away → what I saw → what I’ll change'),
    season('sep', 'work', 'Back to work', 'The one thing to get right this autumn, for your clients.', 'One priority, plainly.', 'September is the real new year.', 'The priority → why now → the first step'),
    season('oct', 'thinking', 'The clocks go back', 'What changes when the evenings get dark: in homes, at work, in you?', 'Pick one change and follow it.', 'The clocks went back and everything changed.', 'The change → what it shows → what to do'),
    season('nov', 'work', 'Before winter', 'Questions clients ask once the heating goes on.', 'Answer the commonest one well.', 'The heating went on this week, and the questions started.', 'The question → the answer → what to check'),
    season('dec', 'work', 'First frost', 'What does a client notice first in their home in December?', 'One small moment, from their side.', 'The first frost came, and nothing happened.', 'The moment → why → what it means for you'),
    season('year-end', 'personal', 'A letter to last December', 'A letter to last December’s you.', 'What you know now that you didn’t.', 'A year ago I thought…', 'Then → now → what I’d say')
  ];

  /** The time of year's cards for `today`: the month's, and from mid-December the year end's. */
  function seasonal(today) {
    var month = today.getMonth();
    return SEASONS.filter(function (c, i) {
      return i === month || (c.id === 's-year-end' && month === 11 && today.getDate() >= 15);
    });
  }

  function dayAndMonth(ms) {
    var d = new Date(ms);
    return d.getDate() + ' ' + MONTHS[d.getMonth()];
  }

  function yours(draft) {
    var name = String(draft.title || '').trim() || 'Untitled';
    var when = typeof draft.updatedAt === 'number' ? ', last written ' + dayAndMonth(draft.updatedAt) : '';
    return card('yours', 'Your writing', 'y-' + draft.id, 'work', {
      tag: 'Your writing · unfinished',
      draftId: draft.id,
      title: name,
      topic: 'Finish “' + name + '”: ' + draft.words + (draft.words === 1 ? ' word' : ' words') + when + '.',
      why: 'Half-written already. The easiest start there is.',
      angle: 'Write the short version first: 150 words.',
      first: 'Here’s what I’ve been trying to say.',
      shape: 'The point → one example → what to do next'
    });
  }

  /** The author's other drafts with words in them, latest first, at most three, as cards. */
  function unfinished(drafts, activeId) {
    return (drafts || []).filter(function (d) {
      return d.id !== activeId && d.words > 0;
    }).sort(function (a, b) {
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    }).slice(0, 3).map(yours);
  }

  /** The first sentence of `text`, or all of it when it has no full stop. */
  function firstSentence(text) {
    var m = /^[\s\S]*?[.!?](?=\s|$)/.exec(text);
    return (m ? m[0] : text).trim();
  }

  function cut(text, limit) {
    if (text.length <= limit) return text;
    var part = text.slice(0, limit);
    var space = part.lastIndexOf(' ');
    return (space > 0 ? part.slice(0, space) : part) + '…';
  }

  function passageCard(draft, passage) {
    var text = String(passage.text).trim();
    var name = String(draft.title || '').trim() || 'Untitled';
    var opening = firstSentence(text);
    return card('set-aside', 'Your writing', 'n-' + draft.id + '-' + passage.id, 'personal', {
      tag: 'Your writing · set aside',
      title: clip(plain(opening)),
      topic: 'You set this aside in “' + name + '”: “' + cut(text, 120) + '”',
      why: 'You kept it for a reason. It may be the start of a piece of its own.',
      angle: 'Follow the passage on its own, without the draft around it.',
      first: cut(opening, AI_FIELD_LIMIT),
      shape: 'The passage → what it was reaching for → where it goes now'
    });
  }

  function wordsIn(text) {
    return String(text || '').split(/\s+/).filter(Boolean).length;
  }

  /**
   * Passages the author set aside in Overflow, from `drafts` ([{ id, title, updatedAt, overflow:
   * [{ id, text }] }], the text plain), latest draft first, at most three, as cards. Passages of a
   * few words are left out.
   */
  function setAside(drafts) {
    var out = [];
    (drafts || []).slice().sort(function (a, b) {
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    }).forEach(function (d) {
      (d.overflow || []).forEach(function (passage) {
        if (wordsIn(passage.text) >= SET_ASIDE_MIN_WORDS) out.push(passageCard(d, passage));
      });
    });
    return out.slice(0, 3);
  }

  /** Whether the reader's phrase is a question: it ends with a question mark or opens as one. */
  function isAsked(phrase) {
    return /[?？]$/.test(phrase) || ASKING.test(phrase);
  }

  function customerCard(phrase, index) {
    var id = 'c-' + (slug(phrase) || index);
    if (isAsked(phrase)) {
      var asked = RULES.asked;
      var q = asQuestion(phrase);
      return card('customer', 'Your writing', id, asked.kind, {
        tag: 'Your writing · a customer’s question', becomes: asked.becomes,
        title: asked.title.replace('%s', q),
        topic: 'A customer asked: ' + q + ' Answer it once, properly.',
        why: 'If one customer asked it, others are wondering.',
        angle: asked.angle, first: asked.first, shape: asked.shape
      });
    }
    var said = asPhrase(phrase);
    return card('customer', 'Your writing', id, 'work', {
      tag: 'Your writing · a customer’s words', becomes: 'a post',
      title: '“' + said + '”: what they mean, and what to do',
      topic: 'A customer said: “' + said + '”. Start the piece from their words.',
      why: 'Their words, not yours, are the ones your readers search for.',
      angle: 'Open with their words; answer in yours.',
      first: '“' + said + ',” a client told me. They’re not the only one.',
      shape: 'Their words → what they mean → what to do about it'
    });
  }

  /**
   * The reader's own words the author keeps (customer words, newest first, as strings), at most
   * three, as cards: a question becomes a post that answers it, other words a post that starts
   * from them. Blanks and repeats are left out.
   */
  function customerWords(words) {
    var seen = [];
    return (Array.isArray(words) ? words : []).filter(function (w) {
      return typeof w === 'string' && w.trim();
    }).map(function (w, i) {
      return customerCard(w.trim(), i);
    }).filter(function (c) {
      if (seen.indexOf(c.id) !== -1) return false;
      seen.push(c.id);
      return true;
    }).slice(0, 3);
  }

  /*
   * Asked of AI (K6b): only with a key set and only when the author asks. The prompt names the
   * cards on the table from the built-in list, the time of year and the questions, so that AI
   * suggests something else; nothing of the author's own writing is sent.
   */
  var AI_SYSTEM =
    'You suggest things to write for the author using Write_On, a writing app. ' +
    'Suggest three starters: pieces the author could write next about their own work, thinking or life. ' +
    'Never fiction: no stories, characters or invented events. ' +
    'Kinds: work (work and marketing), thinking (a thinking piece), personal (personal writing), ' +
    'warm-up (a playful five-minute warm-up). Use three different kinds. Plain British English, no hype. ' +
    'Return ONLY a JSON array of 3 objects with string fields: title (at most eight words), topic (one line), ' +
    'why (why it is worth writing, one short line), angle (one line), first (a first line the author will rewrite), ' +
    'shape (the parts in order, joined with →) and kind (one of work, thinking, personal, warm-up).';

  var SHAREABLE = ['built-in', 'season', 'question', 'ai'];

  /** The system and user prompts that ask AI for three more starters, given the cards on the table. */
  function aiPrompt(hand, today) {
    var onTable = (hand || []).filter(function (c) {
      return SHAREABLE.indexOf(c.source) !== -1;
    }).map(function (c) {
      return '- ' + (c.asks ? c.topic : c.title);
    });
    var user = 'It is ' + MONTHS[today.getMonth()] + '.' +
      (onTable.length ? '\nAlready on the table, so suggest something different:\n' + onTable.join('\n') : '') +
      '\nReturn ONLY the JSON array.';
    return { system: AI_SYSTEM, user: user };
  }

  function text(value, limit) {
    return typeof value === 'string' ? cut(value.trim(), limit) : '';
  }

  function aiCard(item) {
    var kind = KINDS.indexOf(item.kind) === -1 ? 'work' : item.kind;
    var title = text(item.title, TITLE_ANSWER_LIMIT);
    return card('ai', 'Asked of AI', 'ai-' + slug(title), kind, {
      title: title,
      topic: text(item.topic, AI_FIELD_LIMIT),
      why: text(item.why, AI_FIELD_LIMIT) || 'Asked of AI, at your request.',
      angle: text(item.angle, AI_FIELD_LIMIT),
      first: text(item.first, AI_FIELD_LIMIT),
      shape: text(item.shape, AI_FIELD_LIMIT)
    });
  }

  function aiItems(reply) {
    var s = String(reply || '');
    var parsed = readJson(s.slice(s.indexOf('['), s.lastIndexOf(']') + 1));
    return Array.isArray(parsed) ? parsed : [];
  }

  function wholeItem(item) {
    return Boolean(item) && typeof item === 'object' &&
      typeof item.title === 'string' && item.title.trim() !== '' &&
      typeof item.topic === 'string' && item.topic.trim() !== '' &&
      !/fiction|story/i.test(String(item.kind));
  }

  /** AI's reply read as up to three cards in the deal's shape; anything not a whole, non-fiction card is left out. */
  function fromAi(reply) {
    var seen = [];
    return aiItems(reply).filter(wholeItem).map(aiCard).filter(function (c) {
      if (seen.indexOf(c.id) !== -1) return false;
      seen.push(c.id);
      return true;
    }).slice(0, 3);
  }

  function kindsOf(hand) {
    return hand.map(function (c) { return c.kind; });
  }

  /** One card from `pool` by `random`: a fresh one of a new kind if there is one, else fresh, else any. */
  function pickFrom(pool, hand, previous, random) {
    var held = ids(hand);
    var kinds = kindsOf(hand);
    var unseen = pool.filter(function (c) { return held.indexOf(c.id) === -1 && previous.indexOf(c.id) === -1; });
    var fresh = unseen.filter(function (c) { return kinds.indexOf(c.kind) === -1; });
    var from = [fresh, unseen, pool].filter(function (list) { return list.length; })[0];
    return from[Math.floor(random() * from.length)];
  }

  function ids(cards) {
    return cards.map(function (c) { return c.id; });
  }

  /** A card from `pool` into the hand, on a draw under `share`, when the pool has one not just shown. */
  function maybe(pool, share, hand, previous, random) {
    var fresh = pool.filter(function (c) { return previous.indexOf(c.id) === -1; });
    if (fresh.length && hand.length < 3 && random() < share) hand.push(pickFrom(fresh, hand, previous, random));
  }

  /**
   * At most one card from the author's own writing, put into `held`: an unfinished draft on a draw
   * under its share, else a passage set aside, else the reader's own words, each on a draw under
   * its own. The card, in a list.
   */
  function yourWriting(opts, held, previous, random) {
    var before = held.length;
    maybe(unfinished(opts.drafts, opts.activeId), YOURS_SHARE, held, previous, random);
    if (held.length === before) maybe(setAside(opts.drafts), SET_ASIDE_SHARE, held, previous, random);
    if (held.length === before) maybe(customerWords(opts.customerWords), CUSTOMER_SHARE, held, previous, random);
    return held.slice(before);
  }

  /**
   * Three cards for `opts`: { today, drafts: [{ id, title, words, updatedAt, overflow }], activeId,
   * customerWords: [string], random, previous: the ids just shown }. Usually one is a question, dealt last; the others come
   * from the author's writing (at most one), the time of year and the built-in list, of different
   * kinds where they can be.
   */
  function deal(opts) {
    var random = opts.random;
    var previous = opts.previous || [];
    var asked = random() < QUESTION_SHARE ? [pickFrom(QUESTIONS, [], previous, random)] : [];
    var held = asked.slice();
    var others = yourWriting(opts, held, previous, random);
    var before = held.length;
    maybe(seasonal(opts.today), SEASON_SHARE, held, previous, random);
    others = others.concat(held.slice(before));
    while (held.length < 3) {
      var next = pickFrom(BUILT_IN, held, previous, random);
      held.push(next);
      others.push(next);
    }
    return others.concat(asked);
  }

  /** Whether a draft's blocks ([{ type, text }]) hold nothing but a first heading. */
  function isBlank(blocks) {
    return blocks.every(function (b, i) {
      return (i === 0 && b.type === 'h1') || !String(b.text || '').trim();
    });
  }

  function emptyBook() {
    return { kept: [] };
  }

  function readJson(raw) {
    try {
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  /** A starter as the book keeps it: its text fields, its kind and id; null if it has no id or title. */
  function cleanKept(k) {
    if (!k || typeof k.id !== 'string' || !k.id || typeof k.title !== 'string' || !k.title) return null;
    var out = { id: k.id, kind: KINDS.indexOf(k.kind) === -1 ? 'work' : k.kind };
    FIELDS.forEach(function (f) {
      if (typeof k[f] === 'string' && k[f]) out[f] = k[f];
    });
    ['angle', 'first', 'shape', 'topic'].forEach(function (f) { out[f] = out[f] || ''; });
    return out;
  }

  /** The stored book, keeping only well-formed starters; anything unreadable is an empty book. */
  function parse(raw) {
    var parsed = typeof raw === 'string' && raw ? readJson(raw) : null;
    var kept = parsed && !Array.isArray(parsed) && parsed.kept;
    if (!Array.isArray(kept)) return emptyBook();
    return { kept: kept.map(cleanKept).filter(Boolean).slice(0, LIMIT) };
  }

  function serialize(book) {
    return JSON.stringify(book);
  }

  function isoDate(d) {
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function find(book, id) {
    return book.kept.filter(function (k) { return k.id === id; })[0] || null;
  }

  /** A new book with `starter` first, kept on `today`; the same book if it is kept already. */
  function keep(book, starter, today) {
    if (find(book, starter.id)) return book;
    var entry = cleanKept(Object.assign({}, starter, { keptOn: isoDate(today) }));
    return { kept: [entry].concat(book.kept).slice(0, LIMIT) };
  }

  /** A new book without starter `id`; the same book if it isn't there. */
  function remove(book, id) {
    if (!find(book, id)) return book;
    return { kept: book.kept.filter(function (k) { return k.id !== id; }) };
  }

  var WriteOnStarter = {
    KINDS: KINDS,
    LIMIT: LIMIT,
    BUILT_IN: BUILT_IN,
    QUESTIONS: QUESTIONS,
    SEASONS: SEASONS,
    RULES: RULES,
    fromAnswer: fromAnswer,
    seasonal: seasonal,
    unfinished: unfinished,
    setAside: setAside,
    customerWords: customerWords,
    aiPrompt: aiPrompt,
    fromAi: fromAi,
    deal: deal,
    isBlank: isBlank,
    parse: parse,
    serialize: serialize,
    keep: keep,
    remove: remove,
    find: find
  };

  root.WriteOnStarter = WriteOnStarter;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnStarter;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
