/*
 * Write_On Tutorial
 * The tutorial draft (issue #21, "Tutorial", slice T2): "Learn Write_On by doing", five short
 * lessons (takes, ghosting, Overflow, the Lab, publishing), each saying what a feature is for,
 * giving practice text built to set it off, what to do on this device and how to tell it worked.
 * Its text is made from the context ({ touch, mac, file, canShare }) in the working .md format, so
 * it is a real draft with real takes, ghosts and an Overflow card. Also finding one to open again:
 * by its exact title, on the Drafts list only. src/app.js makes, stores and opens it.
 */
(function (root) {
  'use strict';

  var Commands = root.WriteOnCommands || require('./commands.js');
  var DraftLists = root.WriteOnDraftLists || require('./draft-lists.js');

  var TITLE = 'Learn Write_On by doing';

  /** A step's words: by touch, or with the keys as this keyboard shows them. */
  function words(ctx) {
    return {
      key: function (keys) { return Commands.keyLabel(keys, ctx.mac); },
      pick: function (byKeys, byTouch) { return ctx.touch ? byTouch : byKeys; }
    };
  }

  function takes(ctx, w) {
    return {
      heading: '1. Takes',
      why: 'A take is another way to say something, kept beside the words until you keep one.',
      practice: ['The fox made a {quick || >brisk || hasty} exit through the hedge, and the evening was *gentle* after that.'],
      steps: [
        w.pick('Flip *brisk*: with the caret in that sentence, press ' + w.key('Alt+]') + ' or ' + w.key('Alt+[') + '.',
          'Flip *brisk*: tap the dotted word and pick another.'),
        w.pick('Add your own: select *gentle* and press ' + w.key('Mod+/') + ', then type a word.',
          'Add your own: select *gentle*, tap + Take, then type a word.'),
        '?? on the new take line asks for ideas, offline: no AI account needed.',
        w.pick('Keep it: ' + w.key('Mod+Enter') + ' keeps the take showing.', 'Keep it: tap Keep…'),
        w.pick('The next paragraph has two takes: ' + w.key('Alt+]') + ' there flips them.',
          'The next paragraph has two takes: tap 1/2 in its margin and pick the other.')
      ],
      after: [
        ':::alt',
        'Morning came slowly, the light spilling across the floorboards one plank at a time.',
        '---',
        'The light came in plank by plank, and the morning with it.',
        ':::'
      ]
    };
  }

  function ghosting(ctx, w) {
    return {
      heading: '2. Ghosting',
      why: 'Ghosting hides words without deleting them: faint in Edits, gone from Write, left out of the count, and still in the draft.',
      practice: ['The meeting ran long on a Friday afternoon, and nobody minded{~~, though everyone said they did~~}.'],
      steps: [
        w.pick('Select “on a Friday afternoon” and press ' + w.key('Mod+Shift+G') + '.',
          'Select “on a Friday afternoon”, then tap Ghost.'),
        w.pick('Switch to Write: ', 'Switch to Write (under More on a phone): ') +
          'it’s gone from the page, not from the draft, and the word count leaves it out.',
        'Back in Edits, the paragraph below is ghosted: open its menu (⋮ in its margin) and choose Ghost / restore paragraph.'
      ],
      after: [':::ghost', 'This paragraph is ghosted. Restore it and it shows in Write and counts again.', ':::']
    };
  }

  function overflow(ctx, w) {
    return {
      heading: '3. Overflow',
      why: 'Overflow keeps passages you cut but may want back, as cards beside the page, out of the count.',
      practice: ['This paragraph is spare. Sweep it out and see where it waits.'],
      steps: [
        w.pick('Put the caret in the paragraph above and press ' + w.key('Mod+Shift+O') + '.',
          'Tap ⋮ in the margin of the paragraph above and choose Sweep to Overflow.'),
        w.pick('Open Overflow', 'Tap Overflow') + ': it’s there as a card, beside one already waiting.',
        w.pick('Press', 'Tap') + ' the card’s Use to bring it back after the paragraph you’re in.'
      ],
      after: []
    };
  }

  function lab(ctx, w) {
    return {
      heading: '4. The Lab',
      why: 'The Lab lists what’s worth a look: long sentences, filler, the passive. It changes nothing until you do.',
      practice: ['In order to actually explain what was decided, it is important to note that the plan that was agreed by the committee was really quite basically a list of many small things that were going to be done by someone at some point, which nobody in the room could remember by the end of the day.'],
      steps: [
        w.pick('Press ' + w.key('Mod+Shift+L') + ' to open the Lab.', 'Tap Lab to open it.') +
          ' The page shows Review, with the Lab’s marks on it.',
        w.pick('Pick a finding and press Show me.', 'Pick a finding and tap Show me.'),
        'Trim the winding paragraph above and watch its findings go.'
      ],
      after: []
    };
  }

  function exportStep(ctx, w) {
    var file = w.pick('File', 'File (More › Open, save & export on a phone)');
    var share = ctx.canShare ? ' Or Share Markdown (.md)… hands it to another app.' : '';
    return 'To try it without sending anything: ' + file + ' › Markdown (.md). Export anyway saves only the settled text.' + share;
  }

  function publishing(ctx, w) {
    var cors = ctx.file
      ? ' From this page, “Ghost refuses this page? How to allow it” in Publish… explains the one extra step.'
      : '';
    return {
      heading: '5. Publishing',
      why: 'Publish… copies a draft, saves it or sends it to your blog or LinkedIn, but first it says what’s still open.',
      practice: [],
      steps: [
        w.pick('Open Publish…', 'Open Publish… (under More on a phone)') +
          ': its foot counts what’s still open, such as this draft’s takes. Review lists each one.',
        exportStep(ctx, w)
      ],
      after: ['Ghost and LinkedIn are set up in Settings › Publishing.' + cors]
    };
  }

  var LESSONS = [takes, ghosting, overflow, lab, publishing];

  /** The five lessons for this context: heading, why, practice, steps (the instructions) and after. */
  function lessons(ctx) {
    var w = words(ctx || {});
    return LESSONS.map(function (lesson) { return lesson(ctx || {}, w); });
  }

  function lessonLines(lesson) {
    var lines = ['## ' + lesson.heading, '', lesson.why, ''];
    lesson.practice.forEach(function (p) { lines.push(p, ''); });
    lesson.steps.forEach(function (s) { lines.push('- ' + s); });
    lines.push('');
    lesson.after.forEach(function (a) { lines.push(a); });
    if (lesson.after.length) lines.push('');
    return lines;
  }

  var INTRO = 'Write_On is for drafts you’re still deciding about. This one is yours to practise on: change it, ghost it, or delete it when you’re done.';

  function closing(ctx) {
    var tools = words(ctx).pick('Tools', 'Tools or More');
    return [
      '## Where next',
      '',
      'Take the tour again from Tools › Help (More › Help on a phone) or Settings › Writing. Settings › Shortcuts lists every shortcut. Time-Lapse and read aloud are in ' + tools + '; goals and AI keys in Settings. The README explains the .md format drafts are kept in.',
      '',
      '<!-- overflow -->',
      '',
      'A card already waiting: Overflow keeps what you sweep out until you use it or let it go.'
    ];
  }

  /** The tutorial draft's text, in the working .md format. */
  function markdown(ctx) {
    var lines = ['# ' + TITLE, '', INTRO, ''];
    lessons(ctx).forEach(function (lesson) { lines = lines.concat(lessonLines(lesson)); });
    return lines.concat(closing(ctx || {})).join('\n');
  }

  /** The tutorial draft to open again: titled exactly so, on the Drafts list; else null. */
  function find(docs) {
    var list = Array.isArray(docs) ? docs : [];
    return list.filter(function (d) { return d.title === TITLE && DraftLists.listOf(d) === 'drafts'; })[0] || null;
  }

  var WriteOnTutorial = {
    TITLE: TITLE,
    lessons: lessons,
    markdown: markdown,
    find: find
  };

  root.WriteOnTutorial = WriteOnTutorial;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnTutorial;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
