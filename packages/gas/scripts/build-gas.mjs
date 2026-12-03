import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const gasRoot = path.resolve(__dirname, '..');
const distDir = path.join(gasRoot, 'dist');
const sidebarHtml = path.resolve(gasRoot, '../sidebar/dist/index.html');

fs.mkdirSync(distDir, { recursive: true });

// 1. Transpile Code.ts -> dist/Code.js keeping top-level Apps Script functions global
await esbuild.build({
  entryPoints: [path.join(gasRoot, 'src/Code.ts')],
  outfile: path.join(distDir, 'Code.js'),
  bundle: false,
  target: 'es2020',
  format: 'esm'
});

// 2. Copy appsscript.json manifest
fs.copyFileSync(
  path.join(gasRoot, 'appsscript.json'),
  path.join(distDir, 'appsscript.json')
);

// 3. Copy single-file Vite sidebar bundle -> dist/Sidebar.html
if (fs.existsSync(sidebarHtml)) {
  fs.copyFileSync(sidebarHtml, path.join(distDir, 'Sidebar.html'));
  console.log('Copied Sidebar.html into packages/gas/dist/');
} else {
  console.warn('Warning: sidebar/dist/index.html not found. Run npm run build:sidebar first.');
}

console.log('GAS build complete -> packages/gas/dist/');
