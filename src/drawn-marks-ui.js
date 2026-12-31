/*
 * Write_On's marks drawn on the page (ADR 0037): what drawing an SVG over a paragraph's words
 * needs, measuring its text and gutter and adding a path. A UI part: app.js builds the app context
 * and calls install(app) once, before the parts that draw (Show me, src/lab-findings-ui.js).
 */
(function (root) {
  'use strict';

  /** The part. Returns the helpers app.js puts in the app context. */
  function install() {
    var SVG_NS = 'http://www.w3.org/2000/svg';

    /** A paragraph's text nodes, in order. */
    function textNodesOf(node) {
      var walker = document.createTreeWalker(node, 4);
      var out = [];
      while (walker.nextNode()) out.push(walker.currentNode);
      return out;
    }

    function relRect(r, origin) {
      return { left: r.left - origin.left, top: r.top - origin.top, right: r.right - origin.left, bottom: r.bottom - origin.top };
    }

    /**
     * The left of whatever stands left of a paragraph's text (CM7b, 4A): its handle or takes counter
     * in the gutter, its list bullet or number, else the text itself; relative to origin.
     */
    function gutterLeft(editable, origin) {
      var parts = editable.closest('.wo-block').querySelectorAll('.wo-block-gutter > *, .wo-list-marker');
      return Array.prototype.reduce.call(parts, function (left, part) {
        var r = part.getBoundingClientRect();
        return r.width > 0 ? Math.min(left, r.left - origin.left) : left;
      }, editable.getBoundingClientRect().left - origin.left);
    }

    /** A path of class className added to svg. */
    function svgPath(svg, d, className) {
      var path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('class', className);
      svg.appendChild(path);
    }

    return {
      SVG_NS: SVG_NS,
      textNodesOf: textNodesOf,
      relRect: relRect,
      gutterLeft: gutterLeft,
      svgPath: svgPath
    };
  }

  root.WriteOnDrawnMarksUi = { install: install };
})(globalThis);
