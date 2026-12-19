// Genera los íconos PNG de la PWA a partir del SVG (usa Chromium de Playwright).
// Uso: node scripts/generar-iconos.mjs
import { createRequire } from 'module';
import { writeFileSync } from 'fs';
import { iconoSVG } from './icono.svg.js';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const destino = new URL('../public/iconos/', import.meta.url);

const lista = [
  ['icono-192.png', 192, 1], ['icono-512.png', 512, 1],
  ['icono-maskable-192.png', 192, 0.72], ['icono-maskable-512.png', 512, 0.72],
  ['apple-touch-icon.png', 180, 0.86],
];
writeFileSync(new URL('icono.svg', destino), iconoSVG(1, true));
const b = await chromium.launch();
const p = await b.newPage({ deviceScaleFactor: 1 });
for (const [nombre, tam, escala] of lista) {
  await p.setViewportSize({ width: tam, height: tam });
  await p.setContent(`<html><body style="margin:0">${iconoSVG(escala).replace('<svg ', `<svg width="${tam}" height="${tam}" `)}</body></html>`);
  await p.screenshot({ path: new URL(nombre, destino).pathname, omitBackground: false });
}
await b.close();
console.log('Íconos generados');
