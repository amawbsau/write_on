// In place of Excalidraw's font subsetting (docs/adr/0043). Subsetting compiles WebAssembly and
// builds functions from strings, which the hosted app's Content-Security-Policy refuses, and
// rightly. So a drawing's SVG carries each face it uses whole, the same in every shape of the app.
export var Commands = { Subset: 'SUBSET' };

export function toBase64(buffer) {
  var bytes = new Uint8Array(buffer);
  var binary = '';
  for (var i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return Promise.resolve('data:font/woff2;base64,' + btoa(binary));
}

export function subsetToBase64(buffer) {
  return toBase64(buffer);
}

export function subsetToBinary(buffer) {
  return Promise.resolve(buffer);
}

export var WorkerUrl = undefined;
