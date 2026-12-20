// Interfaz accesible para cambiar el tono de una canción.
const $ = (id) => document.getElementById(id);
const inputArchivo = $('archivo');
const form = $('form-tono');
const campo = $('semitonos');
const btnAplicar = $('btn-aplicar');
const btnReproducir = $('btn-reproducir');
const btnInicio = $('btn-inicio');
const btnWav = $('btn-wav');
const btnMp3 = $('btn-mp3');
const estado = $('estado');
const alerta = $('alerta');
const audio = $('reproductor');

const SAMPLE_RATE = 44100;
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });

const s = {
  nombre: '',          // nombre del archivo sin extensión
  nombreArchivo: '',   // nombre completo, para los anuncios
  duracion: 0,         // segundos
  cargada: false,
  ocupado: false,      // procesando o cargando
  semitonos: 0,        // tono aplicado actualmente
  wavUrl: null,
  wavBlob: null,
  mp3: null,           // { semitonos, blob }
  contador: 0,
};

// ---------- Anuncios ----------
let tEstado, tAlerta;
function anunciar(msg) {
  alerta.textContent = '';
  estado.textContent = '';
  clearTimeout(tEstado);
  clearTimeout(tAlerta);
  // Vaciar y volver a escribir hace que se repita aunque el texto sea igual.
  tEstado = setTimeout(() => { estado.textContent = msg; }, 100);
}
function anunciarError(msg) {
  estado.textContent = '';
  alerta.textContent = '';
  clearTimeout(tEstado);
  clearTimeout(tAlerta);
  tAlerta = setTimeout(() => { alerta.textContent = msg; }, 100);
}

// ---------- Estado de los botones ----------
function setDisabled(btn, off) {
  if (off) btn.setAttribute('aria-disabled', 'true');
  else btn.removeAttribute('aria-disabled');
}
function actualizarBotones() {
  const bloquear = !s.cargada || s.ocupado;
  [btnReproducir, btnInicio, btnWav, btnMp3, btnAplicar].forEach((b) => setDisabled(b, bloquear));
}
function setBotonReproducir(reproduciendo) {
  const t = reproduciendo ? 'Pausar' : 'Reproducir';
  btnReproducir.textContent = t;
  btnReproducir.setAttribute('aria-label', t);
}
function motivoDesactivado() {
  return s.ocupado ? 'Espera, se está procesando la canción.' : 'Primero sube una canción.';
}
// Devuelve true si el botón está desactivado (y anuncia por qué).
function bloqueado(btn) {
  if (btn.getAttribute('aria-disabled') === 'true') { anunciar(motivoDesactivado()); return true; }
  return false;
}

// ---------- Textos ----------
function plural(n, uno, varios) { return `${n} ${n === 1 ? uno : varios}`; }
function textoDuracion(seg) {
  const t = Math.round(seg);
  const m = Math.floor(t / 60), x = t % 60;
  if (m === 0) return plural(x, 'segundo', 'segundos');
  return `${plural(m, 'minuto', 'minutos')} ${plural(x, 'segundo', 'segundos')}`;
}
function conSigno(n) { return n > 0 ? `+${n}` : `${n}`; }
function textoSemitonos(n) { return `${conSigno(n)} ${Math.abs(n) === 1 ? 'semitono' : 'semitonos'}`; }
function equivalencia(n) {
  const a = Math.abs(n), tonos = Math.floor(a / 2), medio = a % 2 === 1;
  let t = tonos === 0 ? 'medio tono' : `${plural(tonos, 'tono', 'tonos')}${medio ? ' y medio' : ''}`;
  if (a === 12) t += ', una octava';
  return t;
}

// ---------- Worker ----------
const pendientes = new Map();
let ultimoAvisoProgreso = 0, progreso = 0;
worker.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'progreso') { progreso = m.fraccion; return; }
  const p = pendientes.get(m.id);
  if (!p) return;
  pendientes.delete(m.id);
  if (m.type === 'error') p.reject(new Error(m.mensaje)); else p.resolve(m);
};
worker.onerror = (e) => {
  for (const p of pendientes.values()) p.reject(new Error(e.message || 'Error en el procesador'));
  pendientes.clear();
};
function pedir(msg, transfer = []) {
  const id = ++s.contador;
  return new Promise((resolve, reject) => {
    pendientes.set(id, { resolve, reject });
    worker.postMessage({ ...msg, id }, transfer);
  });
}

// Mientras procesa, cada 10 s se informa el avance (útil en celulares lentos).
async function conAvisos(promesa) {
  progreso = 0;
  const intervalo = setInterval(() => {
    anunciar(`Sigue procesando… ${Math.round(progreso * 100)} por ciento.`);
  }, 10000);
  const inicio = Date.now();
  try {
    const r = await promesa;
    // Deja tiempo para que el lector diga “Procesando…” antes del resultado.
    const resta = 900 - (Date.now() - inicio);
    if (resta > 0) await new Promise((ok) => setTimeout(ok, resta));
    return r;
  } finally { clearInterval(intervalo); }
}

// ---------- Datos de audio ----------
let original = null; // { left, right, mono }

async function procesar(semitonos, fuente = original) {
  // Copias, porque se transfieren al worker y el original se conserva.
  const left = fuente.left.slice();
  const right = fuente.mono ? null : fuente.right.slice();
  const transfer = right ? [left.buffer, right.buffer] : [left.buffer];
  const r = await conAvisos(pedir({ type: 'procesar', left, right, mono: fuente.mono, semitonos, sampleRate: SAMPLE_RATE }, transfer));
  detener();
  if (s.wavUrl) URL.revokeObjectURL(s.wavUrl);
  s.wavBlob = r.wav;
  s.wavUrl = URL.createObjectURL(r.wav);
  s.mp3 = null;
  s.semitonos = semitonos;
  audio.src = s.wavUrl;
  audio.load();
}

async function decodificar(arrayBuffer) {
  // Se decodifica a 44,1 kHz (formato estándar para WAV y MP3).
  const ctx = new OfflineAudioContext(2, 1, SAMPLE_RATE);
  return new Promise((ok, mal) => {
    const p = ctx.decodeAudioData(arrayBuffer, ok, mal);
    if (p && p.catch) p.catch(mal);
  });
}

// ---------- Subir archivo ----------
inputArchivo.addEventListener('change', async () => {
  const archivo = inputArchivo.files && inputArchivo.files[0];
  if (!archivo) return;
  if (s.ocupado) { anunciar(motivoDesactivado()); return; }

  // El selector muestra todos los archivos; aquí se comprueba si es audio intentando decodificarlo.
  // Si falla, la canción anterior (y su tono) quedan exactamente como estaban.
  const fallo = (err) => {
    console.error(err);
    inputArchivo.value = '';
    s.ocupado = false;
    actualizarBotones();
    inputArchivo.focus();
    anunciarError(`Carga fallida. «${archivo.name}» no es una canción o no se puede leer. Elige otro archivo.`
      + (s.cargada ? ` Sigue cargada la canción anterior, «${s.nombreArchivo}».` : ''));
  };

  detener();
  s.ocupado = true;
  actualizarBotones();
  anunciar(`Cargando ${archivo.name}…`);
  let nueva;
  try {
    const buffer = await decodificar(await archivo.arrayBuffer());
    if (!buffer || buffer.length === 0 || buffer.numberOfChannels === 0) throw new Error('Audio vacío');
    const mono = buffer.numberOfChannels === 1;
    nueva = {
      fuente: { left: buffer.getChannelData(0), right: mono ? null : buffer.getChannelData(1), mono },
      duracion: buffer.duration,
    };
    await procesar(0, nueva.fuente);
  } catch (err) {
    fallo(err);
    return;
  }
  // Todo salió bien: recién ahora se reemplaza la canción anterior.
  original = nueva.fuente;
  s.nombre = archivo.name.replace(/\.[^.]+$/, '') || 'cancion';
  s.nombreArchivo = archivo.name;
  s.duracion = nueva.duracion;
  campo.value = '0';
  campo.removeAttribute('aria-invalid');
  s.cargada = true; s.ocupado = false;
  actualizarBotones();
  campo.focus();
  anunciar(`Canción cargada: ${archivo.name}, duración ${textoDuracion(s.duracion)}.`);
});

// ---------- Aplicar tono ----------
function leerSemitonos() {
  const t = campo.value.trim().replace(/[\u2212\u2013\u2014]/g, '-'); // signos menos tipográficos
  if (!/^[+-]?\d{1,2}$/.test(t)) return null;
  const n = parseInt(t, 10);
  return n >= -12 && n <= 12 ? (n === 0 ? 0 : n) : null; // evita “-0”
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (bloqueado(btnAplicar)) return;
  const n = leerSemitonos();
  if (n === null) {
    campo.setAttribute('aria-invalid', 'true');
    campo.focus();
    anunciarError('Error: escribe un número entre -12 y 12.');
    return;
  }
  campo.removeAttribute('aria-invalid');
  campo.value = conSigno(n);
  detener();
  s.ocupado = true;
  actualizarBotones();
  anunciar('Procesando… Los botones de reproducir y exportar están desactivados hasta terminar.');
  try {
    await procesar(n);
    s.ocupado = false;
    actualizarBotones();
    anunciar(n === 0
      ? 'Listo. Tono original, 0 semitonos.'
      : `Listo. Tono cambiado en ${textoSemitonos(n)} (equivale a ${equivalencia(n)}).`);
  } catch (err) {
    console.error(err);
    s.ocupado = false;
    actualizarBotones();
    campo.focus();
    anunciarError('Error: no se pudo cambiar el tono. Inténtalo de nuevo.');
  }
});

// ---------- Reproducción ----------
let detenidoAMano = false;
function detener() {
  detenidoAMano = true;
  audio.pause();
  try { audio.currentTime = 0; } catch { /* sin fuente */ }
  setBotonReproducir(false);
}

async function reproducir(desdeInicio) {
  if (desdeInicio) audio.currentTime = 0;
  try {
    await audio.play();
    setBotonReproducir(true);
    anunciar(desdeInicio ? 'Reproduciendo desde el inicio.' : 'Reproduciendo.');
  } catch (err) {
    console.error(err);
    anunciarError('Error: no se pudo reproducir el audio.');
  }
}

btnReproducir.addEventListener('click', () => {
  if (bloqueado(btnReproducir)) return;
  if (audio.paused) reproducir(false);
  else {
    detenidoAMano = true;
    audio.pause();
    setBotonReproducir(false);
    anunciar('Pausado.');
  }
});

btnInicio.addEventListener('click', () => {
  if (bloqueado(btnInicio)) return;
  reproducir(true);
});

audio.addEventListener('play', () => { detenidoAMano = false; });
audio.addEventListener('ended', () => {
  setBotonReproducir(false);
  audio.currentTime = 0;
  if (!detenidoAMano) anunciar('Reproducción terminada.');
});

// ---------- Exportar ----------
// En iPhone/iPad la descarga deja el archivo escondido (y en la app instalada a veces no funciona),
// así que ahí se usa el menú Compartir del sistema: permite «Guardar en Archivos», WhatsApp, Mail, etc.
// En Android y computadoras se descarga a la carpeta Descargas.
const TIPOS = { wav: 'audio/wav', mp3: 'audio/mpeg' };
const esIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const usarCompartir = esIOS && typeof navigator.share === 'function' && typeof navigator.canShare === 'function'
  && (() => { try { return navigator.canShare({ files: [new File([''], 'a.wav', { type: TIPOS.wav })] }); } catch { return false; } })();
if (usarCompartir) {
  btnWav.textContent = 'Guardar o compartir WAV';
  btnMp3.textContent = 'Guardar o compartir MP3';
}
const nombreArchivo = (ext) => `${s.nombre} (${textoSemitonos(s.semitonos)}).${ext}`;

function descargar(blob, ext) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombreArchivo(ext);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  anunciar(`Descarga iniciada: ${a.download}. La encontrarás en la carpeta Descargas.`);
}

// Devuelve false si el sistema pide volver a tocar el botón (el permiso del toque expiró).
async function compartir(blob, ext, btn) {
  const nombre = nombreArchivo(ext);
  const archivo = new File([blob], nombre, { type: TIPOS[ext] });
  if (!navigator.canShare({ files: [archivo] })) { descargar(blob, ext); return true; }
  anunciar('Se abre el menú Compartir. Elige «Guardar en Archivos» o una app como WhatsApp.');
  try {
    await navigator.share({ files: [archivo] });
    anunciar(`Listo. Se envió «${nombre}» a la opción que elegiste.`);
  } catch (err) {
    if (err && err.name === 'AbortError') {
      anunciar('Menú Compartir cerrado. No se guardó ni se envió nada.');
    } else if (err && err.name === 'NotAllowedError') {
      return false;
    } else {
      console.error(err);
      descargar(blob, ext);
    }
  } finally {
    btn.focus();
  }
  return true;
}

function entregar(blob, ext, btn) {
  if (usarCompartir) return compartir(blob, ext, btn);
  descargar(blob, ext);
  return true;
}

btnWav.addEventListener('click', () => {
  if (bloqueado(btnWav)) return;
  entregar(s.wavBlob, 'wav', btnWav);
});

btnMp3.addEventListener('click', async () => {
  if (bloqueado(btnMp3)) return;
  if (s.mp3 && s.mp3.semitonos === s.semitonos) { entregar(s.mp3.blob, 'mp3', btnMp3); return; }
  s.ocupado = true;
  actualizarBotones();
  anunciar('Preparando MP3… Puede tardar un poco.');
  let r;
  try {
    r = await conAvisos(pedir({ type: 'mp3' }));
    s.mp3 = { semitonos: s.semitonos, blob: r.mp3 };
  } catch (err) {
    console.error(err);
    s.ocupado = false;
    actualizarBotones();
    anunciarError('Error: no se pudo crear el MP3. Prueba con el WAV.');
    return;
  }
  s.ocupado = false;
  actualizarBotones();
  const hecho = await entregar(r.mp3, 'mp3', btnMp3);
  // El iPhone solo abre el menú Compartir justo después de un toque; tras preparar el MP3 puede pedir otro.
  if (!hecho) anunciar(`El MP3 está listo. Toca otra vez «${btnMp3.textContent}».`);
});

// iPhone: que el audio suene aunque el interruptor de silencio esté activado.
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* no soportado */ }

actualizarBotones();
setBotonReproducir(false);

// App instalable y sin internet: el service worker solo existe en la versión publicada.
// Las versiones nuevas se instalan solas en segundo plano y se usan al abrir la app la próxima vez.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => console.error('Service worker:', err));
  });
}
