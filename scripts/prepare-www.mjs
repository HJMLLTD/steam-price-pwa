// Copies frontend static assets into ./www for Capacitor Android packaging.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const www = path.join(root, 'www');

fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www, { recursive: true });

const FILES = [
  'index.html',
  'styles.css',
  'app.js',
  'local-api.js',
  'manifest.json',
  'icon.svg',
];

for (const f of FILES) {
  const src = path.join(root, f);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(www, f));
    console.log('Copied:', f);
  }
}
