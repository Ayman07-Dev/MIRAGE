import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import { onRequest } from 'firebase-functions/v2/https';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });
dotenv.config({ path: path.resolve(__dirname, '.env') });

const { initFirestore, getProjectId } = await import('./database/firestore.js');
const { attachSession, originGuard } = await import('./middleware/auth.js');

const authRoutes = (await import('./routes/auth.js')).default;
const projectRoutes = (await import('./routes/projects.js')).default;
const eventRoutes = (await import('./routes/events.js')).default;
const teamRoutes = (await import('./routes/team.js')).default;
const uploadRoutes = (await import('./routes/upload.js')).default;
const adminRoutes = (await import('./routes/admin.js')).default;

try {
  await initFirestore();
} catch (err) {
  console.error(`[server] Firestore init failed: ${err.message}`);
  console.error('[server] Set FIREBASE_PROJECT_ID and FIREBASE_KEY_PATH (or FIREBASE_SERVICE_ACCOUNT_JSON) in .env, then restart.');
  process.exit(1);
}

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const HOST = process.env.HOST || '0.0.0.0';
const origins = [
  ...(process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  // Same-origin traffic: the landing page and the built app are served by this
  // server, and `crossorigin` subresources / fetch() send an Origin header.
  `http://localhost:${PORT}`,
  `http://127.0.0.1:${PORT}`,
].filter((o, i, arr) => arr.indexOf(o) === i);

app.disable('x-powered-by');
app.set('trust proxy', 1);

/* On Cloud Functions the filesystem is read-only except /tmp */
const ON_CLOUD = Boolean(process.env.K_SERVICE);
const UPLOADS_DIR = ON_CLOUD
  ? path.join(os.tmpdir(), 'mirage-uploads')
  : path.resolve(__dirname, 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

app.use(
  cors({
    origin(origin, cb) {
      if (!origin || origins.includes(origin)) return cb(null, true);
      cb(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(originGuard);
app.use(attachSession);

app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    maxAge: '7d',
    immutable: true,
    fallthrough: true,
  })
);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'MIRAGE API', time: new Date().toISOString() });
});

// TEMP: outbound connectivity probe (removed after diagnosis)
app.use('/api/_diag', (await import('./routes/_diag.js')).default);

app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/team', teamRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/admin', adminRoutes);

app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint not found.' }));

/* ---------- landing page (static) ---------- */
const ROOT = path.resolve(__dirname, '..');

app.get('/', (_req, res) => res.sendFile(path.join(ROOT, 'index.html')));
app.get('/styles.css', (_req, res) => res.sendFile(path.join(ROOT, 'styles.css')));
app.get('/main.js', (_req, res) => res.sendFile(path.join(ROOT, 'main.js')));

/* ---------- member login + portal (static) ---------- */
app.get('/config.js', (_req, res) => {
  res.type('application/javascript')
    .send(`window.MIRAGE=${JSON.stringify({ apiBase: '', googleClientId: process.env.GOOGLE_CLIENT_ID || '' })};`);
});
app.get('/api.js', (_req, res) => res.sendFile(path.join(ROOT, 'api.js')));
app.get('/login', (_req, res) => res.sendFile(path.join(ROOT, 'login.html')));
app.get('/verify-email', (_req, res) => res.sendFile(path.join(ROOT, 'verify-email.html')));
app.get('/portal', (_req, res) => res.sendFile(path.join(ROOT, 'portal.html')));
app.get('/auth.css', (_req, res) => res.sendFile(path.join(ROOT, 'auth.css')));
app.get('/login.js', (_req, res) => res.sendFile(path.join(ROOT, 'login.js')));
app.get('/portal.js', (_req, res) => res.sendFile(path.join(ROOT, 'portal.js')));

/* ---------- Firebase client (config + bootstrap) ---------- */
app.get('/firebase.src.js', (_req, res) => {
  res.type('application/javascript');
  res.sendFile(path.join(ROOT, 'firebase.src.js'));
});
app.get('/firebase.js', (_req, res) => {
  res.type('application/javascript');
  res.sendFile(path.join(ROOT, 'firebase.js'));
});

app.use((err, _req, res, _next) => {
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request payload is too large.' });
  }
  if (err?.message === 'Not allowed by CORS') {
    return res.status(403).json({ error: 'Cross-origin request blocked.' });
  }
  console.error('[server] error:', err);
  res.status(500).json({ error: 'Internal server error.' });
});

/* Cloud Functions (gen2): the Express app is exported as an HTTP function.
   Locally the same app is served with app.listen(). */
export const api = onRequest({ region: 'asia-south1', maxInstances: 8 }, app);

if (!ON_CLOUD) {
  app.listen(PORT, HOST, () => {
    console.log(`MIRAGE API running on http://localhost:${PORT} (bound to ${HOST})`);
    console.log(`Database: Cloud Firestore (project ${getProjectId()})`);
  });
}
