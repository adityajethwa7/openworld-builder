# Multi-agent pipeline

This project's "multi-agentic divided tasks" are real, separate agent modules under `agents/`, orchestrated in
dependency order by `agents/orchestrator.mjs`. Each agent reads/writes JSON artifacts so any agent can be re-run,
swapped, or driven by an external LLM orchestrator (e.g. OpenCode subagents). **No agent invents data**; every output
records `honesty`/`verification` notes and its sources.

## Pipeline

```
seed/site (data/sites/*.json)
   │
   ▼  DiscoveryAgent (scripts/discover.mjs)  ── find candidate sites + hunt brochures (Bing RSS, key-free)
   │
   ▼  GeoAgent        ── WGS84 resolve (OpenStreetMap Nominatim) + real territory (Overpass: buildings/roads/natural/amenities)
   │                     → geo.origin {lat,lon,heightM,precision}, territory
   │
   ▼  BrochureAgent   ── best-effort find/download OFFICIAL project brochure PDF; rejects company reports
   │                     (ESG/annual/RERA/disaster/…); honest `none-found` fallback → data/brochures/<id>/
   │
   ▼  ExtractionAgent ── parse PDF(s) (pdfjs-dist); extract amenities, unit types, numbers, image count;
   │                     verify project relevance; honest `hasOfficialBrochure`
   │
   ├─▶ TerrainAgent   ── heightfield + classify natural zones (water/forest/park/farmland/…)
   ├─▶ LayoutAgent    ── site plotting: ring road, avenues, open spaces, bungalow plots (generated, honest)
   ├─▶ BuildingAgent  ── project massing (tenement towers + bungalows; floors/heights/units) + real OSM context
   ├─▶ AmenitiesAgent ── merge brochure + OSM + kind-defaults; assign placements
   └─▶ AtmosphereAgent── time-of-day + weather + natural-area params
   │
   ▼  RenderAgent     ── emit world.json + geojson + model.obj + generated brochure (html/json) → data/worlds/<id>/
```

## Run

```bash
npm run world            # build all sites in data/sites/*.json
npm run world <id>       # build one site
npm run worlds           # build + sync into public/worlds for the web app
npm run discover         # standalone site/brochure discovery
npm run extract -- file.pdf   # standalone brochure extraction
```

## Bring your own real brochure (recommended)

Automated PDF scraping is unreliable and may fetch the wrong document. **Drop an official project brochure PDF** into
`data/brochures/<site-id>/` (or `public/brochures/<site-id>/`) and re-run `npm run worlds`. ExtractionAgent will parse
it and merge real amenities/unit data. You can also set `"officialBrochurePdf": "https://…/brochure.pdf"` in the site file.

## Agents

| Agent | File | Responsibility |
|---|---|---|
| DiscoveryAgent | `scripts/discover.mjs` | find sites + brochure candidates |
| GeoAgent | `GeoAgent.mjs` | coordinates + OSM territory |
| BrochureAgent | `BrochureAgent.mjs` | official PDF discovery/download |
| ExtractionAgent | `ExtractionAgent.mjs` | PDF → structured data |
| TerrainAgent | `TerrainAgent.mjs` | terrain + natural areas |
| LayoutAgent | `LayoutAgent.mjs` | plotting + roads |
| BuildingAgent | `BuildingAgent.mjs` | massing + tenements/bungalows |
| AmenitiesAgent | `AmenitiesAgent.mjs` | amenities merge + placement |
| AtmosphereAgent | `AtmosphereAgent.mjs` | day/night + weather + natural params |
| RenderAgent | `RenderAgent.mjs` | scene-graph + CAD + brochure outputs |

## Honesty contract

- Site **names/developers may be recalled**, not verified against an official source.
- **Coordinate precision** is recorded (`project`/`area`/`fallback`); exact parcels are not measured.
- **Terrain** is synthetic; **massing** is illustrative; **unit mix** indicative unless extracted from a real brochure.
- Real OSM territory is used where available (attribution ODbL). **Weather** is preset, not live meteorology.
