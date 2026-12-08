// Generates public/search-index.json for the header search.
// Sources: episode content files and library content files in src/content.
// Zero-episode library entries are excluded (suppressed from public search).
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseFrontmatter(file) {
  const text = readFileSync(file, 'utf8');
  const end = text.indexOf('\n---', 3);
  const block = text.slice(3, end).trim();
  const data = {};
  for (const line of block.split('\n')) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const raw = line.slice(idx + 1).trim();
    try { data[key] = JSON.parse(raw); } catch { data[key] = raw; }
  }
  return data;
}

const index = [];
const epDir = path.join(root, 'src', 'content', 'episodes');
for (const name of readdirSync(epDir)) {
  if (!name.endsWith('.md') || name.startsWith('_')) continue;
  const fm = parseFrontmatter(path.join(epDir, name));
  index.push({
    t: `${fm.code} ${fm.title}`,
    k: 'Episode',
    u: `/episodes/${name.replace(/\.md$/, '')}/`,
  });
}
const libDir = path.join(root, 'src', 'content', 'library');
for (const name of readdirSync(libDir)) {
  if (!name.endsWith('.md')) continue;
  const fm = parseFrontmatter(path.join(libDir, name));
  if (!fm.episodeCount || fm.episodeCount === 0) continue;
  index.push({ t: fm.name, k: fm.category, u: `/library/${fm.slug}/` });
}
index.push({ t: 'Stargate: the 1994 film (The Movie)', k: 'The Movie', u: '/movie/' });
index.sort((a, b) => a.t.localeCompare(b.t));
writeFileSync(path.join(root, 'public', 'search-index.json'), JSON.stringify(index));
console.log(`Search index generated: ${index.length} entries.`);
