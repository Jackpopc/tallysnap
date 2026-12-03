import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const excelRoot = path.resolve(__dirname, '..');
const distDir = path.join(excelRoot, 'dist');
const appDistDir = path.join(distDir, 'app');
const sidebarHtml = path.resolve(excelRoot, '../sidebar/dist/index.html');
const siteDir = path.resolve(excelRoot, '../site');

const origin = (process.env.TALLYSNAP_ORIGIN || 'https://tallysnap.netlify.app').replace(/\/+$/, '');

fs.mkdirSync(appDistDir, { recursive: true });

// 1. Copy single-file sidebar bundle and inject Office.js CDN script for Excel
if (fs.existsSync(sidebarHtml)) {
  let html = fs.readFileSync(sidebarHtml, 'utf8');
  const officeScript = '<script src="https://appsforoffice.microsoft.com/lib/1/hosted/office.js"></script>';
  if (!html.includes('appsforoffice.microsoft.com')) {
    html = html.replace('</head>', `  ${officeScript}\n  </head>`);
  }
  fs.writeFileSync(path.join(appDistDir, 'index.html'), html, 'utf8');
  console.log('Built Excel Taskpane app -> packages/excel/dist/app/index.html');
} else {
  console.warn('Warning: sidebar/dist/index.html not found. Run npm run build:sidebar first.');
}

// 2. Copy static site pages (landing, privacy, terms, support, icons) if present
if (fs.existsSync(siteDir)) {
  fs.cpSync(siteDir, distDir, { recursive: true });
  console.log('Copied static compliance & landing pages -> packages/excel/dist/');
}

// 3. Generate manifest.xml with resolved origin
const manifestTemplate = fs.readFileSync(path.join(excelRoot, 'manifest.xml'), 'utf8');
const resolvedManifest = manifestTemplate.replaceAll('__ORIGIN__', origin);
fs.writeFileSync(path.join(distDir, 'manifest.xml'), resolvedManifest, 'utf8');
console.log(`Generated Excel manifest.xml for origin: ${origin}`);
