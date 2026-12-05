/**
 * Gera release/presidente-server.cjs: UM arquivo com a mesa inteira (servidor + página do jogo).
 * Para rodar no Android (Termux) ou em qualquer computador com Node.js: node presidente-server.cjs
 * Uso: npm run build:server
 */
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] ?? resolve(root, 'release/presidente-server.cjs'));

// 1) página do jogo (HTML único)
const web = await build({
  entryPoints: [resolve(root, 'apps/web/src/main.ts')],
  bundle: true, minify: true, format: 'iife', target: 'es2020', write: false, legalComments: 'none',
});
const js = (web.outputFiles[0]?.text ?? '').replace(/<\/script/gi, '<\\/script');
const page = readFileSync(resolve(root, 'apps/web/template.html'), 'utf8').replace('/*__BUNDLE__*/', () => js);

// 2) servidor, com a página embutida
const srv = await build({
  entryPoints: [resolve(root, 'apps/server/src/main.ts')],
  bundle: true, minify: true, platform: 'node', format: 'cjs', target: 'node18', write: false, legalComments: 'none',
  external: ['bufferutil', 'utf-8-validate'],
  define: { __PAGE__: JSON.stringify(page) },
});
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, '#!/usr/bin/env node\n' + (srv.outputFiles[0]?.text ?? ''));
console.log(`Gerado: ${out} (${(srv.outputFiles[0].text.length / 1024).toFixed(0)} KB)`);
