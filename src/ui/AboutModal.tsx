import { useEffect } from 'react'
import { useAtlas } from '../store'

const REAL = [
  ['Blue Marble', 'NASA · public domain', 'Natural-colour Earth imagery'],
  ['Black Marble', 'NASA · public domain', 'City radiance at night'],
  ['Terrain tiles', 'Mapzen / AWS Open Data', 'Terrarium elevation, Z4 mosaic'],
  ['Boundaries', 'Natural Earth · public domain', 'Country outlines, 1:110m'],
]

const DERIVED = [
  ['Relief normals', 'Computed from elevation', 'Tangent-space normal map, 2.5× gain'],
  ['Elevation field', 'Resampled, equirectangular', '1024 × 512 · Int16 metres'],
  ['Terminator', 'Astronomical', 'Subsolar point from real UTC'],
  ['Atmosphere', 'Rayleigh approximation', 'Limb glow weighted by sun side'],
]

export function AboutModal() {
  const open = useAtlas((s) => s.aboutOpen)
  const setAbout = useAtlas((s) => s.setAbout)

  useEffect(() => {
    if (!open) return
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
          <button className="icon-btn" aria-label="Close" onClick={() => setAbout(false)}>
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
            <li>Blue Marble and Black Marble are mapped onto a unit sphere as equirectangular textures.</li>
            <li>Terrain tiles (Z4, ~9.8 km per sample) are reprojected to the same grid and turned into an elevation field and tangent normals.</li>
            <li>The shader combines albedo, normal-mapped relief, ocean specular and a day/night terminator computed from the current subsolar point.</li>
            <li>Borders and the graticule are drawn as great-circle line overlays; the atmosphere is an additive limb model.</li>
          </ol>
        </section>

        <section className="about-limit">
          <h3>Known limits</h3>
          <p>
            Relief is a 9.8 km mosaic, so mountain ranges read as massifs rather than individual peaks. Borders are
            the 1:110m generalisation. There are no clouds, aerosols or live weather yet — that is the next milestone,
            and it will be simulated openly, not painted on.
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
        </div>

        <div className="modal-foot">
          <span>ATLAS · M1 · OBSERVE</span>
          <span>All layers are served from local assets</span>
        </div>
      </div>
    </div>
  )
}
