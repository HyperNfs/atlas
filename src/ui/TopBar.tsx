import { formatLat, formatLon, formatUtc, subsolarPoint } from '../lib/geo'
import { useAtlas } from '../store'

function speedLabel(speed: number): string {
  if (speed === 0) return 'PAUSED'
  if (speed === 1) return '×1'
  if (speed < 3600) return `×${Math.round(speed)}`
  if (speed < 86_400) return `×${Math.round(speed / 3600)} H/S`
  return `×${Math.round(speed / 86_400)} D/S`
}

export function TopBar() {
  const setAbout = useAtlas((s) => s.setAbout)
  const ready = useAtlas((s) => s.ready)
  const simDate = useAtlas((s) => s.sim.date)
  const speed = useAtlas((s) => s.scenario.speed)

  const now = new Date(simDate)
  const sun = subsolarPoint(now)

  return (
    <header className="topbar">
      <div className="brand">
        <svg className="brand-mark" viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="14.5" fill="none" stroke="currentColor" strokeWidth="1.1" />
          <ellipse cx="20" cy="20" rx="6.2" ry="14.5" fill="none" stroke="currentColor" strokeOpacity="0.42" strokeWidth="1" />
          <path d="M5.5 20h29" stroke="currentColor" strokeOpacity="0.42" strokeWidth="1" />
          <path d="M20 5.5a14.5 14.5 0 0 1 0 29" fill="none" stroke="#ffb45c" strokeWidth="1.2" />
          <circle cx="20" cy="20" r="1.7" fill="#ffb45c" />
        </svg>
        <div className="brand-copy">
          <div className="brand-name">ATLAS</div>
          <div className="brand-sub">A TRUE LIVING ADAPTIVE SIMULATION</div>
        </div>
      </div>

      <div className="top-mid">
        <span className="mode">
          <i className={`live-dot ${ready ? 'on' : ''}`} />
          M2 · SIMULATE
        </span>
        <span className={`clock ${speed === 0 ? 'paused' : ''}`} title="Simulated UTC">
          <time dateTime={now.toISOString()}>
            <b>{formatUtc(now)}</b> UTC
          </time>
          <em>{speedLabel(speed)}</em>
        </span>
        <span className="subsolar">
          SUBSOLAR <b>{formatLat(sun.lat)}</b> <b>{formatLon(sun.lon)}</b>
        </span>
      </div>

      <button className="ghost-btn" onClick={() => setAbout(true)}>
        Data &amp; methods
      </button>
    </header>
  )
}
