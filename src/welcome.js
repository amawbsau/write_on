/*
 * Write_On's sample draft (streams #187 and #420; ADR 0039, ADR 0067): the one a first launch keeps in
 * the Library and offers. A short piece of writing that shows the app by using it, in the working
 * Markdown alone: nothing in it needs a field the .md can't hold, so it saves and opens again whole.
 * The sample before it is here too, only so that a copy nobody has touched is still known.
 * Pure: drafts and text through core.js; nothing is read or kept.
 */
(function (root) {
  'use strict';

  var Core = sibling('WriteOnCore', './core.js');

  /** A module the page loads before this one, or, in Node, required. */
  function sibling(name, file) {
    return root[name] || require(file);
  }

  /** The figure in the sample, drawn in the app's own drawing place: an SVG that carries its scene, so it opens again there. */
  var TWO_DOUGHS = 'data:image/svg+xml;base64,PHN2ZyB2ZXJzaW9uPSIxLjEiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgdmlld0JveD0iMCAwIDUwMC40MjYwMzI4MTg4MTcyIDIxMS42MjQzMzkyNzQ0NTU3IiB3aWR0aD0iNTAwLjQyNjAzMjgxODgxNzIiIGhlaWdodD0iMjExLjYyNDMzOTI3NDQ1NTciPjwhLS0gc3ZnLXNvdXJjZTpleGNhbGlkcmF3IC0tPjxtZXRhZGF0YT48IS0tIHBheWxvYWQtdHlwZTphcHBsaWNhdGlvbi92bmQuZXhjYWxpZHJhdytqc29uIC0tPjwhLS0gcGF5bG9hZC12ZXJzaW9uOjIgLS0+PCEtLSBwYXlsb2FkLXN0YXJ0IC0tPmV5SjJaWEp6YVc5dUlqb2lNU0lzSW1WdVkyOWthVzVuSWpvaVluTjBjbWx1WnlJc0ltTnZiWEJ5WlhOelpXUWlPblJ5ZFdVc0ltVnVZMjlrWldRaU9pSjRuTjFYejIvYU1GeDFNREF4T0wzelYwVHBsYW5ZU1NEcGJlMTY2R0hUSkZ4MU1EQXdaVHRNUGJpeElWeDFNREF4TnNiT1lsTmdYSFV3TURFMS8vdHNrOGFKZ2FaTTJvOWNkVEF3TVRZa2hKKy81Kyt6L2Q1SGVGeDFNREF4WVZ4MU1EQXdORUdvdGlWY2RLK0NrR3h5eENpdTBEcGNkVEF3TVdOY2RUQXdNV0g4a1ZTU1hHNnVwNkJjZFRBd01XUkxzYXB5WEhVd01ERmlPYU9NWEZ4ZFh1N0RYR0lqUzhLVjFGeDFNREF4TTkvMU9GeGludXlubnFIWVhIVXdNREEwbzF4eWxUYlNZcy9KWEhVd01ERTQ1Y1NoWEhVd01ERmlYSEtObXRHMk0xcFRyRnh1amNTcHcxeHVRdWVGMGlESVhIVXdNREZqaVBpY2tWeDFNREF3WlZXcVNpeklqV0NpTWprdlhIVXdNREF3TVcrWDlseDFNREF3TWVXTGVTVldYSFV3TURGak56R3FRbHhjbHFqU08zSnhlcjlzcXJaMmRYMWNadnFRUWkvSHQ3cEk0T0duV0RycHZPQkV5bHgxTURBd1pVZVVLS2ZLYkZ4MU1EQXhab3pjTGt5RjVWeDFNREF4WkxaY2RUQXdNRGQ4NzJxcTBKTGNtVngxTURBeE0rWXJ4dHBjZFRBd01HSnpYRnd2M0ptUWhKamdTVngxTURBd00zalgyOGErWEdKdUwxeDFNREF4WVl4aFhIVXdNREEyUjlsY2RUQXdNRFFrVFZ4MU1EQXdOSldmOUlVcnU5WmNaakZKM0dHYXpMY3RNYmhhVnlWR2UxeHVtR1NwWG01Y2RUQXdNRExHWTF4MU1EQXhNRGZ6V2x4bVhIVXdNREJpdjE0bThzV1JMS1dnYmEyWmwvdGNkVEF3TVRhNHU3ZUQ1dnY5c0Q5YVM2a3Z2aVhCWEhVd01EQXp4c0JqaGx4bVNYVWpsa3VxOU5hL21ySmNkVEF3TUdhdVJLRktYVk9PS1ovN2M0VGpYSFV3TURFek01YjFzYXJFdWlEbzRQNDE3K1NjWG85c3JDVkhvY1YydzJPRy9iR2krZUkxam5XNnNaSk5YSFV3TURCbFBWeDFNREF3WXJQMGlHZmhPWjdOb1ZaY2RUQXdNR0w2azU2RlhIVXdNREZsM3JBd2tseDFNREF3TmZuYnBuMXFKUFY4OHJCR2RyNlhvM084bktSUlBNbWl4RFdBZDJYbEtHMkhmNGg2WEhScDFDRm9VZll4WEhVd01EQXc5Q2lqcEplU2RzdUtlNU8wWEhVd01ERmpzMC9TeXZHbVdseG1lS25GU0NiV3Y5TmgzTGg1S2x4MU1EQXhPRngxTURBeFp1MHdUcEQvdzFQQnlWeDFNREF3WmZNdm5seHV6bWd3d0Z4MU1EQXhOZkdLWEhVd01EQmxrNlpSbHFWY2RUQXdNVEMrMDF4MU1EQXdaVngxTURBd000RG56SDR2ZTAwcG1mUjJzZGpMWEhVd01EQXhlaWt0WEhVd01EQXo3Q2t3ZnFOY2RUQXdNV1JjZFRBd01EUFdYSFV3TURGa1kxQmNkVEF3TVRkY2RUQXdNV09pc3B3cXJZVkd0RnIwWEhVd01ERTBUK2xQSzlyNjl2YVlYQ0tsK1kxclFaOWNkVEF3TURVbXQxeDFNREF4WXowd1gxeDFNREF4TitFakpldnJRNDlmek96TFhIVXdNREUwWVkxZy8rVll3K3hjZFRBd01EYTdYMXgxTURBd01jcGNkVEF3TUdaR0luMD08IS0tIHBheWxvYWQtZW5kIC0tPjwvbWV0YWRhdGE+PGRlZnM+PHN0eWxlIGNsYXNzPSJzdHlsZS1mb250cyI+CiAgICAgIDwvc3R5bGU+PC9kZWZzPjxyZWN0IHg9IjAiIHk9IjAiIHdpZHRoPSI1MDAuNDI2MDMyODE4ODE3MiIgaGVpZ2h0PSIyMTEuNjI0MzM5Mjc0NDU1NyIgZmlsbD0iI2ZmZmZmZiIvPjxnIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMTAuNDI2MDMyODE4ODE3MTczIDEwKSByb3RhdGUoMCAyNDAgOTUpIj48cGF0aCBkPSJNMCAwIEMtMS42NCAzNi43NSwgMi4xMiA3Ni4xNSwgMCAxOTAgTTAgMCBDLTAuNzMgNTguMjUsIDAuMyAxMTQuNTMsIDAgMTkwIE0wIDE5MCBDMTE3Ljc4IDE5Mi40NSwgMjM1Ljg0IDE5MS44NywgNDgwIDE5MCBNMCAxOTAgQzEwOC43NyAxODguMTMsIDIxNy44NCAxODguMzQsIDQ4MCAxOTAiIHN0cm9rZT0iIzFlMWUxZSIgc3Ryb2tlLXdpZHRoPSIxIiBmaWxsPSJub25lIi8+PC9nPjwvZz48bWFzay8+PGcgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIj48ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgxMi40MjYwMzI4MTg4MTcxNzMgMTYwKSByb3RhdGUoMCAxNDkgLTYwKSI+PHBhdGggZD0iTTAuNzMgLTAuODYgQzcuMTUgLTUuODUsIDIzLjY3IC0xMC41NSwgMzcuMzMgLTMwLjU4IEM1MSAtNTAuNiwgNjguNTQgLTEwOC43NywgODIuNjkgLTEyMS4wMSBDOTYuODUgLTEzMy4yNSwgMTA0LjYyIC0xMTcuNDYsIDEyMi4yOSAtMTA0LjAzIEMxMzkuOTUgLTkwLjYsIDE1OS41NiAtNTUuMTMsIDE4OC43MSAtNDAuNDMgQzIxNy44NSAtMjUuNzMsIDI3OC45NSAtMjAuMjQsIDI5Ny4xOCAtMTUuODUiIHN0cm9rZT0iI2MyNTcxYSIgc3Ryb2tlLXdpZHRoPSIyLjUiIGZpbGw9Im5vbmUiIHN0cm9rZS1kYXNoYXJyYXk9IjggMTAiLz48L2c+PC9nPjxtYXNrLz48ZyBzdHJva2UtbGluZWNhcD0icm91bmQiPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDEyLjQyNjAzMjgxODgxNzE3MyAxNjIpIHJvdGF0ZSgwIDIzNCAtNjIpIj48cGF0aCBkPSJNMC4yOCAwLjg2IEMyMCAtMC45MywgNzcuNDYgLTAuMjUsIDExNy4xNiAtOS43MSBDMTU2Ljg2IC0xOS4xNywgMTk5LjkxIC0zNy45NCwgMjM4LjQ4IC01NS45IEMyNzcuMDUgLTczLjg1LCAzMTAuMyAtMTA1Ljk2LCAzNDguNTggLTExNy40NCBDMzg2Ljg3IC0xMjguOTIsIDQ0OC4zOSAtMTIzLjg0LCA0NjguMTkgLTEyNC43OCBNLTEuMDQgMC4yNiBDMTkuMTcgLTEuMzksIDc5LjYgLTIuMDMsIDExOS40MyAtMTEuNjggQzE1OS4yNyAtMjEuMzMsIDE5OS42OCAtNDAuMTgsIDIzNy45NiAtNTcuNjYgQzI3Ni4yNCAtNzUuMTQsIDMxMC45OSAtMTA1LjM3LCAzNDkuMTMgLTExNi41NiBDMzg3LjI4IC0xMjcuNzUsIDQ0Ni45MyAtMTIzLjYyLCA0NjYuODIgLTEyNC44IiBzdHJva2U9IiMxZTFlMWUiIHN0cm9rZS13aWR0aD0iMiIgZmlsbD0ibm9uZSIvPjwvZz48L2c+PG1hc2svPjwvc3ZnPg==';

  var SAMPLE = [
    '# Leave the Bread Alone',
    '',
    '[For years I made bread in a hurry.]{.newthought} Two hours from flour to table, a whole sachet of yeast,^[This is a side note. It keeps an aside out of the way of the sentence, and out of the word count.] and a loaf that tasted {of nothing || >mostly of yeast || like a warm sponge}. Then one night I mixed a dough, forgot it and went to bed. In the morning it had risen without me, and it was the best bread I had made.',
    '',
    'I have wondered since whether a draft is the same. This one isn’t finished, though in **Write** it looks it, because Write shows only the words. Choose **Edits**, at the top of the window or under More, and the second thoughts appear. An underlined phrase is one I {haven’t settled || >am still arguing with}: click or tap it to see the other ways I put it, and choose. Faint words are ghosts, still in the draft but out of the count and the finished copy.{~~ I keep the sentences I’m not brave enough to delete.~~} A whole paragraph can have a second version too, and the next one does.',
    '',
    ':::alt [2]',
    'The secret of good bread is time, and time costs nothing.',
    '---',
    'Bread is flour, water, salt, yeast and time. Time is the only one that’s free, and it’s the one we leave out.',
    ':::',
    '',
    '## What the dough is doing',
    '',
    'Wet some flour and leave it, and it starts to turn into dough by itself. Kneading hurries that along; a night on the counter gets there without you. The yeast makes flavour as well as gas, and flavour is the slower of the two. The one book I trust on the subject [@slowloaf, p. 4] puts it in four words.[There is no such book. I needed something to cite.]{.marginnote}',
    '',
    '> Do less.\\',
    '> Start sooner.',
    '',
    '![Two doughs, sketched and not measured. The dashed one was in a hurry: up fast, then down. The other took all night and stayed up.](wo-img://two-doughs)',
    '',
    'So now I use {#1:a whole sachet || >a quarter of a teaspoon} of dried yeast^[In Edits these three choices are tied. Change one and the others follow.] and leave the dough {#1:for an hour || >overnight}, {#1:somewhere warm || >out on the counter}.',
    '',
    '| For one loaf | In a hurry | Overnight |',
    '| :--- | ---: | ---: |',
    '| Strong white flour | 500 g | 500 g |',
    '| Water | 300 g | 375 g |',
    '| Salt | 10 g | 10 g |',
    '| Dried yeast | 7 g | 1 g |',
    '| First rise | 1 hour | 12 hours |',
    '',
    'Bakers weigh the water against the flour. Mine used to be $300 / 500$, a firm dough that wanted kneading. This one is wetter, and does the work itself:',
    '',
    '$$\\frac{\\text{water}}{\\text{flour}} = \\frac{375}{500} = 0.75$$',
    '',
    '### The method',
    '',
    '1. Stir everything together until no dry flour is left.',
    '',
    '2. ~~Knead for ten minutes.~~ Cover the bowl and go to bed.',
    '',
    '3. In the morning, shape it.',
    '',
    '    - Wet your hands first, and less of it will stick to them.',
    '',
    '    - A rough ball is *fine*.',
    '',
    '4. Give it another hour, then bake it in a hot pot with a lid: 30 minutes at 230 °C, and 15 more with the lid off.',
    '',
    '---',
    '',
    '## What the draft is doing',
    '',
    'A page you wrote today looks finished because you still know what you meant. Leave it overnight and you read what you wrote instead. Here is that thought as it first came out:',
    '',
    'In order to actually improve a piece of writing, it is important to note that the draft should really be left alone for a while, because the mistakes that were made by the person who was writing it are very hard to see until the thing that was meant has been forgotten and only the words that were written are left on the page.',
    '',
    'Open the **Lab** and it marks that paragraph and says why: too long, too many spare words, too much done by nobody in particular. It never changes anything by itself.',
    '',
    'In the morning I handle the page as I would the dough, gently. I have it read aloud, because the ear trips where the eye slides. I look down its outline, where paragraphs can change places. If I have made things worse, Time-Lapse has the earlier version. (All three are in Tools, or under More.) What I can’t use and can’t throw away I sweep into **Overflow**, where two cards are waiting now.',
    '',
    '### In the cupboard',
    '',
    'Some things stay put away until you want them. **Focus mode** clears the screen and dims all but the paragraph you’re in. **Sources**, beside Overflow, keeps passages from your reading, ready to quote. The Lab has a switch for clear writing checks, and turning it on puts a drawer of ideas beside it. Stuck for a take? Type ?? and you are offered a few. Settings has a light and a dark look, the size of the text, a timer for a stretch of writing and, for days when nothing comes, something to start from. With a keyboard, Ctrl+K (⌘K on a Mac) finds any of it by name.',
    '',
    '### Out of the tin',
    '',
    'When it’s done, **File** turns it into a Word document, a web page, LaTeX or plain Markdown. Your takes go out as they stand and the ghosts stay behind. Underneath, it is all plain text. Choose **Source**, and that first loaf is written like this:',
    '',
    '```text',
    '{of nothing || >mostly of yeast || like a warm sponge}',
    '```',
    '',
    'So a draft saved as a file opens in any text editor. The app itself can be a file on your own computer, and then your words stay there. With an account at [drafti.ng](https://drafti.ng), they follow you from one device to the next.',
    '',
    'Now the bowl is yours. Choose New in the Library, write something badly, cover it and go to bed.',
    '',
    '<!-- overflow -->',
    '',
    'Spare opening: My grandmother never weighed her flour. She never wrote anything down either, which is why nobody can make her bread.',
    '',
    '<!-- card -->',
    '',
    'Before anyone else reads this: find every “very”. Tick off the numbers in the Lab, under Things to verify. Decide about the sponge.',
    '',
    '<!-- overflow-notes -->',
    '',
    'Words to use somewhere: crumb, crust, spring, prove.',
    'Another title? Give It a Night. The Forgotten Loaf.',
    '',
    '<!-- references -->',
    '',
    '```bibtex',
    '@book{slowloaf,',
    '  author = {{Slow Loaf Society}},',
    '  title = {Give It a Night},',
    '  year = {2016},',
    '  publisher = {Invented for this page}',
    '}',
    '```',
    '',
    '<!-- writeon-images -->',
    '',
    '<!-- img:two-doughs {"filename":"drawing-1.svg","mimeType":"image/svg+xml","cardWidth":"regular"} -->',
    TWO_DOUGHS
  ].join('\n');

  /** The sample until the cut (docs/CUT.md), word for word. Never made again: only compared with. */
  var SAMPLE_BEFORE = [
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

  /** A sample as a draft, titled by its first heading. */
  function draftOf(sample) {
    return Core.parseWorkingMarkdown(sample, { title: sample.slice(2, sample.indexOf('\n')) });
  }

  function createWelcomeDocument() {
    return draftOf(SAMPLE);
  }

  /** All a draft's file would hold, its pictures too: "Edit drawing" changes a picture and no word of the text. */
  function written(doc) {
    return Core.serializeWorkingMarkdown(doc, { forComparing: true });
  }

  /**
   * Whether a draft is a sample, this one or the one before it, as it was made. Its title is asked
   * first, so that a writer's own drafts are not written out to be compared. What a writer marks
   * beside the text (a tag, a tick in the Lab) is not a change to it, as it never was.
   */
  function untouched(doc) {
    return [SAMPLE, SAMPLE_BEFORE].some(function (sample) {
      var made = draftOf(sample);
      return doc.title === made.title && written(doc) === written(made);
    });
  }

  var WriteOnWelcome = {
    createWelcomeDocument: createWelcomeDocument,
    untouched: untouched
  };

  root.WriteOnWelcome = WriteOnWelcome;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnWelcome;
  }
})(globalThis);
