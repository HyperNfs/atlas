import { useEffect, useRef } from 'react'
import { useAtlas } from '../store'

const REAL = [
  ['Blue Marble 8K', 'NASA via Solar System Scope · CC BY 4.0', 'Natural-colour Earth imagery'],
  ['Black Marble 8K', 'NASA via Solar System Scope · CC BY 4.0', 'City radiance at night'],
  ['Terrain tiles', 'Mapzen / AWS Open Data', 'Terrarium elevation, Z4 mosaic'],
  ['Countries', 'Natural Earth · public domain', 'Outlines and populations, 1:110m'],
]

const DERIVED = [
  ['Relief normals', 'Computed from elevation', 'Tangent-space normal map, 4096 × 2048'],
  ['Elevation field', 'Resampled, equirectangular', '2048 × 1024 · Int16 metres'],
  ['Terminator', 'Astronomical', 'Subsolar point from the simulation clock'],
  ['Climate', 'Zero-dimensional energy balance', 'Mean surface temperature → ice line'],
]

export function AboutModal() {
  const open = useAtlas((s) => s.aboutOpen)
  const setAbout = useAtlas((s) => s.setAbout)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAbout(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setAbout])

  if (!open) return null

  return (
    <div className="modal-backdrop" onClick={() => setAbout(false)}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Data and methods" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <div className="eyebrow">Provenance</div>
            <h2>Data &amp; methods</h2>
          </div>
          <button ref={closeRef} className="icon-btn" aria-label="Close" onClick={() => setAbout(false)}>
            ×
          </button>
        </div>

        <p className="modal-lede">
          ATLAS is built from real planetary data. Anything simplified is labelled as such — never passed off as a
          measurement.
        </p>

        <div className="about-grid">
          <section>
            <h3>Real datasets</h3>
            {REAL.map(([name, source, note]) => (
              <div className="about-row" key={name}>
                <div>
                  <b>{name}</b>
                  <span>{note}</span>
                </div>
                <em>{source}</em>
              </div>
            ))}
          </section>
          <section>
            <h3>Derived layers</h3>
            {DERIVED.map(([name, method, note]) => (
              <div className="about-row" key={name}>
                <div>
                  <b>{name}</b>
                  <span>{note}</span>
                </div>
                <em>{method}</em>
              </div>
            ))}
          </section>
        </div>

        <section className="about-method">
          <h3>How the globe is made</h3>
          <ol>
            <li>Blue Marble and Black Marble are mapped onto a unit sphere as 8K equirectangular textures.</li>
            <li>Terrain tiles (Z4, ~9.8 km per sample) are reprojected to the same grid and turned into a 2048 × 1024 elevation field and tangent normals.</li>
            <li>The shader combines albedo, normal-mapped relief, ocean specular and a day/night terminator computed from the simulation clock.</li>
            <li>Scenario controls write into that same shader: solar output scales the direct light, temperature advances snow and sea ice, population scales city lights, and sea level floods real elevation.</li>
            <li>Borders, the graticule and the selected country are drawn as great-circle line overlays; the atmosphere is an additive limb model.</li>
          </ol>
        </section>

        <section className="about-limit">
          <h3>Known limits</h3>
          <p>
            Relief is a 9.8 km mosaic, so mountain ranges read as massifs rather than individual peaks. Countries are
            the 1:110m generalisation with a point-in-polygon test, so coastlines are approximate at the pixel. The
            climate is a zero-dimensional energy balance with a fixed 26 K equator-to-pole gradient, not a general
            circulation model. Clouds, weather and sea ice dynamics are the next milestone — simulated openly, not
            painted on.
          </p>
        </section>

        <div className="about-links">
          <a href="https://visibleearth.nasa.gov/collection/1484/blue-marble" target="_blank" rel="noreferrer">
            NASA Blue Marble
          </a>
          <a href="https://earthobservatory.nasa.gov/features/NightLights" target="_blank" rel="noreferrer">
            NASA Black Marble
          </a>
          <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noreferrer">
            Terrain tiles
          </a>
          <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">
            Natural Earth
          </a>
          <a href="https://commons.wikimedia.org/wiki/Category:Earth_textures" target="_blank" rel="noreferrer">
            8K imagery · CC BY 4.0
          </a>
        </div>

        <div className="modal-foot">
          <span>ATLAS · v{__APP_VERSION__} · M2 · SIMULATE</span>
          <span>All layers are served from local assets</span>
        </div>
      </div>
    </div>
  )
}
