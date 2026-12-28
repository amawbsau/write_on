'use strict';

// Tables (review of 23 December 2026, EN-04 C; ADR 0053): a Pandoc pipe table read from the
// working .md and written back, the arithmetic of its cells, rows and columns, and what each
// export makes of it.
var test = require('node:test');
var assert = require('node:assert/strict');
var Tables = require('../src/tables.js');

var PLAIN = '| Name | Role | Start |\n|---|:--:|--:|\n| Ada | Engineer | 1843 |\n| Grace | Admiral | 1952 |';

function model() {
  return Tables.parse(PLAIN);
}

test('a header row, a line of dashes and rows are a table', function () {
  var lines = ['Before.', '', '| a | b |', '|---|---|', '| 1 | 2 |', '', 'After.'];
  assert.deepEqual(Tables.readAt(lines, 2), { text: '| a | b |\n|---|---|\n| 1 | 2 |', next: 5 });
  assert.equal(Tables.readAt(lines, 0), null);
  assert.equal(Tables.readAt(lines, 6), null);
});

test('the outer pipes are optional, and a table may have no rows under its header', function () {
  assert.deepEqual(Tables.readAt(['a | b', '--|--', '1 | 2'], 0), { text: 'a | b\n--|--\n1 | 2', next: 3 });
  assert.deepEqual(Tables.readAt(['| a | b |', '|---|---|'], 0), { text: '| a | b |\n|---|---|', next: 2 });
});

test('a table ends at a blank line or at a line with no pipe', function () {
  assert.equal(Tables.readAt(['| a |', '|---|', '| 1 |', ':::'], 0).next, 3);
  assert.equal(Tables.readAt(['| a |', '|---|', '', '| 1 |'], 0).next, 2);
});

test('Markdown that is nearly a table stays text', function () {
  assert.equal(Tables.readAt(['| a | b |', '| 1 | 2 |'], 0), null, 'no line of dashes');
  assert.equal(Tables.readAt(['| a | b |', '|---|'], 0), null, 'fewer dashes than headings');
  assert.equal(Tables.readAt(['| a | b |', '|---|-x-|'], 0), null, 'not dashes');
  assert.equal(Tables.readAt(['a and b', '---'], 0), null, 'a heading underlined');
  assert.equal(Tables.readAt(['|', '|---|'], 0), null, 'no heading');
  assert.equal(Tables.readAt(['| a | b |'], 0), null, 'one line');
  assert.equal(Tables.isTable('| a |\n|---|\n\nmore'), false);
  assert.equal(Tables.isTable(PLAIN), true);
  assert.equal(Tables.isTable(null), false);
});

test('a table is read into its alignments and rows, the header first', function () {
  assert.deepEqual(model(), {
    aligns: ['', 'center', 'right'],
    rows: [['Name', 'Role', 'Start'], ['Ada', 'Engineer', '1843'], ['Grace', 'Admiral', '1952']]
  });
  assert.deepEqual(Tables.parse('a|b\n:--|:-:').aligns, ['left', 'center']);
});

test('a table as this app writes it is written back byte for byte', function () {
  assert.equal(Tables.serialize(model()), PLAIN);
  assert.equal(Tables.serialize(Tables.parse('| a |  |\n|:--|---|\n|  | d |')), '| a |  |\n|:--|---|\n|  | d |');
});

test('a short row is filled out and a long row keeps its extra words in the last cell', function () {
  var read = Tables.parse('| a | b |\n|---|---|\n| 1 |\n| 1 | 2 | 3 | 4 |');
  assert.deepEqual(read.rows, [['a', 'b'], ['1', ''], ['1', '2 | 3 | 4']]);
  assert.equal(Tables.serialize(read), '| a | b |\n|---|---|\n| 1 |  |\n| 1 | 2 \\| 3 \\| 4 |');
});

test('an escaped pipe is a cell\'s own, and a take\'s pipes stay inside its braces', function () {
  var read = Tables.parse('| a \\| b | {one || >two} |\n|---|---|\n| {x | \\\\ |');
  assert.deepEqual(read.rows, [['a | b', '{one || >two}'], ['{x', '\\\\']]);
  assert.equal(Tables.serialize(read), '| a \\| b | {one || >two} |\n|---|---|\n| {x | \\\\ |');
});

test('a line break typed into a cell is a space in the .md', function () {
  assert.equal(Tables.serialize({ aligns: [''], rows: [['a\nb']] }), '| a b |\n|---|');
});

test('text that is not a table is read as one cell, so nothing is lost', function () {
  assert.deepEqual(Tables.parse('Just some\nwords.'), { aligns: [''], rows: [['Just some words.']] });
  assert.deepEqual(Tables.parse(null), { aligns: [''], rows: [['']] });
});

test('a blank table has a header and its rows', function () {
  assert.equal(Tables.serialize(Tables.blank(3, 2)), '|  |  |  |\n|---|---|---|\n|  |  |  |\n|  |  |  |');
});

test('a cell is set without touching the table it came from', function () {
  var before = model();
  var after = Tables.setCell(before, 1, 2, '1815');
  assert.equal(after.rows[1][2], '1815');
  assert.equal(before.rows[1][2], '1843');
});

test('rows are added, removed and moved; the header stays first', function () {
  assert.deepEqual(Tables.addRow(model(), 1).rows[1], ['', '', '']);
  assert.equal(Tables.addRow(model(), 0).rows[0][0], 'Name', 'never above the header');
  assert.equal(Tables.addRow(model(), 99).rows.length, 4);
  assert.deepEqual(Tables.removeRow(model(), 1).rows.map(function (r) { return r[0]; }), ['Name', 'Grace']);
  assert.equal(Tables.removeRow(model(), 0).rows.length, 3, 'the header is not removed');
  assert.equal(Tables.removeRow(model(), 9).rows.length, 3);
  assert.deepEqual(Tables.moveRow(model(), 1, 1).rows.map(function (r) { return r[0]; }), ['Name', 'Grace', 'Ada']);
  assert.deepEqual(Tables.moveRow(model(), 1, -1), model(), 'not above the header');
  assert.deepEqual(Tables.moveRow(model(), 2, 1), model(), 'not past the end');
  assert.deepEqual(Tables.moveRow(model(), 0, 1), model(), 'the header does not move');
});

test('columns are added, removed and moved with their alignment', function () {
  var added = Tables.addColumn(model(), 1);
  assert.deepEqual(added.aligns, ['', '', 'center', 'right']);
  assert.deepEqual(added.rows[1], ['Ada', '', 'Engineer', '1843']);
  var removed = Tables.removeColumn(model(), 1);
  assert.deepEqual(removed.aligns, ['', 'right']);
  assert.deepEqual(removed.rows[2], ['Grace', '1952']);
  assert.deepEqual(Tables.removeColumn(Tables.blank(1, 1), 0), Tables.blank(1, 1), 'the last column stays');
  assert.deepEqual(Tables.removeColumn(model(), 7), model());
  var moved = Tables.moveColumn(model(), 2, -1);
  assert.deepEqual(moved.aligns, ['', 'right', 'center']);
  assert.deepEqual(moved.rows[0], ['Name', 'Start', 'Role']);
  assert.deepEqual(Tables.moveColumn(model(), 0, -1), model());
  assert.deepEqual(Tables.moveColumn(model(), 2, 1), model());
});

test('a column is aligned left, centre, right or not at all', function () {
  assert.equal(Tables.serialize(Tables.setAlign(model(), 0, 'left')).split('\n')[1], '|:--|:--:|--:|');
  assert.deepEqual(Tables.setAlign(model(), 2, '').aligns, ['', 'center', '']);
  assert.deepEqual(Tables.setAlign(model(), 2, 'sideways').aligns, ['', 'center', 'right']);
});

test('Tab steps through the cells in reading order and stops at either end', function () {
  assert.deepEqual(Tables.step(model(), 0, 0, 1), { r: 0, c: 1 });
  assert.deepEqual(Tables.step(model(), 0, 2, 1), { r: 1, c: 0 });
  assert.deepEqual(Tables.step(model(), 1, 0, -1), { r: 0, c: 2 });
  assert.equal(Tables.step(model(), 0, 0, -1), null);
  assert.equal(Tables.step(model(), 2, 2, 1), null);
});

test('a cell asked for outside the table is the nearest one in it', function () {
  assert.deepEqual(Tables.clamp(model(), 9, 9), { r: 2, c: 2 });
  assert.deepEqual(Tables.clamp(model(), -1, 1), { r: 0, c: 1 });
});

test('each cell\'s text is mapped, and a table\'s words are its cells\'', function () {
  assert.equal(Tables.map('| a | b |\n|---|---|', function (t) { return t.toUpperCase(); }), '| A | B |\n|---|---|');
  assert.equal(Tables.plain(PLAIN, function (t) { return t; }), 'Name Role Start\nAda Engineer 1843\nGrace Admiral 1952');
});

test('a typed pipe row starts a table with one empty row under it', function () {
  assert.equal(Tables.fromTyped('| Name | Role |'), '| Name | Role |\n|---|---|\n|  |  |');
  assert.equal(Tables.fromTyped('|Name|'), '| Name |\n|---|\n|  |');
  assert.equal(Tables.fromTyped('Name | Role'), null);
  assert.equal(Tables.fromTyped('| Name'), null);
  assert.equal(Tables.fromTyped('|---|---|'), null);
  assert.equal(Tables.fromTyped('||'), null);
});

test('rows of tab-separated cells, as a spreadsheet copies them, are a table', function () {
  assert.equal(Tables.fromTabbed('Name\tRole\nAda\tEngineer\n'), '| Name | Role |\n|---|---|\n| Ada | Engineer |');
  assert.equal(Tables.fromTabbed('a\tb\r\nc|d\te'), '| a | b |\n|---|---|\n| c\\|d | e |');
  assert.equal(Tables.fromTabbed('one line\twith a tab'), null);
  assert.equal(Tables.fromTabbed('a\tb\nc'), null, 'ragged');
  assert.equal(Tables.fromTabbed('a\nb'), null);
});

test('a table is named for a screen reader by its headings and its size', function () {
  assert.equal(Tables.label(model()), 'Table: Name, Role, Start. 2 rows');
  assert.equal(Tables.label(Tables.blank(2, 1)), 'Table, 2 columns. 1 row');
});

test('HTML: a real table in a container that scrolls, alignment kept', function () {
  var html = Tables.html(model(), function (t) { return '<i>' + t + '</i>'; });
  assert.equal(html, [
    '<div class="table-scroll">', '<table>', '<thead>',
    '<tr><th><i>Name</i></th><th align="center"><i>Role</i></th><th align="right"><i>Start</i></th></tr>',
    '</thead>', '<tbody>',
    '<tr><td><i>Ada</i></td><td align="center"><i>Engineer</i></td><td align="right"><i>1843</i></td></tr>',
    '<tr><td><i>Grace</i></td><td align="center"><i>Admiral</i></td><td align="right"><i>1952</i></td></tr>',
    '</tbody>', '</table>', '</div>'
  ].join('\n'));
  assert.ok(Tables.html(Tables.blank(1, 0), String).indexOf('<tbody>') === -1);
});

test('LaTeX: a tabular with booktabs rules, alignment kept', function () {
  assert.deepEqual(Tables.latex(model(), function (t) { return t.toUpperCase(); }), [
    '\\begin{center}', '\\begin{tabular}{lcr}', '\\toprule', 'NAME & ROLE & START \\\\', '\\midrule',
    'ADA & ENGINEER & 1843 \\\\', 'GRACE & ADMIRAL & 1952 \\\\', '\\bottomrule', '\\end{tabular}', '\\end{center}', ''
  ]);
});

test('plain text: a row a line, its cells parted by a bar', function () {
  assert.equal(Tables.text(model(), String), 'Name | Role | Start\nAda | Engineer | 1843\nGrace | Admiral | 1952');
});

test('words put over ghosted ones in a cell leave them, before what is typed; chosen alone they are changed (typing-fixes-3)', function () {
  var text = 'Say {~~never~~} now {~~or later~~} on';
  assert.deepEqual(Tables.putOver(text, 0, text.length, 'X'), { text: '{~~never~~}{~~or later~~}X', caret: 26 });
  assert.deepEqual(Tables.putOver(text, 2, 17, 'X'), { text: 'Sa{~~never~~}Xow {~~or later~~} on', caret: 14 });
  assert.deepEqual(Tables.putOver(text, 0, 8, 'X'), { text: '{~~never~~}X now {~~or later~~} on', caret: 12 }, 'one reached in part stays whole');
  assert.equal(Tables.putOver(text, 4, 15, 'X'), null);
  assert.equal(Tables.putOver(text, 6, 9, 'X'), null);
  assert.equal(Tables.putOver(text, 0, 4, 'X'), null);
});
