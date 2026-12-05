import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import {
  formatCoord,
  formatElevation,
  formatHours,
  formatLat,
  formatLon,
  localSolarTime,
  parseLatLon,
  solarDeclination,
  solarElevation,
  subsolarPoint,
} from '../lib/geo'
import { useAtlas } from '../store'

interface Props {
  onLocate: (lat: number, lon: number) => void
  onReset: () => void
}

function phase(elevation: number): string {
  if (elevation > 6) return 'Daylight'
  if (elevation > -6) return 'Civil twilight'
  if (elevation > -12) return 'Nautical twilight'
  if (elevation > -18) return 'Astronomical twilight'
  return 'Night'
}

export function PlacePanel({ onLocate, onReset }: Props) {
  const place = useAtlas((s) => s.place)
  const setPlace = useAtlas((s) => s.setPlace)
  const camera = useAtlas((s) => s.camera)
  const simDate = useAtlas((s) => s.sim.date)
  const [query, setQuery] = useState('')
  const [invalid, setInvalid] = useState(false)
  const uid = useId().replace(/:/g, '')
  const fieldId = `locate-${uid}`
  const hintId = `locate-hint-${uid}`

  const now = new Date(simDate)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const parsed = parseLatLon(query)
    if (!parsed) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    onLocate(parsed.lat, parsed.lon)
    setQuery('')
  }

  const sun = subsolarPoint(now)

  return (
    <div className="panel place-panel">
      <div className="panel-head">
        <div>
          <div className="eyebrow">Inspection</div>
          <h2>Place</h2>
        </div>
        {place && (
          <button className="icon-btn" aria-label="Clear place" onClick={() => setPlace(null)}>
            ×
          </button>
        )}
      </div>

      {place ? (
        <div className="place-card">
          <div className="coord-big">
            <span>{formatLat(place.lat)}</span>
            <span>{formatLon(place.lon)}</span>
          </div>
          <div className="place-actions">
            <button className="ghost-btn small" onClick={() => onLocate(place.lat, place.lon)}>
              Recenter
            </button>
            <button className="ghost-btn small" onClick={() => setPlace(null)}>
              Release
            </button>
          </div>

          <div className="stat-grid">
            <div className="stat">
              <span>Elevation</span>
              <b>{formatElevation(place.elevation)}</b>
            </div>
            <div className="stat">
              <span>Local solar</span>
              <b>{formatHours(localSolarTime(now, place.lon))}</b>
            </div>
            <div className="stat">
              <span>Sun altitude</span>
              <b>{solarElevation(place.lat, place.lon, now).toFixed(1)}°</b>
            </div>
            <div className="stat">
              <span>Condition</span>
              <b>{phase(solarElevation(place.lat, place.lon, now))}</b>
            </div>
          </div>

          <div className="coord-line">
            <span>WGS 84</span> {formatCoord(place.lat, place.lon)}
          </div>
        </div>
      ) : (
        <div className="empty-card">
          <div className="empty-glyph">
            <svg viewBox="0 0 48 48" aria-hidden="true">
              <circle cx="24" cy="24" r="14" fill="none" stroke="currentColor" strokeOpacity="0.35" />
              <path d="M24 4v10M24 34v10M4 24h10M34 24h10" stroke="currentColor" strokeOpacity="0.55" />
              <circle cx="24" cy="24" r="2.4" fill="#ffb45c" />
            </svg>
          </div>
          <p className="empty-title">No place selected</p>
          <p className="empty-body">
            Click anywhere on the globe to read its coordinates, elevation, local solar time and daylight state.
          </p>
        </div>
      )}

      <form className={`locate-form ${invalid ? 'invalid' : ''}`} onSubmit={submit}>
        <label className="eyebrow" htmlFor={fieldId}>
          Locate coordinate
        </label>
        <div className="locate-row">
          <input
            id={fieldId}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setInvalid(false)
            }}
            placeholder="27.99, 86.93"
            inputMode="text"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={invalid}
            aria-describedby={hintId}
          />
          <button type="submit" className="teal-btn">
            Go
          </button>
        </div>
        <span className="form-hint" id={hintId} aria-live="polite">
          {invalid ? 'Use latitude, longitude — e.g. 40.71, -74.00' : 'Decimal degrees · WGS 84'}
        </span>
      </form>

      <div className="sun-card">
        <div className="eyebrow">Solar geometry · simulation time</div>
        <div className="sun-row">
          <span>Subsolar point</span>
          <b>
            {formatLat(sun.lat)} · {formatLon(sun.lon)}
          </b>
        </div>
        <div className="sun-row">
          <span>Declination</span>
          <b>{formatLat(solarDeclination(now))}</b>
        </div>
        <div className="sun-row">
          <span>Terminator</span>
          <b>Simulated</b>
        </div>
        <p className="sun-note">The day/night edge is computed from the subsolar point at this instant, not a baked texture.</p>
      </div>

      <div className="camera-card">
        <div className="eyebrow">Observer</div>
        <div className="cam-coords">
          {formatLat(camera.lat)} · {formatLon(camera.lon)}
        </div>
        <div className="cam-alt">
          altitude <b>{Math.round(camera.altKm).toLocaleString('en-US')} km</b>
        </div>
        <button className="ghost-btn small full" onClick={onReset}>
          Reset orbit
        </button>
      </div>
    </div>
  )
}
