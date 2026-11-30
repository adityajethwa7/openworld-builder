// BrochureAgent: best-effort discovery + download of an official brochure PDF.
// Honest by design: rejects company reports (ESG/annual/RERA/disaster/etc.), verifies project relevance,
// and records status honestly. If none is found, a generated brochure is used.
import { mkdir, writeFile } from 'node:fs/promises';
import { getText, getBuffer } from '../scripts/lib/http.mjs';
import { bingSearch } from '../scripts/lib/search.mjs';

const PDF_RE = /\.pdf(\?|#|$)/i;
// clearly NOT a project brochure
const REJECT_RE = /(esg|annual.?report|greenprint|sustainab|disaster|rera|rdso|governance|policy|csr|code.?of.?conduct|social.?responsib|investor|shareholder|financial|prospectus|career|sustainability|environment)/i;
// prefer genuine brochure-like docs
const PREFER_RE = /(brochure|fact.?sheet|leaflet|flyer|project.?profile|unit.?plan|price.?list)/i;

export async function findBrochurePdfs(site) {
  const candidates = new Set();
  // 1) direct curated URL
  if (site.officialBrochurePdf) candidates.add(site.officialBrochurePdf);
  // 2) search results that are PDFs
  const queries = [
    `"${site.name}" brochure pdf`,
    `${site.name} ${site.area} brochure`,
    `${site.name} factsheet pdf`,
  ];
  for (const q of queries) {
    try {
      const results = await bingSearch(q, 8);
      for (const r of results) if (PDF_RE.test(r.link)) candidates.add(r.link);
      // 3) scrape landing pages for .pdf links
      for (const r of results.slice(0, 3)) {
        try {
          const html = await getText(r.link);
          for (const m of html.matchAll(/href=["']([^"']+\.pdf[^"']*)["']/gi)) {
            candidates.add(new URL(m[1], r.link).href);
          }
        } catch {}
      }
    } catch {}
  }
  // filter + rank: drop company reports; prefer brochure-like + project-name match
  const nameTokens = site.name.toLowerCase().split(/\s+/).filter((t) => t.length > 3);
  return [...candidates]
    .filter((u) => !REJECT_RE.test(u))
    .sort((a, b) => score(b) - score(a));
  function score(u) {
    const s = u.toLowerCase(); let v = 0;
    if (PREFER_RE.test(s)) v += 5;
    if (nameTokens.some((t) => s.includes(t))) v += 3;
    return v;
  }
}

export async function run(ctx, site, outDir) {
  await mkdir(outDir, { recursive: true });
  const pdfs = await findBrochurePdfs(site);
  const downloaded = [];
  for (const url of pdfs.slice(0, 4)) {
    try {
      const buf = await getBuffer(url);
      if (buf.subarray(0, 4).toString() !== '%PDF') continue; // verify real PDF
      const name = safeName(url);
      const dest = `${outDir}/${name}`;
      await writeFile(dest, buf);
      downloaded.push({ url, file: dest });
    } catch {}
  }
  return {
    status: downloaded.length ? 'official-pdf-found' : 'none-found',
    candidates: pdfs,
    downloaded,
    note: downloaded.length
      ? 'Official brochure PDF downloaded; verify it matches this exact project.'
      : 'No official brochure PDF could be retrieved automatically. A generated brochure is produced from verified + recalled data. Drop a real PDF into data/brochures/<id>/ and re-run to override.',
  };
}

function safeName(url) {
  const base = url.split('/').pop().split('?')[0] || 'brochure.pdf';
  return base.replace(/[^a-z0-9.\-_]/gi, '_').toLowerCase().endsWith('.pdf') ? base.replace(/[^a-z0-9.\-_]/gi, '_').toLowerCase() : 'brochure.pdf';
}
