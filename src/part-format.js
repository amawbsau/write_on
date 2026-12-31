/*
 * Write_On's formats on part of a line (stream #188, part-of-a-link)
 * A paragraph as its leaves: runs of words, each with what is round it (bold, italic, struck, raised or lowered, the link and
 * the new thought it is in) and whether it is chosen. A format or an address put on the chosen leaves, and
 * the leaves written as Markdown: a new thought outside struck words, struck words outside links, bold and
 * italic round a whole link or inside it. So part of a link made bold stays in the one link; struck, which
 * the app doesn't read inside a link's words, the link is in two, each part with the address. Pure.
 *
 * A leaf: { text } or { md } (kept whole: a take, an equation), `kind` ('' for words, 'mark' for an escaped
 * one, 'code', 'atom', 'token' for a take, ghost or note, 'break'), bold, italic, struck, chosen, `script` ('sup',
 * 'sub' or ''), and
 * link { id, href, bold, italic: what is round it }, thought { id }, code { id } or null.
 */
(function (root) {
  'use strict';

  var Emphasis = root.WriteOnEmphasis || require('./emphasis.js');
  var Formats = root.WriteOnFormats || require('./md-formats.js');
  var InlineRuns = root.WriteOnInlineRuns || require('./inline-runs.js');

  var THOUGHT_END = ']{.newthought}';

  function shows(leaf) { return leaf.kind !== 'token' && leaf.kind !== 'break' && (leaf.md !== undefined || leaf.text.trim() !== ''); }
  function isWords(leaf) { return shows(leaf) && (leaf.kind === '' || leaf.kind === 'mark'); }

  /** Whether every word of the leaves has the format; of leaves with no words, their code and equations. */
  function every(leaves, format) {
    var words = leaves.filter(isWords);
    if (!words.length) words = leaves.filter(shows);
    return words.length > 0 && words.every(function (leaf) { return leaf[format]; });
  }

  /** Whether the choice reaches words in a link, struck words or a new thought: what a format on it must keep. */
  function reaches(leaves) {
    return leaves.some(function (leaf) { return leaf.chosen && shows(leaf) && Boolean(leaf.link || leaf.struck || leaf.thought); });
  }

  /** What a format or an address can go round: no take, ghost or note; no ~ between ~~, a lowered word's among them, nor [ or ] in a link's words. */
  function takes(leaf, format) {
    if (leaf.kind === 'token' || leaf.kind === 'break') return false;
    var md = written(leaf) + (leaf.link ? leaf.link.href : '');
    if (format === 'struck') return leaf.script !== 'sub' && md.indexOf('~') === -1;
    return format !== 'link' || leaf.kind === '' || !/[[\]]/.test(md);
  }

  /** Whether every chosen word has the format. */
  function holds(leaves, format) { return every(leaves.filter(function (leaf) { return leaf.chosen; }), format); }

  /** The chosen leaves with `value` for the format ('bold', 'italic' or 'struck'), those that can take it. */
  function put(leaves, format, value) {
    return leaves.map(function (leaf) {
      if (!leaf.chosen || !takes(leaf, format)) return leaf;
      var next = Object.assign({}, leaf);
      next[format] = value;
      return next;
    });
  }

  /** The chosen leaves as one new link to `href`, out of any they were in. */
  function linked(leaves, href) { return put(leaves, 'link', { id: 'new', href: href }); }

  /** Whether two leaves side by side, one of them chosen, are parts of what was one link, or one new thought. */
  function wereOne(a, b, name) {
    return Boolean(a[name] && b[name]) && (a.chosen || b.chosen) && a[name].href === b[name].href;
  }

  /** The leaves with the parts of a link (or a new thought) that touch at the choice made one again. */
  function joined(leaves, name) {
    var was = null; // the part now being read, and the one it is made part of
    var now = null;
    return leaves.map(function (leaf, i) {
      if (leaf[name] !== was) {
        now = i > 0 && wereOne(leaves[i - 1], leaf, name) ? now : leaf[name];
        was = leaf[name];
      }
      var next = Object.assign({}, leaf);
      next[name] = now;
      return next;
    });
  }

  /** What two leaves side by side share when they are in the same one of `name`. */
  function key(leaf, name) {
    if (name === 'script') return leaf.script || '';
    return leaf[name] && leaf[name].id !== undefined ? leaf[name].id : Boolean(leaf[name]);
  }

  function groups(leaves, name) {
    return leaves.reduce(function (out, leaf) {
      var last = out[out.length - 1];
      if (last && key(last[0], name) === key(leaf, name)) last.push(leaf);
      else out.push([leaf]);
      return out;
    }, []);
  }

  function written(leaf) {
    if (leaf.md !== undefined) return leaf.md;
    return leaf.kind === 'mark' ? Formats.escapeMarks(leaf.text) : leaf.text;
  }

  function piece(leaf) {
    var out = { bold: leaf.bold, italic: leaf.italic };
    out[leaf.kind === '' ? 'text' : 'md'] = written(leaf);
    return out;
  }

  /** Whether a format goes round the link the leaves are in: when all its words have it, or, in a link not chosen, as it did. */
  function goesRound(leaves, format) {
    if (!every(leaves, format)) return false;
    return leaves.some(function (leaf) { return leaf.chosen; }) || Boolean(leaves[0].link[format]);
  }

  /** The leaves in one link: bold and italic go round it (where they `mayGoRound`), or inside. */
  function linkPieces(leaves, mayGoRound) {
    var round = { bold: mayGoRound && goesRound(leaves, 'bold'), italic: mayGoRound && goesRound(leaves, 'italic') };
    var inside = leaves.map(function (leaf) {
      return Object.assign({}, leaf, { bold: leaf.bold && !round.bold, italic: leaf.italic && !round.italic });
    });
    round.md = '[' + line(inside, 'script').replace(/([[\]])/g, '\\$1') + '](' + leaves[0].link.href + ')';
    return [round];
  }

  /** Struck words, the spaces at their edges outside the marks: one run, or one for each look where their marks can't touch. */
  function struckPieces(leaves) {
    var md = nested(leaves, 'link');
    if (md !== null) return struck(md);
    return pieces(leaves, 'link', false).reduce(function (out, p) { return out.concat(struck(plainly([p]))); }, []);
  }

  function struck(md) {
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(md);
    return [{ text: m[1] }, { md: m[2] && '~~' + m[2] + '~~' }, { text: m[3] }];
  }

  /** Raised or lowered words: bold and italic go round them when all have it, or inside. */
  function scriptPieces(leaves) {
    var round = { bold: every(leaves, 'bold'), italic: every(leaves, 'italic') };
    var inside = leaves.map(function (leaf) {
      return Object.assign({}, leaf, { bold: leaf.bold && !round.bold, italic: leaf.italic && !round.italic });
    });
    round.md = InlineRuns.writeScript(leaves[0].script, line(inside, 'code'));
    return [round];
  }

  function codePieces(leaves) {
    var text = leaves.map(function (leaf) { return leaf.text; }).join('');
    return [{ md: Formats.codeSpan(text), bold: every(leaves, 'bold'), italic: every(leaves, 'italic') }];
  }

  /** What holds words, the outermost first: how it is written, and what may be inside it. */
  var HOLDS = {
    struck: { write: struckPieces, inside: 'link' },
    link: { write: linkPieces, inside: 'script' },
    script: { write: scriptPieces, inside: 'code' },
    code: { write: codePieces }
  };

  /** The leaves as pieces for the standard writer, those in one of `name`, and in what may be inside it, as one; bold may go round a link or not. */
  function pieces(leaves, name, mayGoRound) {
    if (!name) return leaves.map(piece);
    return groups(leaves, name).reduce(function (out, group) {
      var held = group[0][name] && group.some(shows);
      return out.concat(held ? HOLDS[name].write(group, mayGoRound) : pieces(group, HOLDS[name].inside, mayGoRound));
    }, []);
  }

  /** The leaves in standard Markdown, bold round a whole link, or inside it where a word touches the link; null when neither reads back. */
  function nested(leaves, name) {
    var md = Emphasis.write(pieces(leaves, name, true), InlineRuns.INLINE_ATOMS);
    return md === null ? Emphasis.write(pieces(leaves, name, false), InlineRuns.INLINE_ATOMS) : md;
  }

  /** Pieces the standard writer can't give back as they are, each run in its own marks. */
  function plainly(list) {
    return list.map(function (p) {
      var md = p.md !== undefined ? p.md : p.text;
      var mark = (p.bold ? '**' : '') + (p.italic ? '*' : '');
      return md.trim() ? md.replace(/^(\s*)([\s\S]*?)(\s*)$/, function (_, lead, words, trail) { return lead + mark + words + mark + trail; }) : md;
    }).join('');
  }

  function line(leaves, name) {
    var md = nested(leaves, name);
    return md === null ? plainly(pieces(leaves, name, false)) : md;
  }

  /** A stretch of leaves no take, ghost or note is in: marks can't go across one. */
  function stretch(leaves) {
    return groups(leaves, 'thought').map(function (group) {
      var md = line(group, 'struck');
      return group[0].thought && md.trim() ? '[' + md + THOUGHT_END : md;
    }).join('');
  }

  /** The leaves as Markdown. */
  function write(leaves) {
    var whole = joined(joined(leaves, 'link'), 'thought').map(function (leaf) { return Object.assign({ token: leaf.kind === 'token' }, leaf); });
    return groups(whole, 'token').map(function (group) {
      return group[0].token ? group.map(written).join('') : stretch(group);
    }).join('');
  }

  var api = { reaches: reaches, holds: holds, put: put, linked: linked, write: write };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WriteOnPartFormat = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
