/*
 * Write_On marketing laws
 * Marketing laws (issue #166, slice ML1): the 22 laws of Al Ries and Jack Trout, The 22 Immutable
 * Laws of Marketing (1993), named by their titles in the book's order and credited "Ries & Trout".
 * The owner's decision of 15 December 2026: the app's own words, credited. Each one-line
 * paraphrase (the draft wording the owner accepted), question and exercise is written fresh;
 * nothing quotes or closely paraphrases the book. Kept here, in one place, so the wording is easy
 * to change. Used by the prompt cards' Laws group (src/prompt-cards.js) and the list of all 22
 * under it (src/lab-tools-ui.js). Pure data.
 */
(function (root) {
  'use strict';

  var CREDIT = 'Ries & Trout';
  var BOOK = 'Al Ries and Jack Trout, The 22 Immutable Laws of Marketing (1993)';

  function law(id, title, line, questions, exercise) {
    return { id: id, title: title, line: line, questions: questions, exercise: exercise };
  }

  /** The laws, in the book's order. */
  var LAWS = [
    law('leadership', 'Leadership', 'People remember who opened a field far longer than who later did it a little better.', [
      'What field could you be the first name in, even a small one?',
      'When your readers think of this field, whose name comes first? Is it yours?'
    ], 'List the fields you work in. Beside each, write the name a client would think of first.'),
    law('category', 'Category', 'If someone else opened the field, define a new one that you can open yourself.', [
      'If you can’t be first in this field, what newer or narrower field could you open?',
      'What would a client call that field, in their own words?'
    ], 'Write five names for a field you could be first in. Keep the plainest one.'),
    law('mind', 'Mind', 'What counts is whose name the buyer learnt first, whoever reached the market first.', [
      'Which name does your reader already know for this, and how did they learn it?',
      'What would make yours the name they learn first?'
    ], 'Write down where your last three clients first heard of you, then what that tells you.'),
    law('perception', 'Perception', 'You compete on what buyers believe about you. A product’s merits only count once they are believed.', [
      'What does your reader believe about you before they read this?',
      'Which of your merits don’t readers believe yet, and what would make them?'
    ], 'Write what a doubtful client believes about you, in their words. Then one line of proof for each belief you want to change.'),
    law('focus', 'Focus', 'Aim to be the name that comes up when a buyer thinks of one word.', [
      'What one word should a reader link to you after reading this?',
      'Does the piece say that word, or ten others?',
      'Could a rival use the same word about themselves?'
    ], 'Write ten words you would like to be known for. Cross out all but one.'),
    law('exclusivity', 'Exclusivity', 'A word a rival already holds in buyers’ minds can’t be taken by saying it louder.', [
      'Does a rival already own the word you lean on here?',
      'Which word is still free for you to take?'
    ], 'Write your three strongest rivals and the word each one owns. Then a word none of them has.'),
    law('ladder', 'Ladder', 'Buyers rank the names in a field. Plan from the rung you are really on.', [
      'Which rung are you really on in your reader’s mind: first, second, further down?',
      'Does this piece speak from that rung, or from one above it?'
    ], 'Draw the ladder for your field: who is on each rung in a client’s mind? Put yourself where they would.'),
    law('duality', 'Duality', 'Over the years most fields settle into a contest between two main names.', [
      'Who are the two main names in your field? Is one of them you?',
      'If not, are you fighting for third place, or for a field of your own?'
    ], 'Name the two leaders in your field and why each is one of the two. Then what it would take to join them.'),
    law('opposite', 'Opposite', 'If you are second, define yourself against the leader instead of copying them.', [
      'What does the leader stand for, and what is its opposite that you could stand for?',
      'Does this piece copy the leader’s claims?'
    ], 'Write the leader’s three main claims. Beside each, the honest opposite that is true of you.'),
    law('division', 'Division', 'A field splits into smaller fields as it matures, and each split is an opening.', [
      'Has your field split into smaller ones? Which part is growing?',
      'Is there a part of the field that nobody is the name for yet?'
    ], 'List the parts your field has split into over the last ten years. Mark the one nobody leads.'),
    law('perspective', 'Perspective', 'Some moves pay this quarter and cost you later. Judge marketing over years.', [
      'What does this do for you in five years, not just this quarter?',
      'Would a discount or a stunt here cost you later?'
    ], 'Pick a recent marketing move. Write what it did this month, then what it might do over three years.'),
    law('line-extension', 'Line Extension', 'Putting a trusted name on more and more things tends to blur what it stands for.', [
      'Is your name going on something it doesn’t stand for?',
      'If you add this service, what does your name still mean?'
    ], 'List everything you offer. Mark what your name stands for, then ask what the rest does to it.'),
    law('sacrifice', 'Sacrifice', 'Standing for something means giving up some services, some clients or the urge to change the message.', [
      'Which enquiries will you turn away this year?',
      'Does this piece still try to win the work you have given up?'
    ], 'List three kinds of work you would stop taking. Beside each, what you would gain by stopping.'),
    law('attributes', 'Attributes', 'For each quality one firm is known for, another can be known for its opposite.', [
      'What quality is the leader known for, and what opposite quality could you be known for?',
      'Is the quality you claim here already someone else’s?'
    ], 'Write the quality each rival is known for. Then one strong, opposite quality that is yours.'),
    law('candor', 'Candor', 'Admitting a real weakness earns belief, and the admission can lead to a strength.', [
      'What is the honest catch in what you offer, and have you said it?',
      'Can the weakness lead the reader to a strength, the reason it is worth it?'
    ], 'Write one real weakness of your service, then the strength that comes with it, in two sentences.'),
    law('singularity', 'Singularity', 'In most situations one bold move does more than many small efforts.', [
      'What is the one bold move here, instead of many small ones?',
      'If you could do only one thing this year, what would it be?'
    ], 'List the small efforts in your plan. Then write the one move that could do more than all of them.'),
    law('unpredictability', 'Unpredictability', 'Nobody can forecast the market or their rivals. Plan to adapt, not to predict.', [
      'What in this plan rests on a forecast, and what if it’s wrong?',
      'How will you notice early, and change course?'
    ], 'Write the three forecasts your plan rests on. Beside each, what you would do if it went the other way.'),
    law('success', 'Success', 'Doing well breeds overconfidence, and overconfidence stops you listening to buyers.', [
      'Is a recent success making you stop listening to clients?',
      'What have clients told you lately that you haven’t acted on?'
    ], 'Write the last three things clients told you. Mark any you have brushed aside.'),
    law('failure', 'Failure', 'Expect some things to fail. Notice early and stop, instead of defending them.', [
      'What isn’t working that you are still defending?',
      'When would you stop it, and how will you know?'
    ], 'Name one thing in your marketing that isn’t working. Write when you will stop it and what you will do instead.'),
    law('hype', 'Hype', 'How loudly something is talked up says little about how it is really doing.', [
      'Is this piece louder than its proof?',
      'Apart from what’s said about it, how is it really doing?'
    ], 'Pick something your field is excited about. Write what the numbers really show.'),
    law('acceleration', 'Acceleration', 'Build on long-running trends, not on passing fads.', [
      'Is this built on a long trend, or on a passing fad?',
      'Will it still matter to your clients in ten years?'
    ], 'List three things your clients care about now. Mark which were true ten years ago and will be in ten more.'),
    law('resources', 'Resources', 'An idea needs money and time behind it before it reaches buyers’ minds.', [
      'What money and time does this idea need to reach your readers?',
      'Is the plan paid for, or hoping?'
    ], 'Write what it would cost, in time and money, to put your idea in front of a hundred of the right readers.')
  ];

  /** The credit, as the margin notes and prompt cards tag a writer: "Ries & Trout, Focus". */
  function source(l) {
    return CREDIT + ', ' + l.title;
  }

  /** Each law as the list of all of them shows it (the Laws deck's panel). */
  function reading() {
    return LAWS.map(function (l) {
      return { title: l.title, line: l.line, questions: l.questions, exercise: 'Ten minutes: ' + l.exercise };
    });
  }

  /** Whose laws these are, said under that list. */
  function attribution() {
    return 'After ' + CREDIT + ': ' + BOOK + '. In drafti.ng’s own words.';
  }

  var WriteOnMarketingLaws = {
    CREDIT: CREDIT,
    BOOK: BOOK,
    LAWS: LAWS,
    source: source,
    reading: reading,
    attribution: attribution
  };

  root.WriteOnMarketingLaws = WriteOnMarketingLaws;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnMarketingLaws;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
