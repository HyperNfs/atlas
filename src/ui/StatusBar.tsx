import { useAtlas } from '../store'

export function StatusBar() {
  const fps = useAtlas((s) => s.fps)
  const ready = useAtlas((s) => s.ready)

  return (
    <footer className="statusbar">
      <span className="status-left">NASA BLUE MARBLE · BLACK MARBLE · MAPZEN TERRAIN · NATURAL EARTH</span>
      <span className="status-right">
        <i className={`live-dot ${ready ? 'on' : ''}`} />
        SIM CLOCK LIVE · {ready ? `${fps} FPS` : 'LOADING'}
      </span>
    </footer>
  )
}
