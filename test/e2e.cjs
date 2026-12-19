// Prueba de punta a punta: accesibilidad (axe), uso solo con teclado, +12/-12 y duración exportada.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const URL_APP = process.argv[2] || 'http://localhost:4173/';
const TMP = path.join(__dirname, 'tmp');
const axeSrc = fs.readFileSync(require.resolve('axe-core/axe.min.js', { paths: [path.join(__dirname, '..')] }), 'utf8');

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'OK  ' : 'FALLA'} ${msg}`); if (!cond) fallos++; };

function sondear(file) { // duración y frecuencia dominante con ffprobe/ffmpeg
  const d = parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString());
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', '5', '-t', '4', '-i', file, '-ac', '1', '-ar', '44100', '-f', 'f32le', '-']);
  const a = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
  let c = 0; for (let i = 1; i < a.length; i++) if (a[i - 1] < 0 && a[i] >= 0) c++;
  return { dur: d, freq: c / 4 };
}
const foco = (p) => p.evaluate(() => document.activeElement.id);
const estado = (p) => p.evaluate(() => document.getElementById('estado').textContent);
const alerta = (p) => p.evaluate(() => document.getElementById('alerta').textContent);
async function esperarEstado(p, texto, ms = 30000) {
  await p.waitForFunction((t) => document.getElementById('estado').textContent.includes(t), texto, { timeout: ms });
}
async function axe(p, nombre) {
  await p.addScriptTag({ content: axeSrc });
  const r = await p.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag2aaa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }));
  ok(r.violations.length === 0, `axe (${nombre}): ${r.violations.length} infracciones ${r.violations.map((v) => v.id + ':' + v.nodes.map(n=>n.target).join('|')).join(', ')}`);
}
async function cargar(p, archivo) {
  // Chromium sin interfaz a veces ignora la apertura del diálogo; se reintenta la tecla.
  let fc = null;
  for (let i = 0; i < 6 && !fc; i++) {
    await p.evaluate(() => document.getElementById('archivo').focus());
    fc = await Promise.all([p.waitForEvent('filechooser', { timeout: 2000 }), p.keyboard.press(i % 2 ? 'Space' : 'Enter')])
      .then(([f]) => f).catch(() => null);
  }
  ok(!!fc, 'el selector de archivos se abre con el teclado');
  await fc.setFiles(path.join(TMP, archivo));
  await esperarEstado(p, 'Canción cargada');
}
async function aplicar(p, valor, esperado) {
  await p.evaluate(() => document.getElementById('semitonos').focus());
  await p.keyboard.press('Control+A');
  await p.keyboard.type(valor);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(150);
  const desact = await p.evaluate(() => ['btn-reproducir', 'btn-inicio', 'btn-wav', 'btn-mp3'].every((id) => document.getElementById(id).getAttribute('aria-disabled') === 'true'));
  ok(desact, `"${valor}": botones con aria-disabled durante el proceso (estado: "${await estado(p)}")`);
  await esperarEstado(p, 'Listo');
  const e = await estado(p);
  ok(e === esperado, `anuncio: "${e}"`);
}
async function exportar(p, id) {
  await p.evaluate((i) => document.getElementById(i).focus(), id);
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.keyboard.press('Enter')]);
  const destino = path.join(TMP, 'salida-' + dl.suggestedFilename());
  await dl.saveAs(destino);
  return { nombre: dl.suggestedFilename(), destino };
}

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 420, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { console.log('ERROR JS', e.message); fallos++; });
  await p.goto(URL_APP);
  await axe(p, 'inicio');

  // Orden de tabulación
  const orden = [];
  for (let i = 0; i < 7; i++) { await p.keyboard.press('Tab'); orden.push(await foco(p)); }
  ok(orden.join() === 'archivo,semitonos,btn-aplicar,btn-reproducir,btn-inicio,btn-wav,btn-mp3',
    'orden de Tab: ' + orden.join(' → '));

  // Botón desactivado antes de cargar
  await p.evaluate(() => document.getElementById('btn-reproducir').focus());
  await p.keyboard.press('Space');
  await esperarEstado(p, 'Primero sube una canción');
  ok(true, 'aviso al usar un botón desactivado: "' + await estado(p) + '"');

  // Cargar
  await cargar(p, 'la440 estereo.wav');
  ok((await estado(p)) === 'Canción cargada: la440 estereo.wav, duración 20 segundos.', 'anuncio de carga: "' + await estado(p) + '"');
  ok((await foco(p)) === 'semitonos', 'el foco pasa al campo de semitonos');
  await axe(p, 'canción cargada');

  // Errores
  for (const malo of ['20', 'abc', '', '1.5']) {
    await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
    if (malo) await p.keyboard.type(malo);
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.getElementById('alerta').textContent.length > 0);
    ok((await alerta(p)) === 'Error: escribe un número entre -12 y 12.' && (await foco(p)) === 'semitonos'
      && await p.evaluate(() => document.getElementById('semitonos').getAttribute('aria-invalid') === 'true'),
      `valor inválido "${malo}": error asertivo, foco en el campo, aria-invalid`);
  }
  await axe(p, 'con error');

  // Aplicar con el botón (Tab + Espacio)
  await p.keyboard.press('Control+A'); await p.keyboard.type('3');
  await p.keyboard.press('Tab'); await p.keyboard.press('Space');
  await esperarEstado(p, 'Listo');
  ok((await estado(p)) === 'Listo. Tono cambiado en +3 semitonos (equivale a 1 tono y medio).', 'botón Aplicar tono: "' + await estado(p) + '"');

  // Reproducir / Pausar
  await p.keyboard.press('Tab'); // Reproducir
  await p.keyboard.press('Space');
  await esperarEstado(p, 'Reproduciendo');
  let txt = await p.evaluate(() => { const b = document.getElementById('btn-reproducir'); return b.textContent + '|' + b.getAttribute('aria-label'); });
  ok(txt === 'Pausar|Pausar', 'al reproducir el botón dice: ' + txt);
  await p.waitForTimeout(400);
  await p.keyboard.press('Enter');
  await esperarEstado(p, 'Pausado');
  txt = await p.evaluate(() => { const b = document.getElementById('btn-reproducir'); return b.textContent + '|' + b.getAttribute('aria-label'); });
  ok(txt === 'Reproducir|Reproducir', 'al pausar el botón dice: ' + txt);
  await p.keyboard.press('Tab'); await p.keyboard.press('Enter');
  await esperarEstado(p, 'Reproduciendo desde el inicio');
  ok((await p.evaluate(() => document.getElementById('reproductor').currentTime)) < 0.5, 'reproducir desde el inicio arranca en 0 s');

  const orig = sondear(path.join(TMP, 'la440 estereo.wav'));
  for (const [v, anuncio, nombreEsperado, fEsp] of [
    ['+12', 'Listo. Tono cambiado en +12 semitonos (equivale a 6 tonos, una octava).', 'la440 estereo (+12 semitonos).wav', 880],
    ['-12', 'Listo. Tono cambiado en -12 semitonos (equivale a 6 tonos, una octava).', 'la440 estereo (-12 semitonos).wav', 220],
    ['−1', 'Listo. Tono cambiado en -1 semitono (equivale a medio tono).', 'la440 estereo (-1 semitono).wav', 415.3],
  ]) {
    await aplicar(p, v, anuncio);
    const { nombre, destino } = await exportar(p, 'btn-wav');
    ok(nombre === nombreEsperado, 'nombre exportado: ' + nombre);
    await esperarEstado(p, 'Descarga iniciada');
    ok(true, 'anuncio: ' + await estado(p));
    const r = sondear(destino);
    ok(Math.abs(r.dur - orig.dur) < 1e-6, `duración WAV ${r.dur} s = original ${orig.dur} s`);
    ok(Math.abs(r.freq - fEsp) < 2, `frecuencia ${r.freq} Hz (esperada ${fEsp})`);
  }
  // MP3 (en -1)
  const mp3 = await exportar(p, 'btn-mp3');
  const rm = sondear(mp3.destino);
  ok(mp3.nombre === 'la440 estereo (-1 semitono).mp3', 'nombre MP3: ' + mp3.nombre);
  ok(Math.abs(rm.dur - orig.dur) < 0.1, `duración MP3 ${rm.dur} s ≈ ${orig.dur} s (el MP3 añade relleno de códec de milisegundos)`);
  ok(Math.abs(rm.freq - 415.3) < 2, `frecuencia MP3 ${rm.freq} Hz`);

  // Otros formatos
  for (const f of ['la440.mp3', 'la440.ogg', 'la440.m4a']) {
    try { await p.setInputFiles('#archivo', path.join(TMP, f)); await esperarEstado(p, 'Canción cargada: ' + f); ok(true, 'carga ' + f + ': ' + await estado(p)); }
    catch { ok(false, 'carga ' + f + ' (estado: ' + await estado(p) + ' / ' + await alerta(p) + ')'); }
  }

  // Archivo corto mono 48 kHz: duración y "Reproducción terminada"
  await p.setInputFiles('#archivo', path.join(TMP, 'corta mono 48k.wav')); await esperarEstado(p, 'Canción cargada: corta');
  await aplicar(p, '5', 'Listo. Tono cambiado en +5 semitonos (equivale a 2 tonos y medio).');
  const corta = await exportar(p, 'btn-wav');
  ok(Math.abs(sondear(corta.destino).dur - 2.5) < 1e-4, 'mono 48 kHz: duración exportada ' + sondear(corta.destino).dur + ' s = 2.5 s');
  await p.evaluate(() => document.getElementById('btn-inicio').focus());
  await p.keyboard.press('Enter');
  await esperarEstado(p, 'Reproducción terminada', 10000);
  ok(true, 'al terminar se anuncia "Reproducción terminada"');
  ok((await p.evaluate(() => document.getElementById('btn-reproducir').textContent)) === 'Reproducir', 'el botón vuelve a "Reproducir"');

  // Archivo inválido
  fs.writeFileSync(path.join(TMP, 'no-audio.mp3'), 'esto no es audio');
  await p.setInputFiles('#archivo', path.join(TMP, 'no-audio.mp3'));
  await p.waitForFunction(() => document.getElementById('alerta').textContent.length > 0);
  ok((await foco(p)) === 'archivo' && (await estado(p)) === '', 'archivo inválido: ' + await alerta(p));
  ok(await p.evaluate(() => !document.getElementById('btn-reproducir').hasAttribute('aria-disabled')), 'tras el error se conserva la canción anterior');

  // Foco visible: grosor del contorno
  await p.evaluate(() => document.getElementById('btn-aplicar').focus());
  const o = await p.evaluate(() => getComputedStyle(document.activeElement).outlineWidth);
  ok(parseFloat(o) >= 4, 'contorno de foco ' + o);
  const tam = await p.evaluate(() => [...document.querySelectorAll('button,input')].map((e) => { const r = e.getBoundingClientRect(); return [e.id, Math.round(r.width), Math.round(r.height)]; }));
  ok(tam.every(([, w, h]) => w >= 48 && h >= 48), 'tamaño de controles ≥ 48×48: ' + JSON.stringify(tam));
  await p.screenshot({ path: path.join(TMP, 'captura.png'), fullPage: true });
  await browser.close();
  console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO OK');
  process.exit(fallos ? 1 : 0);
})();
