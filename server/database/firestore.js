// MIRAGE — Firestore data layer (replaces the local SQLite database).
//
// Credentials (service-account key) come from EITHER:
//   FIREBASE_SERVICE_ACCOUNT_JSON  inline JSON string, or
//   FIREBASE_KEY_PATH              path to the key file (default: ./serviceAccountKey.json)
// Project: FIREBASE_PROJECT_ID (default: mirage-xr)
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import admin from 'firebase-admin';
import bcrypt from 'bcryptjs';
import { SEED_PROJECTS, SEED_EVENTS, SEED_TEAM } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const now = () => new Date().toISOString();

let fdb = null;
let projectId = null;

function loadCredentials() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      return JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.');
    }
  }
  const keyPath = path.resolve(__dirname, '..', process.env.FIREBASE_KEY_PATH || 'serviceAccountKey.json');
  if (!fs.existsSync(keyPath)) {
    throw new Error(
      `Firebase key not found at ${keyPath}. ` +
        'Download a service-account key from Firebase Console (mirage-xr → Project settings → Service accounts) ' +
        'and set FIREBASE_KEY_PATH or FIREBASE_SERVICE_ACCOUNT_JSON.'
    );
  }
  return JSON.parse(fs.readFileSync(keyPath, 'utf8'));
}

export function getDb() {
  if (!fdb) throw new Error('Firestore is not initialized. Call initFirestore() during boot.');
  return fdb;
}

export function getProjectId() {
  return projectId;
}

async function seedCollection(name, rows) {
  const col = fdb.collection(name);
  const snap = await col.limit(1).get();
  if (!snap.empty) return 0;
  const ts = now();
  const batch = fdb.batch();
  for (const row of rows) {
    batch.set(col.doc(), { ...row, created_at: row.created_at || ts, updated_at: row.updated_at || ts });
  }
  await batch.commit();
  return rows.length;
}

async function seedUsers() {
  const col = fdb.collection('users');
  const snap = await col.limit(1).get();
  if (!snap.empty) return 0;
  const mk = (username, name, password, role, email) => ({
    username,
    name,
    email,
    password_hash: bcrypt.hashSync(password, 12),
    role,
    created_at: now(),
    last_login: null,
  });
  /* Never fall back to a hardcoded password — this file is public.
     A missing env var gets a random password, printed once for this install. */
  const seedPass = (env, label) => {
    if (env) return env;
    const p = crypto.randomBytes(12).toString('base64url');
    console.warn(`[db] ${label} not set — seeded a random password (copy it now): ${p}`);
    return p;
  };
  const rows = [
    mk(
      (process.env.ADMIN_USERNAME || 'admin').trim(),
      'Lab Admin',
      seedPass(process.env.ADMIN_PASSWORD, 'ADMIN_PASSWORD'),
      'admin',
      (process.env.ADMIN_EMAIL || 'admin@mirage.club').toLowerCase()
    ),
    mk('student', 'Demo Student', seedPass(process.env.STUDENT_PASSWORD, 'STUDENT_PASSWORD'), 'student', 'student@mirage.club'),
    mk('faculty', 'Demo Faculty', seedPass(process.env.FACULTY_PASSWORD, 'FACULTY_PASSWORD'), 'faculty', 'faculty@mirage.club'),
  ];
  const batch = fdb.batch();
  for (const row of rows) batch.set(col.doc(), row);
  await batch.commit();
  console.warn('[db] portal users seeded (admin/student/faculty). Set ADMIN/STUDENT/FACULTY_PASSWORD in .env.');
  return rows.length;
}

async function ensureUserEmails() {
  const col = fdb.collection('users');
  const snap = await col.get();
  let fixed = 0;
  for (const d of snap.docs) {
    const u = d.data();
    if (u.email) continue;
    const email =
      (u.role === 'admin' ? process.env.ADMIN_EMAIL : null) || `${String(u.username || 'user').toLowerCase()}@mirage.club`;
    await d.ref.update({ email: email.toLowerCase() });
    fixed++;
  }
  if (fixed) console.log(`[db] backfilled email on ${fixed} user(s).`);
  return fixed;
}

export async function initFirestore() {
  if (fdb) return fdb;
  let creds = null;
  try {
    creds = loadCredentials();
  } catch (err) {
    // On Cloud Functions there is no key file — fall back to Application
    // Default Credentials (the runtime's service account). Locally keep the
    // helpful "download a key" error.
    if (!process.env.K_SERVICE) throw err;
    console.warn('[db] no service-account key found — using Application Default Credentials.');
  }
  projectId = process.env.FIREBASE_PROJECT_ID || (creds && creds.project_id) || 'mirage-xr';
  admin.initializeApp(
    creds
      ? { credential: admin.credential.cert(creds), projectId }
      : { credential: admin.credential.applicationDefault(), projectId }
  );
  fdb = admin.firestore();
  const seeded = {
    projects: await seedCollection('projects', SEED_PROJECTS),
    events: await seedCollection('events', SEED_EVENTS),
    team: await seedCollection('team', SEED_TEAM),
    users: await seedUsers(),
  };
  const total = Object.values(seeded).reduce((a, b) => a + b, 0);
  if (total > 0) console.log(`[db] seeded Firestore (${projectId}):`, JSON.stringify(seeded));
  else console.log(`[db] Firestore connected (${projectId}).`);
  await ensureUserEmails();
  return fdb;
}

/* ---------------- generic document helpers ---------------- */

export async function listDocs(name) {
  const snap = await getDb().collection(name).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function countDocs(name) {
  const snap = await getDb().collection(name).count().get();
  return snap.data().count;
}

export async function getDoc(name, id) {
  if (!id) return null;
  const snap = await getDb().collection(name).doc(String(id)).get();
  if (!snap.exists) return null;
  return { id: snap.id, ...snap.data() };
}

export async function addDoc(name, data) {
  const ref = await getDb().collection(name).add(data);
  const snap = await ref.get();
  return { id: ref.id, ...snap.data() };
}

export async function setDoc(name, id, data) {
  await getDb().collection(name).doc(String(id)).set(data, { merge: true });
  return getDoc(name, id);
}

export async function delDoc(name, id) {
  await getDb().collection(name).doc(String(id)).delete();
}

export async function findUserByUsername(username) {
  const snap = await getDb().collection('users').where('username', '==', String(username).trim()).limit(1).get();
  if (snap.empty) return null;
  const d = snap.docs[0];
  return { id: d.id, ...d.data() };
}

export async function findUserByEmail(email) {
  const snap = await getDb().collection('users').where('email', '==', String(email).trim().toLowerCase()).limit(1).get();
  if (snap.empty) return null;
  const d = snap.docs[0];
  return { id: d.id, ...d.data() };
}

/* ---------------- pagination helper (in-memory, tiny datasets) ---------------- */

export function paginate(items, page, limit) {
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / limit));
  const start = (page - 1) * limit;
  return { items: items.slice(start, start + limit), total, page, pages };
}
