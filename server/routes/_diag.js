/* TEMPORARY diagnostics — outbound connectivity probe. Delete after use. */
import net from 'node:net';
import dns from 'node:dns';

const router = (await import('express')).Router();

function tcpProbe(host, port, ms = 6000) {
  return new Promise((resolve) => {
    const started = Date.now();
    const sock = net.connect({ host, port });
    const done = (result) => {
      sock.destroy();
      resolve({ host, port, ms: Date.now() - started, ...result });
    };
    sock.setTimeout(ms, () => done({ ok: false, err: 'TIMEOUT' }));
    sock.once('connect', () => done({ ok: true }));
    sock.once('error', (e) => done({ ok: false, err: e.code || e.message }));
  });
}

function resolve4(host) {
  return new Promise((resolve) => {
    dns.resolve4(host, (err, addrs) => resolve(err ? { err: err.code } : { addrs }));
  });
}

router.get('/', async (_req, res) => {
  const targets = [
    ['smtp.gmail.com', 465],
    ['smtp.gmail.com', 587],
    ['smtp.sendgrid.net', 587],
    ['smtp.office365.com', 587],
    ['smtp.mailgun.org', 587],
    ['www.googleapis.com', 443],
    ['gmail.googleapis.com', 443],
    ['api.brevo.com', 443],
    ['example.com', 80],
  ];
  const results = [];
  for (const [h, p] of targets) results.push(await tcpProbe(h, p));
  const dns4 = await resolve4('smtp.gmail.com');
  res.json({ results, dns4 });
});

export default router;
