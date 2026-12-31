/*
 * Write_On Tables
 * A table in a draft (review of 23 December 2026, EN-04 C; docs/adr/0053): a Pandoc pipe table in
 * the working .md, kept as a block's text line for line, as a code block's is. Here: reading one
 * from the .md's lines, a table as { aligns, rows } with its header as row 0, writing it back, the
 * arithmetic of cells, rows and columns, and what each export makes of it. A cell's text is one
 * line of inline Markdown. Nothing here touches the page.
 */
(function (root) {
  'use strict';

  var MARKS = { '': '---', left: ':--', center: ':--:', right: '--:' };
  var LATEX_COLUMNS = { '': 'l', left: 'l', center: 'c', right: 'r' };

  /** The index of the } that closes the { at i, or -1. */
  function closingBrace(line, i) {
    var depth = 0;
    for (var j = i; j < line.length; j += 1) {
      if (line[j] === '{') depth += 1;
      else if (line[j] === '}') depth -= 1;
      if (depth === 0) return j;
    }
    return -1;
  }

  /**
   * A line as the pieces a pipe can't part: an escaped character, a braced take or ghost
   * ({a || >b}, {~~c~~}), a pipe, or one character.
   */
  function pieces(line) {
    var out = [];
    var i = 0;
    while (i < line.length) {
      var end = i + 1;
      if (line[i] === '\\' && i + 1 < line.length) end = i + 2;
      else if (line[i] === '{' && closingBrace(line, i) !== -1) end = closingBrace(line, i) + 1;
      out.push(line.slice(i, end));
      i = end;
    }
    return out;
  }

  /** A cell's text as typed: an escaped pipe is a pipe. */
  function unescapeCell(text) {
    return pieces(text.trim()).map(function (p) { return p === '\\|' ? '|' : p; }).join('');
  }

  /** A cell's text as the .md holds it: one line, its own pipes escaped. */
  function escapeCell(text) {
    var line = String(text == null ? '' : text).replace(/\s*\n\s*/g, ' ').trim();
    return pieces(line).map(function (p) { return p === '|' ? '\\|' : p; }).join('');
  }

  /** A row's cells, or null for a line with no pipe. The outer pipes are optional. */
  function rowCells(line) {
    if (String(line).indexOf('|') === -1) return null;
    var cells = [''];
    pieces(String(line).trim()).forEach(function (p) {
      if (p === '|') cells.push('');
      else cells[cells.length - 1] += p;
    });
    if (cells.length === 1) return null;
    if (!cells[0].trim()) cells.shift();
    if (cells.length && !cells[cells.length - 1].trim()) cells.pop();
    return cells.map(unescapeCell);
  }

  function alignOf(cell) {
    if (!/^:?-+:?$/.test(cell)) return null;
    var left = cell[0] === ':';
    var right = cell[cell.length - 1] === ':';
    if (left && right) return 'center';
    if (right) return 'right';
    return left ? 'left' : '';
  }

  /** The alignments a line of dashes gives its columns, or null when it isn't one. */
  function alignsOf(line) {
    var cells = line === undefined ? null : rowCells(line);
    if (!cells || !cells.length) return null;
    var aligns = cells.map(alignOf);
    return aligns.indexOf(null) === -1 ? aligns : null;
  }

  /** The table that starts at lines[i]: { text, next }, or null. */
  function readAt(lines, i) {
    var head = rowCells(lines[i]);
    var aligns = alignsOf(lines[i + 1]);
    if (!head || !aligns || !head.length || head.length !== aligns.length || alignsOf(lines[i])) return null;
    var next = i + 2;
    while (next < lines.length && lines[next].trim() && rowCells(lines[next])) next += 1;
    return { text: lines.slice(i, next).join('\n'), next: next };
  }

  function linesOf(text) {
    return String(text == null ? '' : text).replace(/\r\n/g, '\n').split('\n');
  }

  /** Whether the whole text is one table. */
  function isTable(text) {
    var lines = linesOf(text);
    var read = readAt(lines, 0);
    return Boolean(read) && read.next === lines.length;
  }

  /** A row with exactly n cells: filled out with empty ones, or its extra cells' words kept in the last. */
  function fit(cells, n) {
    var row = cells.slice(0, n - 1);
    if (cells.length >= n) row.push(cells.slice(n - 1).join(' | '));
    while (row.length < n) row.push('');
    return row;
  }

  /** A table's text as { aligns, rows }, row 0 its header. Text that is no table is one cell. */
  function parse(text) {
    var lines = linesOf(text);
    if (!isTable(text)) return { aligns: [''], rows: [[lines.join(' ').replace(/\s+/g, ' ').trim()]] };
    var aligns = alignsOf(lines[1]);
    var rows = [lines[0]].concat(lines.slice(2)).map(function (line) { return fit(rowCells(line), aligns.length); });
    return { aligns: aligns, rows: rows };
  }

  function rowLine(cells) {
    return '| ' + cells.map(escapeCell).join(' | ') + ' |';
  }

  /** A table as the .md holds it: a row a line, a space inside each pipe, the alignment in the dashes. */
  function serialize(model) {
    var dashes = '|' + model.aligns.map(function (a) { return MARKS[a]; }).join('|') + '|';
    return [rowLine(model.rows[0]), dashes].concat(model.rows.slice(1).map(rowLine)).join('\n');
  }

  function blanks(n) {
    return Array.from({ length: n }, function () { return ''; });
  }

  /** An empty table of `cols` columns: a header and `rows` rows. */
  function blank(cols, rows) {
    return { aligns: blanks(cols), rows: Array.from({ length: rows + 1 }, function () { return blanks(cols); }) };
  }

  function copy(model) {
    return { aligns: model.aligns.slice(), rows: model.rows.map(function (r) { return r.slice(); }) };
  }

  function setCell(model, r, c, text) {
    var out = copy(model);
    out.rows[r][c] = String(text);
    return out;
  }

  /**
   * A cell's words with `words` in place of those from one letter to another, the ghosted words among them left,
   * before what is typed: { text, caret }. null when there are none, or nothing else is chosen: then they are what is changed.
   */
  function putOver(text, from, to, words) {
    var InlineRuns = root.WriteOnInlineRuns || require('./inline-runs.js');
    var ghosts = Array.from(text.matchAll(/\{~~[\s\S]*?~~\}/g)).filter(function (m) {
      return m.index < to && m.index + m[0].length > from && InlineRuns.substitutionEnd(m[0], 0) === -1;
    });
    if (!ghosts.length) return null;
    var last = ghosts[ghosts.length - 1];
    var first = ghosts[0].index;
    var end = last.index + last[0].length;
    if (ghosts.length === 1 && from >= first && to <= end) return null;
    var before = text.slice(0, Math.min(from, first)) + ghosts.map(function (m) { return m[0]; }).join('') + words;
    return { text: before + text.slice(Math.max(to, end)), caret: before.length };
  }

  /** An empty row put at index `at`: never above the header, at most after the last row. */
  function addRow(model, at) {
    var out = copy(model);
    out.rows.splice(Math.max(1, Math.min(at, out.rows.length)), 0, blanks(out.aligns.length));
    return out;
  }

  function isBodyRow(model, r) {
    return r >= 1 && r < model.rows.length;
  }

  function removeRow(model, r) {
    var out = copy(model);
    if (isBodyRow(model, r)) out.rows.splice(r, 1);
    return out;
  }

  function moveRow(model, r, delta) {
    var out = copy(model);
    if (!isBodyRow(model, r) || !isBodyRow(model, r + delta)) return out;
    out.rows.splice(r + delta, 0, out.rows.splice(r, 1)[0]);
    return out;
  }

  function isColumn(model, c) {
    return c >= 0 && c < model.aligns.length;
  }

  /** An empty column put at index `at`. */
  function addColumn(model, at) {
    var out = copy(model);
    var c = Math.max(0, Math.min(at, out.aligns.length));
    out.aligns.splice(c, 0, '');
    out.rows.forEach(function (row) { row.splice(c, 0, ''); });
    return out;
  }

  /** The table without column c; its last column stays. */
  function removeColumn(model, c) {
    var out = copy(model);
    if (!isColumn(model, c) || model.aligns.length === 1) return out;
    out.aligns.splice(c, 1);
    out.rows.forEach(function (row) { row.splice(c, 1); });
    return out;
  }

  function moveColumn(model, c, delta) {
    var out = copy(model);
    if (!isColumn(model, c) || !isColumn(model, c + delta)) return out;
    [out.aligns].concat(out.rows).forEach(function (row) { row.splice(c + delta, 0, row.splice(c, 1)[0]); });
    return out;
  }

  function setAlign(model, c, align) {
    var out = copy(model);
    if (isColumn(model, c) && Object.prototype.hasOwnProperty.call(MARKS, align)) out.aligns[c] = align;
    return out;
  }

  /** The cell `delta` on from (r, c) in reading order: { r, c }, or null past either end. */
  function step(model, r, c, delta) {
    var cols = model.aligns.length;
    var at = r * cols + c + delta;
    if (at < 0 || at >= model.rows.length * cols) return null;
    return { r: Math.floor(at / cols), c: at % cols };
  }

  /** The cell of the table nearest (r, c). */
  function clamp(model, r, c) {
    return {
      r: Math.max(0, Math.min(r, model.rows.length - 1)),
      c: Math.max(0, Math.min(c, model.aligns.length - 1))
    };
  }

  function mapCells(model, fn) {
    return { aligns: model.aligns.slice(), rows: model.rows.map(function (row) { return row.map(fn); }) };
  }

  /** A table's text with each cell's text put through `fn`. */
  function map(text, fn) {
    return serialize(mapCells(parse(text), fn));
  }

  /** A table's words: a row a line, its cells as `strip` reads them. */
  function plain(text, strip) {
    return parse(text).rows.map(function (row) { return row.map(strip).join(' ').trim(); }).join('\n');
  }

  /** The table a typed row of pipes starts (`| Name | Role |` then Enter), or null. */
  function fromTyped(text) {
    var line = String(text == null ? '' : text).trim();
    var cells = /^\|.*\|$/.test(line) ? rowCells(line) : null;
    if (!cells || !cells.some(Boolean) || alignsOf(line)) return null;
    return serialize({ aligns: blanks(cells.length), rows: [cells, blanks(cells.length)] });
  }

  /** Rows of tab-separated cells, as a spreadsheet or a web page's table copies them, as a table; or null. */
  function fromTabbed(text) {
    var rows = linesOf(text).filter(function (l) { return l.trim(); }).map(function (l) { return l.split('\t'); });
    var cols = rows.length ? rows[0].length : 0;
    if (rows.length < 2 || cols < 2 || rows.some(function (r) { return r.length !== cols; })) return null;
    return serialize({ aligns: blanks(cols), rows: rows });
  }

  function plural(n, word) {
    return n + ' ' + word + (n === 1 ? '' : 's');
  }

  /** A table's name for a screen reader: its headings, or its width, and how many rows. */
  function label(model) {
    var heads = model.rows[0].filter(function (h) { return h.trim(); });
    var name = heads.length ? 'Table: ' + heads.join(', ') : 'Table, ' + plural(model.aligns.length, 'column');
    return name + '. ' + plural(model.rows.length - 1, 'row');
  }

  /* Exports ---------------------------------------------------------------- */

  function htmlRow(model, row, tag, inline) {
    return '<tr>' + row.map(function (cell, c) {
      var align = model.aligns[c] ? ' align="' + model.aligns[c] + '"' : '';
      return '<' + tag + align + '>' + inline(cell) + '</' + tag + '>';
    }).join('') + '</tr>';
  }

  /** A table in HTML: a real table inside a container that scrolls sideways; `inline` renders a cell's words. */
  function html(model, inline) {
    var lines = ['<div class="table-scroll">', '<table>', '<thead>', htmlRow(model, model.rows[0], 'th', inline), '</thead>'];
    if (model.rows.length > 1) {
      lines.push('<tbody>');
      model.rows.slice(1).forEach(function (row) { lines.push(htmlRow(model, row, 'td', inline)); });
      lines.push('</tbody>');
    }
    return lines.concat(['</table>', '</div>']).join('\n');
  }

  /** A table's LaTeX lines: a centred tabular with booktabs' three rules; `inline` renders a cell's words. */
  function latex(model, inline) {
    var rows = model.rows.map(function (row) { return row.map(inline).join(' & ') + ' \\\\'; });
    var columns = model.aligns.map(function (a) { return LATEX_COLUMNS[a]; }).join('');
    return ['\\begin{center}', '\\begin{tabular}{' + columns + '}', '\\toprule', rows[0], '\\midrule']
      .concat(rows.slice(1), ['\\bottomrule', '\\end{tabular}', '\\end{center}', '']);
  }

  /** A table where there are none (a LinkedIn post): a row a line, its cells parted by a bar. */
  function text(model, inline) {
    return model.rows.map(function (row) { return row.map(inline).join(' | '); }).join('\n');
  }

  var WriteOnTables = {
    readAt: readAt,
    isTable: isTable,
    rowCells: rowCells,
    parse: parse,
    serialize: serialize,
    blank: blank,
    setCell: setCell,
    putOver: putOver,
    addRow: addRow,
    removeRow: removeRow,
    moveRow: moveRow,
    addColumn: addColumn,
    removeColumn: removeColumn,
    moveColumn: moveColumn,
    setAlign: setAlign,
    step: step,
    clamp: clamp,
    map: map,
    plain: plain,
    fromTyped: fromTyped,
    fromTabbed: fromTabbed,
    label: label,
    html: html,
    latex: latex,
    text: text
  };

  root.WriteOnTables = WriteOnTables;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnTables;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
