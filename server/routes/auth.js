import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import {
  createSession,
  createUserSession,
  destroySession,
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
  logActivity,
  verifyPassword,
  verifyUser,
  setLastLogin,
  setUserLastLogin,
  updatePassword,
} from '../middleware/auth.js';
import { clean } from '../middleware/validate.js';
import { ah } from '../middleware/validate.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait a few minutes and try again.' },
});

router.post(
  '/login',
  loginLimiter,
  ah(async (req, res) => {
    const username = clean(req.body?.username);
    const password = clean(req.body?.password);
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }

    const admin = await verifyPassword(username, password);
    if (!admin) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const token = await createSession(admin.id);
    setSessionCookie(res, token);
    await setLastLogin(admin.id);
    await logActivity(admin.id, 'Logged in', 'auth');

    res.json({ ok: true, token, admin: { id: admin.id, username: admin.username } });
  })
);

router.post(
  '/logout',
  ah(async (req, res) => {
    if (req.admin) await logActivity(req.admin.id, 'Logged out', 'auth');
    await destroySession(req);
    clearSessionCookie(res);
    res.json({ ok: true });
  })
);

router.post(
  '/user-login',
  loginLimiter,
  ah(async (req, res) => {
    const username = clean(req.body?.username);
    const password = clean(req.body?.password);
    const role = clean(req.body?.role);
    if (!username || !password || !role) {
      return res.status(400).json({ error: 'Username, password and role are required.' });
    }

    if (role === 'admin') {
      const admin = await verifyPassword(username, password);
      if (!admin) {
        return res.status(401).json({ error: 'Invalid credentials for this role.' });
      }
      const token = await createSession(admin.id);
      setSessionCookie(res, token);
      await setLastLogin(admin.id);
      return res.json({ ok: true, token, user: { id: admin.id, username: admin.username, name: 'Lab Admin', role: 'admin' } });
    }

    const user = await verifyUser(username, password, role);
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials for this role.' });
    }
    const token = await createUserSession(user.id, user.role);
    setSessionCookie(res, token);
    await setUserLastLogin(user.id);
    res.json({ ok: true, token, user });
  })
);

import { OAuth2Client } from 'google-auth-library';

let googleClient = null;

/* Only allowlisted Google emails may sign in.
   GOOGLE_ADMIN_EMAIL is always allowed. Empty allowlist = open to any Google account. */
export function isGoogleEmailAllowed(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!e) return false;
  const adminEmail = (process.env.GOOGLE_ADMIN_EMAIL || '').trim().toLowerCase();
  if (adminEmail && e === adminEmail) return true;
  const raw = (process.env.GOOGLE_ALLOWED_EMAILS || '').trim();
  if (!raw) return true;
  return raw
    .split(',')
    .some((s) => s.trim().toLowerCase() === e);
}

router.post(
  '/google',
  loginLimiter,
  ah(async (req, res) => {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) {
      return res.status(503).json({ error: 'Google sign-in is not configured on this server.' });
    }
    const idToken = clean(req.body?.idToken);
    if (!idToken) return res.status(400).json({ error: 'Missing Google credential.' });
    if (typeof req.body?.idToken !== 'string' || !idToken.includes('.')) {
      return res.status(400).json({ error: 'Malformed Google credential.' });
    }

    let payload;
    try {
      if (!googleClient) googleClient = new OAuth2Client();
      const ticket = await googleClient.verifyIdToken({ idToken, audience: clientId });
      payload = ticket.getPayload();
    } catch (e) {
      console.error('[auth:google] verifyIdToken failed:', e.message);
      return res.status(401).json({ error: 'Google sign-in could not be verified.' });
    }

    const email = String(payload?.email || '').toLowerCase();
    if (!email || payload.email_verified !== true) {
      return res.status(401).json({ error: 'Google account email is not verified.' });
    }

    const { findUserByEmail, addDoc } = await import('../database/firestore.js');
    const adminEmail = (process.env.GOOGLE_ADMIN_EMAIL || '').toLowerCase();
    let user = await findUserByEmail(email);
    let created = false;

    /* Allowlist: env list (GOOGLE_ADMIN_EMAIL / GOOGLE_ALLOWED_EMAILS) OR an
       account the admin already created in the dashboard — the People section
       is the source of truth for who may enter. */
    if (!isGoogleEmailAllowed(email) && !user) {
      return res.status(403).json({ error: 'This Google account is not authorized for MIRAGE. Ask the admin to add it.' });
    }

    if (!user) {
      user = await addDoc('users', {
        username: email,
        name: payload.name || email.split('@')[0],
        email,
        password_hash: null,
        role: adminEmail && email === adminEmail ? 'admin' : 'student',
        created_at: new Date().toISOString(),
        last_login: null,
        google: true,
        email_verified: true,
        must_change_password: false,
      });
      created = true;
    } else {
      const { setDoc } = await import('../database/firestore.js');
      if (adminEmail && email === adminEmail && user.role !== 'admin') {
        user = await setDoc('users', user.id, { role: 'admin' });
      }
      if (!user.email_verified) {
        user = await setDoc('users', user.id, { email_verified: true });
      }
    }

    let token;
    if (user.role === 'admin') {
      token = await createSession(user.id);
      setSessionCookie(res, token);
      await setLastLogin(user.id);
    } else {
      token = await createUserSession(user.id, user.role);
      setSessionCookie(res, token);
      await setUserLastLogin(user.id);
    }
    await logActivity(user.id, created ? 'Signed in with Google (new account)' : 'Signed in with Google', 'auth');
    res.json({
      ok: true,
      token,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        email,
        role: user.role,
        emailVerified: true,
        mustChangePassword: !!user.must_change_password,
      },
    });
  })
);

const verifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes.' },
});

router.get(
  '/verify-email',
  verifyLimiter,
  ah(async (req, res) => {
    const token = clean(req.query?.token);
    if (!token) return res.status(400).json({ error: 'Verification token is missing.' });
    const { getDb } = await import('../database/firestore.js');
    const snap = await getDb().collection('users').where('invite_token', '==', token).limit(1).get();
    if (snap.empty) {
      return res.status(400).json({ error: 'Invalid or already used verification link.' });
    }
    const doc = snap.docs[0];
    const u = doc.data();
    if (!u.invite_expires || new Date(u.invite_expires).getTime() < Date.now()) {
      return res.status(410).json({ error: 'This invitation link has expired. Ask the admin to send a new invite.' });
    }
    await doc.ref.update({ email_verified: true, invite_token: null, invite_expires: null });
    await logActivity(doc.id, 'Verified email address', 'user', doc.id);
    res.json({
      ok: true,
      message: 'Email verified. You can now sign in with your temporary password and set your own.',
      email: u.email,
    });
  })
);

/* In-person fallback: verify with the temporary password when the emailed
   link never arrived (SMTP not configured) or the admin handed it over
   directly. Only pending invitees can use this, and the invite must be
   unexpired. Rate-limited by verifyLimiter. */
router.post(
  '/verify-email',
  verifyLimiter,
  ah(async (req, res) => {
    const email = clean(req.body?.email).toLowerCase();
    const password = clean(req.body?.password);
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and temporary password are required.' });
    }
    const { getDb } = await import('../database/firestore.js');
    const snap = await getDb().collection('users').where('email', '==', email).limit(1).get();
    if (snap.empty) return res.status(404).json({ error: 'No pending invitation for this email.' });
    const doc = snap.docs[0];
    const u = doc.data();
    if (u.email_verified) {
      return res.status(409).json({ error: 'This email is already verified — sign in instead.' });
    }
    if (!u.invite_token) {
      return res.status(400).json({ error: 'No pending invitation for this email.' });
    }
    if (!u.invite_expires || new Date(u.invite_expires).getTime() < Date.now()) {
      return res.status(410).json({ error: 'This invitation has expired. Ask the admin to send a new invite.' });
    }
    if (!u.password_hash || !bcrypt.compareSync(String(password), u.password_hash)) {
      return res.status(401).json({ error: 'That temporary password is not correct.' });
    }
    await doc.ref.update({ email_verified: true, invite_token: null, invite_expires: null });
    await logActivity(doc.id, 'Verified email address (temporary password)', 'user', doc.id);
    res.json({
      ok: true,
      message: 'Email verified. Sign in with your temporary password, then choose your own.',
      email: u.email,
    });
  })
);

router.get('/session', (req, res) => {
  if (!req.admin) return res.json({ authenticated: false, admin: null });
  res.json({ authenticated: true, admin: { id: req.admin.id, username: req.admin.username } });
});

router.get('/me', (req, res) => {
  if (!req.user) return res.json({ authenticated: false, user: null });
  res.json({ authenticated: true, user: req.user });
});

/* ---------- profile personalisation: display name, username, avatar ---------- */
const USERNAME_RE = /^[a-z0-9._@+-]{3,80}$/i;
const AVATAR_RE = /^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i;
const AVATAR_MAX = 400_000; // ~300 KB of image once base64-decoded

router.post(
  '/profile',
  ah(async (req, res) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });

    const name = clean(req.body?.name);
    const username = clean(req.body?.username);
    if (!name || name.length > 80) {
      return res.status(400).json({ error: 'Display name must be 1–80 characters.' });
    }
    if (!USERNAME_RE.test(username)) {
      return res.status(400).json({
        error: 'Username must be 3–80 characters: letters, numbers and . _ + - @ only.',
      });
    }

    const { getDoc, setDoc } = await import('../database/firestore.js');
    const me = await getDoc('users', req.user.id);
    if (!me) return res.status(401).json({ error: 'Account not found.' });

    const patch = { name, username };

    // Uniqueness — username doubles as a login identifier, so it must not
    // collide with anyone else's username or email.
    const changed =
      String(username).toLowerCase() !== String(me.username || '').toLowerCase();
    if (changed) {
      const { getDb } = await import('../database/firestore.js');
      const col = getDb().collection('users');
      for (const value of [username, username.toLowerCase()]) {
        let snap = await col.where('username', '==', value).limit(1).get();
        if (!snap.empty && snap.docs[0].id !== me.id) {
          return res.status(409).json({ error: 'That username is already taken.' });
        }
        snap = await col.where('email', '==', value.toLowerCase()).limit(1).get();
        if (!snap.empty && snap.docs[0].id !== me.id) {
          return res.status(409).json({ error: 'That username belongs to another member’s email.' });
        }
      }
    }

    if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'avatar')) {
      const avatar = req.body.avatar;
      if (avatar === null || avatar === '') {
        patch.avatar = null;
      } else if (typeof avatar !== 'string' || avatar.length > AVATAR_MAX || !AVATAR_RE.test(avatar)) {
        return res.status(400).json({
          error: 'Profile picture must be a PNG, JPEG, WebP or GIF image under 300 KB.',
        });
      } else {
        patch.avatar = avatar;
      }
    }

    const row = await setDoc('users', me.id, patch);
    await logActivity(req.user.id, 'Updated profile', 'user', me.id);
    res.json({
      ok: true,
      message: 'Profile updated.',
      user: {
        id: row.id,
        username: row.username,
        name: row.name,
        email: row.email || null,
        role: row.role,
        avatar: row.avatar || null,
        emailVerified: !!row.email_verified,
        mustChangePassword: !!row.must_change_password,
        permissions: req.user.permissions,
        last_login: row.last_login || null,
      },
    });
  })
);

router.post(
  '/change-password',
  ah(async (req, res) => {
    if (!req.admin && !req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const next = clean(req.body?.newPassword);
    if (!next) return res.status(400).json({ error: 'New password is required.' });
    if (next.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    }

    if (req.admin) {
      const { getDoc } = await import('../database/firestore.js');
      const row = await getDoc('users', req.admin.id);
      const current = clean(req.body?.currentPassword);
      // A Google-created admin may have no password yet — then there is
      // nothing to verify against and the current password is optional.
      if (row && row.password_hash) {
        if (!current) return res.status(400).json({ error: 'Current password is required.' });
        const check = await verifyPassword(req.admin.username, current);
        if (!check) return res.status(401).json({ error: 'Current password is incorrect.' });
      }
      await updatePassword(req.admin.id, next);
      await logActivity(req.admin.id, 'Changed password', 'auth', req.admin.id);
      return res.json({ ok: true, message: 'Password updated successfully.' });
    }

    const { getDoc, setDoc } = await import('../database/firestore.js');
    const user = await getDoc('users', req.user.id);
    if (!user) return res.status(401).json({ error: 'Account not found.' });

    if (user.must_change_password && !user.email_verified) {
      return res.status(403).json({
        error: 'Verify your email first — open the verification link we sent you, then set your password.',
      });
    }

    if (user.password_hash) {
      const current = clean(req.body?.currentPassword);
      if (!current) return res.status(400).json({ error: 'Current password is required.' });
      if (!bcrypt.compareSync(String(current), user.password_hash)) {
        return res.status(401).json({ error: 'Current password is incorrect.' });
      }
    }

    await setDoc('users', user.id, {
      password_hash: bcrypt.hashSync(next, 12),
      must_change_password: false,
    });
    await logActivity(req.user.id, 'Changed password', 'auth', req.user.id);
    res.json({ ok: true, message: 'Password updated successfully.' });
  })
);

router.get(
  '/activity',
  requireAuth,
  ah(async (req, res) => {
    const { listDocs } = await import('../database/firestore.js');
    const rows = await listDocs('activity');
    rows.sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
    res.json({
      items: rows.slice(0, 25).map((r) => ({
        id: r.id,
        action: r.action,
        entity_type: r.entity_type,
        entity_id: r.entity_id,
        timestamp: r.timestamp,
      })),
    });
  })
);

export default router;
