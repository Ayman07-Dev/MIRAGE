import crypto from 'node:crypto';
import cookie from 'cookie';
import bcrypt from 'bcryptjs';
import { getDb } from '../database/firestore.js';

export const SESSION_COOKIE = 'mirage_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;
export const PORTAL_ROLES = ['admin', 'student', 'faculty'];
export const PERMISSION_KEYS = ['events', 'people', 'content'];

/* Permission model — each role has defaults; a user doc may carry an
   explicit `permissions` object that overrides them key by key.
   Admins always hold every permission (so an admin can never lock
   themselves out of the dashboard). */
const ROLE_PERMISSIONS = {
  admin: { events: true, people: true, content: true },
  faculty: { events: true, people: false, content: true },
  student: { events: false, people: false, content: false },
};

export function permsFor(user) {
  const role = (user && user.role) || 'student';
  if (role === 'admin') return { events: true, people: true, content: true };
  const base = ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS.student;
  const over = user && user.permissions && typeof user.permissions === 'object' ? user.permissions : {};
  const out = {};
  for (const key of PERMISSION_KEYS) {
    out[key] = typeof over[key] === 'boolean' ? over[key] : base[key];
  }
  return out;
}

/* Guard for routes that manage something (events, people, content…).
   Any authenticated member passes 401; lacking the permission → 403. */
export function requirePerm(key) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const perms = req.user.permissions || permsFor(req.user);
    if (!perms[key]) {
      return res.status(403).json({ error: 'You do not have permission to manage that.' });
    }
    next();
  };
}

const now = () => new Date().toISOString();

async function putSession(data) {
  const id = crypto.randomBytes(32).toString('hex');
  await getDb()
    .collection('sessions')
    .doc(id)
    .set({ ...data, expiresAt: Date.now() + SESSION_TTL_MS, createdAt: now() });
  return id;
}

export async function createSession(adminId) {
  return putSession({ adminId, role: 'admin' });
}

export async function createUserSession(userId, role) {
  return putSession({ userId, role });
}

export async function destroySession(req) {
  const token = readToken(req);
  if (token) {
    try {
      await getDb().collection('sessions').doc(token).delete();
    } catch {
      /* already gone */
    }
  }
}

/* Cross-origin callers (Firebase Hosting → Render API) send the session as
   `Authorization: Bearer <token>` — third-party cookies are blocked in some
   browsers, so the header is the reliable path. The cookie still works for
   same-origin traffic (local dev, or the API's own pages). */
export function readToken(req) {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const t = auth.slice(7).trim();
    if (t) return t;
  }
  if (req.cookies && SESSION_COOKIE in req.cookies) return req.cookies[SESSION_COOKIE] || null;
  const header = req.headers.cookie;
  if (!header) return null;
  try {
    const parsed = cookie.parse(header);
    return parsed[SESSION_COOKIE] || null;
  } catch {
    return null;
  }
}

/* In production the site (Firebase Hosting) and the API (Render) are on
   different origins, so the cookie must be SameSite=None; Secure to be sent
   cross-site. Local dev stays Lax/non-secure. */
const CROSS_SITE = process.env.NODE_ENV === 'production';

export function setSessionCookie(res, token) {
  res.setHeader(
    'Set-Cookie',
    cookie.serialize(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: CROSS_SITE ? 'none' : 'lax',
      path: '/',
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
      secure: CROSS_SITE,
    })
  );
}

export function clearSessionCookie(res) {
  res.setHeader(
    'Set-Cookie',
    cookie.serialize(SESSION_COOKIE, '', {
      httpOnly: true,
      sameSite: CROSS_SITE ? 'none' : 'lax',
      path: '/',
      maxAge: 0,
      secure: CROSS_SITE,
    })
  );
}

export async function attachSession(req, _res, next) {
  req.admin = null;
  req.user = null;
  const token = readToken(req);
  if (!token) return next();
  try {
    const ref = getDb().collection('sessions').doc(token);
    const snap = await ref.get();
    if (!snap.exists) return next();
    const s = snap.data();
    if (!s.expiresAt || s.expiresAt < Date.now()) {
      await ref.delete().catch(() => {});
      return next();
    }
    if (s.expiresAt - Date.now() < SESSION_TTL_MS / 2) {
      await ref.update({ expiresAt: Date.now() + SESSION_TTL_MS }).catch(() => {});
    }
    if (s.role === 'admin' && s.adminId) {
      const admin = await findUser(s.adminId);
      if (!admin || admin.role !== 'admin') return next();
      req.admin = { id: admin.id, username: admin.username, sessionToken: token };
      req.user = {
        id: admin.id,
        username: admin.username,
        name: admin.name,
        email: admin.email || null,
        role: 'admin',
        emailVerified: true,
        mustChangePassword: false,
        avatar: admin.avatar || null,
        permissions: null,
        last_login: admin.last_login || null,
      };
    } else if (s.userId) {
      const user = await findUser(s.userId);
      if (!user) return next();
      req.user = {
        id: user.id,
        username: user.username,
        name: user.name,
        email: user.email || null,
        role: user.role,
        emailVerified: !!user.email_verified,
        mustChangePassword: !!user.must_change_password,
        avatar: user.avatar || null,
        permissions: user.permissions || null,
        last_login: user.last_login || null,
      };
    } else {
      return next();
    }
    req.user.permissions = permsFor(req.user);
    req.cookies = { ...(req.cookies || {}), [SESSION_COOKIE]: token };
  } catch (err) {
    console.error('[auth] session lookup failed:', err.message);
  }
  next();
}

async function findUser(id) {
  const snap = await getDb().collection('users').doc(String(id)).get();
  if (!snap.exists) return null;
  return { id: snap.id, ...snap.data() };
}

export function requireAuth(req, res, next) {
  if (req.admin) return next();
  if (req.user) {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  return res.status(401).json({ error: 'Authentication required.' });
}

export async function logActivity(adminId, action, entityType, entityId = null) {
  try {
    await getDb().collection('activity').add({
      adminId: adminId ?? null,
      action,
      entity_type: entityType,
      entity_id: entityId,
      timestamp: now(),
    });
  } catch (err) {
    console.warn('[activity] could not record:', err.message);
  }
}

async function verifyUserRow(identifier, role) {
  const id = String(identifier || '').trim();
  if (!id) return null;
  const col = getDb().collection('users');
  let snap = await col.where('username', '==', id).limit(1).get();
  if (snap.empty && id.includes('@')) {
    snap = await col.where('email', '==', id.toLowerCase()).limit(1).get();
  }
  if (snap.empty) return null;
  const d = snap.docs[0];
  const user = { id: d.id, ...d.data() };
  if (role && user.role !== role) return null;
  if (!user.password_hash) return null;
  return user;
}

export async function verifyPassword(identifier, password) {
  const user = await verifyUserRow(identifier, 'admin');
  if (!user) return null;
  const ok = bcrypt.compareSync(String(password || ''), user.password_hash);
  if (!ok) return null;
  return { id: user.id, username: user.username, email: user.email || null };
}

export async function verifyUser(identifier, password, role) {
  if (!PORTAL_ROLES.includes(role)) return null;
  const user = await verifyUserRow(identifier, role);
  if (!user) return null;
  const ok = bcrypt.compareSync(String(password || ''), user.password_hash);
  if (!ok) return null;
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    email: user.email || null,
    role: user.role,
    emailVerified: !!user.email_verified,
    mustChangePassword: !!user.must_change_password,
  };
}

export async function setLastLogin(userId) {
  await getDb().collection('users').doc(String(userId)).update({ last_login: now() }).catch(() => {});
}

export async function setUserLastLogin(userId) {
  return setLastLogin(userId);
}

export async function updatePassword(userId, newPassword) {
  const hash = bcrypt.hashSync(String(newPassword), 12);
  await getDb().collection('users').doc(String(userId)).update({ password_hash: hash });
}

const SAFE_ORIGINS = new Set(
  (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
);

export function originGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next();
  const host = req.headers.host;
  const allowed = SAFE_ORIGINS.has(origin) || origin === `http://${host}` || origin === `https://${host}`;
  if (!allowed) return res.status(403).json({ error: 'Cross-origin request blocked.' });
  next();
}
