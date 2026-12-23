// Stands in for what the bundle leaves out (docs/adr/0044): the Mermaid converter and every
// locale but English.
export default {};
export function parseMermaidToExcalidraw() {
  return Promise.reject(new Error('Write_On drawing: Mermaid is not included'));
}
