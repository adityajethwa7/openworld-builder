// AtmosphereAgent: time-of-day + weather + natural-area parameters.
// Real-time weather is NOT fetched; these are physically-inspired presets (honest). 
export const TIMES_OF_DAY = {
  night:    { key: 'night',    label: 'Night',         sunElevation: -12, sunAzimuth: 260, sunIntensity: 0.05, skyTop: 0x05070f, skyBottom: 0x0b1224, ambient: 0.18, fogColor: 0x0a0f1e, fogDensity: 0.0009, moonIntensity: 0.35, stars: true,  exposure: 0.8,  cloud: 0.3 },
  dawn:     { key: 'dawn',     label: 'Dawn',          sunElevation: 2,   sunAzimuth: 95,  sunIntensity: 0.45, skyTop: 0x2a3a66, skyBottom: 0xf0a07a, ambient: 0.4,  fogColor: 0xb9c4d8, fogDensity: 0.0011, moonIntensity: 0.05, stars: false, exposure: 1.0,  cloud: 0.4 },
  morning:  { key: 'morning',  label: 'Morning',       sunElevation: 28,  sunAzimuth: 120, sunIntensity: 0.95, skyTop: 0x4a90d9, skyBottom: 0xbfd9f2, ambient: 0.55, fogColor: 0xcdd9e8, fogDensity: 0.0007, moonIntensity: 0.0,  stars: false, exposure: 1.05, cloud: 0.3 },
  noon:     { key: 'noon',     label: 'Noon',          sunElevation: 75,  sunAzimuth: 180, sunIntensity: 1.15, skyTop: 0x3a86d4, skyBottom: 0xa9cdf0, ambient: 0.65, fogColor: 0xcfe2f5, fogDensity: 0.0005, moonIntensity: 0.0,  stars: false, exposure: 1.1,  cloud: 0.2 },
  eve:      { key: 'eve',      label: 'Evening',       sunElevation: 14,  sunAzimuth: 245, sunIntensity: 0.8,  skyTop: 0x3a4a7a, skyBottom: 0xf3b27a, ambient: 0.5,  fogColor: 0xd8b69c, fogDensity: 0.0008, moonIntensity: 0.05, stars: false, exposure: 1.0,  cloud: 0.35 },
  dusk:     { key: 'dusk',     label: 'Dusk / Golden', sunElevation: 4,   sunAzimuth: 262, sunIntensity: 0.55, skyTop: 0x4a3a6a, skyBottom: 0xe8895a, ambient: 0.42, fogColor: 0xc99a86, fogDensity: 0.0010, moonIntensity: 0.15, stars: true,  exposure: 0.95, cloud: 0.4 },
};

export const WEATHER = {
  clear:   { key: 'clear',   label: 'Clear',        fogMul: 1.0, cloud: 0.1, rain: 0.0, snow: 0.0, lightning: false, wetness: 0.0, sunMul: 1.0,  ambientMul: 1.0 },
  cloudy:  { key: 'cloudy',  label: 'Cloudy',       fogMul: 1.3, cloud: 0.7, rain: 0.0, snow: 0.0, lightning: false, wetness: 0.1, sunMul: 0.55, ambientMul: 0.85 },
  rain:    { key: 'rain',    label: 'Rain',         fogMul: 1.8, cloud: 0.85, rain: 0.8, snow: 0.0, lightning: false, wetness: 1.0, sunMul: 0.4,  ambientMul: 0.7 },
  storm:   { key: 'storm',   label: 'Storm',        fogMul: 2.2, cloud: 0.95, rain: 1.0, snow: 0.0, lightning: true,  wetness: 1.0, sunMul: 0.3,  ambientMul: 0.6 },
  fog:     { key: 'fog',     label: 'Fog',          fogMul: 3.5, cloud: 0.6, rain: 0.0, snow: 0.0, lightning: false, wetness: 0.3, sunMul: 0.5,  ambientMul: 0.8 },
  snow:    { key: 'snow',    label: 'Snow',         fogMul: 2.0, cloud: 0.8, rain: 0.0, snow: 1.0, lightning: false, wetness: 0.6, sunMul: 0.6,  ambientMul: 0.9 },
};

export async function run(ctx, naturalZones) {
  return {
    timesOfDay: TIMES_OF_DAY,
    weather: WEATHER,
    defaultTime: ctx.defaultTime || 'noon',
    defaultWeather: ctx.defaultWeather || 'clear',
    naturalZones,
    dayLengthSeconds: ctx.dayLengthSeconds ?? 600,
    autoCycle: ctx.autoCycle ?? false,
    honesty: 'Physically-inspired presets; not measured meteorology. Real-time weather not fetched.',
  };
}
