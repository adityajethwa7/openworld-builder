# OpenWorld Builder — Greater Ahmedabad 3D Open-World Builder

Find real building sites in **Greater Ahmedabad**, retrieve/extract their **brochures**, discover the
**buildings / tenements / bungalows**, and generate an explorable **GTA-style 3D open world** rendered with
**Three.js**, on the **exact map territory**, with **real OSM context**, **natural areas**, **day/night/evening/noon**,
**weather**, **minimaps**, **amenities**, **coordinates + heights**, **GeoJSON**, and **CAD/glTF/Blender** export.

> **Honesty first.** No data is invented. Site **names/developers are recalled** from public sources, **not** verified
> against an official brochure. **Coordinate precision** is recorded; **exact parcels are not measured**. **Terrain is
> synthetic**; **massing + unit mix are illustrative** unless extracted from a real brochure. **Weather is preset**, not
> live meteorology. Real **OpenStreetMap** territory is used where available. Official project brochure PDFs are used
> **only if genuinely found**; otherwise a clearly-labelled *generated* brochure is produced. Always verify before any
> real-world decision. See `agents/README.md`.

---

## Quick start

```bash
npm install
npm run worlds          # run multi-agent pipeline -> data/worlds/* + sync to public/worlds
npm run dev             # http://localhost:5173
```

Or `npm run build` for a static `dist/`.

### The 3 sites built (Greater Ahmedabad)

| Site | Developer | Area | Kind | Real OSM context |
|---|---|---|---|---|
| **Adani The Urban Park** | Adani Realty | Shantigram, Gandhinagar | tenements / towers / township | 45 buildings · 54 roads · 37 natural |
| **Kalpataru Ardour** | Kalpataru | SP Ring Road, Ahmedabad | tenements / towers | 1329 buildings · 308 roads · 35 natural |
| **Rustomjee Vanaha** | Rustomjee | Vaishnodevi, Ahmedabad | tenements / towers / bungalows | 37 buildings · 143 roads · 16 natural |

Coordinates: **OpenStreetMap Nominatim** (precision `area`; project-level not resolvable from public data).
Add your own site: drop `data/sites/<id>.json`, re-run `npm run worlds`.

---

## Architecture — multi-agentic divided tasks

Real, separate agent modules (`agents/*`), orchestrated in dependency order, exchanging JSON artifacts.
Full detail: **`agents/README.md`**.

```
DiscoveryAgent → GeoAgent(OSM Nominatim + Overpass) → BrochureAgent(PDF hunt + reject reports)
   → ExtractionAgent(pdfjs; amenities/units/numbers/images) → TerrainAgent + LayoutAgent + BuildingAgent
   → AmenitiesAgent + AtmosphereAgent → RenderAgent
```

Outputs per site in `data/worlds/<id>/`: `world.json`, `geojson.json`, `model.obj`, `brochure.generated.{json,html}`.
OSM territory cached in `data/geo/<id>.json`. Brochures in `data/brochures/<id>/`.

```bash
npm run world                 # all sites
npm run world <id>            # one site
npm run discover              # standalone discovery
npm run extract -- file.pdf   # standalone brochure extraction
```

### Bring your own real brochure
Drop an **official project brochure PDF** into `data/brochures/<id>/` (or `public/brochures/<id>/`) and re-run
`npm run worlds`, or set `"officialBrochurePdf"` in `data/sites/<id>.json`. It will be parsed and merged.

---

## The 3D engine (Three.js)

`src/engine/*` + `src/main.js`. Loads `world.json`.

- **Terrain** heightfield + **natural areas** (water/forest/park/farmland/wetland/sand/rock) + roads + open spaces.
- **Project massing**: tenement towers (floors, heights, facade, per-floor units) + **bungalows** + real **OSM context** + amenity markers + procedural skyline.
- **Exploration (GTA-style)**: click **Enter world** → pointer lock. **WASD** move · mouse look · **Shift** sprint ·
  **Space** up · **Ctrl** down · **F** fly/walk · **V** vehicle (drive) · **Esc** release. Orbit fallback: drag + scroll.
- **Day/night + time-of-day**: **night / dawn / morning / noon / eve / dusk** + **auto day/night cycle**. Sun/moon/stars/sky/fog.
- **Weather**: clear / cloudy / rain / storm / fog / snow + precipitation + lightning. (Presets, not live.)
- **Natural areas** rendered + minimap.
- **HUD**: compass · heading · **local x/y/z** · **WGS84 lat/lon** · **height** · ground height · mode · time · weather.
- **Construction minimap + territory** (natural, roads, site, context, project, amenities, player heading).
- **Tabs**: Site · Brochure · Amenities · Buildings · Geo/CAD · Layers.

### Geo accuracy
`geo.origin {lat,lon,heightM,precision}` + **CRS EPSG:4326 → local ENU meters** (Web-Mercator cos-latitude correction).
Read `x=east, z=south, y=up`. Convert back to lat/lon in-app. Heights in meters; **not surveyed**.

---

## CAD / Blender alternative
Same scene rebuildable for photoreal rendering:

```bash
# glTF from the website (Layers/Geo tab → Export glTF) or OBJ/CAD downloads:
#   data/worlds/<id>/model.obj · geojson.json · world.json
blender --background --python blender/build_world.py -- data/worlds/<id>/world.json out.glb
```
`blender/build_world.py` rebuilds terrain + massing + bungalows in **Blender** and exports glTF. (Blender not bundled.)

---

## Data sources & honesty
- **OpenStreetMap** (Nominatim + Overpass, ODbL) — real territory, context buildings, natural areas, amenities.
- **Bing RSS** + project pages — best-effort **official brochure PDF** discovery; **rejects** company reports
  (ESG/annual/RERA/disaster/…); honest `none-found`.
- **pdfjs-dist** — brochure text/amenity extraction; **embedded images counted**, original visuals not re-rendered.
- Everything synthetic/generated is labelled. Weather/day-night are physically-inspired presets.

## Scripts
`dev · build · preview · world · worlds · discover · sync-worlds · extract`

## Not in scope (honest limits)
Not a full AAA game; "GTA-style" = open-world exploration + vehicles, not a complete game. Not photoreal satellite
imagery; not surveyed GIS; not live weather; brochure scraping is best-effort. Blender/CAD export provided, not a
measured CAD drawing.
