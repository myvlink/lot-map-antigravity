import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const templatePath = path.join(ROOT, 'ui', 'index.html');
const entryPath = path.join(ROOT, 'ui', 'src', 'main.ts');
const distDir = path.join(ROOT, 'dist');
const outPath = path.join(distDir, 'app.html');

const result = await esbuild.build({
  entryPoints: [entryPath],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  minify: true,
  write: false,
});

const js = result.outputFiles[0].text;
const template = fs.readFileSync(templatePath, 'utf8');
// Prevent </script> inside bundled JS from breaking inline script tag
const safeJs = js.replace(/<\/script/gi, '<\\/script');
const html = template.replace('/*__INLINE_SCRIPT__*/', () => safeJs);

fs.mkdirSync(distDir, { recursive: true });
fs.writeFileSync(outPath, html, 'utf8');

const sizeKb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`Built ${outPath} (${sizeKb} KB)`);
