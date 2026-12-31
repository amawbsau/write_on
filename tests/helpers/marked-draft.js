'use strict';

// A draft with a raised and a lowered word in every kind of place (stream #420, brief S2), and what each
// way out should make of it. The side note's m² is one more raised word, in the ways out that keep notes.

var MD = [
  '# CO~2~ at 15 kWh/m^2^a',
  'In prose: 15 kWh/m^2^a, CO~2~, 10^-3^ and the 1^st^.',
  '**Bold m^2^** and *italic CO~2~*.',
  '- a list of H~2~O and m^2^',
  '> quoted 10^-3^ CO~2~',
  'Said.^[A note on m^2^.] A take: {m^2^ || square metres}. A [link to CO~2~](https://e.org/a).',
  '| m^2^ | CO~2~ |\n| --- | --- |\n| 10^-3^ | 1^st^ |',
  '~~H~2~O~~ stays.'
].join('\n\n') + '\n';

var LINKEDIN = [
  'CO\u2082 at 15 kWh/m\u00b2a',
  'In prose: 15 kWh/m\u00b2a, CO\u2082, 10\u207b\u00b3 and the 1st.',
  'Bold m\u00b2 and italic CO\u2082.',
  '\u2022 a list of H\u2082O and m\u00b2',
  '\u201cquoted 10\u207b\u00b3 CO\u2082\u201d',
  'Said. A take: m\u00b2. A link to CO\u2082 (https://e.org/a).',
  'm\u00b2 | CO\u2082\n10\u207b\u00b3 | 1st',
  '~~H~2~O~~ stays.'
].join('\n\n');

module.exports = {
  MD: MD,
  LINKEDIN: LINKEDIN,
  // In the order they stand in the draft, the side note's aside.
  RAISED: ['2', '2', '-3', 'st', '2', '2', '-3', '2', '2', '-3', 'st'],
  LOWERED: ['2', '2', '2', '2', '2', '2', '2']
};
