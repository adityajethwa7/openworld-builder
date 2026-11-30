#!/usr/bin/env node
// Copy built worlds + brochures into public/ for the web app.
import { cp, mkdir, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const srcWorlds = `${ROOT}/data/worlds`;
const dstWorlds = `${ROOT}/public/worlds`;
await mkdir(dstWorlds, { recursive: true });

const ids = await readdir(srcWorlds).catch(() => []);
for (const id of ids) {
  await cp(`${srcWorlds}/${id}`, `${dstWorlds}/${id}`, { recursive: true });
}
// build an index for the site selector
const { readFile, writeFile } = await import('node:fs/promises');
const sites = [];
for (const id of ids) {
  try { const w = JSON.parse(await readFile(`${srcWorlds}/${id}/world.json`, 'utf8')); sites.push({ id, name: w.site.name, area: w.site.area, developer: w.site.developer }); } catch {}
}
await writeFile(`${dstWorlds}/index.json`, JSON.stringify({ generatedAt: new Date().toISOString(), sites }, null, 2));
// copy any downloaded/official + generated brochures
try { await cp(`${ROOT}/data/brochures`, `${ROOT}/public/brochures`, { recursive: true }); } catch {}
console.error(`[sync] copied ${ids.length} worlds to public/worlds`);
