/*
 * Write_On's shown pictures (docs/adr/0083)
 * Which pictures of a draft the app draws. A draft is a file, and a picture in it can be named by
 * any address; the page loads nothing (CLAUDE.md, "Boundaries"), so it draws only the pictures the
 * draft holds as data. For any other it says in words where the picture is, with its address. The
 * draft, a save and an export keep the address as it is written. The one rule for every place that
 * draws a picture: the page, table cells, the references, the page preview, drawings and the Board.
 * Pure: an address in, what to show out.
 */
(function (root) {
  'use strict';

  var IMAGE_DATA = /^data:image\/[a-z0-9.+-]+[;,]/i;
  var WEB = /^(?:https?:)?\/\//i;
  var LOCAL = 'wo-img://';
  var ADDRESS_MAX = 200;

  function text(address) {
    return typeof address === 'string' ? address.trim() : '';
  }

  /** Whether a picture's address is the picture itself: data of an image type. */
  function drawable(address) {
    return IMAGE_DATA.test(text(address));
  }

  function shortened(address) {
    return address.length > ADDRESS_MAX ? address.slice(0, ADDRESS_MAX) + '…' : address;
  }

  function wordsFor(address) {
    if (!address || address.indexOf(LOCAL) === 0) return 'Missing image (' + address + ')';
    return (WEB.test(address) ? 'Picture on the web' : 'Picture outside this draft') + ', not loaded here: ' + shortened(address);
  }

  /** How a picture at this address is shown: { uri, words }, its data to draw, or '' and the words in its place. */
  function of(address) {
    return drawable(address) ? { uri: text(address), words: '' } : { uri: '', words: wordsFor(text(address)) };
  }

  var WriteOnShownImages = {
    drawable: drawable,
    of: of
  };

  root.WriteOnShownImages = WriteOnShownImages;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnShownImages;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
