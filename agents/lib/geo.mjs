// Geodesy helpers: WGS84 -> local East-North-Up meters around a site origin.
const EARTH_R = 6378137.0; // meters

export function deg2rad(d) { return (d * Math.PI) / 180; }

// Web Mercator projection (meters), EPSG:3857
export function lonLatToMercator(lon, lat) {
  const x = EARTH_R * deg2rad(lon);
  const y = EARTH_R * Math.log(Math.tan(Math.PI / 4 + deg2rad(lat) / 2));
  return { x, y };
}

// Local tangent plane approximation in meters (good for a few km around origin).
export function lonLatToLocal(lon, lat, origin) {
  const m = lonLatToMercator(lon, lat);
  const o = lonLatToMercator(origin.lon, origin.lat);
  // Mercator y grows upward (north); we output +z = south for Three.js convention later.
  const k = Math.cos(deg2rad(origin.lat)); // Mercator scale factor correction
  return { x: (m.x - o.x) * k, z: -(m.y - o.y) * k };
}

export function localToLonLat(x, z, origin) {
  const k = Math.cos(deg2rad(origin.lat));
  const o = lonLatToMercator(origin.lon, origin.lat);
  const mx = o.x + x / k;
  const my = o.y - z / k;
  const lon = (mx / EARTH_R) * 180 / Math.PI;
  const lat = (2 * Math.atan(Math.exp(my / EARTH_R)) - Math.PI / 2) * 180 / Math.PI;
  return { lon, lat };
}

export function haversine(a, b) {
  const dLat = deg2rad(b.lat - a.lat);
  const dLon = deg2rad(b.lon - a.lon);
  const la1 = deg2rad(a.lat), la2 = deg2rad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.sqrt(h));
}
