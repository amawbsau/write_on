// The bundle's only `fetch` (docs/adr/0044): esbuild puts this in place of every free `fetch`
// in Excalidraw and its dependencies. It answers data: URLs (the embedded fonts) from their own
// bytes and refuses everything else, so no code in the bundle can reach the network.
function bytesOf(dataUrl) {
  var comma = dataUrl.indexOf(',');
  var head = dataUrl.slice(5, comma);
  var body = dataUrl.slice(comma + 1);
  if (!/;base64$/i.test(head)) return new TextEncoder().encode(decodeURIComponent(body));
  var binary = atob(body);
  var bytes = new Uint8Array(binary.length);
  for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function fetch(input) {
  var url = String(input && input.url ? input.url : input);
  if (!/^data:/i.test(url)) {
    return Promise.reject(new TypeError('Write_On drawing: nothing is fetched (' + url.slice(0, 80) + ')'));
  }
  var type = url.slice(5, url.indexOf(',')).split(';')[0] || 'application/octet-stream';
  return Promise.resolve(new Response(bytesOf(url), { status: 200, headers: { 'Content-Type': type } }));
}

/** The bundle's only XMLHttpRequest: none (the WebAssembly loaders name it and never need it). */
export function XMLHttpRequest() {
  throw new TypeError('Write_On drawing: nothing is fetched');
}
