// Pruebas de la PWA: manifiesto, instalabilidad, caché sin internet, actualización silenciosa,
// y exportación en iPhone (menú Compartir) y Android (descarga) emulados.
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const servir = require('./servidor.cjs');
const RAIZ = path.join(__dirname, '..');
const TMP = path.join(__dirname, 'tmp');
const axeSrc = fs.readFileSync(require.resolve('axe-core/axe.min.js', { paths: [RAIZ] }), 'utf8');
let fallos = 0;
const ok = (c, m) => { console.log(`${c ? 'OK  ' : 'FALLA'} ${m}`); if (!c) fallos++; };
const estado = (p) => p.textContent('#estado');
const esperarEstado = (p, t, ms = 30000) => p.waitForFunction((x) => document.getElementById('estado').textContent.includes(x), t, { timeout: ms });
async function axe(p, nombre) {
  await p.addScriptTag({ content: axeSrc });
  const r = await p.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag2aaa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }));
  ok(r.violations.length === 0, `axe (${nombre}): ${r.violations.length} infracciones ${r.violations.map((v) => v.id).join(', ')}`);
}
async function cargarYAplicar(p, n) {
  await p.setInputFiles('#archivo', path.join(TMP, 'corta mono 48k.wav'));
  await esperarEstado(p, 'Canción cargada');
  await p.fill('#semitonos', String(n));
  await p.press('#semitonos', 'Enter');
  await esperarEstado(p, 'Listo');
}

(async () => {
  // Copia de dist para poder simular una versión nueva sin tocar la original.
  const sitio = fs.mkdtempSync(path.join(os.tmpdir(), 'sitio-'));
  fs.cpSync(path.join(RAIZ, 'dist'), sitio, { recursive: true });
  const srv = await servir(sitio, 4180);
  const URL_APP = 'http://localhost:4180/cambiar-tono/';
  const browser = await chromium.launch();

  // ---------- 1. Manifiesto, instalabilidad, sin internet ----------
  {
    const ctx = await browser.newContext({ acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => { console.log('ERROR JS', e.message); fallos++; });
    await p.goto(URL_APP);
    const cdp = await ctx.newCDPSession(p);
    const man = await cdp.send('Page.getAppManifest');
    const m = JSON.parse(man.data);
    ok(man.errors.length === 0 && m.name === 'Cambiar tono' && m.short_name === 'Cambiar tono' && m.lang === 'es' && m.display === 'standalone',
      `manifiesto válido en subcarpeta (${man.url})`);
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.reload();
    ok(await p.evaluate(() => !!navigator.serviceWorker.controller), 'el service worker controla la página');
    const inst = await cdp.send('Page.getInstallabilityErrors');
    ok(inst.installabilityErrors.length === 0, 'Chrome la considera instalable ' + JSON.stringify(inst.installabilityErrors));
    const iconos = await p.evaluate(async () => Promise.all(['iconos/icono-192.png', 'iconos/icono-512.png', 'iconos/icono-maskable-512.png', 'iconos/apple-touch-icon.png']
      .map(async (u) => { const i = new Image(); i.src = u; await i.decode(); return `${i.naturalWidth}`; })));
    ok(iconos.join() === '192,512,512,180', 'íconos: ' + iconos.join(', '));
    const enCache = await p.evaluate(async () => (await (await caches.open((await caches.keys())[0])).keys()).map((r) => r.url.replace(location.href, '')));
    ok(enCache.some((u) => /assets\/worker-.*\.js$/.test(u)), 'en caché (incluye el worker con SoundTouch y lamejs): ' + enCache.join(', '));

    await ctx.setOffline(true);
    await p.reload();
    ok((await p.title()) === 'Cambiar tono de canción', 'sin internet: la página abre');
    await cargarYAplicar(p, 7);
    ok((await estado(p)).startsWith('Listo. Tono cambiado en +7'), 'sin internet: carga y cambia el tono');
    await p.focus('#btn-wav');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.keyboard.press('Enter')]);
    ok(dl.suggestedFilename() === 'corta mono 48k (+7 semitonos).wav', 'sin internet: exporta ' + dl.suggestedFilename());
    await esperarEstado(p, 'Descarga iniciada');
    await ctx.setOffline(false);

    // ---------- 2. Actualización silenciosa ----------
    const swPath = path.join(sitio, 'sw.js');
    fs.writeFileSync(swPath, fs.readFileSync(swPath, 'utf8').replace(/const VERSION = '[^']+'/, "const VERSION = 'nueva-prueba'"));
    const antes = await p.evaluate(() => document.body.innerHTML);
    let dialogo = false; p.on('dialog', (d) => { dialogo = true; d.dismiss(); });
    await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); });
    await p.waitForFunction(async () => (await caches.keys()).join() === 'cambiar-tono-nueva-prueba', null, { timeout: 15000, polling: 300 });
    ok(true, 'la versión nueva se instaló sola y borró la caché anterior');
    ok(!dialogo && (await p.evaluate(() => document.body.innerHTML)) === antes, 'sin avisos ni cambios en pantalla durante la actualización');
    ok((await estado(p)).startsWith('Descarga iniciada') && await p.evaluate(() => !document.getElementById('btn-reproducir').hasAttribute('aria-disabled')),
      'la canción cargada y el estado del usuario siguen intactos');
    await ctx.close();
  }

  // ---------- 3. iPhone emulado: menú Compartir ----------
  {
    const ctx = await browser.newContext({ ...devices['iPhone 13'] });
    await ctx.addInitScript(() => {
      // Simula la Web Share API de Safari. modo: 'ok' | 'cancelar' | 'sinpermiso-una-vez'
      window.__compartidos = []; window.__modo = 'ok';
      navigator.canShare = (d) => !!(d && d.files && d.files.every((f) => /^audio\//.test(f.type)));
      navigator.share = async (d) => {
        const f = d.files[0];
        window.__compartidos.push(`${f.name}|${f.type}|${f.size}`);
        if (window.__modo === 'cancelar') throw new DOMException('cancelado', 'AbortError');
        if (window.__modo === 'sinpermiso-una-vez') { window.__modo = 'ok'; throw new DOMException('sin gesto', 'NotAllowedError'); }
      };
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => { console.log('ERROR JS', e.message); fallos++; });
    await p.goto(URL_APP);
    ok((await p.textContent('#btn-wav')) === 'Guardar o compartir WAV' && (await p.textContent('#btn-mp3')) === 'Guardar o compartir MP3',
      'iPhone: botones «Guardar o compartir WAV/MP3»');
    await cargarYAplicar(p, -4);
    await p.tap('#btn-wav');
    await esperarEstado(p, 'Listo. Se envió');
    const c = await p.evaluate(() => window.__compartidos);
    ok(/^corta mono 48k \(-4 semitonos\)\.wav\|audio\/wav\|\d+$/.test(c[0]) && +c[0].split('|')[2] > 200000, 'iPhone: comparte el archivo WAV: ' + c[0]);
    ok((await estado(p)) === 'Listo. Se envió «corta mono 48k (-4 semitonos).wav» a la opción que elegiste.', 'anuncio: ' + await estado(p));
    ok(await p.evaluate(() => document.activeElement.id === 'btn-wav'), 'el foco vuelve al botón');
    await p.evaluate(() => { window.__modo = 'cancelar'; });
    await p.tap('#btn-wav');
    await esperarEstado(p, 'Menú Compartir cerrado');
    ok(true, 'cancelar: ' + await estado(p));
    await p.evaluate(() => { window.__modo = 'sinpermiso-una-vez'; });
    await p.tap('#btn-mp3');
    await esperarEstado(p, 'El MP3 está listo');
    ok(true, 'MP3 tras preparar sin permiso: ' + await estado(p));
    await p.tap('#btn-mp3');
    await esperarEstado(p, 'Listo. Se envió');
    const c2 = await p.evaluate(() => window.__compartidos.at(-1));
    ok(/\(-4 semitonos\)\.mp3\|audio\/mpeg\|\d+$/.test(c2), 'segundo toque comparte el MP3: ' + c2);
    await axe(p, 'iPhone');
    await p.screenshot({ path: path.join(TMP, 'captura-iphone.png') });
    await ctx.close();
  }

  // ---------- 4. Android emulado: descarga ----------
  {
    const ctx = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true });
    const p = await ctx.newPage();
    await p.goto(URL_APP);
    ok((await p.textContent('#btn-wav')) === 'Exportar WAV', 'Android: botón «Exportar WAV» (descarga)');
    await cargarYAplicar(p, 2);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.tap('#btn-wav')]);
    ok(dl.suggestedFilename() === 'corta mono 48k (+2 semitonos).wav', 'Android: descarga ' + dl.suggestedFilename());
    await esperarEstado(p, 'Descarga iniciada');
    ok(true, 'anuncio: ' + await estado(p));
    await axe(p, 'Android');
    await ctx.close();
  }

  await browser.close();
  srv.close();
  console.log(fallos ? `\n${fallos} FALLOS` : '\nPWA: TODO OK');
  process.exit(fallos ? 1 : 0);
})();
