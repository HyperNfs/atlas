import { useCallback, useEffect, useRef, useState } from 'react'
import { GlobeEngine } from './engine/globe'
import { formatElevation, formatLat, formatLon } from './lib/geo'
import { DEFAULT_SCENARIO, useAtlas } from './store'
import { AboutModal } from './ui/AboutModal'
import { CountryPanel } from './ui/CountryPanel'
import { LayersPanel } from './ui/LayersPanel'
import { PlacePanel } from './ui/PlacePanel'
import { SimPanel } from './ui/SimPanel'
import { StatusBar } from './ui/StatusBar'
import { TopBar } from './ui/TopBar'

type Pane = 'globe' | 'layers' | 'sim' | 'place'

const TABS: Array<{ key: Pane | 'data'; label: string; icon: string }> = [
  { key: 'globe', label: 'Globe', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 0c3 3 3 15 0 18M3 12h18' },
  { key: 'layers', label: 'Layers', icon: 'm12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5' },
  {
    key: 'sim',
    label: 'Sim',
    icon: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-6v3m0 14v3M2 12h3m14 0h3M4.9 4.9 7 7m10 10 2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1',
  },
  { key: 'place', label: 'Place', icon: 'M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Zm0-8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z' },
  { key: 'data', label: 'Data', icon: 'M12 8a8 3 0 1 0 0-6 8 3 0 0 0 0 6Zm8-3v12c0 1.7-3.6 3-8 3s-8-1.3-8-3V5' },
]

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<GlobeEngine | null>(null)
  const [pane, setPane] = useState<Pane | 'data'>('globe')

  const ready = useAtlas((s) => s.ready)
  const error = useAtlas((s) => s.error)
  const progress = useAtlas((s) => s.progress)
  const layers = useAtlas((s) => s.layers)
  const scenario = useAtlas((s) => s.scenario)
  const sim = useAtlas((s) => s.sim)
  const place = useAtlas((s) => s.place)
  const hover = useAtlas((s) => s.hover)
  const camera = useAtlas((s) => s.camera)
  const country = useAtlas((s) => s.country)
  const survivor = useAtlas((s) => s.survivor)
  const aboutOpen = useAtlas((s) => s.aboutOpen)
  const setAbout = useAtlas((s) => s.setAbout)
  const setPlace = useAtlas((s) => s.setPlace)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let engine: GlobeEngine
    try {
      engine = new GlobeEngine(
        canvas,
        {
          onPlace: (p) => useAtlas.getState().setPlace(p),
          onHover: (h) => useAtlas.getState().setHover(h),
          onCamera: (c) => useAtlas.getState().setCamera(c),
          onFps: (f) => useAtlas.getState().setFps(f),
          onProgress: (p) => useAtlas.getState().setProgress(p),
          onReady: () => useAtlas.getState().setReady(true),
          onError: (m) => useAtlas.getState().setError(m),
          onCountry: (c) => useAtlas.getState().setCountry(c),
          onSim: (s) => useAtlas.getState().setSim(s),
        },
        useAtlas.getState().layers,
      )
    } catch (error) {
      useAtlas.getState().setError(
        error instanceof Error ? error.message : 'The globe renderer could not be created.',
      )
      return
    }
    engineRef.current = engine
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__atlas = engine
    void engine.start()
    return () => {
      engine.dispose()
      engineRef.current = null
    }
  }, [])

  useEffect(() => {
    engineRef.current?.setLayers(layers)
  }, [layers])

  useEffect(() => {
    engineRef.current?.setScenario(scenario)
  }, [scenario])

  useEffect(() => {
    engineRef.current?.setPlace(place)
  }, [place])

  useEffect(() => {
    engineRef.current?.setSurvivor(survivor)
  }, [survivor])

  useEffect(() => {
    engineRef.current?.setCountry(country)
  }, [country])

  const locate = useCallback(
    (lat: number, lon: number) => {
      const engine = engineRef.current
      setPlace({ lat, lon, elevation: engine?.sampleElevation(lat, lon) ?? 0 })
      useAtlas.getState().setCountry(engine?.selectCountryAt(lat, lon) ?? null)
      engine?.flyTo(lat, lon)
      setPane('globe')
    },
    [setPlace],
  )

  const makeSurvivor = useCallback((lat: number, lon: number) => {
    const state = useAtlas.getState()
    state.setScenario({ population: 1 })
    state.setSurvivor({ lat, lon })
    state.setPlace({ lat, lon, elevation: engineRef.current?.sampleElevation(lat, lon) ?? 0 })
    engineRef.current?.flyTo(lat, lon)
  }, [])

  const restoreWorld = useCallback(() => {
    const state = useAtlas.getState()
    state.setScenario({ ...DEFAULT_SCENARIO })
    state.setSurvivor(null)
    state.setCountry(null)
    engineRef.current?.resetWorld(DEFAULT_SCENARIO)
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAbout(false)
        setPane('globe')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setAbout])

  const openTab = (tab: Pane | 'data') => {
    if (tab === 'data') {
      setAbout(true)
      return
    }
    setPane((current) => (current === tab && tab !== 'globe' ? 'globe' : tab))
  }

  const radar = hover ?? place
  const sunOff = scenario.solar <= 0.005

  return (
    <div className={`app ${aboutOpen ? 'modal-open' : ''}`}>
      <a className="skip-link" href="#stage">
        Skip to globe
      </a>
      <TopBar />

      <main className="work">
        <aside className="col col-left">
          <LayersPanel />
        </aside>

        <section className="stage" id="stage" tabIndex={-1} aria-label="Globe viewport">
          <canvas
            ref={canvasRef}
            className="globe-canvas"
            aria-label="Interactive simulated globe. Drag to orbit, scroll to zoom, click to inspect a place."
          />
          <div className="stage-vignette" aria-hidden="true" />

          <div className="stage-top">
            <div className="stage-id">
              <i className={`live-dot ${ready ? 'on' : ''}`} />
              <b>EARTH</b>
              <span>{ready ? 'SIMULATION · LIVE' : 'ASSEMBLING'}</span>
            </div>
            <div className="stage-cam">
              <span>ALT</span>
              <b>{Math.round(camera.altKm).toLocaleString('en-US')} km</b>
              <em />
              <span>{formatLat(camera.lat)}</span>
              <span>{formatLon(camera.lon)}</span>
            </div>
          </div>

          <div className={`stage-state ${sunOff ? 'sun-off' : ''} ${sim.temperature < 0 ? 'cold' : ''}`}>
            <span className="ss-sun">{sunOff ? 'SUN OFFLINE' : `SUN ${Math.round(scenario.solar * 100)}%`}</span>
            <span className="ss-temp">{sim.temperature.toFixed(1)} °C</span>
            <span>ICE {Math.round(sim.iceCover * 100)}%</span>
            {country && <span className="ss-country">{country.name}</span>}
          </div>

          <div className="stage-bottom">
            <div className={`readout ${radar ? 'active' : ''}`}>
              {radar ? (
                <>
                  <div className="readout-head">
                    <span className="eyebrow">{hover ? 'Cursor' : 'Selected place'}</span>
                    <span className="readout-elev">{formatElevation(radar.elevation)}</span>
                  </div>
                  <div className="readout-coord">
                    {formatLat(radar.lat)} <span>/</span> {formatLon(radar.lon)}
                  </div>
                </>
              ) : (
                <div className="readout-idle">
                  <span className="eyebrow">WGS 84 · geodetic</span>
                  <p>Drag to orbit. Scroll to descend. Click a place to inspect it.</p>
                </div>
              )}
            </div>
            <div className="stage-hint">
              <span>
                DRAG <b>ORBIT</b>
              </span>
              <span>
                WHEEL <b>ZOOM</b>
              </span>
              <span>
                CLICK <b>INSPECT</b>
              </span>
            </div>
          </div>

          {!ready && !error && (
            <div className="loader">
              <div className="loader-inner">
                <div className="loader-ring" aria-hidden="true">
                  <svg viewBox="0 0 40 40">
                    <circle cx="20" cy="20" r="14.5" fill="none" stroke="currentColor" strokeWidth="1" />
                    <ellipse cx="20" cy="20" rx="6.2" ry="14.5" fill="none" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1" />
                    <path d="M5.5 20h29" stroke="currentColor" strokeOpacity="0.4" />
                    <path d="M20 5.5a14.5 14.5 0 0 1 0 29" fill="none" stroke="#ffb45c" strokeWidth="1.2" />
                  </svg>
                </div>
                <div className="loader-name">ATLAS</div>
                <div className="eyebrow">Assembling planet</div>
                <div className="bar">
                  <div style={{ width: `${Math.round(progress * 100)}%` }} />
                </div>
                <div className="loader-meta">
                  <span>{Math.round(progress * 100)}%</span>
                  <span>IMAGERY · TERRAIN · TERRITORIES</span>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="error-panel">
              <div className="eyebrow">Globe unavailable</div>
              <h3>Could not assemble the planet</h3>
              <p>{error}</p>
              <button className="ghost-btn small" onClick={() => window.location.reload()}>
                Retry
              </button>
            </div>
          )}
        </section>

        <aside className="col col-right">
          <SimPanel onRestoreWorld={restoreWorld} />
          <CountryPanel onCenter={(lat, lon) => engineRef.current?.flyTo(lat, lon)} onSurvivor={makeSurvivor} />
          <PlacePanel onLocate={locate} onReset={() => engineRef.current?.resetView()} />
        </aside>
      </main>

      <StatusBar />

      <nav className="tabbar" aria-label="Workspace">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            className={pane === tab.key || (tab.key === 'data' && aboutOpen) ? 'on' : ''}
            aria-current={pane === tab.key || (tab.key === 'data' && aboutOpen) ? 'page' : undefined}
            onClick={() => openTab(tab.key)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={tab.icon} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>{tab.label}</span>
          </button>
        ))}
      </nav>

      <div className={`sheet-backdrop ${pane === 'layers' || pane === 'sim' || pane === 'place' ? 'open' : ''}`} onClick={() => setPane('globe')} />
      <div className={`sheet ${pane === 'layers' ? 'open' : ''}`}>
        <div className="sheet-grab" />
        <LayersPanel />
      </div>
      <div className={`sheet ${pane === 'sim' ? 'open' : ''}`}>
        <div className="sheet-grab" />
        <SimPanel onRestoreWorld={restoreWorld} />
      </div>
      <div className={`sheet ${pane === 'place' ? 'open' : ''}`}>
        <div className="sheet-grab" />
        <CountryPanel onCenter={(lat, lon) => engineRef.current?.flyTo(lat, lon)} onSurvivor={makeSurvivor} />
        <PlacePanel onLocate={locate} onReset={() => engineRef.current?.resetView()} />
      </div>

      <AboutModal />
    </div>
  )
}
