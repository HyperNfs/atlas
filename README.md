<div align="center">
  <img src="docs/hero-globe.png" alt="ATLAS — a real-data Earth lit by a computed sun" width="100%" />
</div>

<h1 align="center">ATLAS</h1>
<p align="center"><b>A True Living Adaptive Simulation.</b></p>

<p align="center">
  <a href="https://hypernfs.github.io/atlas/"><b>Launch ATLAS →</b></a>
  &nbsp;·&nbsp;
  <a href="#run-it">Run locally</a>
  &nbsp;·&nbsp;
  <a href="docs/00-plan.md">Architecture</a>
</p>

<p align="center">
  <a href="https://github.com/HyperNfs/atlas/actions/workflows/deploy.yml"><img alt="Deploy" src="https://github.com/HyperNfs/atlas/actions/workflows/deploy.yml/badge.svg" /></a>
  <a href="https://github.com/HyperNfs/atlas/releases"><img alt="Release" src="https://img.shields.io/badge/release-v0.2.0-7fb0ff?style=flat-square" /></a>
  <img alt="React 19" src="https://img.shields.io/badge/React-19-4fe3c9?style=flat-square" />
  <img alt="three.js" src="https://img.shields.io/badge/three.js-r170-4fe3c9?style=flat-square" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.9-4fe3c9?style=flat-square" />
  <img alt="License MIT" src="https://img.shields.io/badge/licence-MIT-ffb45c?style=flat-square" />
</p>

An interactive Digital Earth: a planet you can explore, observe in time, and run simple
physical and human systems on until it behaves like a world rather than a picture.

**Status: M2 · Simulate — implemented and hosted.** A real-data 8K globe, computed
daylight, country selection, and a scenario simulator whose controls write directly into
the planet's surface. Dynamic weather comes next.

> The hero image is an offline render of the shipped 8K imagery, elevation normals and the
> same day/night lighting model — not a screenshot of another planet.

ATLAS is an independent project. Nothing here imports, copies or modifies NEUROCORE.

---

## M2 — what you can do now

- **Orbit a real Earth.** 8K NASA Blue Marble surface, 8K Black Marble city lights,
  terrain relief from genuine elevation, Natural Earth countries and boundaries.
- **See the actual day and night.** The terminator is computed from the simulated
  subsolar point — no baked day map, no fake rotation.
- **Select a country.** Click any landmass; a point-in-polygon test returns the state,
  outlines it in amber, and shows its ISO code, continent and population.
- **Inspect any place.** Latitude, longitude, elevation, local solar time, solar altitude
  and daylight condition are read from the 2048 × 1024 elevation field and a real
  solar-position solver.
- **Run the planet.** Extinguish the sun. Accelerate time to 30 days per second. Kill
  everyone but one. Flood the continents by 65 metres. Every control has a visible
  consequence on the globe, and **Restore world** puts it back.

Everything is computed locally at runtime. There is no tile server, no runtime API call,
and no simulated data pretending to be measured.

<img src="docs/elevation-field.png" alt="The elevation field used for relief and inspection" width="100%">

*The elevation field shipped with ATLAS: Mapzen/AWS terrarium re-projected to an
equal-angle 2048 × 1024 grid, int16 metres with 1 m vertical steps, ~9.8 km horizontal
resolution at z4. Deep ocean is dark, Tibet and the Andes are bright.*

## Scenario → visual consequence

| Control | What changes on the planet |
| --- | --- |
| **Solar output** | Direct light, ocean specular and the atmosphere's limb glow scale with output. At 0% the planet is lit only by city lights and the ice advances. |
| **Simulation clock** | The subsolar point moves with the simulated UTC date; the terminator sweeps west, seasons cycle, and 30 d/s turns a year into twelve seconds. |
| **Population** | City-light intensity follows population. *Kill all but one* leaves a single amber survivor beacon on the selected place. |
| **Sea level** | Water floods real elevation — not a flat overlay. *Flood +65 m* drowns the Netherlands, Bangladesh, Florida and the Amazon basin while the Andes and Tibet stay dry. The *Land flooded* readout is computed from the same elevation histogram. |
| **Temperature** *(emergent)* | A zero-dimensional energy balance relaxes toward `255 · S^0.25 − 240 °C`. Cooling advances ragged snow and sea ice; below −2 °C the whole planet freezes. |
| **Restore world** | Sun, clock, population, sea level, survivor and country selection all return to the present day. |

The ice edge is derived from temperature (15 °C → ~70° latitude, 0 °C → ~23°), and the
flood, snow, city lights and survivor all live in the same surface shader — so they
compose instead of covering each other up.

## Data — real vs derived

| Layer | Source | Nature |
| --- | --- | --- |
| Surface | NASA Blue Marble 8K, via Solar System Scope | **Real imagery**, CC BY 4.0 |
| City lights | NASA Black Marble 8K, via Solar System Scope | **Real imagery**, CC BY 4.0 |
| Elevation | Mapzen/AWS terrarium tiles, z4 (16 × 16), int16 metres | **Real measurements** |
| Countries | Natural Earth 1:110m admin-0 | **Real vector data** + population |
| Relief shading | Normals derived from that elevation field | Derived |
| Graticule | Generated 15° network | Derived |
| Daylight | Subsolar point from the simulation clock | Computed |
| Land flooded | Cumulative histogram of the elevation field | Derived |
| Temperature / ice | Zero-dimensional energy balance + calibrated latitude ice-line | Model |
| Atmosphere | Analytic limb glow | Model |

Known limits: terrain is sampled at ~9.8 km (z4), so relief is a regional-scale
approximation; the 2048 × 1024 grid is interpolated from that mosaic. Countries are the
1:110m generalisation, and point-in-polygon runs at label precision (0.001°). The
Mercator source covers ±85°, so the last five degrees of latitude are clamped. The
climate is a zero-dimensional energy balance with a prescribed ice-line response — it
is not a general circulation model and makes no forecast. No clouds or weather yet —
that is M3.

## Run it

Live: **https://hypernfs.github.io/atlas/**

```bash
npm install
npm run dev      # http://localhost:5174
npm run build
```

The real datasets are committed under `public/earth/` (~19 MB), so the app runs offline.
`npm run data` re-downloads and rebuilds them with `tools/pipeline/build-earth.mjs`
(Node + curl + ffmpeg, no npm dependencies).

### Controls

| Input | Action |
| --- | --- |
| Drag | Orbit |
| Wheel / pinch | Zoom |
| Click | Inspect a place and select its country |
| `27.99, 86.93` + Go | Fly to coordinates |
| Layers switches | Toggle relief, city lights, borders, graticule, atmosphere |
| Sim panel | Solar, clock speed, population, sea level, presets |
| Data & methods | Provenance, method and limitations |

## Architecture

```
src/
  engine/globe.ts      renderer, globe, layers, picking, countries, sim clock, climate
  engine/shaders.ts    globe + atmosphere GLSL (relief, terminator, snow, flood, lights)
  lib/geo.ts           geodesy, solar position, climate helpers, formatting
  store.ts             zustand UI/simulation state
  ui/                  top bar, layers, simulate, country, place, provenance, status
  App.tsx              shell, HUD, mobile sheets, engine wiring
tools/pipeline/        offline reprojection and asset build
public/earth/          committed real datasets + manifest with SHA-1s
```

The renderer is deliberately plain three.js behind a thin class, separate from React.
That keeps the door open for a quadtree tile engine in M3 without rewriting the UI.

## Verification — what was actually tested

- TypeScript strict build clean; Vite production build clean (React/three split into
  cacheable chunks).
- Hosted build (GitHub Pages) exercised end to end: 8K imagery, country picking,
  simulation clock and scenario controls all load and respond; assets are byte-checked
  (albedo_8192 4,565,076 B, countries.json 195,873 B).
- Elevation field spot checks: Everest +5,371 m, Mariana −9,366 m, Sahara +729 m,
  Amazon +48 m, Antarctica +2,352 m.
- Country click at the view centre returns **Niger** (ISO NER, Africa), highlights it and
  opens the country card.
- **Solar 0%:** sun uniform 0, temperature −52.6 °C after 1.7 s and −168.7 °C after 7 s,
  ice line 0°, ice cover 100 %.
- **30 d/s / 1 d/s:** simulation date advances from 5 Dec 13:41 UTC to 6 Dec 21:34 UTC
  in 1.3 s at 1 d/s; **Pause** freezes the date.
- **Kill all but one:** population 1, city-light uniform 0.0001, survivor set to the
  selected place.
- **Flood +65 m:** sea-level uniform 65 m and **9.0 % of land submerged** (histogram of
  the shipped elevation field; 0 % at present sea level, 2.5 % at +20 m).
- **Locate:** `27.99, 86.93` returns the elevation and selects the containing country
  via point-in-polygon, not only a marker (Everest sits on a simplified border).
- **Failure path:** a lost or missing WebGL 2 context shows the error panel instead of a
  silent blank stage.
- **Restore world:** 14.9 °C, ice line 69.4°, present-day scenario, country and survivor
  cleared, snow/temperature relax back.
- Mobile 390 × 844 and 360 × 800: no horizontal overflow, five-tab bar, sheets work,
  sim controls fit, sheets no longer peek above the tab bar when closed.
- Full locate flow through the UI: `27.99, 86.93` → +5,371 m elevation, local solar
  18:58 at 13:09 UTC, solar altitude −22.5°, condition Night.
- Live site, 5 Dec 2026: clicking the stage returns Niger; *Extinguish sun* yields
  `SUN OFFLINE / −149.2 °C / ICE 100%` (the asymptotic −240 °C is approached over
  minutes of simulated relaxation).

**Known limitation of this development device:** headless Chromium on this phone
segfaults its SwiftShader GPU process on any textured-sphere draw
(`GPU process exited unexpectedly: exit_code=11`), so the globe itself could not be
captured locally. Shader compilation, uniforms and every data path were verified; the
scene is verified by construction, not by pixels. Open the app on a real GPU to see it.

## Roadmap

- **M3 — Weather.** The first living system: wind, cloud water, temperature and
  precipitation on a deterministic tick, rendered as moving fields.
- **M4 — Biosphere.** Vegetation response, snow and ice, river discharge.
- **M5 — Consequences.** More scenarios and shareable state hashes.
- **M6 — Scale.** Quadtree terrain from z0 to z10 and backend-served tiles.

## Provenance

Blue Marble and Black Marble: NASA Earth Observatory; 8K derivative textures by
Solar System Scope, CC BY 4.0. Terrain: Mapzen/AWS elevation tiles (SRTM, GMTED, NED
and others). Countries and boundaries: Natural Earth, public domain. Solar position:
NOAA low-precision equations. Code: MIT — see [LICENSE](LICENSE).

Not a navigational, survey or operational forecasting tool.
