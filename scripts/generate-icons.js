'use strict';

var zlib = require('zlib');
var fs = require('fs');
var path = require('path');

// PNG's chunk checksum is the zip's CRC-32 (src/bytes.js).
var crc32 = require('../src/bytes.js').crc32;

function makeChunk(typeStr, dataBuf) {
  var typeBuf = Buffer.from(typeStr, 'ascii');
  var lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(dataBuf.length, 0);
  var crcInput = Buffer.concat([typeBuf, dataBuf]);
  var crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, dataBuf, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  var signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  var ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA color type
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  var stride = width * 4 + 1;
  var raw = Buffer.alloc(stride * height);
  for (var y = 0; y < height; y += 1) {
    raw[y * stride] = 0; // filter none
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }

  var compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

function blendPixel(rgba, size, x, y, r, g, b, alpha) {
  if (x < 0 || y < 0 || x >= size || y >= size || alpha <= 0) return;
  var idx = (y * size + x) * 4;
  var a = Math.max(0, Math.min(1, alpha));
  var inv = 1 - a;
  rgba[idx] = Math.round(r * a + rgba[idx] * inv);
  rgba[idx + 1] = Math.round(g * a + rgba[idx + 1] * inv);
  rgba[idx + 2] = Math.round(b * a + rgba[idx + 2] * inv);
  rgba[idx + 3] = Math.round(Math.min(255, rgba[idx + 3] + a * 255 * (1 - rgba[idx + 3] / 255)));
}

function drawSegment(rgba, size, x0, y0, x1, y1, radius, color) {
  var minX = Math.max(0, Math.floor(Math.min(x0, x1) - radius - 2));
  var maxX = Math.min(size - 1, Math.ceil(Math.max(x0, x1) + radius + 2));
  var minY = Math.max(0, Math.floor(Math.min(y0, y1) - radius - 2));
  var maxY = Math.min(size - 1, Math.ceil(Math.max(y0, y1) + radius + 2));
  var dx = x1 - x0;
  var dy = y1 - y0;
  var lenSq = dx * dx + dy * dy || 1;

  for (var y = minY; y <= maxY; y += 1) {
    for (var x = minX; x <= maxX; x += 1) {
      var t = Math.max(0, Math.min(1, ((x + 0.5 - x0) * dx + (y + 0.5 - y0) * dy) / lenSq));
      var px = x0 + t * dx;
      var py = y0 + t * dy;
      var dist = Math.hypot(x + 0.5 - px, y + 0.5 - py);
      if (dist <= radius + 0.85) {
        var cov = Math.max(0, Math.min(1, radius + 0.85 - dist));
        blendPixel(rgba, size, x, y, color[0], color[1], color[2], cov);
      }
    }
  }
}

function fillRoundedSquare(rgba, size, inset, radius, color, alphaVal) {
  var aVal = typeof alphaVal === 'number' ? alphaVal : 255;
  var half = size / 2;
  var limit = half - inset - radius;
  for (var y = 0; y < size; y += 1) {
    for (var x = 0; x < size; x += 1) {
      var px = Math.abs(x + 0.5 - half) - limit;
      var py = Math.abs(y + 0.5 - half) - limit;
      var sdf = Math.hypot(Math.max(px, 0), Math.max(py, 0)) + Math.min(Math.max(px, py), 0) - radius;
      if (sdf <= 0.7) {
        var cov = Math.max(0, Math.min(1, 0.7 - sdf));
        var idx = (y * size + x) * 4;
        rgba[idx] = color[0];
        rgba[idx + 1] = color[1];
        rgba[idx + 2] = color[2];
        rgba[idx + 3] = Math.round(cov * aVal);
      }
    }
  }
}

function fillCircle(rgba, size, cx, cy, radius, color, alphaScale) {
  var aScale = typeof alphaScale === 'number' ? alphaScale : 1;
  var minX = Math.max(0, Math.floor(cx - radius - 2));
  var maxX = Math.min(size - 1, Math.ceil(cx + radius + 2));
  var minY = Math.max(0, Math.floor(cy - radius - 2));
  var maxY = Math.min(size - 1, Math.ceil(cy + radius + 2));
  for (var y = minY; y <= maxY; y += 1) {
    for (var x = minX; x <= maxX; x += 1) {
      var dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (dist <= radius + 0.85) {
        var cov = Math.max(0, Math.min(1, radius + 0.85 - dist)) * aScale;
        blendPixel(rgba, size, x, y, color[0], color[1], color[2], cov);
      }
    }
  }
}

function pointInPolygon(px, py, pts) {
  var inside = false;
  for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    var xi = pts[i][0];
    var yi = pts[i][1];
    var xj = pts[j][0];
    var yj = pts[j][1];
    var intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function fillPolygon(rgba, size, pts, color) {
  var minX = size;
  var minY = size;
  var maxX = 0;
  var maxY = 0;
  pts.forEach(function (pt) {
    if (pt[0] < minX) minX = pt[0];
    if (pt[1] < minY) minY = pt[1];
    if (pt[0] > maxX) maxX = pt[0];
    if (pt[1] > maxY) maxY = pt[1];
  });
  var x0 = Math.max(0, Math.floor(minX) - 1);
  var y0 = Math.max(0, Math.floor(minY) - 1);
  var x1 = Math.min(size - 1, Math.ceil(maxX) + 1);
  var y1 = Math.min(size - 1, Math.ceil(maxY) + 1);
  var sub = 4;
  var totalSamples = sub * sub;
  for (var y = y0; y <= y1; y += 1) {
    for (var x = x0; x <= x1; x += 1) {
      var hits = 0;
      for (var sy = 0; sy < sub; sy += 1) {
        for (var sx = 0; sx < sub; sx += 1) {
          if (pointInPolygon(x + (sx + 0.5) / sub, y + (sy + 0.5) / sub, pts)) {
            hits += 1;
          }
        }
      }
      if (hits > 0) {
        blendPixel(rgba, size, x, y, color[0], color[1], color[2], hits / totalSamples);
      }
    }
  }
}

/*
 * The mark (the owner's N2, 28 December 2026): a fountain nib seen head-on, its slit cut through the
 * point, standing at the end of the line it has written. Drawn in a 64-unit box, the point at
 * (41, 50); src/template.html draws the top bar's logo from the same paths (tests/toolbar.e2e.test.js).
 * At 32 px and under the icon is drawn for the size: a bigger hole, no slit, a heavier line.
 */
var MARK = {
  nib: 'M 41 50 L 24.5 27 Q 22 15 31 8 L 51 8 Q 60 15 57.5 27 Z',
  line: 'M 5 57 C 10 52.5 16 52 22 54.5 C 28 57 34 55.5 41 50.5 L 42 53.5 C 36 60.5 28 62 21.5 59.5 C 16 57.5 11 58.5 6 61 Q 3.5 59.5 5 57 Z',
  slit: 'M 41 28 L 41 53',
  slitWidth: 3.2,
  outline: 3,
  hole: { cx: 41, cy: 25, r: 4.6 },
  smallHole: { cx: 41, cy: 25, r: 8 },
  // The small drawing's line is this much taller, measured from the nib's point.
  smallLineScale: 1.35,
  pointY: 50
};

// Where the 64-unit box sits on the 512-unit tile.
var MARK_AT = 80;
var MARK_SCALE = 5.5;
var SMALL_UP_TO = 32;

var PALETTES = {
  light: { bg: '#FAF8F5', border: '#D8D1C5', ink: '#1C1B18', accent: '#C86D1F' },
  dark: { bg: '#181715', border: '#3E3A33', ink: '#ECE8E1', accent: '#E58E3C' }
};

/** A point of the mark's box, in the pixels of an icon `size` wide. */
function markPoint(x, y, size) {
  var k = size / 512;
  return [(MARK_AT + MARK_SCALE * x) * k, (MARK_AT + MARK_SCALE * y) * k];
}

function curvePoint(p0, controls, p1, t) {
  var u = 1 - t;
  if (controls.length === 1) {
    return [0, 1].map(function (i) { return u * u * p0[i] + 2 * u * t * controls[0][i] + t * t * p1[i]; });
  }
  return [0, 1].map(function (i) {
    return u * u * u * p0[i] + 3 * u * u * t * controls[0][i] + 3 * u * t * t * controls[1][i] + t * t * t * p1[i];
  });
}

/** The corners of a closed path of M, L, Q, C and Z with absolute coordinates, its curves in 12 steps. */
function flattenPath(d) {
  var pairs = { M: 1, L: 1, Q: 2, C: 3 };
  var points = [];
  d.replace(/([MLQC])([^MLQCZ]*)/g, function (all, command, numbers) {
    var n = numbers.trim().split(/\s+/).map(Number);
    var at = [];
    for (var i = 0; i < pairs[command] * 2; i += 2) at.push([n[i], n[i + 1]]);
    var end = at.pop();
    var start = points[points.length - 1];
    for (var step = 1; at.length && step < 12; step += 1) points.push(curvePoint(start, at, end, step / 12));
    points.push(end);
    return all;
  });
  return points;
}

/** The mark's parts for one drawing: the regular one, or the small one. */
function markParts(small) {
  return {
    hole: small ? MARK.smallHole : MARK.hole,
    slit: !small,
    lineScale: small ? MARK.smallLineScale : 1
  };
}

function markSvg(parts, attrs) {
  var hole = parts.hole;
  var lineAt = parts.lineScale === 1 ? '' :
    " transform='translate(0 " + MARK.pointY + ') scale(1 ' + parts.lineScale + ') translate(0 -' + MARK.pointY + ")'";
  return (
    "<g transform='translate(" + MARK_AT + ' ' + MARK_AT + ') scale(' + MARK_SCALE + ")'>" +
    '<path ' + attrs.line + lineAt + " d='" + MARK.line + "'/>" +
    '<path ' + attrs.nib + " d='" + MARK.nib + "' stroke-width='" + MARK.outline + "' stroke-linejoin='round'/>" +
    (parts.slit ? '<path ' + attrs.slit + " d='" + MARK.slit + "' fill='none' stroke-width='" + MARK.slitWidth + "'/>" : '') +
    '<circle ' + attrs.hole + " cx='" + hole.cx + "' cy='" + hole.cy + "' r='" + hole.r + "'/>" +
    '</g>'
  );
}

function fixedSvg(palette, parts) {
  return (
    "<rect x='16' y='16' width='480' height='480' rx='108' fill='" + palette.bg + "' stroke='" + palette.border + "' stroke-width='12'/>" +
    markSvg(parts, {
      line: "fill='" + palette.accent + "'",
      nib: "fill='" + palette.ink + "' stroke='" + palette.ink + "'",
      slit: "stroke='" + palette.bg + "'",
      hole: "fill='" + palette.bg + "'"
    })
  );
}

function adaptiveSvg(parts) {
  var rules = function (p) {
    return '.bg{fill:' + p.bg + ';stroke:' + p.border + '}.nib{fill:' + p.ink + ';stroke:' + p.ink + '}.cut{stroke:' + p.bg + '}.hole{fill:' + p.bg + '}.acc-f{fill:' + p.accent + '}';
  };
  return (
    '<style>' + rules(PALETTES.light) + '@media (prefers-color-scheme:dark){' + rules(PALETTES.dark) + '}</style>' +
    "<rect class='bg' x='16' y='16' width='480' height='480' rx='108' stroke-width='12'/>" +
    markSvg(parts, { line: "class='acc-f'", nib: "class='nib'", slit: "class='cut'", hole: "class='hole'" })
  );
}

/** The icon as SVG: 'light', 'dark', or (no variant) one that follows the reader's scheme. `options.small` draws it for 32 px and under. */
function getIconSvgString(variant, options) {
  var parts = markParts(Boolean(options && options.small));
  var palette = PALETTES[variant];
  return (
    "<svg viewBox='0 0 512 512' width='512' height='512' xmlns='http://www.w3.org/2000/svg'>" +
    (palette ? fixedSvg(palette, parts) : adaptiveSvg(parts)) +
    '</svg>'
  );
}

/** A browser draws a tab's icon at 16 to 32 px: the small drawing. */
function getInlineSvgFaviconDataUri(variant) {
  return 'data:image/svg+xml,' + encodeURIComponent(getIconSvgString(variant, { small: true }));
}

function rgb(hex) {
  return [1, 3, 5].map(function (i) { return parseInt(hex.slice(i, i + 2), 16); });
}

/** The tile: a rounded square in the border's colour with the paper laid over it. */
function drawTile(rgba, s, palette) {
  var scale = s / 512;
  fillRoundedSquare(rgba, s, Math.max(0, 10 * scale), 108 * scale, rgb(palette.border), 255);
  var innerBg = Buffer.alloc(s * s * 4);
  fillRoundedSquare(innerBg, s, Math.max(1, 22 * scale), 96 * scale, rgb(palette.bg), 255);
  for (var p = 0; p < innerBg.length; p += 4) {
    if (innerBg[p + 3] > 0) {
      var a = innerBg[p + 3] / 255;
      rgba[p] = Math.round(innerBg[p] * a + rgba[p] * (1 - a));
      rgba[p + 1] = Math.round(innerBg[p + 1] * a + rgba[p + 1] * (1 - a));
      rgba[p + 2] = Math.round(innerBg[p + 2] * a + rgba[p + 2] * (1 - a));
      rgba[p + 3] = Math.max(rgba[p + 3], innerBg[p + 3]);
    }
  }
}

function drawMark(rgba, s, palette, parts) {
  var unit = (MARK_SCALE * s) / 512;
  var at = function (pt) { return markPoint(pt[0], pt[1], s); };
  var ink = rgb(palette.ink);
  var paper = rgb(palette.bg);

  var line = flattenPath(MARK.line).map(function (pt) {
    return at([pt[0], MARK.pointY + (pt[1] - MARK.pointY) * parts.lineScale]);
  });
  fillPolygon(rgba, s, line, rgb(palette.accent));

  var nib = flattenPath(MARK.nib).map(at);
  fillPolygon(rgba, s, nib, ink);
  nib.forEach(function (pt, i) {
    var next = nib[(i + 1) % nib.length];
    drawSegment(rgba, s, pt[0], pt[1], next[0], next[1], (MARK.outline / 2) * unit, ink);
  });

  if (parts.slit) {
    var slit = flattenPath(MARK.slit).map(at);
    drawSegment(rgba, s, slit[0][0], slit[0][1], slit[1][0], slit[1][1], Math.max(0.65, (MARK.slitWidth / 2) * unit), paper);
  }
  var hole = at([parts.hole.cx, parts.hole.cy]);
  fillCircle(rgba, s, hole[0], hole[1], parts.hole.r * unit, paper, 1);
}

/**
 * Rasterizes the drafti.ng icon (the head-on nib on warm paper) into a square RGBA PNG buffer.
 */
function generateIconPngBuffer(size, variant) {
  var s = Math.max(16, Number(size) || 180);
  var rgba = Buffer.alloc(s * s * 4);
  var palette = PALETTES[variant === 'dark' ? 'dark' : 'light'];
  drawTile(rgba, s, palette);
  drawMark(rgba, s, palette, markParts(s <= SMALL_UP_TO));
  return encodeRgbaPng(s, s, rgba);
}

function generateIconIcoBuffer() {
  var sizes = [16, 32, 48, 256];
  var frames = sizes.map(function (sz) {
    return { size: sz, data: generateIconPngBuffer(sz) };
  });
  var header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);

  var dirEntries = [];
  var offset = 6 + frames.length * 16;
  frames.forEach(function (f) {
    var entry = Buffer.alloc(16);
    var dim = f.size >= 256 ? 0 : f.size;
    entry[0] = dim;
    entry[1] = dim;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(f.data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += f.data.length;
    dirEntries.push(entry);
  });

  return Buffer.concat(
    [header].concat(dirEntries).concat(frames.map(function (f) { return f.data; }))
  );
}

function ensureElectronIcons(electronDir) {
  var targetDir = electronDir || path.resolve(__dirname, '..', 'electron');
  fs.mkdirSync(targetDir, { recursive: true });
  var pngPath = path.join(targetDir, 'icon.png');
  var icoPath = path.join(targetDir, 'icon.ico');
  fs.writeFileSync(pngPath, generateIconPngBuffer(256));
  fs.writeFileSync(icoPath, generateIconIcoBuffer());
  return { pngPath: pngPath, icoPath: icoPath };
}

function getInlineTouchIconDataUri() {
  return 'data:image/png;base64,' + generateIconPngBuffer(180).toString('base64');
}

function writeIconsToDir(iconsDir) {
  fs.mkdirSync(iconsDir, { recursive: true });
  var targets = [
    { name: 'apple-touch-icon.png', size: 180 },
    { name: 'icon-192.png', size: 192 },
    { name: 'icon-512.png', size: 512 }
  ];
  targets.forEach(function (t) {
    fs.writeFileSync(path.join(iconsDir, t.name), generateIconPngBuffer(t.size));
  });
  return targets.map(function (t) {
    return path.join(iconsDir, t.name);
  });
}

module.exports = {
  MARK: MARK,
  markPoint: markPoint,
  getIconSvgString: getIconSvgString,
  getInlineSvgFaviconDataUri: getInlineSvgFaviconDataUri,
  generateIconPngBuffer: generateIconPngBuffer,
  generateIconIcoBuffer: generateIconIcoBuffer,
  ensureElectronIcons: ensureElectronIcons,
  getInlineTouchIconDataUri: getInlineTouchIconDataUri,
  writeIconsToDir: writeIconsToDir
};
