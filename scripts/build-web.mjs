/**
 * Gera a versão web em um único arquivo HTML (motor + bots + tela).
 * Uso: npm run build:web [caminho-de-saida]   (padrão: apps/web/dist/presidente.html)
 */
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] ?? resolve(root, 'apps/web/dist/presidente.html'));

const result = await build({
  entryPoints: [resolve(root, 'apps/web/src/main.ts')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  write: false,
  legalComments: 'none',
});

const js = (result.outputFiles[0]?.text ?? '').replace(/<\/script/gi, '<\\/script');
const html = readFileSync(resolve(root, 'apps/web/template.html'), 'utf8').replace('/*__BUNDLE__*/', () => js);

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`Gerado: ${out} (${(html.length / 1024).toFixed(0)} KB)`);
