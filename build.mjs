// Bundles src/ into one self-contained dist/index.html (works from any static host or from disk).
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const js = (await build({ entryPoints: ['src/main.js'], bundle: true, format: 'iife', write: false, charset: 'utf8' })).outputFiles[0].text;
const css = await readFile('src/styles.css', 'utf8');
const html = (await readFile('src/index.html', 'utf8'))
  .replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${css}\n</style>`)
  .replace('<script type="module" src="main.js"></script>', () => `<script>\n${js.replaceAll('</script', '<\\/script')}</script>`);
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', html);
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KB`);
