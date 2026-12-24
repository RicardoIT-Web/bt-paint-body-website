// Customer reviews ("Avaliações") left on the public site.
// The site posts a review here; it is saved as pending in
// avaliacoes/pendentes.json in the repo (never published). Bruno approves or
// deletes it on the admin page; approved reviews go to
// avaliacoes/aprovadas.json, which the site build publishes and the home
// page shows. Each change is one commit, so the site redeploys by itself.
import express from 'express';
import crypto from 'node:crypto';

const {
  GITHUB_BRANCH = 'main',
  SITE_URL = 'https://bt-paint-body-website.onrender.com',
  SITE_ORIGINS, // optional, comma-separated, e.g. when a custom domain is added
} = process.env;

const PENDING = 'avaliacoes/pendentes.json';
const APPROVED = 'avaliacoes/aprovadas.json';
const ORIGINS = new Set(
  (SITE_ORIGINS || SITE_URL).split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean),
);
const PER_IP_MAX = 3, PER_IP_WINDOW = 60 * 60e3; // 3 reviews an hour per address
const DAY_MAX = 30; // site-wide per day
const PENDING_MAX = 50; // stop taking new ones until Bruno clears the list

const recent = new Map(); // ip -> [timestamps]
let day = { date: '', n: 0 };
setInterval(() => {
  const cut = Date.now() - PER_IP_WINDOW;
  for (const [ip, list] of recent) if (!list.some((t) => t > cut)) recent.delete(ip);
}, 10 * 60e3).unref();

function allowed(ip) {
  const now = Date.now();
  const list = (recent.get(ip) || []).filter((t) => t > now - PER_IP_WINDOW);
  const today = new Date().toISOString().slice(0, 10);
  if (day.date !== today) day = { date: today, n: 0 };
  if (list.length >= PER_IP_MAX || day.n >= DAY_MAX) return false;
  list.push(now); recent.set(ip, list); day.n += 1;
  return true;
}

const text = (v, max) => (typeof v === 'string'
  ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, max)
  : '');
const oneLine = (v, max) => text(v, max).replace(/\s+/g, ' ');

function cors(req, res, next) {
  const origin = req.get('origin');
  if (origin && ORIGINS.has(origin)) {
    res.set({
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    });
  }
  if (req.method === 'OPTIONS') return res.sendStatus(origin && ORIGINS.has(origin) ? 204 : 403);
  if (origin && !ORIGINS.has(origin)) return res.status(403).json({ error: 'Pedido recusado.' });
  next();
}

export function reviewsRouter({ gh, auth, sameOrigin }) {
  // Read a JSON file at a given commit; missing file -> fallback
  async function readJson(file, sha, fallback) {
    const f = await gh('GET', `/contents/${file}?ref=${sha}`);
    if (!f) return fallback;
    try { return JSON.parse(Buffer.from(f.content, 'base64').toString('utf8')); } catch { return fallback; }
  }

  // Read both lists, let `change` edit them, and commit the result in ONE
  // commit. If someone else committed in between, start again (up to 3 times).
  async function update(message, change) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const ref = await gh('GET', `/git/ref/heads/${GITHUB_BRANCH}`);
      const head = ref.object.sha;
      const lists = {
        pending: (await readJson(PENDING, head, { reviews: [] })).reviews || [],
        approved: (await readJson(APPROVED, head, { reviews: [] })).reviews || [],
      };
      const result = change(lists);
      if (result && result.error) return result;
      const parent = await gh('GET', `/git/commits/${head}`);
      const tree = await gh('POST', '/git/trees', {
        base_tree: parent.tree.sha,
        tree: [
          { path: PENDING, mode: '100644', type: 'blob', content: JSON.stringify({ reviews: lists.pending }, null, 2) + '\n' },
          { path: APPROVED, mode: '100644', type: 'blob', content: JSON.stringify({ reviews: lists.approved }, null, 2) + '\n' },
        ],
      });
      const commit = await gh('POST', '/git/commits', { message, tree: tree.sha, parents: [head] });
      try {
        await gh('PATCH', `/git/refs/heads/${GITHUB_BRANCH}`, { sha: commit.sha, force: false });
        return result || {};
      } catch (e) {
        if (attempt === 2) throw e; // branch moved: read again and retry
      }
    }
  }

  const router = express.Router();
  const smallJson = express.json({ limit: '10kb' });

  // ---- public: the site's review form ----
  router.use('/api/avaliacao', cors);
  // Wake-up call: the site pings this when the visitor opens the form, so the
  // free-plan service is awake by the time they press "Enviar".
  router.get('/api/avaliacao', (req, res) => res.json({ ok: true }));
  router.post('/api/avaliacao', smallJson, async (req, res) => {
    const b = req.body || {};
    if (b.website) return res.json({ ok: true }); // honeypot filled in: a bot, pretend it worked
    const nome = oneLine(b.nome, 60);
    const texto = text(b.texto, 600);
    const recomenda = b.recomenda === true || b.recomenda === 'sim';
    if (!nome || texto.length < 3) return res.status(400).json({ error: 'Escreva o seu nome e a sua avaliação.' });
    if (b.consentimento !== true) return res.status(400).json({ error: 'Confirme que aceita a publicação da avaliação.' });
    if (/https?:\/\/|www\./i.test(texto + nome)) return res.status(400).json({ error: 'Por favor não inclua links na avaliação.' });
    if (!allowed(req.ip)) return res.status(429).json({ error: 'Recebemos muitas avaliações agora. Tente novamente mais tarde.' });
    try {
      const out = await update(`Avaliações: nova avaliação de ${nome} (por aprovar)`, (l) => {
        if (l.pending.length >= PENDING_MAX) return { error: 'Não foi possível receber a avaliação agora. Tente mais tarde.' };
        l.pending.push({ id: crypto.randomUUID(), nome, texto, recomenda, data: new Date().toISOString().slice(0, 10) });
      });
      if (out.error) return res.status(503).json({ error: out.error });
      res.json({ ok: true });
    } catch (e) {
      res.status(502).json({ error: 'Não foi possível enviar a avaliação. Tente novamente.' });
    }
  });

  // ---- admin: list, approve, delete ----
  router.get('/api/reviews', auth, async (req, res) => {
    try {
      const ref = await gh('GET', `/git/ref/heads/${GITHUB_BRANCH}`);
      const pending = (await readJson(PENDING, ref.object.sha, { reviews: [] })).reviews || [];
      const approved = (await readJson(APPROVED, ref.object.sha, { reviews: [] })).reviews || [];
      res.json({ pending, approved });
    } catch (e) {
      res.status(502).json({ error: 'Não foi possível ler as avaliações. Tente novamente.' });
    }
  });

  const idOf = (req) => (typeof req.body?.id === 'string' ? req.body.id.slice(0, 64) : '');
  const notFound = { error: 'Avaliação não encontrada. Atualize a página.' };

  router.post('/api/reviews/approve', auth, sameOrigin, smallJson, async (req, res) => {
    const id = idOf(req);
    try {
      let who = '';
      const out = await update('Avaliações: aprovar avaliação (admin)', (l) => {
        const i = l.pending.findIndex((r) => r.id === id);
        if (i < 0) return notFound;
        const [r] = l.pending.splice(i, 1);
        who = r.nome;
        l.approved.unshift(r);
      });
      if (out.error) return res.status(404).json(out);
      res.json({ ok: true, nome: who });
    } catch (e) {
      res.status(502).json({ error: 'Não foi possível aprovar. Tente novamente.' });
    }
  });

  // Deletes a pending review, or removes a published one from the site.
  // It stays in the repository's history.
  router.post('/api/reviews/delete', auth, sameOrigin, smallJson, async (req, res) => {
    const id = idOf(req);
    try {
      const out = await update('Avaliações: apagar avaliação (admin)', (l) => {
        const before = l.pending.length + l.approved.length;
        l.pending = l.pending.filter((r) => r.id !== id);
        l.approved = l.approved.filter((r) => r.id !== id);
        if (l.pending.length + l.approved.length === before) return notFound;
      });
      if (out.error) return res.status(404).json(out);
      res.json({ ok: true });
    } catch (e) {
      res.status(502).json({ error: 'Não foi possível apagar. Tente novamente.' });
    }
  });

  return router;
}
