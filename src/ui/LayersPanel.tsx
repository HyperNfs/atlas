import type { Layers } from '../store'
import { useAtlas } from '../store'

const LAYERS: Array<{ key: keyof Layers; name: string; note: string; tag: string }> = [
  { key: 'relief', name: 'Terrain relief', note: 'Normal-mapped from real elevation', tag: 'DERIVED' },
  { key: 'night', name: 'Night lights', note: 'Black Marble · city radiance', tag: 'REAL' },
  { key: 'borders', name: 'Borders', note: 'Natural Earth · 1:110m', tag: 'REAL' },
  { key: 'graticule', name: 'Graticule', note: '15° geographic network', tag: 'DERIVED' },
  { key: 'atmosphere', name: 'Atmosphere', note: 'Rayleigh limb approximation', tag: 'MODEL' },
]

const DATA = [
  { name: 'Blue Marble', spec: '8192 × 4096 · JPG', tag: 'REAL' },
  { name: 'Black Marble', spec: '8192 × 4096 · JPG', tag: 'REAL' },
  { name: 'Terrain normals', spec: '4096 × 2048 · PNG', tag: 'DERIVED' },
  { name: 'Elevation field', spec: '2048 × 1024 · Int16', tag: 'REAL' },
  { name: 'Countries', spec: '1:110m · 177 states', tag: 'REAL' },
]

export function LayersPanel() {
  const layers = useAtlas((s) => s.layers)
  const toggleLayer = useAtlas((s) => s.toggleLayer)
  const onCount = Object.values(layers).filter(Boolean).length

  return (
    <div className="panel layers-panel">
      <div className="panel-head">
        <div>
          <div className="eyebrow">Rendering</div>
          <h2>Layers</h2>
        </div>
        <span className="count">{onCount}/5</span>
      </div>

      <div className="layer-list">
        {LAYERS.map((layer) => {
          const on = layers[layer.key]
          return (
            <div className={`layer-row ${on ? 'on' : ''}`} key={layer.key}>
              <div className="layer-copy">
                <div className="layer-name">
                  {layer.name}
                  <span className={`tag ${layer.tag.toLowerCase()}`}>{layer.tag}</span>
                </div>
                <div className="layer-note">{layer.note}</div>
              </div>
              <button
                className={`switch ${on ? 'on' : ''}`}
                role="switch"
                aria-checked={on}
                aria-label={`Toggle ${layer.name}`}
                onClick={() => toggleLayer(layer.key)}
              >
                <span />
              </button>
            </div>
          )
        })}
      </div>

      <div className="panel-head sub">
        <div>
          <div className="eyebrow">Source material</div>
          <h3>Datasets</h3>
        </div>
      </div>

      <div className="data-list">
        {DATA.map((d) => (
          <div className="data-row" key={d.name}>
            <span className="data-name">{d.name}</span>
            <span className="data-spec">{d.spec}</span>
            <span className={`tag ${d.tag.toLowerCase()}`}>{d.tag}</span>
          </div>
        ))}
      </div>

      <div className="note-card">
        <div className="eyebrow">Reading the globe</div>
        <p>
          Daylight follows the simulated sun. City lights fade with population, ice advances as the planet cools, and
          the sea floods real elevation — every control writes into the same surface shader.
        </p>
      </div>

      <div className="panel-foot">
        <span className="foot-dot" />
        All assets local · no runtime API
      </div>
    </div>
  )
}
