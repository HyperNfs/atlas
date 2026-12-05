# Changelog

## v0.2.0 — M2 · Simulate (2026-12-05)

- **8K surface and night lights** — Solar System Scope / NASA imagery, with 4096 and
  2048 derivatives chosen by the device's maximum texture size.
- **2K elevation** — 2048 × 1024 int16 metres, driving relief normals, point elevation
  and sea-level flooding.
- **Countries** — Natural Earth 1:110m admin-0, 177 states, point-in-polygon selection
  with an amber outline and a country card.
- **Simulation clock** — pause, 1×, 1 h/s, 1 d/s and 30 d/s; the subsolar point, seasons
  and local solar time follow the simulated date.
- **Scenario simulator** — solar output (including *Extinguish sun*), population
  (including *Kill all but one*), and sea level (including *Flood +65 m*), each with a
  visible planetary consequence in the same surface shader.
- **Climate response** — a zero-dimensional energy balance and calibrated ice-line model
  drive ragged snow and sea ice; below −2 °C the planet freezes over.
- **Land-flooded metric** — cumulative elevation histogram, reported as a percentage.
- **Polish** — WebGL 2 guard and context-loss panel, skip link, focus states, ARIA
  live hints, survivor tag, versioned status bar, Open Graph image, manifest, robots
  and sitemap, CITATION.cff.

## v0.1.0 — M1 · Observe (2026-12-05)

- Real-data globe with Blue Marble, Black Marble, terrain relief, Natural Earth
  boundaries, graticule, atmosphere and stars.
- Computed terminator, subsolar readout and local solar time.
- Place inspection with elevation, coordinates and solar geometry.
- Locate-by-coordinates, camera fly-to, mobile layout with sheets.

## v0.0.0 — M0 · Foundations (2026-12-05)

- Offline data pipeline: 8K imagery, terrarium reprojection, elevation bins, relief
  normals, boundaries and countries.
