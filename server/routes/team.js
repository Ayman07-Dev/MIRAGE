import { Router } from 'express';
import { listDocs, getDoc, addDoc, setDoc, delDoc, paginate } from '../database/firestore.js';
import { requireAuth, logActivity } from '../middleware/auth.js';
import { clean, cleanArray, isHttpUrl, limitOf, pageOf, ah } from '../middleware/validate.js';

const router = Router();

function payload(body) {
  return {
    name: clean(body?.name),
    position: clean(body?.position),
    bio: clean(body?.bio),
    image_url: clean(body?.image_url),
    instagram: clean(body?.instagram),
    linkedin: clean(body?.linkedin),
    other_links: cleanArray(body?.other_links, 6),
  };
}

function valid(body) {
  const data = payload(body);
  if (!data.name) return { error: 'Member name is required.' };
  for (const url of [data.image_url, data.instagram, data.linkedin, ...data.other_links]) {
    if (!isHttpUrl(url)) return { error: 'All links must be valid URLs.' };
  }
  return { data };
}

router.get(
  '/',
  ah(async (req, res) => {
    const page = pageOf(req.query);
    const limit = limitOf(req.query, 60, 200);
    const items = await listDocs('team');
    items.sort(
      (a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.name || '').localeCompare(String(b.name || ''))
    );
    res.json(paginate(items, page, limit));
  })
);

router.get(
  '/:id',
  ah(async (req, res) => {
    const row = await getDoc('team', req.params.id);
    if (!row) return res.status(404).json({ error: 'Member not found.' });
    res.json(row);
  })
);

router.post(
  '/',
  requireAuth,
  ah(async (req, res) => {
    const { error, data } = valid(req.body);
    if (error) return res.status(400).json({ error });

    const ts = new Date().toISOString();
    const row = await addDoc('team', { ...data, created_at: ts, updated_at: ts });

    await logActivity(req.admin.id, 'Added Team Member', 'team', row.id);
    res.status(201).json(row);
  })
);

router.put(
  '/:id',
  requireAuth,
  ah(async (req, res) => {
    const existing = await getDoc('team', req.params.id);
    if (!existing) return res.status(404).json({ error: 'Member not found.' });

    const { error, data } = valid(req.body);
    if (error) return res.status(400).json({ error });

    const row = await setDoc('team', existing.id, { ...data, updated_at: new Date().toISOString() });

    await logActivity(req.admin.id, 'Updated Team Member', 'team', existing.id);
    res.json(row);
  })
);

router.delete(
  '/:id',
  requireAuth,
  ah(async (req, res) => {
    const existing = await getDoc('team', req.params.id);
    if (!existing) return res.status(404).json({ error: 'Member not found.' });
    await delDoc('team', existing.id);
    await logActivity(req.admin.id, 'Removed Team Member', 'team', existing.id);
    res.json({ ok: true, id: existing.id });
  })
);

export default router;
