// AmenitiesAgent: merge brochure amenities + OSM amenities + project defaults; assign placements.
const DEFAULT_BY_KIND = {
  tenements: ['Clubhouse', 'Swimming Pool', 'Gymnasium', 'Kids Play Area', 'Landscaped Garden', '24x7 Security', 'CCTV', 'Parking', 'Power Backup', 'Community Hall', 'Jogging Track', 'Yoga Deck'],
  bungalows: ['Gated Community', '24x7 Security', 'CCTV', 'Parking', 'Landscaped Garden', 'Clubhouse', 'Jogging Track', 'Children Play Area'],
  villas: ['Gated Community', 'Clubhouse', 'Swimming Pool', '24x7 Security', 'CCTV', 'Parking', 'Landscaped Garden'],
  plots: ['Gated Community', '24x7 Security', 'Park', 'Roads'],
};

const PRETTY = {
  'clubhouse': 'Clubhouse', 'club house': 'Clubhouse', 'swimming pool': 'Swimming Pool', 'pool': 'Swimming Pool',
  'gym': 'Gymnasium', 'gymnasium': 'Gymnasium', 'fitness': 'Fitness Centre', 'spa': 'Spa', 'sauna': 'Sauna',
  'kids play': 'Kids Play Area', 'children play': 'Kids Play Area', 'play area': 'Kids Play Area', 'creche': 'Creche',
  'garden': 'Landscaped Garden', 'landscape': 'Landscaped Garden', 'lawn': 'Lawn', 'security': '24x7 Security',
  'cctv': 'CCTV', 'gated': 'Gated Community', 'parking': 'Parking', 'ev charging': 'EV Charging', 'concierge': 'Concierge',
  'shopping': 'Shopping', 'retail': 'Retail', 'mall': 'Mall', 'community hall': 'Community Hall', 'party hall': 'Party Hall',
  'temple': 'Temple', 'prayer': 'Prayer Hall', 'sports': 'Sports', 'tennis': 'Tennis Court', 'badminton': 'Badminton Court',
  'squash': 'Squash Court', 'basketball': 'Basketball Court', 'cricket': 'Cricket Pitch', 'jogging track': 'Jogging Track',
  'walking track': 'Walking Track', 'yoga': 'Yoga Deck', 'meditation': 'Meditation Area', 'amphitheatre': 'Amphitheatre',
  'library': 'Library', 'coworking': 'Coworking', 'clinic': 'Clinic', 'medical': 'Medical Centre', 'power backup': 'Power Backup',
  'solar': 'Solar', 'rainwater': 'Rainwater Harvesting', 'water treatment': 'Water Treatment', 'gymkhana': 'Gymkhana',
  'smart home': 'Smart Home', 'fire safety': 'Fire Safety', 'senior citizen': 'Senior Citizen Area',
};

export function buildAmenities(site, kinds, extraction, territory) {
  const names = new Map();
  const add = (name, source, extra = {}) => {
    const key = name.toLowerCase().trim();
    if (!names.has(key)) names.set(key, { name, sources: [], ...extra });
    names.get(key).sources.push(source);
  };

  // brochure-extracted
  for (const a of extraction?.amenities || []) add(PRETTY[a] || title(a), 'brochure');
  // project defaults
  const kindKey = kinds.includes('tenements') || kinds.includes('towers') ? 'tenements'
    : kinds.includes('bungalows') ? 'bungalows' : kinds.includes('villas') ? 'villas' : 'plots';
  for (const d of DEFAULT_BY_KIND[kindKey] || DEFAULT_BY_KIND.tenements) add(d, 'default-kind');
  // real OSM amenities in territory
  for (const a of territory?.amenitiesOsm || []) {
    const t = a.tags?.amenity;
    if (t) add(title(t.replace(/_/g, ' ')), 'OpenStreetMap', { osm: true, local: a.local || a.centroid || null });
  }

  // assign placements around site
  const list = [...names.values()];
  const placements = placeAmenities(list);
  return { list, placements, honesty: 'Amenity names from brochure + OSM + typical kind; placements generated, not surveyed.' };
}

function placeAmenities(list) {
  const ring = list.length;
  return list.map((a, i) => {
    const ang = (i / ring) * Math.PI * 2;
    const rad = a.osm ? 0 : 70 + (i % 3) * 14;
    return { name: a.name, sources: [...new Set(a.sources)], x: round(Math.cos(ang) * rad, 1), z: round(Math.sin(ang) * rad, 1), osm: !!a.osm };
  });
}

function title(s) { return s.replace(/\b\w/g, (c) => c.toUpperCase()); }
function round(v, d = 1) { const k = 10 ** d; return Math.round(v * k) / k; }
