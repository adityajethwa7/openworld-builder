// Web search + geocoding helpers (no API keys required).
import { getText, getJson, sleep } from './http.mjs';

// Bing RSS search (public, key-free). Returns [{title, link, description}]
export async function bingSearch(query, limit = 10) {
  const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss&count=${limit}`;
  const xml = await getText(url);
  const items = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = itemRe.exec(xml))) {
    const block = m[1];
    const pick = (tag) => {
      const r = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(block);
      return r ? decodeXml(r[1].trim()) : '';
    };
    items.push({ title: pick('title'), link: pick('link'), description: pick('description') });
    if (items.length >= limit) break;
  }
  return items;
}

export function decodeXml(s) {
  return s
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'");
}

// OpenStreetMap Nominatim geocoding (public, key-free, 1 req/sec, set UA).
export async function geocode(query, { limit = 3 } = {}) {
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=${limit}&addressdetails=1`;
  const json = await getJson(url);
  await sleep(1100); // respect Nominatim rate limit
  return (json || []).map((r) => ({
    displayName: r.display_name,
    lat: parseFloat(r.lat),
    lon: parseFloat(r.lon),
    type: r.type, class: r.class,
    boundingBox: r.boundingbox ? r.boundingbox.map(Number) : null,
    osmType: r.osm_type, osmId: r.osm_id,
  }));
}

// Reverse geocode a lat/lon to confirm territory.
export async function reverseGeocode(lat, lon) {
  const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json&addressdetails=1`;
  const json = await getJson(url);
  await sleep(1100);
  return json;
}
