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
