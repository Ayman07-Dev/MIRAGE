export function clean(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

/* Wrap async route handlers so rejections reach Express error middleware. */
export function ah(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function cleanArray(value, max = 40) {
  if (Array.isArray(value)) return value.map(clean).filter(Boolean).slice(0, max);
  if (typeof value === 'string') {
    const parsed = safeJson(value);
    if (Array.isArray(parsed)) return parsed.map(clean).filter(Boolean).slice(0, max);
    return value
      .split(',')
      .map(clean)
      .filter(Boolean)
      .slice(0, max);
  }
  return [];
}

function safeJson(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function parseJsonArray(value, fallback = []) {
  if (Array.isArray(value)) return value;
  const parsed = safeJson(value);
  return Array.isArray(parsed) ? parsed : fallback;
}

export function requireFields(fields) {
  return (req, res, next) => {
    const missing = fields.filter((f) => !clean(req.body?.[f]));
    if (missing.length) {
      return res.status(400).json({ error: `Missing required field(s): ${missing.join(', ')}.` });
    }
    next();
  };
}

export function isHttpUrl(value) {
  if (!value) return true;
  return /^(https?:\/\/|\/|data:image\/|blob:)/i.test(value);
}

export function limitOf(query, def = 6, max = 60) {
  const n = parseInt(query.limit, 10);
  if (Number.isNaN(n) || n <= 0) return def;
  return Math.min(n, max);
}

export function pageOf(query) {
  const n = parseInt(query.page, 10);
  return Number.isNaN(n) || n < 1 ? 1 : n;
}
