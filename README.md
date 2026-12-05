# ATLAS

**A True Living Adaptive Simulation.**

An interactive Digital Earth: a planet you can explore, observe in time, and run simple
physical and human systems on until it behaves like a world rather than a picture.

**Status: M1 · Observe — implemented.** A real-data globe, computed daylight, and
click-to-inspect geography. Dynamic weather (M2–M3) comes next.

ATLAS is an independent project. Nothing here imports, copies or modifies NEUROCORE.

---

## M1 — what you can do now

- **Orbit a real Earth.** 4K NASA Blue Marble surface, city lights from Black Marble,
  terrain relief from genuine elevation, Natural Earth boundaries, 15° graticule.
- **See the actual day and night.** The terminator is computed from the real subsolar
  point for the current UTC instant — no baked day map, no fake rotation.
- **Click any place.** Latitude, longitude, elevation, local solar time, solar altitude
  and daylight condition are read from the 1024 × 512 elevation field and a real
  solar-position solver.
- **Jump to coordinates.** Type `27.99, 86.93` and the camera flies there.
- **Control the instrument.** Layers toggle independently; the HUD reports camera
  altitude and the cursor's geodesic position.

Everything is computed locally at runtime. There is no tile server, no runtime API call,
and no simulated data pretending to be measured.

<img src="docs/elevation-field.png" alt="The 1024 × 512 elevation field used for relief and inspection" width="100%">

*The elevation field shipped with M1: Mapzen/AWS terrarium re-projected to an
equal-angle 1024 × 512 grid, 1.4 km of vertical resolution, ~9.8 km horizontal
resolution at z4. Deep ocean is dark, Tibet and the Andes are bright.*

## Data — real vs derived

| Layer | Source | Nature |
| --- | --- | --- |
| Surface | NASA Blue Marble, 4096 × 2048 (via three-globe mirror) | **Real imagery** |
| City lights | NASA Black Marble, 4096 × 2048 | **Real imagery** |
| Elevation | Mapzen/AWS terrarium tiles, z4 (16 × 16), int16 metres | **Real measurements** |
| Relief shading | Normals derived from that elevation field | Derived |
| Boundaries | Natural Earth 1:110m admin-0 lines | **Real vector data** |
| Graticule | Generated 15° network | Derived |
| Daylight | Subsolar point from real UTC time and solar declination | Computed |
| Atmosphere | Analytic limb glow | Model |

Known limits: terrain is sampled at ~9.8 km (z4), so relief is a regional-scale
approximation; boundaries are 1:110m and generalised; the Mercator source covers ±85°
so the last five degrees of latitude are clamped. No clouds or weather yet.

## Run it

```bash
npm install
npm run dev      # http://localhost:5174
npm run build
```

The real datasets are committed under `public/earth/`, so the app runs offline.
`npm run data` re-downloads and rebuilds them with `tools/pipeline/build-earth.mjs`
(Node + curl + ffmpeg, no npm dependencies).

### Controls

| Input | Action |
| --- | --- |
| Drag | Orbit |
| Wheel / pinch | Zoom |
| Click | Inspect a place |
| `27.99, 86.93` + Go | Fly to coordinates |
| Layers switches | Toggle relief, city lights, borders, graticule, atmosphere |
| Data & methods | Provenance, method and limitations |

## Architecture

```
src/
  engine/globe.ts      renderer, globe, layers, controls, picking, sun, camera readout
  engine/shaders.ts    globe + atmosphere GLSL (relief normals, terminator, ocean specular)
  lib/geo.ts           geodesy, solar position, formatting, coordinate parsing
  store.ts             zustand UI/simulation state
  ui/                  top bar, layers, place inspector, provenance, status
  App.tsx              shell, HUD, mobile sheets, engine wiring
tools/pipeline/        offline reprojection and asset build
public/earth/          committed real datasets + manifest with SHA-1s
```

The renderer is deliberately plain three.js behind a thin class, separate from React.
That keeps the door open for a quadtree tile engine in M2 without rewriting the UI.

## Verification — what was actually tested

- TypeScript strict build clean; Vite production build clean.
- GLSL compiled and linked in headless Chromium (four programs, no diagnostics).
- Elevation field spot checks: Everest +5,371 m, Mariana −9,366 m, Sahara +729 m,
  Amazon +48 m, Antarctica +2,352 m.
- Full locate flow tested through the UI: `27.99, 86.93` → +5,371 m elevation,
  local solar 18:58 at 13:09 UTC, solar altitude −22.5°, condition Night.
- Mobile layout tested at 390 × 844: no horizontal overflow, tab bar and sheets work.

**Known limitation of this development device:** headless Chromium on this phone
segfaults its SwiftShader GPU process on any textured-sphere draw
(`GPU process exited unexpectedly: exit_code=11`), so the globe itself could not be
captured locally. Shader compilation and every data path were verified; the scene is
verified by construction, not by pixels. Open the app on a real GPU to see it.

## Roadmap

- **M2 — Time.** Scrub a UTC clock, seasons, a real day/night cycle, time-series layers.
- **M3 — Weather.** The first living system: wind, cloud water, temperature and
  precipitation on a deterministic tick, rendered as moving fields.
- **M4 — Biosphere.** Vegetation response, snow and ice, river discharge.
- **M5 — Consequences.** Scenario presets that mutate state, with shareable state hashes.
- **M6 — Scale.** Quadtree terrain from z0 to z10 and backend-served tiles.

## Provenance

Blue Marble and Black Marble: NASA Earth Observatory, public domain. Terrain:
Mapzen/AWS elevation tiles (SRTM, GMTED, NED and others). Boundaries: Natural Earth,
public domain. Solar position: NOAA low-precision equations. Code: MIT — see
[LICENSE](LICENSE).

Not a navigational, survey or operational forecasting tool.
