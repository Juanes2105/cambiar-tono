// Cambio de tono (pitch shifting) que conserva la duración, usando SoundTouch
// (algoritmo WSOLA + remuestreo). Función pura: sirve en el Web Worker y en pruebas.
import { SoundTouch } from 'soundtouchjs';

const BLOQUE = 8192; // cuadros por bloque

/**
 * @param {Float32Array} left  canal izquierdo
 * @param {Float32Array} right canal derecho (puede ser el mismo array si es mono)
 * @param {number} semitones   entero entre -12 y 12
 * @param {(fraccion:number)=>void} [onProgress]
 * @returns {{left: Float32Array, right: Float32Array}} misma longitud exacta que la entrada
 */
export function shiftPitch(left, right, semitones, onProgress = () => {}) {
  const total = left.length;
  if (semitones === 0) return { left: left.slice(), right: right.slice() };

  const st = new SoundTouch();
  st.tempo = 1;
  st.rate = 1;
  st.pitchSemitones = semitones;

  const outL = new Float32Array(total);
  const outR = new Float32Array(total);
  let escritos = 0;
  const entrada = new Float32Array(BLOQUE * 2);
  const salida = new Float32Array(BLOQUE * 2);

  const recoger = () => {
    let disponibles;
    while ((disponibles = st.outputBuffer.frameCount) > 0 && escritos < total) {
      const n = Math.min(disponibles, BLOQUE, total - escritos);
      st.outputBuffer.receiveSamples(salida, n);
      for (let i = 0; i < n; i++) {
        outL[escritos + i] = salida[2 * i];
        outR[escritos + i] = salida[2 * i + 1];
      }
      escritos += n;
    }
  };

  let leidos = 0;
  let ultimoAviso = 0;
  while (leidos < total) {
    const n = Math.min(BLOQUE, total - leidos);
    for (let i = 0; i < n; i++) {
      entrada[2 * i] = left[leidos + i];
      entrada[2 * i + 1] = right[leidos + i];
    }
    st.inputBuffer.putSamples(entrada, 0, n);
    st.process();
    recoger();
    leidos += n;
    const fr = leidos / total;
    if (fr - ultimoAviso >= 0.01) { onProgress(fr); ultimoAviso = fr; }
  }

  // Vaciar el algoritmo: alimentar silencio hasta completar la duración original.
  entrada.fill(0);
  let vueltas = 0;
  while (escritos < total && vueltas < 200) {
    st.inputBuffer.putSamples(entrada, 0, BLOQUE);
    st.process();
    recoger();
    vueltas++;
  }
  onProgress(1);
  return { left: outL, right: outR };
}
