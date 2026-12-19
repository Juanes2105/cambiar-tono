// Levanta el servidor de vista previa, ejecuta la prueba de punta a punta y lo apaga.
const { spawn, spawnSync } = require('child_process');
const path = require('path');
const raiz = path.join(__dirname, '..');
const srv = spawn('npx', ['vite', 'preview', '--port', '4174', '--strictPort'], { cwd: raiz, stdio: 'ignore' });
setTimeout(() => {
  const r = spawnSync('node', [path.join(__dirname, 'e2e.cjs'), 'http://localhost:4174/'], { stdio: 'inherit' });
  srv.kill();
  process.exit(r.status);
}, 2500);
