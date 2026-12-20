# Cambiar tono de canción

Página web sencilla y accesible para cambiar el tono de una canción **sin cambiar su velocidad**.
Funciona con lectores de pantalla (NVDA, JAWS, VoiceOver, TalkBack) y solo con el teclado.

- Subes una canción: MP3, WAV, M4A, OGG, notas de voz de WhatsApp (.opus) o cualquier audio que el navegador sepa leer.
- Escribes cuántos semitonos subirla o bajarla (de -12 a 12) y presionas Enter.
- La escuchas y la exportas en WAV o MP3.

Todo se procesa **en tu propio dispositivo**. El audio nunca se sube a ningún servidor.

Es una **PWA instalable**: se agrega a la pantalla de inicio del iPhone o Android, abre como app
(sin barra del navegador) y funciona sin internet después de la primera visita.
**Dirección pública:** https://juanes2105.github.io/cambiar-tono/

Las instrucciones para la persona usuaria están en [INSTRUCCIONES-USUARIO.md](INSTRUCCIONES-USUARIO.md).

## Cómo abrirla en tu computadora

Necesitas [Node.js](https://nodejs.org) (versión 18 o más reciente). En una terminal, dentro de esta carpeta:

```bash
npm install && npm start
```

Se abre el navegador en `http://localhost:5173`. Para detenerla, presiona Control + C en la terminal.

> No basta con hacer doble clic en `index.html`: el procesador de audio funciona como módulo y los
> navegadores no lo cargan desde un archivo local. Por eso hace falta `npm start` (o publicarla en internet).

## Cómo publicarla gratis

### Opción A: GitHub Pages (automático)

1. Crea un repositorio en GitHub y sube esta carpeta a la rama `main`.
2. En el repositorio, ve a **Settings → Pages** y en **Source** elige **GitHub Actions**.
3. Listo. Cada vez que subas un cambio a `main`, el archivo `.github/workflows/pages.yml`
   construye y publica la página. La dirección aparece en **Settings → Pages**
   (algo como `https://tu-usuario.github.io/nombre-del-repositorio/`).

### Opción B: Netlify

- **Desde GitHub**: en Netlify elige “Add new site → Import an existing project”, conecta el repositorio
  y acepta la configuración (ya viene en `netlify.toml`: comando `npm run build`, carpeta `dist`).
- **Sin GitHub**: ejecuta `npm run build` y arrastra la carpeta `dist` a <https://app.netlify.com/drop>.

## Cómo funciona (técnico)

| Archivo | Qué hace |
|---|---|
| `index.html` | Estructura semántica: `main`, `h1`, `label` con `for`, botones reales y dos regiones de anuncios (`role="status"` cortés y `role="alert"` asertiva). |
| `src/main.js` | Lógica de la interfaz, anuncios, foco y reproducción. |
| `src/pitch.js` | Cambio de tono con [SoundTouchJS](https://github.com/cutterbl/SoundTouchJS) (WSOLA + remuestreo): sube o baja la altura sin cambiar el tempo. |
| `src/worker.js` | Procesa la canción completa en segundo plano (Web Worker), sin congelar la página ni el lector de pantalla. También crea el WAV y el MP3 (con lamejs). |
| `src/wav.js` | Codificador WAV de 16 bits. |
| `src/sw.js` | Service worker: guarda todo en caché para funcionar sin internet. Al construir, `vite.config.js` le escribe la lista exacta de archivos y una versión calculada a partir de su contenido. |
| `public/manifest.webmanifest` | Nombre, colores e íconos de la app instalada. Rutas relativas: funciona en una subcarpeta. |
| `public/iconos/` | Íconos 192, 512, maskable y `apple-touch-icon`. Se regeneran con `node scripts/generar-iconos.mjs`. |

### PWA: caché y actualizaciones

- SoundTouchJS y lamejs son JavaScript puro (no usan WASM) y van dentro de `assets/worker-*.js`, que está en la caché.
- Cada versión publicada tiene su propia caché. Al abrir la app con internet, el navegador detecta la versión nueva,
  la instala en segundo plano y borra la anterior. La pantalla no cambia ni recarga mientras se usa (no se pierde
  la canción cargada); la versión nueva se ve la próxima vez que se abre la app. No hay avisos visuales.
- El service worker solo se registra en la versión construida (`npm run build`), no con `npm start`.

### Exportar en iPhone: menú Compartir

En iPhone y iPad los botones se llaman «Guardar o compartir WAV/MP3» y abren el menú Compartir del sistema
(Web Share API con el archivo). Desde ahí se elige «Guardar en Archivos», WhatsApp, Mail, etc.
Es mejor que la descarga: en Safari la descarga queda escondida en Archivos → Descargas, y en la app instalada
en la pantalla de inicio la descarga de archivos generados no es fiable.
Safari solo abre el menú justo después de un toque; como el MP3 tarda en prepararse, a veces se anuncia
«El MP3 está listo. Toca otra vez…». En Android y computadoras se usa la descarga normal (carpeta Descargas).

- El selector de archivos no tiene atributo `accept`: con el filtro, Android abría «Recientes» vacío.
  Se muestran todos los archivos y, al elegir uno, se intenta decodificar como audio. Si falla (foto, PDF,
  archivo dañado), se anuncia «Carga fallida…» en la región asertiva, el foco vuelve a «Subir canción» y la
  canción anterior se conserva con su tono.
- La canción se decodifica a 44,1 kHz, se procesa **completa y sin conexión** y el resultado se guarda.
  “Reproducir” y “Exportar WAV” usan exactamente ese mismo archivo.
- La salida se recorta o rellena al número exacto de muestras de la original: **la duración exportada es idéntica**.
- Mientras procesa, los botones quedan con `aria-disabled="true"` (siguen enfocables, así el lector explica
  por qué no responden) y se anuncia el estado. En celulares lentos se informa el avance cada 10 segundos.
- El campo de semitonos es de texto (no `type="number"`) a propósito: el teclado numérico del iPhone no tiene
  signo menos, y `type="number"` cambia el valor con las flechas sin avisar. Acepta `3`, `+3`, `-3` y `−3`.
- En iPhone se pide al sistema la sesión de audio “reproducción”, para que suene aunque el interruptor de
  silencio esté activado (Safari 16.4 o más reciente).

## Pruebas automáticas

```bash
npm test
```

Construye la página y, con Chromium, comprueba (`test/e2e.cjs`): axe-core sin infracciones (WCAG 2.2 A/AA/AAA y buenas
prácticas) en tres estados, orden de tabulación, uso completo con teclado, todos los anuncios, errores,
+12/-12 semitonos (frecuencia medida: 440 Hz → 880 Hz y 220 Hz), duración exportada igual a la original
carga de MP3, OGG, M4A y Opus (.opus), y archivos que no son audio (imagen, PDF, texto con extensión .mp3)
con y sin canción cargada. Necesita `ffmpeg` instalado.

Además `test/pwa.cjs` publica la versión construida en una subcarpeta (como GitHub Pages) y comprueba:
manifiesto válido, que Chrome la considere instalable, íconos, caché completa, uso sin internet (cargar,
procesar y exportar), actualización silenciosa (sin cambios en pantalla), iPhone emulado con el menú
Compartir (guardar, cancelar, segundo toque para MP3), Android emulado con descarga, y axe-core en ambos.

La emulación no reemplaza un celular real: antes de entregarla, pruébala en un iPhone y un Android
con VoiceOver y TalkBack.

## Límites conocidos

- Cambios grandes (±12) con cualquier algoritmo en tiempo real se oyen algo menos naturales, sobre todo en voces
  (efecto “ardilla” o voz grave). Es lo esperable al mover una octava entera.
- El MP3 dura unos milisegundos más que el original: es el relleno que todo codificador MP3 agrega al inicio y al final.
  El WAV es exacto.
- Si el navegador no sabe decodificar un formato (por ejemplo, M4A en algunos Firefox de Linux), se anuncia el error.
- El texto del botón del selector de archivos (“Seleccionar archivo”, “Examinar…”) lo pone el navegador en su idioma.
