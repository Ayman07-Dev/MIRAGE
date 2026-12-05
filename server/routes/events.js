import { Router } from 'express';
import { listDocs, getDoc, addDoc, setDoc, delDoc, paginate } from '../database/firestore.js';
import { requirePerm, logActivity } from '../middleware/auth.js';
import { clean, requireFields, isHttpUrl, limitOf, pageOf, ah } from '../middleware/validate.js';

const router = Router();

function payload(body) {
  return {
    name: clean(body?.name),
    description: clean(body?.description),
    date: clean(body?.date),
    time: clean(body?.time),
    location: clean(body?.location),
    image_url: clean(body?.image_url),
    registration_url: clean(body?.registration_url),
    status: clean(body?.status) === 'past' ? 'past' : 'upcoming',
  };
}

function valid(body) {
  const data = payload(body);
  if (!data.name) return { error: 'Event name is required.' };
  if (!isHttpUrl(data.image_url)) return { error: 'Image URL must be a valid link.' };
  if (!isHttpUrl(data.registration_url)) return { error: 'Registration URL must be a valid link.' };
  return { data };
}

function sortEvents(items, status) {
  const dir = status === 'past' ? -1 : 1;
  return items.sort(
    (a, b) => dir * String(a.date || '').localeCompare(String(b.date || '')) || String(b.id).localeCompare(String(a.id))
  );
}

router.get(
  '/',
  ah(async (req, res) => {
    const status = clean(req.query.status);
    const page = pageOf(req.query);
    const limit = limitOf(req.query, 50, 120);

    let items = await listDocs('events');
    if (status && status !== 'all') items = items.filter((e) => e.status === status);
    items = sortEvents(items, status);

    res.json(paginate(items, page, limit));
  })
);

router.get(
  '/:id',
  ah(async (req, res) => {
    const row = await getDoc('events', req.params.id);
    if (!row) return res.status(404).json({ error: 'Event not found.' });
    res.json(row);
  })
);

router.post(
  '/',
  requirePerm('events'),
  ah(async (req, res) => {
    const { error, data } = valid(req.body);
    if (error) return res.status(400).json({ error });

    const ts = new Date().toISOString();
    const row = await addDoc('events', { ...data, created_at: ts, updated_at: ts });

    await logActivity(req.user.id, 'Created Event', 'event', row.id);
    res.status(201).json(row);
  })
);

router.put(
  '/:id',
  requirePerm('events'),
  ah(async (req, res) => {
    const existing = await getDoc('events', req.params.id);
    if (!existing) return res.status(404).json({ error: 'Event not found.' });

    const { error, data } = valid(req.body);
    if (error) return res.status(400).json({ error });

    const row = await setDoc('events', existing.id, { ...data, updated_at: new Date().toISOString() });

    await logActivity(req.user.id, 'Edited Event', 'event', existing.id);
    res.json(row);
  })
);

router.delete(
  '/:id',
  requirePerm('events'),
  ah(async (req, res) => {
    const existing = await getDoc('events', req.params.id);
    if (!existing) return res.status(404).json({ error: 'Event not found.' });
    await delDoc('events', existing.id);
    await logActivity(req.user.id, 'Deleted Event', 'event', existing.id);
    res.json({ ok: true, id: existing.id });
  })
);

export default router;
