const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const PgSession = require('connect-pg-simple')(session);
const { Pool } = require('pg');
const { rateLimit } = require('express-rate-limit');

const prisma = require('./config/prisma');
const { ensureDefaultCatalog } = require('./services/catalog.service');

const app = express();
const port = Number(process.env.PORT || 4000);
const isProduction = process.env.NODE_ENV === 'production';
const configuredFrontendOrigin = process.env.FRONTEND_ORIGIN || 'http://localhost:5500';
const frontendRoot = path.resolve(__dirname, '../../frontend');

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL est obligatoire.');
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  throw new Error('SESSION_SECRET doit contenir au moins 32 caractères.');
}
if (isProduction) {
  let frontendUrl;
  try {
    frontendUrl = new URL(configuredFrontendOrigin);
  } catch {
    throw new Error('FRONTEND_ORIGIN doit être une origine HTTPS valide en production.');
  }
  if (frontendUrl.protocol !== 'https:' || !process.env.DATABASE_URL || /change_me|replace_with/i.test(process.env.DATABASE_URL)) {
    throw new Error('Configuration de production invalide : HTTPS et paramètres de base de données privés obligatoires.');
  }
}
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT doit être un numéro valide entre 1 et 65535.');

const pgPool = new Pool({ connectionString: process.env.DATABASE_URL });
pgPool.on('error', (err) => {
  console.error('[DB POOL ERROR]', err.code || err.message);
});

app.disable('x-powered-by');
if (isProduction) app.set('trust proxy', 1);

app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  frameguard: false,
  contentSecurityPolicy: false,
}));

function isAllowedDevOrigin(origin) {
  if (!origin) return true;
  if (origin === configuredFrontendOrigin) return true;
  if (isProduction) return false;
  if (/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)) return true;
  if (/^http:\/\/(192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(:\d+)?$/.test(origin)) return true;
  return false;
}

app.use(cors({
  origin(origin, callback) {
    if (isAllowedDevOrigin(origin)) return callback(null, true);
    console.warn(`[CORS BLOCKED] Origine refusée : ${origin}`);
    return callback(new Error('Origine non autorisée.'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Authorization'],
}));

app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

// Useful request logging for API diagnostics
app.use('/api', (req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    if (res.statusCode >= 400 || process.env.LOG_ALL_REQUESTS === 'true') {
      console.log(`[API] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${duration}ms)`);
    }
  });
  next();
});

app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 500, standardHeaders: 'draft-8', legacyHeaders: false }));
app.use(session({
  store: new PgSession({ pool: pgPool, createTableIfMissing: true, tableName: 'http_sessions' }),
  name: 'boa.sid',
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: { httpOnly: true, secure: isProduction, sameSite: 'lax', path: '/', maxAge: 7 * 24 * 60 * 60 * 1000 },
}));

app.use('/api/auth', require('./routes/auth'));
app.use('/api', require('./routes/offers'));
app.use('/api', require('./routes/applications'));
app.use('/api/admin', require('./routes/admin'));

app.get('/api/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      status: 'ok',
      mode: 'academic-demo',
      database: 'connected',
      port,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[HEALTH CHECK ERROR]', err.code || err.message);
    res.status(503).json({
      status: 'unavailable',
      database: 'disconnected',
      error: err.code || 'DB_UNAVAILABLE',
    });
  }
});

// Serve static frontend files directly from the backend port as well so single-port access works without CORS friction
app.use('/frontend', express.static(frontendRoot, { fallthrough: true }));
app.use(express.static(frontendRoot, { index: 'index.html', fallthrough: true }));

app.use('/api', (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route API introuvable.' } });
});

app.use((err, req, res, _next) => {
  if (err.message === 'Origine non autorisée.') {
    return res.status(403).json({ error: { code: 'CORS_ORIGIN_DENIED', message: 'Cette origine n’est pas autorisée à accéder à l’API.' } });
  }
  console.error(`[API ERROR] ${req.method} ${req.originalUrl}:`, err.code || err.message || 'INTERNAL_ERROR');
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Une erreur interne est survenue.' } });
});

process.on('unhandledRejection', (reason) => {
  console.error('[UNHANDLED REJECTION]', reason?.code || reason?.message || reason);
});

let server;
if (require.main === module) {
  server = app.listen(port, async () => {
    const recoveryMode = process.env.NODE_ENV === 'development' && process.env.DEV_USE_SMTP_FOR_PASSWORD_RESET !== 'true'
      ? 'jeton local de développement'
      : 'lien de récupération par e-mail';
    console.log(`[API] Serveur BOA Digital Banking (prototype académique) démarré sur http://localhost:${port}`);
    console.log(`[API] Frontend également servi sur http://localhost:${port}/index.html`);
    console.log(`[API] Récupération du mot de passe : ${recoveryMode} (SMTP non bloquant).`);

    try {
      await prisma.$queryRaw`SELECT 1`;
      console.log('[DB] Connexion PostgreSQL vérifiée avec succès.');
      await ensureDefaultCatalog();
      console.log('[CATALOG] Offres et cartes bancaires vérifiées en base.');
    } catch (err) {
      console.error('[DB ERROR] Impossible de vérifier PostgreSQL au démarrage :', err.message);
    }
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`[API] Le port ${port} est déjà utilisé par un autre processus.`);
    } else {
      console.error(`[API] Impossible de démarrer le serveur (${error.code || error.message}).`);
    }
    process.exitCode = 1;
  });

  let shuttingDown = false;
  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(() => resolve()));
    await prisma.$disconnect().catch(() => {});
    await pgPool.end().catch(() => {});
    process.exit(0);
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { app, prisma, pgPool };
