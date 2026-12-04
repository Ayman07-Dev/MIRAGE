import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { listDocs, countDocs, getDb, getProjectId, findUserByEmail, addDoc } from '../database/firestore.js';
import { requireAuth, logActivity } from '../middleware/auth.js';
import { ah } from '../middleware/validate.js';
import { sendInviteEmail } from '../email.js';

const router = Router();
const EXPORTABLE = ['projects', 'events', 'team', 'users'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

router.use(requireAuth);

router.get(
  '/stats',
  ah(async (_req, res) => {
    const [projects, events, team, users, activity] = await Promise.all([
      countDocs('projects'),
      countDocs('events'),
      countDocs('team'),
      countDocs('users'),
      countDocs('activity'),
    ]);
    res.json({ projects, events, team, users, admins: users, activity, lastBackup: await lastBackup() });
  })
);

router.get(
  '/database',
  ah(async (_req, res) => {
    const [projects, events, team, users] = await Promise.all([
      countDocs('projects'),
      countDocs('events'),
      countDocs('team'),
      countDocs('users'),
    ]);
    res.json({
      engine: 'Cloud Firestore',
      location: `Firebase project ${getProjectId()}`,
      projects,
      events,
      team,
      admins: users,
      lastBackup: await lastBackup(),
    });
  })
);

async function lastBackup() {
  try {
    const snap = await getDb().collection('meta').doc('app').get();
    return (snap.exists && snap.data().lastBackup) || 'Never';
  } catch {
    return 'Never';
  }
}

async function setLastBackup() {
  const ts = new Date().toISOString();
  await getDb().collection('meta').doc('app').set({ lastBackup: ts }, { merge: true });
  return ts;
}

async function exportAll() {
  const out = { exportedAt: new Date().toISOString(), project: getProjectId() };
  for (const name of [...EXPORTABLE, 'activity']) {
    out[name] = await listDocs(name);
  }
  return out;
}

router.get(
  '/database/backup',
  ah(async (req, res) => {
    const data = await exportAll();
    const stamp = new Date().toISOString().slice(0, 10);
    await setLastBackup();
    await logActivity(req.admin.id, 'Backed up database', 'database');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="mirage-backup-${stamp}.json"`);
    res.send(JSON.stringify(data, null, 2));
  })
);

router.post(
  '/database/restore',
  ah(async (req, res) => {
    const body = req.body || {};
    const counts = {};
    for (const name of EXPORTABLE) {
      const rows = body[name];
      if (!Array.isArray(rows)) continue;
      if (rows.length > 1000) {
        return res.status(400).json({ error: `Too many ${name} rows (max 1000).` });
      }
      const existing = await listDocs(name);
      const db = getDb();
      let batch = db.batch();
      let ops = 0;
      const flush = async () => {
        if (ops > 0) await batch.commit();
        batch = db.batch();
        ops = 0;
      };
      for (const doc of existing) {
        batch.delete(db.collection(name).doc(doc.id));
        if (++ops >= 400) await flush();
      }
      for (const row of rows) {
        const { id: _drop, ...data } = row && typeof row === 'object' ? row : {};
        batch.set(db.collection(name).doc(), data);
        if (++ops >= 400) await flush();
      }
      await flush();
      counts[name] = rows.length;
    }
    await setLastBackup();
    await logActivity(req.admin.id, 'Restored database', 'database');
    res.json({ ok: true, message: 'Database restored successfully.', counts });
  })
);

function genTempPassword() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (n) =>
    Array.from({ length: n }, () => A[Math.floor(Math.random() * A.length)]).join('');
  return `MRG-${pick(4)}-${pick(4)}`;
}

router.post(
  '/faculty',
  ah(async (req, res) => {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!name || name.length > 80) {
      return res.status(400).json({ error: 'Faculty name is required.' });
    }
    if (!EMAIL_RE.test(email) || email.length > 254) {
      return res.status(400).json({ error: 'A valid email address is required.' });
    }
    if (await findUserByEmail(email)) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const tempPassword = genTempPassword();
    const inviteToken = crypto.randomBytes(24).toString('hex');
    const inviteExpires = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();

    const user = await addDoc('users', {
      username: email,
      name,
      email,
      password_hash: bcrypt.hashSync(tempPassword, 12),
      role: 'faculty',
      created_at: new Date().toISOString(),
      last_login: null,
      google: false,
      email_verified: false,
      must_change_password: true,
      invite_token: inviteToken,
      invite_expires: inviteExpires,
    });

    const appUrl = (process.env.APP_URL || 'http://localhost:5000').replace(/\/+$/, '');
    const verifyUrl = `${appUrl}/verify-email?token=${inviteToken}`;
    const result = await sendInviteEmail({
      to: email,
      name,
      tempPassword,
      verifyUrl,
      appUrl,
    });

    await logActivity(req.admin.id, `Invited faculty member ${email}`, 'user', user.id);

    const outbox = result.mode === 'outbox';
    res.status(201).json({
      ok: true,
      message: outbox
        ? `${name} invited — but SMTP is not configured, so NO email was actually sent. Share the temporary password and verification link below with them directly.`
        : `${name} invited. An email with a temporary password and verification link was sent to ${email}.`,
      ...(outbox
        ? {
            devPassword: tempPassword,
            verifyUrl,
            devNote: 'SMTP is not configured — set SMTP_HOST / SMTP_USER / SMTP_PASS to send real mail.',
          }
        : {}),
    });
  })
);

router.get(
  '/faculty',
  ah(async (_req, res) => {
    const rows = (await listDocs('users')).filter((u) => u.role === 'faculty');
    rows.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    res.json({
      items: rows.map((u) => ({
        id: u.id,
        name: u.name || '—',
        email: u.email || u.username,
        email_verified: !!u.email_verified,
        must_change_password: !!u.must_change_password,
        created_at: u.created_at || null,
        last_login: u.last_login || null,
      })),
    });
  })
);

export default router;
