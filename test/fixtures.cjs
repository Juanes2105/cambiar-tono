// Genera archivos WAV de prueba.
const fs = require('fs');
function wav(path, sr, secs, nch, f) {
  const n = Math.round(sr * secs), b = Buffer.alloc(44 + n * nch * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * nch * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(nch, 22); b.writeUInt32LE(sr, 24);
  b.writeUInt32LE(sr * nch * 2, 28); b.writeUInt16LE(nch * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * nch * 2, 40);
  for (let i = 0; i < n; i++) { const t = i / sr;
    const v = 0.3 * Math.sin(2 * Math.PI * f * t) + 0.1 * Math.sin(2 * Math.PI * 2 * f * t) + 0.05 * Math.sin(2 * Math.PI * 3 * f * t);
    for (let c = 0; c < nch; c++) b.writeInt16LE(Math.round(v * 32767), 44 + (i * nch + c) * 2); }
  fs.writeFileSync(path, b);
}
fs.mkdirSync(__dirname + '/tmp', { recursive: true });
wav(__dirname + '/tmp/la440 estereo.wav', 44100, 20, 2, 440);
wav(__dirname + '/tmp/corta mono 48k.wav', 48000, 2.5, 1, 330);

// Archivos que NO son audio: una imagen y un PDF.
fs.copyFileSync(__dirname + '/../public/iconos/icono-192.png', __dirname + '/tmp/foto.png');
fs.writeFileSync(__dirname + '/tmp/documento.pdf', '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
// Nota de voz como las de WhatsApp: Opus en contenedor Ogg, extensión .opus.
require('child_process').execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', __dirname + '/tmp/la440 estereo.wav',
  '-t', '8', '-ac', '1', '-c:a', 'libopus', '-b:a', '32k', '-f', 'ogg', __dirname + '/tmp/nota de voz.opus']);

// La misma canción de prueba en otros formatos, y un archivo de texto con extensión .mp3.
for (const [ext, extra] of [['mp3', ['-b:a', '192k']], ['ogg', []], ['m4a', ['-c:a', 'aac']]]) {
  require('child_process').execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', __dirname + '/tmp/la440 estereo.wav', ...extra, __dirname + '/tmp/la440.' + ext]);
}
fs.writeFileSync(__dirname + '/tmp/no-audio.mp3', 'esto no es audio');
