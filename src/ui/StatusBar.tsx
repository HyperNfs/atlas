import { useAtlas } from '../store'

export function StatusBar() {
  const fps = useAtlas((s) => s.fps)
  const ready = useAtlas((s) => s.ready)
  const speed = useAtlas((s) => s.scenario.speed)

  return (
    <footer className="statusbar">
      <span className="status-left">NASA BLUE MARBLE · BLACK MARBLE · MAPZEN TERRAIN · NATURAL EARTH</span>
      <span className="status-right">
        <i className={`live-dot ${ready ? 'on' : ''}`} />
        ATLAS {__APP_VERSION__} · SIM CLOCK {speed === 0 ? 'PAUSED' : 'RUNNING'} · {ready ? `${fps} FPS` : 'LOADING'}
      </span>
    </footer>
  )
}
