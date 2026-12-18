const net = require('node:net');
const path = require('node:path');
const { spawn, execSync } = require('node:child_process');

const rootDir = path.resolve(__dirname, '..');
const backendPort = Number(process.env.PORT || 4000);
const frontendPort = Number(process.env.FRONTEND_PORT || 5500);
const dbPort = 5433;

function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    socket.setTimeout(1000);
    socket.on('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.on('error', () => resolve(false));
  });
}

async function checkApiHealth() {
  try {
    const res = await fetch(`http://127.0.0.1:${backendPort}/api/health`);
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureDatabase() {
  const dbReady = await isPortOpen(dbPort);
  if (dbReady) {
    console.log(`[DEV] PostgreSQL actif sur le port ${dbPort}.`);
    return;
  }
  console.log(`[DEV] PostgreSQL non détecté sur ${dbPort}, tentative de démarrage via Docker...`);
  try {
    execSync('docker compose up -d db', { cwd: rootDir, stdio: 'inherit' });
  } catch {
    console.warn('[DEV] Impossible de démarrer Docker automatiquement. Vérifiez que PostgreSQL est lancé sur le port 5433.');
  }
}

async function main() {
  await ensureDatabase();

  const children = [];

  const apiListening = (await isPortOpen(backendPort, '127.0.0.1')) || (await isPortOpen(backendPort, '::1'));
  if (apiListening) {
    const healthy = await checkApiHealth();
    if (healthy) {
      console.log(`[DEV] Backend API déjà actif et opérationnel sur http://localhost:${backendPort} (aucune instance en double lancée).`);
    } else {
      console.error(`[DEV] Le port ${backendPort} est déjà occupé par un processus qui ne répond pas à /api/health.`);
      process.exitCode = 1;
      return;
    }
  } else {
    console.log(`[DEV] Démarrage du backend API sur http://localhost:${backendPort}...`);
    const backendProc = spawn(process.execPath, ['--watch-path=src', 'src/server.js'], {
      cwd: path.join(rootDir, 'backend'),
      stdio: 'inherit',
      shell: false,
    });
    children.push(backendProc);
  }

  const frontListening = (await isPortOpen(frontendPort, '127.0.0.1')) || (await isPortOpen(frontendPort, '::1'));
  if (frontListening) {
    console.log(`[DEV] Serveur frontend déjà actif sur http://127.0.0.1:${frontendPort} (aucune instance en double lancée).`);
  } else {
    console.log(`[DEV] Démarrage du serveur frontend sur http://127.0.0.1:${frontendPort}...`);
    const frontendProc = spawn('node', ['frontend/serve.js'], {
      cwd: rootDir,
      stdio: 'inherit',
      shell: false,
    });
    children.push(frontendProc);
  }

  if (!children.length) {
    console.log(`[DEV] Tous les services sont déjà actifs :`);
    console.log(`      - API : http://localhost:${backendPort}/api/health`);
    console.log(`      - App : http://127.0.0.1:${frontendPort}/frontend/index.html`);
    return;
  }

  function shutdown() {
    for (const child of children) {
      if (!child.killed) child.kill('SIGINT');
    }
    process.exit(0);
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[DEV ERROR]', err.message);
  process.exitCode = 1;
});
