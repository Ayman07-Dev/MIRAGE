import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { listDocs, getDoc, addDoc, setDoc, delDoc, getDb, findUserByEmail } from '../database/firestore.js';
import { requirePerm, logActivity, PORTAL_ROLES, PERMISSION_KEYS, permsFor } from '../middleware/auth.js';
import { sendInviteEmail } from '../email.js';
import { clean, ah } from '../middleware/validate.js';

const router = Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* Everyone with the `people` permission may manage members, but only
   full admins may hand out the admin role or the people permission
   itself — otherwise a delegated editor could escalate themselves. */
function isAdmin(req) {
  return !!(req.admin || (req.user && req.user.role === 'admin'));
}

function genTempPassword() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (n) => Array.from({ length: n }, () => A[Math.floor(Math.random() * A.length)]).join('');
  return `MRG-${pick(4)}-${pick(4)}`;
}

function parsePermissions(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out = {};
  for (const key of PERMISSION_KEYS) {
    if (typeof value[key] === 'boolean') out[key] = value[key];
  }
  return Object.keys(out).length ? out : null;
}

function publicRow(u, selfId) {
  return {
    id: u.id,
    name: u.name || '—',
    username: u.username || '',
    email: u.email || u.username || '',
    role: PORTAL_ROLES.includes(u.role) ? u.role : 'student',
    permissions: u.permissions && typeof u.permissions === 'object' ? u.permissions : null,
    effective: permsFor({ role: u.role, permissions: u.permissions }),
    email_verified: !!u.email_verified,
    must_change_password: !!u.must_change_password,
    invite_pending: !!u.invite_token && !u.email_verified,
    google: !!u.google,
    created_at: u.created_at || null,
    last_login: u.last_login || null,
    avatar: u.avatar || null,
    is_self: u.id === selfId,
  };
}

async function countAdmins(excludeId) {
  const rows = (await listDocs('users')).filter(
    (u) => u.role === 'admin' && u.id !== excludeId
  );
  return rows.length;
}

/* ---------- list every member ---------- */
router.get(
  '/',
  requirePerm('people'),
  ah(async (req, res) => {
    const rows = await listDocs('users');
    rows.sort((a, b) => {
      const ra = PORTAL_ROLES.indexOf(a.role);
      const rb = PORTAL_ROLES.indexOf(b.role);
      return ra - rb || String(a.name || '').localeCompare(String(b.name || ''));
    });
    res.json({ items: rows.map((u) => publicRow(u, req.user.id)) });
  })
);

/* ---------- add a person (invite / chosen password / Google-only) ---------- */
router.post(
  '/',
  requirePerm('people'),
  ah(async (req, res) => {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const role = clean(req.body?.role) || 'student';
    const mode = clean(req.body?.mode) || 'invite';
    const permissions = parsePermissions(req.body?.permissions);

    if (!name || name.length > 80) return res.status(400).json({ error: 'Name is required (max 80 characters).' });
    if (!EMAIL_RE.test(email) || email.length > 254) {
      return res.status(400).json({ error: 'A valid email address is required.' });
    }
    if (!PORTAL_ROLES.includes(role)) return res.status(400).json({ error: 'Unknown role.' });
    if (!['invite', 'password', 'google'].includes(mode)) {
      return res.status(400).json({ error: 'Unknown access mode.' });
    }
    if (role === 'admin' && !isAdmin(req)) {
      return res.status(403).json({ error: 'Only an admin can create admin accounts.' });
    }
    if (permissions && permissions.people && !isAdmin(req)) {
      return res.status(403).json({ error: 'Only an admin can grant people management.' });
    }
    if (await findUserByEmail(email)) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const base = {
      username: email,
      name,
      email,
      role,
      created_at: new Date().toISOString(),
      last_login: null,
      google: mode === 'google',
      ...(permissions ? { permissions } : {}),
    };

    let tempPassword = null;
    let inviteToken = null;
    let verifyUrl = null;

    if (mode === 'invite') {
      tempPassword = genTempPassword();
      inviteToken = crypto.randomBytes(24).toString('hex');
      Object.assign(base, {
        password_hash: bcrypt.hashSync(tempPassword, 12),
        email_verified: false,
        must_change_password: true,
        invite_token: inviteToken,
        invite_expires: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
      });
    } else if (mode === 'password') {
      const password = String(req.body?.password || '');
      if (password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters.' });
      }
      Object.assign(base, {
        password_hash: bcrypt.hashSync(password, 12),
        email_verified: true,
        must_change_password: false,
      });
    } else {
      Object.assign(base, { password_hash: null, email_verified: true, must_change_password: false });
    }

    const user = await addDoc('users', base);
    await logActivity(req.user.id, `Added ${role} member ${email}`, 'user', user.id);

    let outbox = false;
    if (mode === 'invite') {
      const appUrl = (process.env.APP_URL || 'http://localhost:5000').replace(/\/+$/, '');
      verifyUrl = `${appUrl}/verify-email?token=${inviteToken}`;
      const result = await sendInviteEmail({ to: email, name, tempPassword, verifyUrl, appUrl });
      outbox = result.mode === 'outbox';
    }

    const message =
      mode === 'invite'
        ? outbox
          ? `${name} added — but NO email was actually sent. Share the temporary password and verification link below with them directly.`
          : `${name} invited. An email with a temporary password and verification link was sent to ${email}.`
        : mode === 'password'
          ? `${name} added — they can sign in at /login with the password you set.`
          : `${name} added — they can sign in with Google using ${email}.`;

    res.status(201).json({
      ok: true,
      message,
      user: publicRow({ id: user.id, ...base }, req.user.id),
      ...(mode === 'invite' && outbox ? { devPassword: tempPassword, verifyUrl } : {}),
    });
  })
);

/* ---------- edit name / role / permissions ---------- */
router.patch(
  '/:id',
  requirePerm('people'),
  ah(async (req, res) => {
    const id = String(req.params.id || '').trim();
    const existing = await getDoc('users', id);
    if (!existing) return res.status(404).json({ error: 'Member not found.' });

    const patch = {};
    const name = req.body?.name !== undefined ? String(req.body?.name || '').trim() : null;
    if (name !== null) {
      if (!name || name.length > 80) return res.status(400).json({ error: 'Name must be 1–80 characters.' });
      patch.name = name;
    }

    if (req.body?.role !== undefined) {
      const role = clean(req.body.role);
      if (!PORTAL_ROLES.includes(role)) return res.status(400).json({ error: 'Unknown role.' });
      if (role !== existing.role) {
        if (existing.id === req.user.id) {
          return res.status(403).json({ error: 'You cannot change your own role.' });
        }
        if (role === 'admin' && !isAdmin(req)) {
          return res.status(403).json({ error: 'Only an admin can grant the admin role.' });
        }
        if (existing.role === 'admin' && (await countAdmins(existing.id)) === 0) {
          return res.status(403).json({ error: 'This is the last admin — promote someone else first.' });
        }
        patch.role = role;
      }
    }

    if (req.body?.permissions !== undefined) {
      if (existing.id === req.user.id) {
        return res.status(403).json({ error: 'You cannot change your own permissions.' });
      }
      const permissions = parsePermissions(req.body.permissions);
      if (!permissions) return res.status(400).json({ error: 'Permissions must be an object of true/false flags.' });
      if (permissions.people && !isAdmin(req)) {
        return res.status(403).json({ error: 'Only an admin can grant people management.' });
      }
      // Persist the effective view: start from what's displayed, apply changes.
      const current = permsFor(existing);
      patch.permissions = { ...current, ...permissions };
    }

    if (!Object.keys(patch).length) return res.status(400).json({ error: 'Nothing to update.' });

    const row = await setDoc('users', id, patch);
    const changes = Object.keys(patch).join(', ');
    await logActivity(req.user.id, `Updated ${existing.email || existing.username} (${changes})`, 'user', id);
    res.json({ ok: true, user: publicRow(row, req.user.id) });
  })
);

/* ---------- remove a member ---------- */
router.delete(
  '/:id',
  requirePerm('people'),
  ah(async (req, res) => {
    const id = String(req.params.id || '').trim();
    const existing = await getDoc('users', id);
    if (!existing) return res.status(404).json({ error: 'Member not found.' });
    if (existing.id === req.user.id) {
      return res.status(403).json({ error: 'You cannot delete your own account.' });
    }
    if (existing.role === 'admin' && !isAdmin(req)) {
      return res.status(403).json({ error: 'Only an admin can remove an admin.' });
    }
    if (existing.role === 'admin' && (await countAdmins(existing.id)) === 0) {
      return res.status(403).json({ error: 'This is the last admin — promote someone else first.' });
    }

    await delDoc('users', id);
    // Drop any live sessions for the removed account.
    try {
      const sessions = await getDb().collection('sessions').get();
      const jobs = sessions.docs
        .filter((d) => d.data().userId === id || d.data().adminId === id)
        .map((d) => d.ref.delete());
      await Promise.all(jobs);
    } catch {
      /* best effort */
    }
    await logActivity(req.user.id, `Removed member ${existing.email || existing.username}`, 'user', id);
    res.json({ ok: true, id });
  })
);

/* ---------- re-send a pending invite with a fresh temp password ---------- */
router.post(
  '/:id/resend',
  requirePerm('people'),
  ah(async (req, res) => {
    const id = String(req.params.id || '').trim();
    const existing = await getDoc('users', id);
    if (!existing) return res.status(404).json({ error: 'Member not found.' });
    if (existing.email_verified) {
      return res.status(409).json({ error: 'This member is already verified — no invite to resend.' });
    }
    if (!existing.invite_token) {
      return res.status(409).json({ error: 'No pending invite for this member.' });
    }

    const tempPassword = genTempPassword();
    const inviteToken = crypto.randomBytes(24).toString('hex');
    const inviteExpires = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
    await setDoc('users', id, {
      password_hash: bcrypt.hashSync(tempPassword, 12),
      invite_token: inviteToken,
      invite_expires: inviteExpires,
      must_change_password: true,
    });

    const appUrl = (process.env.APP_URL || 'http://localhost:5000').replace(/\/+$/, '');
    const verifyUrl = `${appUrl}/verify-email?token=${inviteToken}`;
    const email = existing.email || existing.username;
    const result = await sendInviteEmail({
      to: email,
      name: existing.name || email,
      tempPassword,
      verifyUrl,
      appUrl,
    });
    await logActivity(req.user.id, `Re-sent invite to ${email}`, 'user', id);

    const outbox = result.mode === 'outbox';
    res.json({
      ok: true,
      message: outbox
        ? `NO email was actually sent — share the new temporary password and link below directly.`
        : `A fresh invite was sent to ${email}.`,
      ...(outbox ? { devPassword: tempPassword, verifyUrl } : {}),
    });
  })
);

export default router;
