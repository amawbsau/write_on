'use strict';

// A draft with a note to develop and a term in every kind of place (stream #420, brief T1), and the same draft
// written without them: every way out of the first is, letter for letter, that way out of the second.

var MD = [
  '# The [= thermal bridge] at the sill [? check the drawing]',
  'A cold corner [? find a reference], and a [= U-value] of 0.1 [? which standard?].',
  '[? open with the client\'s own words] It is *measured [= at the junction] each time* **and [? how often] again**.',
  '- a list of [= junctions] [? are there more?]',
  '- [? only a note]',
  '1. first [? how many?]',
  '> [= Quoted] words [? whose?]',
  'Said [? by whom?].^[On the [= sill], [? find it] not the frame.] [Beside [? where?] it]{.marginnote} [May [? or June?]]{.newthought}.',
  'A take: {cold [? or cool?] || warm} and a [= {plain || >lined} wall]; ghosted{~~ words [? why?]~~}. See [@smith2019] [? and [@jones2020, p. 4]].',
  '| [= Part] | Value [? units] |\n| --- | --- |\n| sill [? or frame] | 0.1 |',
  '[? a paragraph that is only a note]',
  ':::alt [2]\nOne [? no]\n---\nTwo [= ways] [? yes]\n:::',
  'In code, `[? x]` and `[= y]`, and a [= link](https://example.com/t).',
  '```\n[? kept] [= kept]\n```'
].join('\n\n') + '\n';

var PLAIN = [
  '# The thermal bridge at the sill',
  'A cold corner, and a U-value of 0.1.',
  'It is *measured at the junction each time* **and again**.',
  '- a list of junctions',
  '1. first',
  '> Quoted words',
  'Said.^[On the sill, not the frame.] [Beside it]{.marginnote} [May]{.newthought}.',
  'A take: {cold || warm} and a {plain || >lined} wall; ghosted{~~ words~~}. See [@smith2019].',
  '| Part | Value |\n| --- | --- |\n| sill | 0.1 |',
  ':::alt [2]\nOne\n---\nTwo ways\n:::',
  'In code, `[? x]` and `[= y]`, and a [= link](https://example.com/t).',
  '```\n[? kept] [= kept]\n```'
].join('\n\n') + '\n';

var REFERENCES = '@book{smith2019, author={Smith, Ann}, title={Walls}, year={2019}}\n\n@book{jones2020, author={Jones, Bo}, title={Sills}, year={2020}}';

module.exports = { MD: MD, PLAIN: PLAIN, REFERENCES: REFERENCES };
