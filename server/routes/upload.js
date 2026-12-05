import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import multer from 'multer';
import { permsFor, logActivity } from '../middleware/auth.js';

const router = Router();

/* On Cloud Functions the filesystem is read-only except /tmp */
const UPLOADS_DIR = process.env.K_SERVICE
  ? path.join(os.tmpdir(), 'mirage-uploads')
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'uploads');

const FOLDERS = ['projects', 'events', 'team'];
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml', 'image/gif']);
const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.svg', '.gif']);
const MAX_SIZE = 5 * 1024 * 1024;

const storage = multer.diskStorage({
  destination(req, _file, cb) {
    const folder = FOLDERS.includes(req.query.folder) ? req.query.folder : null;
    if (!folder) return cb(new Error('Unknown upload folder. Use ?folder=projects|events|team'));
    const dir = path.join(UPLOADS_DIR, folder);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename(_req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXT.has(ext) ? ext : '.png';
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`);
  },
});

function fileFilter(_req, file, cb) {
  if (!ALLOWED_TYPES.has(file.mimetype)) {
    return cb(new Error('Unsupported file type. Allowed: JPEG, PNG, WebP, SVG, GIF.'));
  }
  cb(null, true);
}

const upload = multer({ storage, fileFilter, limits: { fileSize: MAX_SIZE, files: 1 } });

const MAGIC = [
  { bytes: [0xff, 0xd8, 0xff], mime: 'image/jpeg' },
  { bytes: [0x89, 0x50, 0x4e, 0x47], mime: 'image/png' },
  { bytes: [0x47, 0x49, 0x46, 0x38], mime: 'image/gif' },
];

function sniff(buffer) {
  if (buffer.slice(0, 4).toString('ascii') === '<svg' || buffer.slice(0, 5).toString('ascii') === '<?xml') {
    return 'image/svg+xml';
  }
  if (buffer.length > 12 && buffer.slice(0, 4).toString('ascii') === 'RIFF' && buffer.slice(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  for (const sig of MAGIC) {
    if (sig.bytes.every((b, i) => buffer[i] === b)) return sig.mime;
  }
  return null;
}

/* Folder → required permission: events images need the events permission,
   projects/team images need content. Any signed-in member may upload
   nothing else. */
function requireUploadPerm(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
  const folder = req.query.folder;
  if (!FOLDERS.includes(folder)) {
    return res.status(400).json({ error: 'Unknown upload folder. Use ?folder=projects|events|team' });
  }
  const need = folder === 'events' ? 'events' : 'content';
  const perms = req.user.permissions || permsFor(req.user);
  if (!perms[need]) {
    return res.status(403).json({ error: 'You do not have permission to upload images.' });
  }
  next();
}

router.post('/', requireUploadPerm, (req, res) => {
  upload.single('image')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Upload failed.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'No image file received.' });
    }

    const handle = fs.openSync(req.file.path, 'r');
    const head = Buffer.alloc(64);
    fs.readSync(handle, head, 0, 64, 0);
    fs.closeSync(handle);

    const detected = sniff(head);
    const claimed = req.file.mimetype;
    const compatible =
      detected &&
      (detected === claimed ||
        (detected === 'image/jpeg' && claimed === 'image/jpg') ||
        (detected === 'image/svg+xml' && claimed === 'text/xml'));

    if (!compatible) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'File content does not match a supported image format.' });
    }

    const folder = path.basename(path.dirname(req.file.path));
    const url = `/uploads/${folder}/${req.file.filename}`;
    logActivity(req.user.id, 'Uploaded Image', folder, null);
    res.status(201).json({ url, size: req.file.size, mime: detected });
  });
});

export default router;
