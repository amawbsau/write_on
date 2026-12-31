/*
 * Write_On's Word (.docx) export (stream #187, core-split; ADR 0039): a draft's clean text as a genuine
 * OOXML file, zipped by bytes.js's stored zip. Pure: it reads the draft through core.js's document model
 * and returns bytes.
 */
(function (root) {
  'use strict';

  var Core = sibling('WriteOnCore', './core.js');
  var Notes = sibling('WriteOnNotes', './notes.js');
  var Links = sibling('WriteOnLinks', './links.js');
  var Formats = sibling('WriteOnFormats', './md-formats.js');
  var Bytes = sibling('WriteOnBytes', './bytes.js');
  var Tables = sibling('WriteOnTables', './tables.js');

  /** A module the page loads before this one, or, in Node, required. */
  function sibling(name, file) {
    return root[name] || require(file);
  }

  var XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  var REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
  var REL_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  var W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  var DEFAULT_SIZE = { width: 640, height: 420 };

  function escapeXml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  /* --------------------------------------------------------------------------
   * Images
   * ------------------------------------------------------------------------*/

  function pngSize(bytes) {
    if (bytes[0] !== 0x89 || bytes[1] !== 0x50) return null;
    var pw = ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0;
    var ph = ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0;
    return pw > 0 && ph > 0 ? { width: pw, height: ph } : null;
  }

  /** The size in a JPEG start-of-frame segment at pos, or null when it holds none. */
  function frameSize(bytes, pos) {
    var jh = (bytes[pos + 5] << 8) | bytes[pos + 6];
    var jw = (bytes[pos + 7] << 8) | bytes[pos + 8];
    return jw > 0 && jh > 0 ? { width: jw, height: jh } : null;
  }

  /** A JPEG's size from its first start-of-frame segment, or null. */
  function jpegSize(bytes) {
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    var pos = 2;
    while (pos + 9 < bytes.length && bytes[pos] === 0xff) {
      var marker = bytes[pos + 1];
      var segLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
      if (marker >= 0xc0 && marker <= 0xc3 && segLen >= 7) return frameSize(bytes, pos);
      if (segLen < 2) return null;
      pos += 2 + segLen;
    }
    return null;
  }

  function readImagePixelSize(mimeType, bytes) {
    if (!bytes || bytes.length < 24) return DEFAULT_SIZE;
    var size = mimeType === 'image/png' ? pngSize(bytes) : mimeType === 'image/jpeg' ? jpegSize(bytes) : null;
    return size || DEFAULT_SIZE;
  }

  function buildDocxDrawingXml(docPrId, rId, altText, cxEmu, cyEmu, picName) {
    return (
      '<w:r><w:drawing>' +
      '<wp:inline distT="0" distB="0" distL="0" distR="0">' +
      '<wp:extent cx="' + cxEmu + '" cy="' + cyEmu + '"/>' +
      '<wp:docPr id="' + docPrId + '" name="' + escapeXml(picName) + '" descr="' + escapeXml(altText || picName) + '"/>' +
      '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
      '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:nvPicPr><pic:cNvPr id="' + docPrId + '" name="' + escapeXml(picName) + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
      '<pic:blipFill><a:blip r:embed="' + rId + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
      '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cxEmu + '" cy="' + cyEmu + '"/></a:xfrm>' +
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
      '</pic:pic></a:graphicData></a:graphic>' +
      '</wp:inline></w:drawing></w:r>'
    );
  }

  var DOCX_IMAGE = /^image\/(png|jpeg|jpg)$/;

  /** A PNG or JPEG data URL's extension (jpeg for either JPEG) and bytes; null for any other image. */
  function docxImage(dataUri) {
    var image = Bytes.parseDataUrl(dataUri);
    var m = image && DOCX_IMAGE.exec(image.mimeType);
    return m ? { ext: m[1] === 'jpg' ? 'jpeg' : m[1], bytes: image.bytes } : null;
  }

  /** An image run's source: a stored image (wo-img://) resolves to its data URL and file name. */
  function imageSource(r, docImagesMap) {
    var src = r.src || '';
    var stored = src.indexOf('wo-img://') === 0 && docImagesMap ? docImagesMap[src.slice('wo-img://'.length)] : null;
    return stored && stored.dataUri ? { dataUri: stored.dataUri, filename: stored.filename || '' } : { dataUri: src, filename: '' };
  }

  /** The picture in Word, its file added to the collector; a placeholder in italics when it isn't a PNG or JPEG. */
  function imageRunXml(r, mediaCollector, docImagesMap) {
    var source = imageSource(r, docImagesMap);
    var image = docxImage(source.dataUri);
    if (!image) {
      var fallbackLabel = r.alt ? '[Image: ' + r.alt + ']' : '[Image]';
      return '<w:r><w:rPr><w:i/></w:rPr><w:t xml:space="preserve">' + escapeXml(fallbackLabel) + '</w:t></w:r>';
    }
    var dims = readImagePixelSize('image/' + image.ext, image.bytes);
    var idx = mediaCollector.items.length + 1;
    var rId = 'rId' + (2 + idx);
    var mediaName = 'media/image' + idx + '.' + image.ext;
    mediaCollector.exts[image.ext] = image.ext === 'png' ? 'image/png' : 'image/jpeg';
    mediaCollector.items.push({ rId: rId, path: 'word/' + mediaName, target: mediaName, data: image.bytes });
    var cx = Math.min(5300000, Math.max(1200000, dims.width * 9525));
    var cy = Math.round(cx * (dims.height / Math.max(1, dims.width)));
    return buildDocxDrawingXml(idx, rId, r.alt || source.filename || 'Image', cx, cy, source.filename || 'image' + idx + '.' + image.ext);
  }

  /* --------------------------------------------------------------------------
   * Runs
   * ------------------------------------------------------------------------*/

  /** A link run's relationship id in the Word file (its address kept for the relationships part), or '' when it isn't a safe link. */
  function docxLinkRel(mediaCollector, r) {
    var href = r.link ? Links.safeHref(r.href) : '';
    if (!href) return '';
    if (!mediaCollector.links) mediaCollector.links = [];
    mediaCollector.links.push(href);
    return 'rIdLink' + mediaCollector.links.length;
  }

  function mathRunXml(r) {
    return (
      '<w:r><w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/><w:i/>' + vertAlign(r.script) + '</w:rPr>' +
      '<w:t xml:space="preserve">' + escapeXml(r.text) + '</w:t></w:r>'
    );
  }

  /** A text run's marks, each present or not, in the order Word's files list them. */
  var RUN_MARKS = [
    ['bold', '<w:b/>'],
    ['italic', '<w:i/>'],
    ['strike', '<w:strike/>'],
    ['code', '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:shd w:val="clear" w:color="auto" w:fill="F2EFE9"/>']
  ];

  // Raised and lowered words (ADR 0096). Word wants this after every other mark a run here can have.
  var VERT_ALIGN = { sup: '<w:vertAlign w:val="superscript"/>', sub: '<w:vertAlign w:val="subscript"/>' };

  function vertAlign(script) {
    return script ? VERT_ALIGN[script] : '';
  }

  /** The formatting of a text run: the link style, then bold, italic, strike and code, then raised or lowered. */
  function runProperties(r, linkRel) {
    var marks = RUN_MARKS.filter(function (m) { return r[m[0]]; }).map(function (m) { return m[1]; }).join('') + vertAlign(r.script);
    if (!marks && !linkRel) return '';
    return '<w:rPr>' + (linkRel ? '<w:rStyle w:val="Hyperlink"/>' : '') + marks + '</w:rPr>';
  }

  /** Words in Word: `w` in its own marks and those of the run it is in. */
  function wordsXml(w, r, linkRel) {
    var marks = { script: w.script || r.script };
    RUN_MARKS.forEach(function (m) { marks[m[0]] = w[m[0]] || r[m[0]]; });
    return '<w:r>' + runProperties(marks, linkRel) + '<w:t xml:space="preserve">' + escapeXml(w.text) + '</w:t></w:r>';
  }

  function textRunXml(r, mediaCollector) {
    var linkRel = mediaCollector ? docxLinkRel(mediaCollector, r) : '';
    var runXml = (r.link ? Core.linkRuns(r) : [r]).map(function (w) { return wordsXml(w, r, linkRel); }).join('');
    return linkRel ? '<w:hyperlink r:id="' + linkRel + '" w:history="1">' + runXml + '</w:hyperlink>' : runXml;
  }

  function runXml(r, mediaCollector, docImagesMap) {
    if (r.hardBreak) return '<w:r><w:br/></w:r>';
    if (r.image && mediaCollector) return imageRunXml(r, mediaCollector, docImagesMap);
    if (r.math) return mathRunXml(r);
    return textRunXml(r, mediaCollector);
  }

  function renderDocxRuns(text, mediaCollector, docImagesMap) {
    var runs = Core.parseInlineRuns(text);
    if (runs.length === 0) return '<w:r><w:t xml:space="preserve"></w:t></w:r>';
    return runs.map(function (r) { return runXml(r, mediaCollector, docImagesMap); }).join('');
  }

  /** The Word relationships for the links collected while writing the body. */
  function docxLinkRels(links) {
    return (links || []).map(function (href, i) {
      return '<Relationship Id="rIdLink' + (i + 1) + '" Type="' + REL_TYPE + 'hyperlink" Target="' +
        escapeXml(href) + '" TargetMode="External"/>';
    }).join('');
  }

  /* --------------------------------------------------------------------------
   * Blocks
   * ------------------------------------------------------------------------*/

  /** A list's three levels in Word's numbering, each indented further (slice M2). */
  function docxListLevels(format, texts) {
    return texts.map(function (text, level) {
      return '<w:lvl w:ilvl="' + level + '"><w:start w:val="1"/><w:numFmt w:val="' + format + '"/><w:lvlText w:val="' + text +
        '"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="' + (540 + 360 * level) + '" w:hanging="270"/></w:pPr></w:lvl>';
    }).join('');
  }

  /** A code block in Word: one paragraph in the Code style, its lines kept by line breaks. */
  function docxCodeParagraph(text) {
    var lines = String(text).split('\n').map(function (line) {
      return '<w:t xml:space="preserve">' + escapeXml(line) + '</w:t>';
    });
    return '<w:p><w:pPr><w:pStyle w:val="Code"/></w:pPr><w:r>' + lines.join('<w:br/>') + '</w:r></w:p>';
  }

  var TABLE_WIDTH = 9360; // the page between its margins, in twentieths of a point
  var TABLE_EDGE = ' w:val="single" w:sz="4" w:space="0" w:color="B9B2A6"/>';
  var TABLE_BORDERS = '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(function (side) {
    return '<w:' + side + TABLE_EDGE;
  }).join('') + '</w:tblBorders>';

  /** A table's cell: one paragraph, the heading row's in the Table Heading style, aligned as its column is. */
  function docxCell(text, align, width, head, runsFor) {
    var jc = align ? '<w:jc w:val="' + align + '"/>' : '';
    return '<w:tc><w:tcPr><w:tcW w:w="' + width + '" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:pStyle w:val="' +
      (head ? 'TableHeading' : 'TableText') + '"/>' + jc + '</w:pPr>' + runsFor(text) + '</w:p></w:tc>';
  }

  /** A table in Word (ADR 0053): a real table the width of the page, its first row a heading row repeated on each page. */
  function docxTable(text, runsFor) {
    var model = Tables.parse(text);
    var width = Math.floor(TABLE_WIDTH / model.aligns.length);
    var grid = model.aligns.map(function () { return '<w:gridCol w:w="' + width + '"/>'; }).join('');
    var rows = model.rows.map(function (row, r) {
      var cells = row.map(function (cell, c) { return docxCell(cell, model.aligns[c], width, r === 0, runsFor); }).join('');
      return '<w:tr>' + (r === 0 ? '<w:trPr><w:tblHeader/></w:trPr>' : '') + cells + '</w:tr>';
    }).join('');
    return '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/>' + TABLE_BORDERS + '</w:tblPr><w:tblGrid>' + grid + '</w:tblGrid>' +
      rows + '</w:tbl>' + AFTER_TABLE;
  }

  // Word joins two tables with nothing between them, and wants a paragraph after a table that ends the file.
  var AFTER_TABLE = '<w:p><w:pPr><w:spacing w:after="0" w:line="120" w:lineRule="exact"/></w:pPr></w:p>';

  var RULE_PARAGRAPH =
    '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="8" w:color="D5CFC5"/></w:pBdr>' +
    '<w:spacing w:before="180" w:after="180"/></w:pPr></w:p>';

  function styledParagraph(styleId, runs) {
    return '<w:p><w:pPr><w:pStyle w:val="' + styleId + '"/></w:pPr>' + runs + '</w:p>';
  }

  /** A list item: the list's numbering, and for a numbered list its own numbering from its own start (slice M2). */
  function listParagraph(b, i, level, nums, lists, runs) {
    if (b.type === 'ol' && (nums[i].first || !lists.olNumAt[level])) {
      lists.extraOlNums.push({ id: 2 + lists.extraOlNums.length, level: level, start: nums[i].n });
      lists.olNumAt[level] = lists.extraOlNums[lists.extraOlNums.length - 1].id;
    }
    var numId = b.type === 'ul' ? 1 : lists.olNumAt[level];
    return '<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="' + level + '"/><w:numId w:val="' +
      numId + '"/></w:numPr></w:pPr>' + runs + '</w:p>';
  }

  /** One block as its paragraph. */
  function blockParagraph(b, i, nums, lists, runsFor) {
    if (b.type === 'code') return docxCodeParagraph(b.text);
    if (b.type === 'table') return docxTable(b.text, runsFor);
    if (b.type === 'hr') return RULE_PARAGRAPH;
    if (/^h[1-6]$/.test(b.type)) return styledParagraph('Heading' + b.type[1], runsFor(b.text));
    if (b.type === 'quote') return styledParagraph('Quote', runsFor(b.text));
    if (b.type === 'ul' || b.type === 'ol') return listParagraph(b, i, Formats.levelOf(b), nums, lists, runsFor(b.text));
    return styledParagraph('Normal', runsFor(b.text));
  }

  /* --------------------------------------------------------------------------
   * The parts of the file
   * ------------------------------------------------------------------------*/

  function contentTypesXml(mediaCollector, hasFootnotes) {
    var extra = Object.keys(mediaCollector.exts)
      .map(function (ext) { return '<Default Extension="' + ext + '" ContentType="' + mediaCollector.exts[ext] + '"/>'; })
      .join('');
    return XML_HEAD +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      extra +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
      (hasFootnotes ? Notes.DOCX_PART.contentType : '') +
      '</Types>';
  }

  var ROOT_RELS_XML = XML_HEAD + '<Relationships xmlns="' + REL_NS + '">' +
    '<Relationship Id="rId1" Type="' + REL_TYPE + 'officeDocument" Target="word/document.xml"/></Relationships>';

  function documentRelsXml(mediaCollector, hasFootnotes) {
    var imageRels = mediaCollector.items
      .map(function (m) { return '<Relationship Id="' + m.rId + '" Type="' + REL_TYPE + 'image" Target="' + m.target + '"/>'; })
      .join('');
    return XML_HEAD + '<Relationships xmlns="' + REL_NS + '">' +
      '<Relationship Id="rId1" Type="' + REL_TYPE + 'styles" Target="styles.xml"/>' +
      '<Relationship Id="rId2" Type="' + REL_TYPE + 'numbering" Target="numbering.xml"/>' +
      imageRels +
      docxLinkRels(mediaCollector.links) +
      (hasFootnotes ? Notes.DOCX_PART.relationship : '') +
      '</Relationships>';
  }

  var STYLES_XML =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults>' +
    '<w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:cs="Georgia"/><w:color w:val="1C1B18"/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="180" w:line="336" w:lineRule="auto"/></w:pPr></w:pPrDefault>' +
    '</w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
    '<w:pPr><w:keepNext/><w:spacing w:before="280" w:after="160" w:line="276" w:lineRule="auto"/></w:pPr>' +
    '<w:rPr><w:b/><w:sz w:val="44"/><w:szCs w:val="44"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
    '<w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120" w:line="288" w:lineRule="auto"/></w:pPr>' +
    '<w:rPr><w:b/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
    '<w:pPr><w:keepNext/><w:spacing w:before="200" w:after="100" w:line="300" w:lineRule="auto"/></w:pPr>' +
    '<w:rPr><w:b/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading4"><w:name w:val="heading 4"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
    '<w:pPr><w:keepNext/><w:spacing w:before="180" w:after="80"/></w:pPr><w:rPr><w:b/><w:i/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading5"><w:name w:val="heading 5"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
    '<w:pPr><w:keepNext/><w:spacing w:before="160" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading6"><w:name w:val="heading 6"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
    '<w:pPr><w:keepNext/><w:spacing w:before="160" w:after="80"/></w:pPr><w:rPr><w:i/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
    '<w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="12" w:color="C86D1F"/></w:pBdr><w:ind w:left="720"/><w:spacing w:before="140" w:after="180" w:line="336" w:lineRule="auto"/></w:pPr>' +
    '<w:rPr><w:i/><w:color w:val="4A4741"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
    '<w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F2EFE9"/><w:spacing w:before="120" w:after="180" w:line="260" w:lineRule="auto"/></w:pPr>' +
    '<w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="Table Text"/><w:basedOn w:val="Normal"/>' +
    '<w:pPr><w:spacing w:before="40" w:after="40"/></w:pPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="TableHeading"><w:name w:val="Table Heading"/><w:basedOn w:val="TableText"/>' +
    '<w:pPr><w:keepNext/></w:pPr><w:rPr><w:b/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/>' +
    '<w:pPr><w:ind w:left="540" w:hanging="270"/><w:spacing w:after="100" w:line="320" w:lineRule="auto"/></w:pPr></w:style>' +
    '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="1F5F99"/><w:u w:val="single"/></w:rPr></w:style>' +
    '</w:styles>';

  function numberingXml(extraOlNums) {
    var olNumDefs = (extraOlNums.length > 0 ? extraOlNums : [{ id: 2, level: 0, start: 1 }])
      .map(function (num) {
        return '<w:num w:numId="' + num.id + '"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="' + num.level +
          '"><w:startOverride w:val="' + num.start + '"/></w:lvlOverride></w:num>';
      })
      .join('');
    return XML_HEAD + '<w:numbering xmlns:w="' + W_NS + '">' +
      '<w:abstractNum w:abstractNumId="0">' + docxListLevels('bullet', ['\u2022', '\u25e6', '\u25aa']) + '</w:abstractNum>' +
      '<w:abstractNum w:abstractNumId="1">' + docxListLevels('decimal', ['%1.', '%2.', '%3.']) + '</w:abstractNum>' +
      '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>' +
      olNumDefs +
      '</w:numbering>';
  }

  function documentXml(bodyParagraphs) {
    return XML_HEAD +
      '<w:document xmlns:w="' + W_NS + '" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
      'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">' +
      '<w:body>' +
      bodyParagraphs.join('') +
      '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>' +
      '</w:body></w:document>';
  }

  /** The draft's clean blocks as Word paragraphs, with the numbering its lists need and the footnotes its notes make. */
  function bodyOf(doc, mediaCollector, footnotes) {
    var cleanBlocks = Core.resolveCleanBlocks(doc, { keepNotes: true, citations: 'text' });
    var docImagesMap = (doc && doc.meta && doc.meta.images) || {};
    function runsFor(text) {
      return Notes.docxRuns(text, function (t) { return renderDocxRuns(t, mediaCollector, docImagesMap); }, footnotes);
    }
    var nums = Formats.numbering(cleanBlocks);
    var lists = { olNumAt: [], extraOlNums: [] };
    var paragraphs = cleanBlocks.map(function (b, i) { return blockParagraph(b, i, nums, lists, runsFor); });
    if (paragraphs.length === 0) paragraphs.push(styledParagraph('Normal', ''));
    return { paragraphs: paragraphs, extraOlNums: lists.extraOlNums };
  }

  /** A draft as a Word file's bytes. */
  function exportDocxBytes(doc) {
    var mediaCollector = { items: [], exts: {} };
    var footnotes = [];
    var body = bodyOf(doc, mediaCollector, footnotes);
    var hasFootnotes = footnotes.length > 0;

    var zipEntries = [
      { name: '[Content_Types].xml', data: contentTypesXml(mediaCollector, hasFootnotes) },
      { name: '_rels/.rels', data: ROOT_RELS_XML },
      { name: 'word/_rels/document.xml.rels', data: documentRelsXml(mediaCollector, hasFootnotes) },
      { name: 'word/styles.xml', data: STYLES_XML },
      { name: 'word/numbering.xml', data: numberingXml(body.extraOlNums) },
      { name: 'word/document.xml', data: documentXml(body.paragraphs) }
    ];
    mediaCollector.items.forEach(function (mItem) {
      zipEntries.push({ name: mItem.path, data: mItem.data });
    });
    if (hasFootnotes) zipEntries.push({ name: Notes.DOCX_PART.path, data: Notes.docxFootnotesXml(footnotes) });

    return Bytes.buildStoredZip(zipEntries);
  }

  var WriteOnDocx = {
    exportDocxBytes: exportDocxBytes,
    escapeXml: escapeXml,
    readImagePixelSize: readImagePixelSize
  };

  root.WriteOnDocx = WriteOnDocx;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnDocx;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
