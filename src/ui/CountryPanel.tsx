import { formatPopulation } from '../lib/geo'
import { useAtlas } from '../store'

interface Props {
  onCenter: (lat: number, lon: number) => void
  onSurvivor: (lat: number, lon: number) => void
}

export function CountryPanel({ onCenter, onSurvivor }: Props) {
  const country = useAtlas((s) => s.country)
  const survivor = useAtlas((s) => s.survivor)
  const setCountry = useAtlas((s) => s.setCountry)

  if (!country) return null

  return (
    <div className="panel country-panel">
      <div className="panel-head">
        <div>
          <div className="eyebrow">Selected territory</div>
          <h2>Country</h2>
        </div>
        <button className="icon-btn" aria-label="Clear country" onClick={() => setCountry(null)}>
          ×
        </button>
      </div>

      <div className="country-card">
        <div className="country-name">{country.name}</div>
        <div className="country-meta">
          <span className="tag real">ISO {country.iso}</span>
          <span>{country.continent}</span>
          {survivor && Math.abs(survivor.lat - country.lat) < 0.01 && Math.abs(survivor.lon - country.lon) < 0.01 && (
            <span className="tag survivor">Last survivor</span>
          )}
        </div>

        <div className="stat-grid">
          <div className="stat">
            <span>Population</span>
            <b>{formatPopulation(country.population)}</b>
          </div>
          <div className="stat">
            <span>Label point</span>
            <b>
              {country.lat.toFixed(1)}°, {country.lon.toFixed(1)}°
            </b>
          </div>
        </div>

        <div className="sim-row">
          <button className="ghost-btn small" onClick={() => onCenter(country.lat, country.lon)}>
            Center
          </button>
          <button className="teal-btn small" onClick={() => onSurvivor(country.lat, country.lon)}>
            Last survivor
          </button>
        </div>
      </div>

      <p className="sim-caption">Borders and labels: Natural Earth 1:110m. Population: NE estimate, 2019.</p>
    </div>
  )
}
