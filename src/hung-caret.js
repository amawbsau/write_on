/*
 * Write_On's caret at a full line (stream #420). A space typed there hangs past the text's column (`pre-wrap`), and
 * the browser's caret goes out with it, while the next letter will go to the line below. `break-spaces` would put
 * the caret there, but it moves words in paragraphs at rest; so the page wraps as it did, and the caret is drawn
 * where the letter will go (src/hung-caret-ui.js). This is the rule for where that is.
 */
(function (root) {
  'use strict';

  /** How far past the column a caret is before it counts: less is the rounding of a place. */
  var SLACK = 0.5;

  function startOfLine(column, align) {
    if (align === 'center') return (column.left + column.right) / 2;
    return align === 'right' || align === 'end' ? column.right - 2 : column.left;
  }

  /**
   * Where to draw a caret that has gone past `column` (its text box's content: left, right, bottom), from the
   * browser's caret (left, top, height) and the box's line height and alignment. Null while it is in the column.
   * `room` is the height the box lacks for that line.
   */
  function spot(caret, column, lineHeight, align) {
    if (caret.left <= column.right + SLACK) return null;
    var top = caret.top + lineHeight;
    return {
      left: startOfLine(column, align),
      top: top,
      height: caret.height,
      room: top + caret.height > column.bottom ? lineHeight : 0
    };
  }

  var WriteOnHungCaret = { spot: spot };

  root.WriteOnHungCaret = WriteOnHungCaret;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnHungCaret;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
