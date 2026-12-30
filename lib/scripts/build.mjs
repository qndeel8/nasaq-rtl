// Writes nasaq-rtl.global.js, the plain <script> version of index.js. The
// extension and pages without a bundler use it. Run after editing index.js.
import { readFileSync, writeFileSync } from 'node:fs';

export function buildGlobal() {
  const source = readFileSync(new URL('../index.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const names = [...source.matchAll(/^export function (\w+)/gm)].map((m) => m[1]);
  // The copyright line goes first, so it stays with the file when copied.
  const [banner] = source.split('\n', 1);
  const body = source.slice(banner.length + 1).replace(/^export function /gm, 'function ');
  return `${banner}\n// Generated from index.js by scripts/build.mjs. Do not edit.\n(function () {\n'use strict';\n\n${body}\nglobalThis.NasaqRtl = { ${names.join(', ')} };\n})();\n`;
}

if (process.argv[1]?.endsWith('build.mjs')) {
  writeFileSync(new URL('../nasaq-rtl.global.js', import.meta.url), buildGlobal());
}
