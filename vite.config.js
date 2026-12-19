import { defineConfig } from 'vite';
import { readFileSync, readdirSync, statSync } from 'fs';
import { createHash } from 'crypto';
import { join, relative } from 'path';

// Genera dist/sw.js con la lista exacta de archivos de esta versión (con sus nombres con hash,
// incluido el worker que trae SoundTouch y lamejs). Si cualquier archivo cambia, cambia la versión
// y los celulares se actualizan solos.
function serviceWorker() {
  let publico;
  return {
    name: 'service-worker',
    apply: 'build',
    configResolved(c) { publico = c.publicDir; },
    generateBundle(_, bundle) {
      const listar = (dir) => readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? listar(p) : [relative(publico, p).split('\\').join('/')];
      });
      const archivos = ['./', ...Object.keys(bundle).filter((f) => f !== 'index.html'), ...listar(publico)];
      const hash = createHash('sha256');
      for (const f of Object.values(bundle)) hash.update(f.type === 'chunk' ? f.code : f.source);
      for (const f of listar(publico)) hash.update(readFileSync(join(publico, f)));
      const codigo = readFileSync('src/sw.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__ARCHIVOS__', JSON.stringify(archivos.sort(), null, 2));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: codigo });
    },
  };
}

// base relativa: funciona igual en GitHub Pages (subcarpeta) y en Netlify.
export default defineConfig({ base: './', worker: { format: 'es' }, plugins: [serviceWorker()] });
