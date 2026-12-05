# ATLAS — architecture plan v0.1

Status: **M0, M1 and M2 implemented.** M3 (weather) next.

The four open decisions were resolved by the operator:
1. Visual language: cartographic instrument, not a game.
2. First living behaviour: dynamic weather.
3. Desktop-first workstation, responsive on mobile.
4. Static client architecture now, backend-ready later.

## 1. Concept contract

"Living" is the sum of four loops, each independently useful:

| Loop | What it means | First proof |
| --- | --- | --- |
| Look | real Earth, planet-to-ground navigation | M1 globe |
| Time | one clock drives sun, seasons, snow, ice, vegetation | M2 timeline |
| Forces | deterministic systems evolve world state | M3 layers |
| Consequences | scenarios mutate state and are shareable | M2 scenario panel → M5 hashes |

Anything that does not feed a loop is out of v1.

## 2. Architecture

Client-heavy, static-hostable, optional thin data service. Three processes: renderer,
simulation workers, data pipeline.

```
atlas/
  apps/web/          React + TypeScript shell, panels, timeline, dossiers
  packages/engine/   vanilla three.js globe (no R3F for the globe itself)
  packages/sim/      data-oriented tick kernels (workers now, WASM later)
  packages/data/     schemas, tile codecs, dataset manifests
  tools/pipeline/    offline reprojection, tiling, quantization, checksums
  content/           identity, copy, icons, cartographic styles
```

### Renderer

- Quadtree LOD globe: screen-space-error split, skirts against seams.
- Tile payload: elevation + normal + albedo + material mask as compressed textures
  (KTX2/Basis, 512²), 2–4 LODs, IndexedDB cache.
- Shaders: single-scatter atmosphere, Fresnel ocean, cloud shell, additive night lights,
  seasonal snow/ice blend driven by simulation temperature.
- Surface mode: orbit → 2 m ground scale; PMTiles vectors; instanced SDF labels.
- Budgets: desktop 60 fps, mobile 30 fps; draw calls per tile set, not triangle count.

### Simulation

- Fixed tick (1 sim-hour), seeded PRNG, typed-array state, state hash for reproducibility.
- Two grids: 1° global climate, 0.25° regional refinement near the camera.
- Systems as pure `step(state, dt)`: `solar`, `atmosphere`, `ocean`, `hydrology`,
  `biosphere`, `human`.
- v1 is physically plausible, not a GCM: insolation, lapse rate, orographic moisture,
  seasonal NDVI climatology, sea ice from SST, night lights.

### Time

One `SimClock` (epoch, speed, paused) broadcast on an event bus. Every layer is a pure
function of `(clock, scenario, state)`. Replay re-runs ticks; no recording needed.

### Data

Provenance-first: every dataset has a manifest entry — source, licence, resolution, epoch,
checksum — and a visible badge in the UI.

| Layer | Source | Licence |
| --- | --- | --- |
| Basemap | EOX Sentinel-2 cloudless / NASA Blue Marble | CC-BY / PD |
| Terrain | ETOPO 2022, Copernicus DEM | PD / Copernicus |
| Vectors | Natural Earth, OSM (PMTiles) | PD / ODbL |
| Climate | ERA5 climatology | Copernicus |
| Vegetation | MODIS NDVI climatology | PD/NASA |
| Population | GHSL, WorldPop | CC-BY |
| Night lights | VIIRS Black Marble | PD/NASA |

Bundled 8k public-domain Earth as offline baseline (~20 MB); high-res tiles are progressive
enhancement.

### Sharing

State binary + scenario diff in the URL: `?t=2026-06-01T12:00Z&scenario=…`. Any view is a link.

## 3. Identity

Cartographic instrument, not a game. Ink navy `#050a12`, ocean `#0b1c2c`, aurora teal
`#4fe3c9`, solar amber `#ffb45c`, paper `#e8eef2`. Wide geometric sans wordmark, mono
coordinates, contour scanlines, slow orbital motion. The globe is the logo.

## 4. Milestones

- **M0** identity + shell — **done**.
- **M1** real globe — **done**: basemap, terrain normals, atmosphere, orbit, real-data
  inspection, computed terminator, mobile sheets.
- **M2** simulate — **done**: scenario state, simulation clock, 8K imagery, country
  selection, population/sea-level/solar interventions and a climate response.
- **M3** weather: the first living system — wind, cloud water, temperature and
  precipitation on a deterministic tick, rendered as moving fields.
- **M4** biosphere: vegetation response, snow/ice persistence, river discharge.
- **M5** consequences: more scenarios, deterministic share links.
- **M6** scale: quadtree terrain and an optional backend for tiles/feeds.

## 5. Risks / non-goals

- Mobile GPU and battery: texture and tile budgets are the whole game.
- Simulation credibility: every field traces to a dataset or a stated equation.
- Licences: manifest + credits view from day one.
- v1 is not a GCM, not multiplayer, not photoreal cities, not live satellite video.

## 6. Decisions (resolved)

1. **Scientific realism**, anchored in real datasets; derived fields are labelled.
2. **Dynamic weather** is the first living behaviour (M3).
3. **Desktop-first**, with a genuinely usable mobile layout (sheets + tab bar).
4. **Static now**, with a clean engine seam for backend tiles/feeds later.

## M2 implementation notes (landed)

- **8K imagery.** Day and night maps are 8192 × 4096 (Solar System Scope / NASA, CC BY 4.0);
  mobile falls back to 4096/2048 by GPU max texture size. Relief is 4096 × 2048 normals
  from the same elevation; the elevation field is 2048 × 1024 int16.
- **Scenario state.** `{solar, speed, population, seaLevel}` lives in the store and is
  mirrored into `GlobeEngine`; the sim clock is `base + elapsed × speed`, with speeds
  Pause / 1× / 1 h·s⁻¹ / 1 d·s⁻¹ / 30 d·s⁻¹.
- **Climate.** Mean surface temperature relaxes toward `255·S^0.25 − 240 °C` (τ ≈ 5.5 s).
  Ice edge = `acos(1 − (T + 2)/26)` (15 °C → ~70°, 0 °C → ~23°, ≤ −2 °C → snowball),
  ice cover = `1 − sin(edge)`.
- **Surface shader.** Snow and sea ice band with a ragged longitude edge; flood uses the
  real elevation texture; city lights scale with population; a survivor beacon appears
  when population ≤ 1; direct light, specular and atmosphere scale with solar output.
- **Countries.** Natural Earth 1:110m polygons with per-polygon bounding boxes; click →
  point-in-polygon → amber outline + country card; can host the last survivor.
- **Visual QA constraint.** Headless Chromium on the dev phone crashes on textured-sphere
  draws, so shader visuals are verified by construction and numeric state, not pixels.
