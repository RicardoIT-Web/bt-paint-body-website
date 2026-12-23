// Builds the gallery from the photos the owner uploads to galeria/fotos/.
// Each sub-folder of galeria/fotos/ is a project (the folder name is the
// project name, e.g. galeria/fotos/Suzuki Vitara/). Photos directly in
// galeria/fotos/ go in an "Outros trabalhos" project.
// For each photo it makes a web-size image and a thumbnail (WebP) in
// galeria/web/<project>/ and galeria/mini/<project>/ and writes
// galeria/galeria.json, which the site reads. Run by the GitHub Action
// .github/workflows/galeria.yml, or locally with: npm install && npm run galeria
import { readdir, mkdir, rm, writeFile, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SRC = path.join(ROOT, 'galeria', 'fotos');
const OUT_WEB = path.join(ROOT, 'galeria', 'web');
const OUT_THUMB = path.join(ROOT, 'galeria', 'mini');
const MANIFEST = path.join(ROOT, 'galeria', 'galeria.json');
const EXT = /\.(jpe?g|png|webp|avif|tiff?)$/i;
const LOOSE = 'Outros trabalhos'; // project for photos not in a folder

// "peugeot-308_para-choques.jpg" -> "Peugeot 308 para-choques"
// Names that look like camera defaults (IMG_1234, 20241005_101010...) get no caption.
function caption(file) {
  const base = path.basename(file, path.extname(file)).trim();
  if (/^(img|dsc|pxl|photo|foto|image|wa|screenshot)?[\s_-]*[\d_\s-]+(wa\d+)?$/i.test(base)) return '';
  const text = base.replace(/^\d+[\s_.-]+/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

function slug(file) {
  return slugText(path.basename(file, path.extname(file))) || 'foto';
}
function slugText(text) {
  return String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// When the photo was added to the repo. The site shows photos in upload order
// (first uploaded first); within one upload, the order the photos were picked,
// which the admin page keeps in the file names.
function addedAt(file) {
  try {
    const out = execFileSync('git', ['log', '--diff-filter=A', '--follow', '--format=%ct', '--', file], { cwd: ROOT }).toString().trim().split('\n').pop();
    if (out) return Number(out);
  } catch { /* not a git checkout */ }
  return null;
}

await mkdir(SRC, { recursive: true });
await rm(OUT_WEB, { recursive: true, force: true });
await rm(OUT_THUMB, { recursive: true, force: true });

// Find the projects: one per sub-folder, plus loose photos.
const entries = await readdir(SRC, { withFileTypes: true });
const folders = [{ name: LOOSE, dir: SRC }].concat(
  entries.filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => ({ name: e.name.trim(), dir: path.join(SRC, e.name) })),
);

const usedProjects = new Set();
const projects = [];

for (const folder of folders) {
  const files = (await readdir(folder.dir)).filter((f) => EXT.test(f));
  if (!files.length) continue; // empty folders are not shown on the site
  let pslug = slugText(folder.name) || 'projeto';
  while (usedProjects.has(pslug)) pslug += '-1';
  usedProjects.add(pslug);
  await mkdir(path.join(OUT_WEB, pslug), { recursive: true });
  await mkdir(path.join(OUT_THUMB, pslug), { recursive: true });

  const used = new Set();
  const items = [];
  for (const f of files) {
    const src = path.join(folder.dir, f);
    let name = slug(f);
    while (used.has(name)) name += '-1';
    used.add(name);
    try {
      const img = sharp(src).rotate(); // apply phone orientation
      const web = await img.clone().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 }).toFile(path.join(OUT_WEB, pslug, name + '.webp'));
      await img.clone().resize({ width: 600, height: 450, fit: 'cover', position: 'attention' })
        .webp({ quality: 72 }).toFile(path.join(OUT_THUMB, pslug, name + '.webp'));
      const when = addedAt(path.relative(ROOT, src)) ?? Math.floor((await stat(src)).mtimeMs / 1000);
      items.push({ src: `galeria/web/${pslug}/${name}.webp`, thumb: `galeria/mini/${pslug}/${name}.webp`, w: web.width, h: web.height, caption: caption(f), added: when });
      console.log('ok   ', path.relative(SRC, src));
    } catch (err) {
      console.warn('skip ', path.relative(SRC, src), '-', err.message);
    }
  }
  if (!items.length) continue;
  // Photos in upload order (first uploaded first)
  items.sort((a, b) => a.added - b.added || a.src.localeCompare(b.src));
  projects.push({
    slug: pslug,
    name: folder.name,
    // Cover: the last photo, usually the finished job
    cover: items[items.length - 1].thumb,
    started: items[0].added,
    photos: items.map(({ added, ...p }) => p),
  });
}

// Newest project first; "Outros trabalhos" always last
projects.sort((a, b) => (a.name === LOOSE) - (b.name === LOOSE) || b.started - a.started || a.name.localeCompare(b.name, 'pt'));
const out = projects.map(({ started, ...p }) => p);
await writeFile(MANIFEST, JSON.stringify({ projects: out }, null, 2) + '\n');
console.log(`${out.length} project(s), ${out.reduce((n, p) => n + p.photos.length, 0)} photo(s) in galeria/galeria.json`);
