// Tipos mínimos de node:fs para los tests (el proyecto no depende de @types/node).
declare module 'node:fs' {
  export function readFileSync(path: URL): Uint8Array;
  export function readFileSync(path: URL, encoding: 'utf8'): string;
}
