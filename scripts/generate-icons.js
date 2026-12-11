'use strict';

var zlib = require('zlib');
var fs = require('fs');
var path = require('path');

var CRC_TABLE = (function () {
  var table = new Uint32Array(256);
  for (var n = 0; n < 256; n += 1) {
    var c = n;
    for (var k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  var c = 0xffffffff;
  for (var i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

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

function drawQuadBezier(rgba, size, x0, y0, cx, cy, x1, y1, radius, color) {
  var steps = 16;
  var px = x0;
  var py = y0;
  for (var i = 1; i <= steps; i += 1) {
    var t = i / steps;
    var u = 1 - t;
    var nx = u * u * x0 + 2 * u * t * cx + t * t * x1;
    var ny = u * u * y0 + 2 * u * t * cy + t * t * y1;
    drawSegment(rgba, size, px, py, nx, ny, radius, color);
    px = nx;
    py = ny;
  }
}

function getIconSvgString(variant) {
  if (variant === 'light' || variant === 'dark') {
    var isDark = variant === 'dark';
    var bg = isDark ? '#181715' : '#FAF8F5';
    var border = isDark ? '#3E3A33' : '#D8D1C5';
    var nib = isDark ? '#ECE8E1' : '#1C1B18';
    var accent = isDark ? '#E58E3C' : '#C86D1F';
    return (
      "<svg viewBox='0 0 512 512' width='512' height='512' xmlns='http://www.w3.org/2000/svg'>" +
      "<rect x='16' y='16' width='480' height='480' rx='108' fill='" + bg + "' stroke='" + border + "' stroke-width='12'/>" +
      "<path d='M 332 112 L 398 178 L 284 316 L 154 344 L 182 214 Z' fill='" + nib + "'/>" +
      "<path d='M 346 98 L 412 164' fill='none' stroke='" + accent + "' stroke-width='22' stroke-linecap='round'/>" +
      "<path d='M 260 244 L 154 344' fill='none' stroke='" + bg + "' stroke-width='10' stroke-linecap='round'/>" +
      "<circle cx='260' cy='244' r='18' fill='" + bg + "'/>" +
      "<path d='M 118 392 Q 152 358 186 392 T 254 392 T 322 392' fill='none' stroke='" + accent + "' stroke-width='22' stroke-linecap='round'/>" +
      "<circle cx='362' cy='392' r='12' fill='" + accent + "'/>" +
      "<circle cx='394' cy='392' r='9' fill='" + accent + "' fill-opacity='0.62'/>" +
      '</svg>'
    );
  }
  return (
    "<svg viewBox='0 0 512 512' width='512' height='512' xmlns='http://www.w3.org/2000/svg'>" +
    '<style>' +
    '.bg{fill:#FAF8F5;stroke:#D8D1C5}.nib{fill:#1C1B18}.cut{stroke:#FAF8F5}.hole{fill:#FAF8F5}.acc-s{stroke:#C86D1F}.acc-f{fill:#C86D1F}' +
    '@media (prefers-color-scheme:dark){.bg{fill:#181715;stroke:#3E3A33}.nib{fill:#ECE8E1}.cut{stroke:#181715}.hole{fill:#181715}.acc-s{stroke:#E58E3C}.acc-f{fill:#E58E3C}}' +
    '</style>' +
    "<rect class='bg' x='16' y='16' width='480' height='480' rx='108' stroke-width='12'/>" +
    "<path class='nib' d='M 332 112 L 398 178 L 284 316 L 154 344 L 182 214 Z'/>" +
    "<path class='acc-s' d='M 346 98 L 412 164' fill='none' stroke-width='22' stroke-linecap='round'/>" +
    "<path class='cut' d='M 260 244 L 154 344' fill='none' stroke-width='10' stroke-linecap='round'/>" +
    "<circle class='hole' cx='260' cy='244' r='18'/>" +
    "<path class='acc-s' d='M 118 392 Q 152 358 186 392 T 254 392 T 322 392' fill='none' stroke-width='22' stroke-linecap='round'/>" +
    "<circle class='acc-f' cx='362' cy='392' r='12'/>" +
    "<circle class='acc-f' cx='394' cy='392' r='9' fill-opacity='0.62'/>" +
    '</svg>'
  );
}

function getInlineSvgFaviconDataUri(variant) {
  return 'data:image/svg+xml,' + encodeURIComponent(getIconSvgString(variant));
}

/**
 * Rasterizes Option 2 ("Warm Paper & Fountain Nib") Write_On icon into a square RGBA PNG buffer.
 */
function generateIconPngBuffer(size, variant) {
  var isDark = variant === 'dark';
  var s = Math.max(16, Number(size) || 180);
  var scale = s / 512;
  var rgba = Buffer.alloc(s * s * 4);

  var paper = isDark ? [0x18, 0x17, 0x15] : [0xfa, 0xf8, 0xf5];
  var borderCol = isDark ? [0x3e, 0x3a, 0x33] : [0xd8, 0xd1, 0xc5];
  var ink = isDark ? [0xec, 0xe8, 0xe1] : [0x1c, 0x1b, 0x18];
  var accent = isDark ? [0xe5, 0x8e, 0x3c] : [0xc8, 0x6d, 0x1f];

  // Squircle background with subtle tactile border
  fillRoundedSquare(rgba, s, Math.max(0, 10 * scale), 108 * scale, borderCol, 255);
  var innerBg = Buffer.alloc(s * s * 4);
  fillRoundedSquare(innerBg, s, Math.max(1, 22 * scale), 96 * scale, paper, 255);
  for (var p = 0; p < innerBg.length; p += 4) {
    if (innerBg[p + 3] > 0) {
      var a = innerBg[p + 3] / 255;
      rgba[p] = Math.round(innerBg[p] * a + rgba[p] * (1 - a));
      rgba[p + 1] = Math.round(innerBg[p + 1] * a + rgba[p + 1] * (1 - a));
      rgba[p + 2] = Math.round(innerBg[p + 2] * a + rgba[p + 2] * (1 - a));
      rgba[p + 3] = Math.max(rgba[p + 3], innerBg[p + 3]);
    }
  }

  // Charcoal fountain-pen nib polygon
  fillPolygon(
    rgba,
    s,
    [
      [332 * scale, 112 * scale],
      [398 * scale, 178 * scale],
      [284 * scale, 316 * scale],
      [154 * scale, 344 * scale],
      [182 * scale, 214 * scale]
    ],
    ink
  );

  // Burnt-amber nib collar
  drawSegment(rgba, s, 346 * scale, 98 * scale, 412 * scale, 164 * scale, Math.max(0.9, 11 * scale), accent);

  // Nib breather hole + ink slit
  drawSegment(rgba, s, 260 * scale, 244 * scale, 154 * scale, 344 * scale, Math.max(0.65, 5 * scale), paper);
  fillCircle(rgba, s, 260 * scale, 244 * scale, Math.max(1.0, 18 * scale), paper, 1);

  // Flowing burnt-amber squiggle ink trail + 2 variation dots
  var sqR = Math.max(0.8, 11 * scale);
  drawQuadBezier(rgba, s, 118 * scale, 392 * scale, 152 * scale, 358 * scale, 186 * scale, 392 * scale, sqR, accent);
  drawQuadBezier(rgba, s, 186 * scale, 392 * scale, 220 * scale, 426 * scale, 254 * scale, 392 * scale, sqR, accent);
  drawQuadBezier(rgba, s, 254 * scale, 392 * scale, 288 * scale, 358 * scale, 322 * scale, 392 * scale, sqR, accent);
  fillCircle(rgba, s, 362 * scale, 392 * scale, Math.max(0.8, 12 * scale), accent, 1);
  fillCircle(rgba, s, 394 * scale, 392 * scale, Math.max(0.65, 9 * scale), accent, 0.62);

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
  getIconSvgString: getIconSvgString,
  getInlineSvgFaviconDataUri: getInlineSvgFaviconDataUri,
  generateIconPngBuffer: generateIconPngBuffer,
  generateIconIcoBuffer: generateIconIcoBuffer,
  ensureElectronIcons: ensureElectronIcons,
  getInlineTouchIconDataUri: getInlineTouchIconDataUri,
  writeIconsToDir: writeIconsToDir
};
