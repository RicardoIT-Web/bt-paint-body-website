// Gallery admin for Bruno Tiopisto.
// The owner signs in with a username and password and adds or removes photos.
// Photos are committed to galeria/fotos/ in the GitHub repo; the repo's
// "Atualizar galeria" Action then resizes them and the site redeploys.
import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { reviewsRouter } from './avaliacoes.js';

const {
  ADMIN_USER = 'bruno',
  ADMIN_PASSWORD,
  SESSION_SECRET,
  GITHUB_TOKEN,
  GITHUB_REPO = 'RicardoIT-Web/bt-paint-body-website',
  GITHUB_BRANCH = 'main',
  SITE_URL = 'https://bt-paint-body-website.onrender.com',
  GITHUB_API = 'https://api.github.com',
  PORT = 10000,
} = process.env;

for (const [k, v] of Object.entries({ ADMIN_PASSWORD, SESSION_SECRET, GITHUB_TOKEN })) {
  if (!v) { console.error(`Missing environment variable ${k}`); process.exit(1); }
}

const FOLDER = 'galeria/fotos';
const SESSION_HOURS = 12;
const MAX_FILES = 10;
const MAX_BYTES = 8 * 1024 * 1024; // per photo, after browser resize
const EXT = /\.(jpe?g|png|webp)$/i;

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': `default-src 'self'; img-src 'self' blob: data: ${SITE_URL}; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'`,
  });
  next();
});
// Small bodies everywhere; the large limit is only for photo uploads, and only
// after the login check (see POST /api/photos), so strangers can't send 100 MB.
const smallJson = express.json({ limit: '10kb' });
const uploadJson = express.json({ limit: '100mb' });

// ---------- sessions (signed cookie, no storage needed) ----------
const sign = (data) => crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
function makeToken() {
  const payload = `${ADMIN_USER}.${Date.now() + SESSION_HOURS * 3600e3}`;
  return `${payload}.${sign(payload)}`;
}
function validToken(token = '') {
  const i = token.lastIndexOf('.');
  if (i < 0) return false;
  const payload = token.slice(0, i), mac = token.slice(i + 1);
  const expected = sign(payload);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return false;
  return Number(payload.split('.').pop()) > Date.now();
}
function cookie(req, name) {
  const m = (req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : '';
}
const COOKIE = 'bt_admin';
const cookieOpts = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' };
function auth(req, res, next) {
  if (validToken(cookie(req, COOKIE))) return next();
  res.status(401).json({ error: 'Sessão expirada. Inicie sessão novamente.' });
}
// Same-site check for state-changing requests (on top of SameSite=Strict)
function sameOrigin(req, res, next) {
  const origin = req.get('origin');
  let host = null;
  try { host = origin ? new URL(origin).host : null; } catch { /* "null" or malformed */ }
  if (origin && host !== req.get('host')) return res.status(403).json({ error: 'Pedido recusado.' });
  next();
}

// ---------- login with brute-force protection ----------
// Per address: 5 wrong passwords -> that address waits 15 minutes.
// Site-wide: 30 wrong passwords within an hour (from any mix of addresses)
// -> all logins pause for 30 minutes. Counters live in memory, so a restart
// clears them; a long random ADMIN_PASSWORD is still essential.
const PER_IP_MAX = 5, PER_IP_LOCK = 15 * 60e3;
const GLOBAL_MAX = 30, GLOBAL_WINDOW = 60 * 60e3, GLOBAL_LOCK = 30 * 60e3;
const attempts = new Map(); // ip -> { n, until, last }
let globalFails = []; // timestamps of recent failed logins
let globalUntil = 0;
function recordFailure(ip) {
  const now = Date.now();
  const a = attempts.get(ip) || { n: 0, until: 0 };
  a.n += 1; a.last = now;
  if (a.n >= PER_IP_MAX) { a.n = 0; a.until = now + PER_IP_LOCK; }
  attempts.set(ip, a);
  globalFails = globalFails.filter((t) => t > now - GLOBAL_WINDOW);
  globalFails.push(now);
  if (globalFails.length >= GLOBAL_MAX) {
    globalUntil = now + GLOBAL_LOCK; globalFails = [];
    console.warn('Login paused for everyone: too many failed attempts');
  }
}
// Forget old entries so the map can't grow without limit
setInterval(() => {
  const now = Date.now();
  for (const [ip, a] of attempts) if (a.until < now && a.last < now - PER_IP_LOCK) attempts.delete(ip);
}, 10 * 60e3).unref();
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}
app.post('/api/login', sameOrigin, smallJson, (req, res) => {
  const ip = req.ip;
  const a = attempts.get(ip);
  if (globalUntil > Date.now() || (a && a.until > Date.now())) {
    return res.status(429).json({ error: 'Demasiadas tentativas. Tente novamente mais tarde.' });
  }
  const { user, password } = req.body || {};
  if (typeof user !== 'string' || typeof password !== 'string' || password.length > 500) {
    return res.status(400).json({ error: 'Pedido inválido.' });
  }
  const ok = safeEqual(user.trim().toLowerCase(), ADMIN_USER.toLowerCase()) & safeEqual(password, ADMIN_PASSWORD);
  if (!ok) {
    recordFailure(ip);
    return res.status(401).json({ error: 'Utilizador ou palavra-passe incorretos.' });
  }
  attempts.delete(ip);
  res.cookie(COOKIE, makeToken(), { ...cookieOpts, maxAge: SESSION_HOURS * 3600e3 });
  res.json({ ok: true });
});
app.post('/api/logout', (req, res) => { res.clearCookie(COOKIE, cookieOpts); res.json({ ok: true }); });
app.get('/api/session', (req, res) => res.json({ loggedIn: validToken(cookie(req, COOKIE)), siteUrl: SITE_URL }));

// ---------- GitHub ----------
async function gh(method, url, body) {
  const r = await fetch(`${GITHUB_API}/repos/${GITHUB_REPO}${url}`, {
    method,
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'bt-galeria-admin',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 404 && method === 'GET') return null;
  if (!r.ok) {
    const text = await r.text();
    console.error('GitHub', method, url, r.status, text.slice(0, 300));
    throw new Error(`GitHub ${r.status}`);
  }
  return r.status === 204 ? null : r.json();
}

// Same name rules as scripts/build-gallery.mjs, so we can show the site's thumbnail.
function slugText(text) {
  return String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
const slug = (file) => slugText(path.basename(file, path.extname(file))) || 'foto';
function captionOf(file) {
  const base = path.basename(file, path.extname(file)).trim();
  if (/^(img|dsc|pxl|photo|foto|image|wa|screenshot)?[\s_-]*[\d_\s-]+(wa\d+)?$/i.test(base)) return '';
  return base.replace(/^\d+[\s_.-]+/, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
}

// Projects are folders in galeria/fotos/. Photos directly in galeria/fotos/
// show on the site as "Outros trabalhos".
const LOOSE = 'Outros trabalhos';
const KEEP = '.gitkeep'; // GitHub has no empty folders, so a new project gets this file
function cleanName(text, max) {
  return String(text || '').replace(/[\\/:*?"<>|#%{}^~[\]`\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^\.+/, '').slice(0, max);
}

async function readProjects() {
  const ref = await gh('GET', `/git/ref/heads/${GITHUB_BRANCH}`);
  const tree = await gh('GET', `/git/trees/${ref.object.sha}?recursive=1`);
  const byName = new Map();
  const get = (name) => byName.get(name) || byName.set(name, { name, photos: [] }).get(name);
  for (const item of tree.tree) {
    if (item.type !== 'blob' || !item.path.startsWith(FOLDER + '/')) continue;
    const parts = item.path.slice(FOLDER.length + 1).split('/');
    if (parts.length > 2) continue;
    const folder = parts.length === 2 ? parts[0] : '';
    const file = parts[parts.length - 1];
    if (folder && file === KEEP) { get(folder); continue; }
    if (!EXT.test(file)) continue;
    get(folder || LOOSE).photos.push({ path: item.path, sha: item.sha, name: file, folder });
  }
  return [...byName.values()];
}

app.get('/api/photos', auth, async (req, res) => {
  try {
    const projects = await readProjects();
    let live = new Set();
    try {
      const m = await (await fetch(`${SITE_URL}/galeria/galeria.json`, { cache: 'no-store' })).json();
      for (const p of m.projects || []) for (const ph of p.photos) live.add(ph.thumb);
    } catch { /* site unreachable: show without thumbnails */ }
    const out = projects.map((p) => {
      const pslug = slugText(p.name) || 'projeto';
      const photos = p.photos.map((f) => {
        const thumb = `galeria/mini/${pslug}/${slug(f.name)}.webp`;
        return { path: f.path, sha: f.sha, caption: captionOf(f.name), thumb: live.has(thumb) ? `${SITE_URL}/${thumb}` : null };
      }).sort((a, b) => a.path.localeCompare(b.path));
      // folder: where uploads for this project go ('' = loose photos)
      return { name: p.name, folder: p.name === LOOSE && !p.photos.some((f) => f.folder) ? '' : p.name, photos };
    }).sort((a, b) => (a.folder === '') - (b.folder === '') || a.name.localeCompare(b.name, 'pt'));
    res.json({ projects: out });
  } catch (e) {
    res.status(502).json({ error: 'Não foi possível ler a galeria. Tente novamente.' });
  }
});

app.post('/api/projects', auth, sameOrigin, smallJson, async (req, res) => {
  const name = cleanName(req.body?.name, 60);
  if (!name) return res.status(400).json({ error: 'Escreva um nome para o projeto.' });
  try {
    const projects = await readProjects();
    const taken = projects.find((p) => slugText(p.name) === slugText(name));
    if (taken) return res.status(409).json({ error: `Já existe um projeto "${taken.name}".`, name: taken.name });
    await gh('PUT', `/contents/${FOLDER}/${encodeURIComponent(name)}/${KEEP}`, {
      message: `Galeria: novo projeto ${name} (admin)`, content: '', branch: GITHUB_BRANCH,
    });
    res.json({ ok: true, name });
  } catch (e) {
    res.status(502).json({ error: 'Não foi possível criar o projeto. Tente novamente.' });
  }
});

// Rename a project: moves every file in the folder in ONE commit, keeping
// the photos (same files, captions and upload order).
app.post('/api/projects/rename', auth, sameOrigin, smallJson, async (req, res) => {
  const from = String(req.body?.from || '');
  const to = cleanName(req.body?.to, 60);
  if (!to) return res.status(400).json({ error: 'Escreva o novo nome do projeto.' });
  if (to === from) return res.json({ ok: true, name: to });
  try {
    const ref = await gh('GET', `/git/ref/heads/${GITHUB_BRANCH}`);
    const parent = await gh('GET', `/git/commits/${ref.object.sha}`);
    const tree = await gh('GET', `/git/trees/${parent.tree.sha}?recursive=1`);
    const prefix = `${FOLDER}/${from}/`;
    const moving = tree.tree.filter((i) => i.type === 'blob' && i.path.startsWith(prefix));
    if (!from || from.includes('/') || !moving.length) return res.status(404).json({ error: 'Projeto não encontrado. Atualize a página.' });
    const folders = new Set(tree.tree.filter((i) => i.path.startsWith(FOLDER + '/')).map((i) => i.path.slice(FOLDER.length + 1).split('/'))
      .filter((p) => p.length === 2).map((p) => p[0]));
    const clash = [...folders].find((f) => f !== from && slugText(f) === slugText(to));
    if (clash || (to === LOOSE)) return res.status(409).json({ error: `Já existe um projeto "${clash || LOOSE}". Escolha outro nome.` });
    const changes = [];
    for (const i of moving) {
      changes.push({ path: `${FOLDER}/${to}/${i.path.slice(prefix.length)}`, mode: i.mode, type: 'blob', sha: i.sha });
      changes.push({ path: i.path, mode: i.mode, type: 'blob', sha: null });
    }
    const newTree = await gh('POST', '/git/trees', { base_tree: parent.tree.sha, tree: changes });
    const commit = await gh('POST', '/git/commits', {
      message: `Galeria: mudar o nome do projeto ${from} para ${to} (admin)`,
      tree: newTree.sha, parents: [ref.object.sha],
    });
    await gh('PATCH', `/git/refs/heads/${GITHUB_BRANCH}`, { sha: commit.sha });
    res.json({ ok: true, name: to });
  } catch (e) {
    res.status(502).json({ error: 'Não foi possível mudar o nome. Tente novamente.' });
  }
});

// Delete a project and all its photos in ONE commit. The files stay in the
// repository's history, so a deleted project can be restored from GitHub.
app.post('/api/projects/delete', auth, sameOrigin, smallJson, async (req, res) => {
  const folder = String(req.body?.folder || '');
  if (!folder || folder.includes('/') || folder.startsWith('.')) return res.status(400).json({ error: 'Pedido inválido.' });
  try {
    const ref = await gh('GET', `/git/ref/heads/${GITHUB_BRANCH}`);
    const parent = await gh('GET', `/git/commits/${ref.object.sha}`);
    const tree = await gh('GET', `/git/trees/${parent.tree.sha}?recursive=1`);
    const prefix = `${FOLDER}/${folder}/`;
    const removing = tree.tree.filter((i) => i.type === 'blob' && i.path.startsWith(prefix));
    if (!removing.length) return res.status(404).json({ error: 'Projeto não encontrado. Atualize a página.' });
    const photos = removing.filter((i) => EXT.test(i.path)).length;
    const newTree = await gh('POST', '/git/trees', {
      base_tree: parent.tree.sha,
      tree: removing.map((i) => ({ path: i.path, mode: i.mode, type: 'blob', sha: null })),
    });
    const commit = await gh('POST', '/git/commits', {
      message: `Galeria: apagar o projeto ${folder} (${photos} fotografia${photos === 1 ? '' : 's'}) (admin)`,
      tree: newTree.sha, parents: [ref.object.sha],
    });
    await gh('PATCH', `/git/refs/heads/${GITHUB_BRANCH}`, { sha: commit.sha });
    res.json({ ok: true, name: folder, photos });
  } catch (e) {
    res.status(502).json({ error: 'Não foi possível apagar o projeto. Tente novamente.' });
  }
});

function fileName(caption, ext, i) {
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14) + (i ? String(i).padStart(2, '0') : '');
  const clean = cleanName(caption, 80);
  return clean ? `${stamp}_${clean}${ext}` : `${stamp}${ext}`;
}

// Upload several photos as ONE commit (git data API), so the Action runs once.
app.post('/api/photos', auth, sameOrigin, uploadJson, async (req, res) => {
  const files = Array.isArray(req.body?.files) ? req.body.files : [];
  const project = cleanName(req.body?.project, 60);
  if (!project) return res.status(400).json({ error: 'Escolha o projeto.' });
  if (!files.length) return res.status(400).json({ error: 'Escolha pelo menos uma fotografia.' });
  if (files.length > MAX_FILES) return res.status(400).json({ error: `Máximo de ${MAX_FILES} fotografias de cada vez.` });
  const prepared = [];
  for (const [i, f] of files.entries()) {
    const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(f?.data || '');
    if (!m) return res.status(400).json({ error: 'Formato de imagem não suportado.' });
    const bytes = Buffer.from(m[2], 'base64');
    if (bytes.length > MAX_BYTES) return res.status(400).json({ error: 'Fotografia demasiado grande.' });
    const ext = m[1] === 'jpeg' ? '.jpg' : '.' + m[1];
    prepared.push({ path: `${FOLDER}/${project}/${fileName(f.caption, ext, files.length > 1 ? i + 1 : 0)}`, content: m[2] });
  }
  try {
    const ref = await gh('GET', `/git/ref/heads/${GITHUB_BRANCH}`);
    const parent = await gh('GET', `/git/commits/${ref.object.sha}`);
    const tree = [];
    for (const p of prepared) {
      const blob = await gh('POST', '/git/blobs', { content: p.content, encoding: 'base64' });
      tree.push({ path: p.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    const newTree = await gh('POST', '/git/trees', { base_tree: parent.tree.sha, tree });
    const n = prepared.length;
    const commit = await gh('POST', '/git/commits', {
      message: `Galeria: adicionar ${n} fotografia${n > 1 ? 's' : ''} a ${project} (admin)`,
      tree: newTree.sha, parents: [ref.object.sha],
    });
    await gh('PATCH', `/git/refs/heads/${GITHUB_BRANCH}`, { sha: commit.sha });
    res.json({ ok: true, added: prepared.map((p) => path.basename(p.path)) });
  } catch (e) {
    res.status(502).json({ error: 'Não foi possível guardar as fotografias. Tente novamente.' });
  }
});

// Delete one photo: ?path=galeria/fotos/<project>/<file>&sha=<blob sha>
app.delete('/api/photos', auth, sameOrigin, async (req, res) => {
  const p = String(req.query.path || '');
  const rest = p.startsWith(FOLDER + '/') ? p.slice(FOLDER.length + 1).split('/') : [];
  const ok = rest.length >= 1 && rest.length <= 2 && rest.every((x) => x && !x.startsWith('.')) && EXT.test(rest[rest.length - 1]);
  if (!ok || !req.query.sha) return res.status(400).json({ error: 'Pedido inválido.' });
  try {
    await gh('DELETE', `/contents/${p.split('/').map(encodeURIComponent).join('/')}`, {
      message: `Galeria: remover ${rest.join('/')} (admin)`, sha: String(req.query.sha), branch: GITHUB_BRANCH,
    });
    res.json({ ok: true });
  } catch (e) {
    res.status(502).json({ error: 'Não foi possível remover a fotografia.' });
  }
});

// Customer reviews from the public site, approved here (see avaliacoes.js)
app.use(reviewsRouter({ gh, auth, sameOrigin }));

app.get('/healthz', (req, res) => res.send('ok'));
app.use(express.static(path.join(path.dirname(new URL(import.meta.url).pathname), 'public'), { index: 'index.html' }));

// Errors (e.g. a malformed or oversized body) get a short reply, never a stack trace
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status === 413 ? 'Pedido demasiado grande.' : 'Pedido inválido.' });
});

app.listen(PORT, () => console.log(`Admin on :${PORT}`));
