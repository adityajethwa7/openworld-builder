// ExtractionAgent: parse brochure PDFs (pdfjs) -> structured data. Fallback to generated brochure.
import { readFile } from 'node:fs/promises';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

const AMENITY_KEYWORDS = [
  'clubhouse', 'club house', 'swimming pool', 'pool', 'gym', 'gymnasium', 'fitness', 'spa', 'sauna',
  'kids play', 'children play', 'play area', 'creche', 'daycare', 'garden', 'landscape', 'lawn',
  'security', 'cctv', 'gated', 'parking', 'ev charging', 'electric vehicle', 'concierge', 'lobby',
  'shopping', 'retail', 'mall', 'community hall', 'party hall', 'banquet', 'temple', 'prayer',
  'sports', 'tennis', 'badminton', 'squash', 'basketball', 'cricket', 'jogging track', 'walking track',
  'yoga', 'meditation', 'amphitheatre', 'amphitheater', 'library', 'coworking', 'business centre',
  'clinic', 'medical', 'power backup', 'water treatment', 'rainwater', 'solar', 'gymkhana',
  'intercom', 'mail room', 'visitor parking', 'fire safety', 'smart home', 'senior citizen',
];

const UNIT_KEYWORDS = [
  { match: /(\d+)\s*bhk/i, type: 'apartment' },
  { match: /studio/i, type: 'studio' },
  { match: /penthouse/i, type: 'penthouse' },
  { match: /villa/i, type: 'villa' },
  { match: /bungalow/i, type: 'bungalow' },
  { match: /tenement/i, type: 'tenement' },
  { match: /duplex/i, type: 'duplex' },
  { match: /plot/i, type: 'plot' },
];

export async function extractPdf(file) {
  const data = new Uint8Array(await readFile(file));
  const doc = await pdfjs.getDocument({ data, useWorkerFetch: false, isEvalSupported: false, disableFontFace: true }).promise;
  let text = '';
  const pageTexts = [];
  let imageOps = 0;
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const t = content.items.map((i) => i.str).join(' ');
    pageTexts.push(t);
    text += '\n' + t;
    try { const ops = await page.getOperatorList(); imageOps += ops.fnArray.filter((f) => f === pdfjs.OPS.paintImageXObject).length; } catch {}
  }
  return { numPages: doc.numPages, text, pageTexts, embeddedImageCount: imageOps, source: file };
}

export function extractAmenities(text) {
  const lower = text.toLowerCase();
  const found = new Set();
  for (const k of AMENITY_KEYWORDS) if (lower.includes(k)) found.add(k);
  return [...found].sort();
}

export function extractUnitTypes(text) {
  const found = new Set();
  const bhk = [...text.matchAll(/(\d+(?:\.\d+)?)\s*bhk/gi)].map((m) => `${m[1]} BHK`);
  bhk.forEach((b) => found.add(b));
  for (const u of UNIT_KEYWORDS) if (u.match.test(text)) found.add(u.type);
  return [...found];
}

export function extractNumbers(text) {
  const areaSqFt = [...text.matchAll(/([\d,]+(?:\.\d+)?)\s*(sq\.?\s*ft|sqft|sft|square\s*feet)/gi)].map((m) => parseFloat(m[1].replace(/,/g, '')));
  const areaSqM = [...text.matchAll(/([\d,]+(?:\.\d+)?)\s*(sq\.?\s*m|sqm|square\s*met)/gi)].map((m) => parseFloat(m[1].replace(/,/g, '')));
  const floors = [...text.matchAll(/(\d+)\s*(floors?|storeys?|stories)/gi)].map((m) => parseInt(m[1], 10));
  const price = [...text.matchAll(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)\s*(lakh|lac|crore|cr|k|thousand)?/gi)].map((m) => ({ raw: m[0] }));
  return { areaSqFt, areaSqM, floors, priceMentions: price.slice(0, 20) };
}

export async function run(ctx, site, brochure) {
  const pdfs = brochure.downloaded?.length ? brochure.downloaded : (ctx.extraPdfs || []);
  let combinedText = '';
  const sources = [];
  let embeddedImageCount = 0, numPages = 0;
  for (const p of pdfs) {
    try {
      const file = p.file || p;
      const r = await extractPdf(file);
      combinedText += '\n' + r.text;
      sources.push(file);
      embeddedImageCount += r.embeddedImageCount;
      numPages += r.numPages;
    } catch (e) { /* skip unparseable */ }
  }

  const hasOfficial = sources.length > 0;
  return {
    siteId: site.id,
    hasOfficialBrochure: hasOfficial,
    sources,
    numPages,
    embeddedImageCount,
    rawTextExcerpt: combinedText.slice(0, 4000),
    amenities: extractAmenities(combinedText),
    unitTypes: extractUnitTypes(combinedText),
    numbers: extractNumbers(combinedText),
    honesty: hasOfficial
      ? 'Extracted from downloaded brochure PDF(s). Verify accuracy against the original.'
      : 'No official brochure parsed. Amenities/building data are recalled + generated; verify against an official brochure.',
  };
}
