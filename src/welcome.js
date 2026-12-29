/*
 * Write_On's Welcome draft (stream #187, core-split; ADR 0039): the draft a first visit opens with,
 * written in the working Markdown so it shows the app's own marks. Pure: it reads nothing and
 * returns a document through core.js's parser.
 */
(function (root) {
  'use strict';

  var Core = sibling('WriteOnCore', './core.js');

  /** A module the page loads before this one, or, in Node, required. */
  function sibling(name, file) {
    return root[name] || require(file);
  }

  function createWelcomeDocument() {
    var md = [
      '# Settling Into the Right Words',
      '',
      'Most writing software treats a draft like code: you overwrite a line, save a copy, and hope the {older || >earlier || previous} version is buried somewhere in undo history. Writing rarely feels {like that || >so linear || that tidy}.',
      '',
      'Usually you hesitate over a single {word || >turn of phrase || beat}, test two openings side by side, or dim a sentence until you know whether the piece truly needs it.',
      '',
      ':::alt',
      'In Edits, click a dotted phrase above—or press Alt+[ and Alt+]—to hear how each take lands inside the sentence without leaving your place.',
      '---',
      'Press Alt+[ or Alt+] on any underlined phrase to swap options right inside the rhythm of the page, then hit Ctrl+Enter when one finally settles.',
      ':::',
      '',
      '## Places to Think Without Clutter',
      '',
      'drafti.ng separates the page into calm places. Keep active prose up front, {~~fade doubtful lines into the background with Ghosting instead of deleting them outright,~~} and sweep spare paragraphs into **Overflow** whenever they deserve a safe pocket nearby.',
      '',
      'In order to actually keep your momentum going, it is important to note that you should really open **The Lab** to inspect winding sentences that wander past twenty-five or thirty-five words with extra filler words and passive phrasing that was written in haste.',
      '',
      '<!-- overflow -->',
      '',
      'Spare opening: What if editing felt more like laying cards on a wooden desk than committing files to a repository?',
      '',
      '<!-- card -->',
      '',
      'Note to self: Try reading the middle paragraph aloud once before exporting clean Markdown, Microsoft Word (.docx), or LaTeX (.tex).'
    ].join('\n');

    return Core.parseWorkingMarkdown(md, { title: 'Settling Into the Right Words' });
  }

  var WriteOnWelcome = {
    createWelcomeDocument: createWelcomeDocument
  };

  root.WriteOnWelcome = WriteOnWelcome;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnWelcome;
  }
})(globalThis);
