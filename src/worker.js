// Procesa el audio fuera del hilo principal para que la página siga respondiendo
// (y el lector de pantalla no se congele) mientras se cambia el tono.
import { shiftPitch } from './pitch.js';
import { encodeWav, toInt16 } from './wav.js';
import { Mp3Encoder } from '@breezystack/lamejs';

let ultimo = null; // { channels, sampleRate }

self.onmessage = (e) => {
  const m = e.data;
  try {
    if (m.type === 'procesar') {
      const { left, right, mono, semitonos, sampleRate } = m;
      const r = shiftPitch(left, right ?? left, semitonos, (f) =>
        self.postMessage({ type: 'progreso', fraccion: f }));
      const channels = mono ? [r.left] : [r.left, r.right];
      ultimo = { channels, sampleRate };
      const wav = new Blob([encodeWav(channels, sampleRate)], { type: 'audio/wav' });
      self.postMessage({ type: 'listo', id: m.id, wav, frames: r.left.length });
    } else if (m.type === 'mp3') {
      const { channels, sampleRate } = ultimo;
      const enc = new Mp3Encoder(channels.length, sampleRate, 192);
      const L = toInt16(channels[0]);
      const R = channels.length > 1 ? toInt16(channels[1]) : null;
      const partes = [];
      const PASO = 1152 * 20;
      for (let i = 0; i < L.length; i += PASO) {
        const l = L.subarray(i, i + PASO);
        const d = R ? enc.encodeBuffer(l, R.subarray(i, i + PASO)) : enc.encodeBuffer(l);
        if (d.length) partes.push(new Uint8Array(d));
      }
      const fin = enc.flush();
      if (fin.length) partes.push(new Uint8Array(fin));
      self.postMessage({ type: 'mp3listo', id: m.id, mp3: new Blob(partes, { type: 'audio/mpeg' }) });
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: m.id, mensaje: String(err && err.message || err) });
  }
};
