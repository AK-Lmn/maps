// Makes public/icon-512.png (512x512), the icon the Claude connector directory asks for, from the pin in the favicon.
// Needs rsvg-convert (librsvg) or, on macOS, sips:  bun scripts/make-icon.js
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" fill="#fff"/><g transform="translate(64 64) scale(16)"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" fill="#ea4335"/><circle cx="12" cy="10" r="2.8" fill="#fff"/></g></svg>`;
const out = new URL('../public/icon-512.png', import.meta.url).pathname;
const dir = mkdtempSync(join(tmpdir(), 'maps-icon-'));
const src = join(dir, 'icon.svg');
writeFileSync(src, svg);
let r = Bun.spawnSync(['rsvg-convert', '-w', '512', '-h', '512', '-o', out, src]);
if (r.exitCode !== 0) r = Bun.spawnSync(['sips', '-s', 'format', 'png', '-z', '512', '512', src, '--out', out]);
rmSync(dir, { recursive: true, force: true });
if (r.exitCode !== 0) throw new Error('need rsvg-convert or sips to render the icon');
console.log(`wrote ${out}`);
