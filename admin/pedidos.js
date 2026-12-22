// Quote requests ("Pedir orçamento") from the public site.
// The site posts the form here as JSON, with photos already shrunk in the
// customer's browser. We email it to the shop with the photos attached, using
// Resend's HTTPS API (Render's free plan blocks SMTP). Nothing is stored here.
import express from 'express';

const {
  RESEND_API_KEY,
  QUOTE_TO, // address that receives the requests
  QUOTE_FROM = 'Site BT Pintura <onboarding@resend.dev>',
  RESEND_API = 'https://api.resend.com',
  SITE_URL = 'https://bt-paint-body-website.onrender.com',
  SITE_ORIGINS, // optional, comma-separated, e.g. when a custom domain is added
} = process.env;

const ORIGINS = new Set(
  (SITE_ORIGINS || SITE_URL).split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean),
);
const MAX_PHOTOS = 8;
const MAX_PHOTO_BYTES = 3 * 1024 * 1024; // each, after browser resize
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
const PER_IP_MAX = 5, PER_IP_WINDOW = 60 * 60e3; // 5 requests an hour per address
const DAY_MAX = 80; // stays under Resend's free 100 emails/day

export const configured = Boolean(RESEND_API_KEY && QUOTE_TO);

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

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const text = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, max) : '');
const oneLine = (v, max) => text(v, max).replace(/\s+/g, ' ');

function cors(req, res, next) {
  const origin = req.get('origin');
  if (origin && ORIGINS.has(origin)) {
    res.set({
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    });
  }
  if (req.method === 'OPTIONS') return res.sendStatus(origin && ORIGINS.has(origin) ? 204 : 403);
  // Browsers always send Origin on this cross-site POST; refuse other sites.
  if (origin && !ORIGINS.has(origin)) return res.status(403).json({ error: 'Pedido recusado.' });
  next();
}

export const router = express.Router();
router.use('/api/pedido', cors);
// Wake-up call: the site pings this when the visitor reaches the form, so the
// free-plan service is awake by the time they press "Enviar".
router.get('/api/pedido', (req, res) => res.json({ ok: true, ready: configured }));

router.post('/api/pedido', express.json({ limit: '30mb' }), async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true }); // honeypot filled in: a bot, pretend it worked
  if (!configured) return res.status(503).json({ error: 'O envio ainda não está configurado. Por favor ligue-nos.' });

  const f = {
    nome: oneLine(b.nome, 120),
    telefone: oneLine(b.telefone, 40),
    email: oneLine(b.email, 200),
    carro: oneLine(b.carro, 120),
    descricao: text(b.descricao, 3000),
    data_preferida: /^\d{4}-\d{2}-\d{2}$/.test(b.data_preferida || '') ? b.data_preferida : '',
  };
  if (!f.nome || !f.telefone || !f.carro || !f.descricao || b.consentimento !== true) {
    return res.status(400).json({ error: 'Preencha os campos obrigatórios.' });
  }
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) f.email = '';

  const photos = Array.isArray(b.fotos) ? b.fotos : [];
  if (photos.length > MAX_PHOTOS) return res.status(400).json({ error: `Máximo de ${MAX_PHOTOS} fotografias.` });
  const attachments = [];
  let total = 0;
  for (const [i, p] of photos.entries()) {
    const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(p || '');
    if (!m) return res.status(400).json({ error: 'Formato de imagem não suportado.' });
    const size = Math.floor((m[2].length * 3) / 4);
    total += size;
    if (size > MAX_PHOTO_BYTES || total > MAX_TOTAL_BYTES) return res.status(413).json({ error: 'Fotografias demasiado grandes.' });
    attachments.push({ filename: `foto-${i + 1}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`, content: m[2] });
  }

  if (!allowed(req.ip)) {
    return res.status(429).json({ error: 'Recebemos muitos pedidos. Tente mais tarde ou ligue-nos.' });
  }

  const rows = [
    ['Nome', f.nome], ['Telemóvel', f.telefone], ['Email', f.email || '(não indicado)'],
    ['Carro', f.carro], ['Data preferida', f.data_preferida || '(não indicada)'],
  ];
  const tel = f.telefone.replace(/[^\d+]/g, '');
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111">
<h2 style="margin:0 0 12px">Novo pedido de orçamento</h2>
<table cellpadding="6" style="border-collapse:collapse">${rows.map(([k, v]) =>
    `<tr><td style="color:#555">${k}</td><td><strong>${k === 'Telemóvel' && tel ? `<a href="tel:${esc(tel)}">${esc(v)}</a>` : esc(v)}</strong></td></tr>`).join('')}</table>
<h3 style="margin:16px 0 6px">Danos</h3>
<p style="white-space:pre-wrap;margin:0">${esc(f.descricao)}</p>
<p style="color:#555;margin-top:16px">${attachments.length ? `${attachments.length} fotografia(s) em anexo.` : 'Sem fotografias.'} O cliente aceitou que os dados sejam usados para preparar o orçamento.</p>
</div>`;
  const plain = `Novo pedido de orçamento\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nDanos:\n${f.descricao}\n\n${attachments.length} fotografia(s) em anexo.`;

  try {
    const r = await fetch(`${RESEND_API}/emails`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json', 'User-Agent': 'bt-galeria-admin' },
      body: JSON.stringify({
        from: QUOTE_FROM,
        to: QUOTE_TO.split(',').map((s) => s.trim()).filter(Boolean),
        ...(f.email ? { reply_to: f.email } : {}),
        subject: `Pedido de orçamento: ${f.carro} (${f.nome})`,
        html, text: plain, attachments,
      }),
      signal: AbortSignal.timeout(30e3),
    });
    if (!r.ok) {
      console.error('Resend', r.status, (await r.text()).slice(0, 300));
      throw new Error(`Resend ${r.status}`);
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(502).json({ error: 'Não foi possível enviar. Tente novamente ou ligue-nos.' });
  }
});
