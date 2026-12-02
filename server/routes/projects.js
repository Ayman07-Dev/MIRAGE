import { Router } from 'express';
import { listDocs, getDoc, addDoc, setDoc, delDoc, paginate } from '../database/firestore.js';
import { requireAuth, logActivity } from '../middleware/auth.js';
import { clean, cleanArray, requireFields, isHttpUrl, limitOf, pageOf, ah } from '../middleware/validate.js';

const router = Router();

function payload(body) {
  return {
    name: clean(body?.name),
    description: clean(body?.description),
    image_url: clean(body?.image_url),
    project_url: clean(body?.project_url),
    category: clean(body?.category) || 'AR',
    technologies: cleanArray(body?.technologies),
    team_members: cleanArray(body?.team_members),
    date: clean(body?.date),
  };
}

function valid(body) {
  const p = payload(body);
  if (!p.name) return { error: 'Project name is required.' };
  if (!isHttpUrl(p.project_url)) return { error: 'Project URL must be a valid link.' };
  if (!isHttpUrl(p.image_url)) return { error: 'Image URL must be a valid link.' };
  return { data: p };
}

router.get(
  '/',
  ah(async (req, res) => {
    const q = clean(req.query.q).toLowerCase();
    const category = clean(req.query.category);
    const page = pageOf(req.query);
    const limit = limitOf(req.query, 6);

    let items = await listDocs('projects');
    if (q) {
      items = items.filter((p) =>
        [p.name, p.description, p.category, (p.technologies || []).join(' ')]
          .join(' ')
          .toLowerCase()
          .includes(q)
      );
    }
    if (category && category !== 'All') {
      items = items.filter((p) => String(p.category || '').toLowerCase() === category.toLowerCase());
    }
    items.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.id).localeCompare(String(a.id)));

    res.json(paginate(items, page, limit));
  })
);

router.get(
  '/:id',
  ah(async (req, res) => {
    const row = await getDoc('projects', req.params.id);
    if (!row) return res.status(404).json({ error: 'Project not found.' });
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
    const row = await addDoc('projects', { ...data, created_at: ts, updated_at: ts });

    await logActivity(req.admin.id, 'Created Project', 'project', row.id);
    res.status(201).json(row);
  })
);

router.put(
  '/:id',
  requireAuth,
  ah(async (req, res) => {
    const existing = await getDoc('projects', req.params.id);
    if (!existing) return res.status(404).json({ error: 'Project not found.' });

    const { error, data } = valid(req.body);
    if (error) return res.status(400).json({ error });

    const row = await setDoc('projects', existing.id, { ...data, updated_at: new Date().toISOString() });

    await logActivity(req.admin.id, 'Edited Project', 'project', existing.id);
    res.json(row);
  })
);

router.delete(
  '/:id',
  requireAuth,
  ah(async (req, res) => {
    const existing = await getDoc('projects', req.params.id);
    if (!existing) return res.status(404).json({ error: 'Project not found.' });
    await delDoc('projects', existing.id);
    await logActivity(req.admin.id, 'Deleted Project', 'project', existing.id);
    res.json({ ok: true, id: existing.id });
  })
);

export default router;
