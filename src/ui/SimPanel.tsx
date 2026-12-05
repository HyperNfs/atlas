import { formatDateUTC, formatPopulation } from '../lib/geo'
import { BASE_POPULATION, useAtlas } from '../store'

const SPEEDS = [
  { label: 'Pause', value: 0 },
  { label: '1×', value: 1 },
  { label: '1 h/s', value: 3600 },
  { label: '1 d/s', value: 86_400 },
  { label: '30 d/s', value: 2_592_000 },
]

const logToPopulation = (value: number) => Math.round(10 ** (value / 100))
const populationToLog = (value: number) => Math.round(Math.log10(Math.max(1, value)) * 100)

interface Props {
  onRestoreWorld: () => void
}

export function SimPanel({ onRestoreWorld }: Props) {
  const scenario = useAtlas((s) => s.scenario)
  const sim = useAtlas((s) => s.sim)
  const place = useAtlas((s) => s.place)
  const country = useAtlas((s) => s.country)
  const setScenario = useAtlas((s) => s.setScenario)
  const setSurvivor = useAtlas((s) => s.setSurvivor)

  const survivorPoint = place ?? (country ? { lat: country.lat, lon: country.lon } : null)
  const sunOff = scenario.solar <= 0.005

  const killAllButOne = () => {
    if (!survivorPoint) return
    setScenario({ population: 1 })
    setSurvivor(survivorPoint)
  }

  const restorePeople = () => {
    setScenario({ population: BASE_POPULATION })
    setSurvivor(null)
  }

  return (
    <div className="panel sim-panel">
      <div className="panel-head">
        <div>
          <div className="eyebrow">Planetary controls</div>
          <h2>Simulate</h2>
        </div>
        <span className={`sim-state-pill ${sunOff ? 'off' : ''}`}>{sunOff ? 'SUN OFF' : 'LIVE'}</span>
      </div>

      <div className="sim-block">
        <div className="sim-label">
          <span>Solar output</span>
          <b>{sunOff ? '0%' : `${Math.round(scenario.solar * 100)}%`}</b>
        </div>
        <input
          className="sim-range sun"
          type="range"
          min={0}
          max={100}
          step={1}
          value={Math.round(scenario.solar * 100)}
          aria-label="Solar output"
          onChange={(e) => setScenario({ solar: Number(e.target.value) / 100 })}
        />
        <div className="sim-row">
          <button className="ghost-btn small" disabled={sunOff} onClick={() => setScenario({ solar: 0 })}>
            Extinguish sun
          </button>
          <button className="ghost-btn small" disabled={!sunOff} onClick={() => setScenario({ solar: 1 })}>
            Restore sun
          </button>
        </div>
      </div>

      <div className="sim-block">
        <div className="sim-label">
          <span>Simulation clock</span>
          <b>{SPEEDS.find((s) => s.value === scenario.speed)?.label ?? 'Custom'}</b>
        </div>
        <div className="speed-grid">
          {SPEEDS.map((speed) => (
            <button
              key={speed.value}
              className={scenario.speed === speed.value ? 'on' : ''}
              onClick={() => setScenario({ speed: speed.value })}
            >
              {speed.label}
            </button>
          ))}
        </div>
        <div className="sim-date">{formatDateUTC(new Date(sim.date))}</div>
      </div>

      <div className="sim-block">
        <div className="sim-label">
          <span>Population</span>
          <b>{formatPopulation(scenario.population)}</b>
        </div>
        <input
          className="sim-range"
          type="range"
          min={0}
          max={1000}
          step={1}
          value={populationToLog(scenario.population)}
          aria-label="Population"
          aria-valuetext={`${formatPopulation(scenario.population)} people`}
          onChange={(e) => setScenario({ population: logToPopulation(Number(e.target.value)) })}
        />
        <div className="sim-row">
          <button className="danger-btn small" onClick={killAllButOne} disabled={!survivorPoint}>
            Kill all but one
          </button>
          <button className="ghost-btn small" onClick={restorePeople}>
            Restore people
          </button>
        </div>
        {!survivorPoint && <span className="sim-hint">Select a place or country to choose the survivor.</span>}
      </div>

      <div className="sim-block">
        <div className="sim-label">
          <span>Sea level</span>
          <b>
            {scenario.seaLevel > 0 ? '+' : ''}
            {scenario.seaLevel} m
          </b>
        </div>
        <input
          className="sim-range"
          type="range"
          min={-20}
          max={120}
          step={1}
          value={scenario.seaLevel}
          aria-label="Sea level relative to today"
          aria-valuetext={`${scenario.seaLevel > 0 ? '+' : ''}${scenario.seaLevel} metres`}
          onChange={(e) => setScenario({ seaLevel: Number(e.target.value) })}
        />
        <div className="sim-row">
          <button className="ghost-btn small" onClick={() => setScenario({ seaLevel: 65 })}>
            Flood +65 m
          </button>
          <button className="ghost-btn small" onClick={() => setScenario({ seaLevel: 0 })}>
            Present sea
          </button>
        </div>
      </div>

      <div className="sim-readout">
        <div>
          <span>Mean surface</span>
          <b>{sim.temperature.toFixed(1)} °C</b>
        </div>
        <div>
          <span>Ice line</span>
          <b>{Math.round(sim.iceLine)}°</b>
        </div>
        <div>
          <span>Ice cover</span>
          <b>{Math.round(sim.iceCover * 100)}%</b>
        </div>
        <div>
          <span>Land flooded</span>
          <b>{sim.landFlooded > 0 ? `${(sim.landFlooded * 100).toFixed(1)}%` : '—'}</b>
        </div>
      </div>

      <div className="sim-row presets">
        <button
          className="ghost-btn small"
          onClick={onRestoreWorld}
        >
          Restore world
        </button>
      </div>

      <p className="sim-caption">
        Temperature relaxes toward a radiative equilibrium; ice, sea level and city lights respond in the same shader.
      </p>
    </div>
  )
}
