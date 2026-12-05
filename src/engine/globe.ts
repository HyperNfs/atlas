import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import {
  EARTH_RADIUS_KM,
  clampLat,
  equilibriumTemperature,
  iceCoverForLine,
  iceLineForTemp,
  latLonToVec3,
  pointInRing,
  sunDirection,
  vec3ToLatLon,
} from '../lib/geo'
import { BASE_POPULATION, DEFAULT_SCENARIO } from '../store'
import type { CameraReadout, CountryInfo, HoverPoint, Layers, Place, Scenario, SimReadout } from '../store'
import { atmosphereFragment, atmosphereVertex, globeFragment, globeVertex } from './shaders'

interface GlobeCallbacks {
  onPlace: (p: Place) => void
  onHover: (p: HoverPoint | null) => void
  onCamera: (c: CameraReadout) => void
  onFps: (fps: number) => void
  onProgress: (progress: number) => void
  onReady: () => void
  onError: (message: string) => void
  onCountry: (c: CountryInfo | null) => void
  onSim: (s: SimReadout) => void
}

interface Tween {
  from: THREE.Vector3
  to: THREE.Vector3
  start: number
  duration: number
}

interface BorderPolygon {
  type: string
  coordinates: unknown
}

interface CountryFeature extends CountryInfo {
  polygons: number[][][][]
}

interface CountryRecord extends CountryFeature {
  bboxes: Array<[number, number, number, number]>
}

const ELEV_W = 2048
const ELEV_H = 1024

const asset = (name: string) => new URL(`earth/${name}`, document.baseURI).href

function ringBBox(ring: number[][]): [number, number, number, number] {
  let minLon = Infinity
  let minLat = Infinity
  let maxLon = -Infinity
  let maxLat = -Infinity
  for (const [lon, lat] of ring) {
    if (lon < minLon) minLon = lon
    if (lon > maxLon) maxLon = lon
    if (lat < minLat) minLat = lat
    if (lat > maxLat) maxLat = lat
  }
  return [minLon, minLat, maxLon, maxLat]
}

export class GlobeEngine {
  private canvas: HTMLCanvasElement
  private cb: GlobeCallbacks
  private compact: boolean
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private controls: OrbitControls
  private raycaster = new THREE.Raycaster()
  private pointer = new THREE.Vector2()
  private resizeObserver: ResizeObserver | null = null

  private globe: THREE.Mesh | null = null
  private atmosphere: THREE.Mesh | null = null
  private graticule: THREE.LineSegments | null = null
  private borders: THREE.LineSegments | null = null
  private marker: THREE.Group | null = null
  private countryLayer = new THREE.Group()
  private countryLines: THREE.Line[] = []
  private uniforms: Record<string, THREE.IUniform> | null = null
  private atmosphereUniforms: Record<string, THREE.IUniform> | null = null

  private elevation: Int16Array | null = null
  private landHistogram: Uint32Array | null = null
  private landTotal = 0
  private layers: Layers
  private sun = new THREE.Vector3(1, 0, 0)
  private tween: Tween | null = null
  private disposed = false

  private scenario: Scenario = { ...DEFAULT_SCENARIO }
  private simBase = Date.now()
  private simAnchor = performance.now()
  private temperature = equilibriumTemperature(1)
  private iceLine = iceLineForTemp(equilibriumTemperature(1))
  private survivor = new THREE.Vector3(0, 1, 0)
  private survivorOn = 0
  private lastTick = performance.now()
  private lastSimPush = 0

  private countries: CountryRecord[] = []
  private selectedCountry: string | null = null
  private tmpRight = new THREE.Vector3()
  private tmpUp = new THREE.Vector3()

  private pointerStart: { x: number; y: number; t: number } | null = null
  private lastHover = 0
  private lastReadout = 0
  private frames = 0
  private fpsTime = 0
  private started = false

  constructor(canvas: HTMLCanvasElement, callbacks: GlobeCallbacks, layers: Layers) {
    this.canvas = canvas
    this.cb = callbacks
    this.layers = layers
    this.compact = window.matchMedia('(max-width: 900px)').matches

    const probe = document.createElement('canvas').getContext('webgl2')
    if (!probe) {
      throw new Error('WebGL 2 is required. This browser or device does not expose a GPU-backed canvas.')
    }
    probe.getExtension('WEBGL_lose_context')?.loseContext()

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.compact,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.compact ? 1.4 : 2))
    this.renderer.setClearColor(0x050a12, 1)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.12

    this.camera = new THREE.PerspectiveCamera(35, 1, 0.01, 400)
    this.camera.position.copy(latLonToVec3(14, 8, 2.72))

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.target.set(0, 0, 0)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.055
    this.controls.rotateSpeed = 0.45
    this.controls.zoomSpeed = 0.8
    this.controls.enablePan = false
    this.controls.minDistance = 1.12
    this.controls.maxDistance = 7
    this.controls.update()

    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('pointermove', this.onPointerMove)
    canvas.addEventListener('pointerup', this.onPointerUp)
    canvas.addEventListener('pointerleave', this.onPointerLeave)
    canvas.addEventListener('webglcontextlost', this.onContextLost, false)
    canvas.addEventListener('webglcontextrestored', this.onContextRestored, false)

    this.resizeObserver = new ResizeObserver(() => this.resize())
    if (canvas.parentElement) this.resizeObserver.observe(canvas.parentElement)
    this.resize()

    this.scene.add(this.buildStars())
    this.scene.add(this.countryLayer)
  }

  async start(): Promise<void> {
    if (this.started) return
    this.started = true
    try {
      this.cb.onProgress(0.03)
      const loader = new THREE.TextureLoader()
      const maxTex = this.renderer.capabilities.maxTextureSize
      const dayName =
        !this.compact && maxTex >= 8192 ? 'albedo_8192.jpg' : maxTex >= 4096 ? 'albedo_4096.jpg' : 'albedo_2048.jpg'
      const nightName =
        !this.compact && maxTex >= 8192 ? 'night_8192.jpg' : maxTex >= 4096 ? 'night_4096.jpg' : 'night_2048.jpg'
      const reliefName =
        !this.compact && maxTex >= 4096 ? 'relief_4096.png' : maxTex >= 2048 ? 'relief_2048.png' : 'relief_1024.png'

      const [albedo, night, relief, elevBuffer] = await Promise.all([
        loader.loadAsync(asset(dayName)),
        loader.loadAsync(asset(nightName)),
        loader.loadAsync(asset(reliefName)),
        fetch(asset('elevation_2048.bin')).then((r) => {
          if (!r.ok) throw new Error(`elevation ${r.status}`)
          return r.arrayBuffer()
        }),
      ])
      if (this.disposed) return

      albedo.colorSpace = THREE.SRGBColorSpace
      night.colorSpace = THREE.SRGBColorSpace
      const maxAniso = Math.min(16, this.renderer.capabilities.getMaxAnisotropy())
      for (const tex of [albedo, night, relief]) {
        tex.wrapS = THREE.RepeatWrapping
        tex.wrapT = THREE.ClampToEdgeWrapping
        tex.anisotropy = maxAniso
        tex.needsUpdate = true
      }

      this.elevation = new Int16Array(elevBuffer)
      this.buildLandHistogram()
      this.cb.onProgress(0.52)
      this.buildGlobe(albedo, night, relief, this.buildElevationTexture())
      this.cb.onProgress(0.62)

      const [borderJson, countryJson] = await Promise.all([
        fetch(asset('borders.json'))
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetch(asset('countries.json'))
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ])
      if (this.disposed) return

      this.buildGraticule()
      if (borderJson) this.buildBorders(borderJson)
      if (countryJson?.features) this.buildCountries(countryJson.features as CountryFeature[])
      this.cb.onProgress(0.94)

      this.setLayers(this.layers)
      this.applySimulation()
      this.renderer.setAnimationLoop(this.tick)
      this.cb.onProgress(1)
      this.cb.onReady()
    } catch (err) {
      this.cb.onError(err instanceof Error ? err.message : String(err))
    }
  }

  setLayers(layers: Layers): void {
    this.layers = layers
    if (this.uniforms) {
      this.uniforms.uReliefOn.value = layers.relief ? 1 : 0
      this.uniforms.uNightOn.value = layers.night ? 1 : 0
    }
    if (this.borders) this.borders.visible = layers.borders
    if (this.graticule) this.graticule.visible = layers.graticule
    if (this.atmosphere) this.atmosphere.visible = layers.atmosphere
  }

  setScenario(patch: Partial<Scenario>): void {
    const now = performance.now()
    const simNow = this.simTime(now)
    this.scenario = { ...this.scenario, ...patch }
    this.scenario.speed = Math.max(0, this.scenario.speed)
    this.simBase = simNow
    this.simAnchor = now
    this.applySimulation()
    this.pushSim(now, true)
  }

  setSurvivor(point: { lat: number; lon: number } | null): void {
    if (!point) {
      this.survivorOn = 0
      return
    }
    this.survivor.copy(latLonToVec3(clampLat(point.lat), point.lon))
    this.survivorOn = 1
  }

  resetClock(): void {
    this.simBase = Date.now()
    this.simAnchor = performance.now()
    this.pushSim(performance.now(), true)
  }

  resetWorld(scenario: Scenario): void {
    this.scenario = { ...scenario }
    this.resetClock()
    this.temperature = equilibriumTemperature(this.scenario.solar)
    this.iceLine = iceLineForTemp(this.temperature)
    this.applySimulation()
    this.pushSim(performance.now(), true)
  }

  setCountry(country: CountryInfo | null): void {
    const name = country?.name ?? null
    if (name === this.selectedCountry) return
    this.drawCountry(name ? this.countries.find((c) => c.name === name) ?? null : null)
  }

  setPlace(place: Place | null): void {
    if (!this.marker) return
    if (!place) {
      this.marker.visible = false
      return
    }
    this.marker.visible = true
    const p = latLonToVec3(place.lat, place.lon, 1.004)
    this.marker.position.copy(p)
    this.marker.lookAt(p.clone().multiplyScalar(2))
  }

  debug(): Record<string, unknown> {
    const gl = this.renderer.getContext()
    const now = performance.now()
    return {
      contextLost: gl.isContextLost(),
      programs:
        this.renderer.info.programs?.map((p) => ({
          name: p.name,
          diagnostics: (p as unknown as { diagnostics?: unknown }).diagnostics ?? null,
        })) ?? [],
      drawCalls: this.renderer.info.render.calls,
      elevationSamples: this.elevation?.length ?? 0,
      hasGlobe: Boolean(this.globe),
      hasAtmosphere: Boolean(this.atmosphere),
      cameraDistance: this.camera.position.length(),
      scenario: { ...this.scenario },
      temperature: this.temperature,
      iceLine: this.iceLine,
      iceCover: iceCoverForLine(this.iceLine),
      simDate: new Date(this.simTime(now)).toISOString(),
      countries: this.countries.length,
      selectedCountry: this.selectedCountry,
      survivor: this.survivor,
      survivorOn: this.survivorOn,
      uniformSun: this.uniforms?.uSun.value.toArray(),
      uniformIceLine: this.uniforms?.uIceLine.value,
      uniformSeaLevel: this.uniforms?.uSeaLevel.value,
      uniformLights: this.uniforms?.uLights.value,
      uniformsReady: Boolean(this.uniforms),
    }
  }

  sampleElevation(lat: number, lon: number): number {
    return this.elevationAt(clampLat(lat), lon)
  }

  /** Point-in-polygon at a coordinate, with the same highlight a click produces. */
  selectCountryAt(lat: number, lon: number): CountryInfo | null {
    const country = this.countryAt(lat, lon) as CountryRecord | null
    this.drawCountry(country)
    return country as CountryInfo | null
  }

  countryAt(lat: number, lon: number): CountryInfo | null {
    for (const country of this.countries) {
      for (let i = 0; i < country.polygons.length; i++) {
        const bbox = country.bboxes[i]
        if (lat < bbox[1] || lat > bbox[3] || lon < bbox[0] - 0.01 || lon > bbox[2] + 0.01) continue
        const polygon = country.polygons[i]
        if (!pointInRing(lon, lat, polygon[0])) continue
        if (polygon.slice(1).some((hole) => pointInRing(lon, lat, hole))) continue
        return country
      }
    }
    return null
  }

  flyTo(lat: number, lon: number): void {
    const distance = this.controls.getDistance()
    this.tween = {
      from: this.camera.position.clone(),
      to: latLonToVec3(clampLat(lat), lon, distance),
      start: performance.now(),
      duration: 700,
    }
  }

  resetView(): void {
    this.tween = {
      from: this.camera.position.clone(),
      to: latLonToVec3(14, 8, 2.72),
      start: performance.now(),
      duration: 700,
    }
  }

  private simTime(now: number): number {
    return this.simBase + (now - this.simAnchor) * this.scenario.speed
  }

  private applySimulation(): void {
    const u = this.uniforms
    if (!u) return
    u.uSolar.value = this.scenario.solar
    u.uLights.value = Math.pow(Math.max(0, this.scenario.population) / BASE_POPULATION, 0.4)
    u.uIceLine.value = this.iceLine
    u.uSeaLevel.value = this.scenario.seaLevel
    u.uSurvivor.value.copy(this.survivor)
    u.uSurvivorOn.value = this.survivorOn && this.scenario.population <= 1 ? 1 : 0
  }

  private pushSim(now: number, force = false): void {
    if (!force && now - this.lastSimPush < 400) return
    this.lastSimPush = now
    this.cb.onSim({
      date: this.simTime(now),
      temperature: this.temperature,
      iceLine: this.iceLine,
      iceCover: iceCoverForLine(this.iceLine),
      landFlooded: this.floodedFraction(this.scenario.seaLevel),
    })
  }

  private buildGlobe(albedo: THREE.Texture, night: THREE.Texture, relief: THREE.Texture, elevation: THREE.Texture): void {
    const fallbackSun = sunDirection(new Date())
    this.sun.copy(fallbackSun)
    this.uniforms = {
      uAlbedo: { value: albedo },
      uNight: { value: night },
      uRelief: { value: relief },
      uElevation: { value: elevation },
      uSun: { value: fallbackSun.clone() },
      uSurvivor: { value: this.survivor.clone() },
      uReliefOn: { value: this.layers.relief ? 1 : 0 },
      uNightOn: { value: this.layers.night ? 1 : 0 },
      uSolar: { value: this.scenario.solar },
      uLights: { value: 1 },
      uIceLine: { value: this.iceLine },
      uSeaLevel: { value: this.scenario.seaLevel },
      uSurvivorOn: { value: 0 },
    }
    const geometry = new THREE.SphereGeometry(1, this.compact ? 160 : 288, this.compact ? 80 : 144)
    // three's SphereGeometry puts u=0.25 at lon 0 (+Z). Shift so equirectangular
    // imagery, country lines and our lat/lon math all agree on where Greenwich is.
    const uvs = geometry.attributes.uv as THREE.BufferAttribute
    for (let i = 0; i < uvs.count; i++) uvs.setX(i, (uvs.getX(i) + 0.25) % 1)
    uvs.needsUpdate = true
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: globeVertex,
      fragmentShader: globeFragment,
    })
    this.globe = new THREE.Mesh(geometry, material)
    this.scene.add(this.globe)

    this.atmosphereUniforms = {
      uSun: { value: fallbackSun.clone() },
      uRight: { value: new THREE.Vector3(1, 0, 0) },
      uUp: { value: new THREE.Vector3(0, 1, 0) },
      uIntensity: { value: 0.92 },
    }
    const atmMaterial = new THREE.ShaderMaterial({
      uniforms: this.atmosphereUniforms,
      vertexShader: atmosphereVertex,
      fragmentShader: atmosphereFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    this.atmosphere = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 3.1), atmMaterial)
    this.atmosphere.visible = this.layers.atmosphere
    this.scene.add(this.atmosphere)

    this.marker = this.buildMarker()
    this.scene.add(this.marker)
  }

  private buildElevationTexture(): THREE.Texture {
    const size = ELEV_W * ELEV_H
    const data = new Float32Array(size)
    if (this.elevation) data.set(this.elevation)
    else data.fill(9000)
    const texture = new THREE.DataTexture(data, ELEV_W, ELEV_H, THREE.RedFormat, THREE.FloatType)
    const linear = Boolean(this.renderer.extensions.get('OES_texture_float_linear'))
    texture.minFilter = linear ? THREE.LinearFilter : THREE.NearestFilter
    texture.magFilter = linear ? THREE.LinearFilter : THREE.NearestFilter
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.ClampToEdgeWrapping
    texture.needsUpdate = true
    return texture
  }

  private buildMarker(): THREE.Group {
    const group = new THREE.Group()
    const amber = 0xffb45c
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.008, 0.011, 48),
      new THREE.MeshBasicMaterial({ color: amber, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }),
    )
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.017, 0.019, 48),
      new THREE.MeshBasicMaterial({ color: amber, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }),
    )
    const dot = new THREE.Mesh(
      new THREE.CircleGeometry(0.0035, 24),
      new THREE.MeshBasicMaterial({ color: amber, transparent: true, opacity: 1, side: THREE.DoubleSide, depthWrite: false }),
    )
    group.add(ring, halo, dot)
    group.visible = false
    group.traverse((o) => {
      o.raycast = () => undefined
    })
    return group
  }

  private buildStars(): THREE.Points {
    const count = this.compact ? 1200 : 2400
    const positions = new Float32Array(count * 3)
    const color = new THREE.Color()
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(60 + Math.random() * 60)
      positions.set([v.x, v.y, v.z], i * 3)
      const warm = Math.random()
      color.setRGB(0.62 + warm * 0.3, 0.72 + warm * 0.22, 0.86 + warm * 0.14)
      colors.set([color.r, color.g, color.b], i * 3)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const material = new THREE.PointsMaterial({
      size: 1.15,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    })
    return new THREE.Points(geometry, material)
  }

  private buildGraticule(): void {
    const positions: number[] = []
    const push = (lat1: number, lon1: number, lat2: number, lon2: number) => {
      const a = latLonToVec3(lat1, lon1, 1.0014)
      const b = latLonToVec3(lat2, lon2, 1.0014)
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z)
    }
    for (let lon = -180; lon < 180; lon += 15) {
      for (let lat = -86; lat < 86; lat += 2) push(lat, lon, lat + 2, lon)
    }
    for (let lat = -75; lat <= 75; lat += 15) {
      for (let lon = -180; lon < 180; lon += 2) push(lat, lon, lat, lon + 2)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    const material = new THREE.LineBasicMaterial({
      color: 0x4fe3c9,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    })
    this.graticule = new THREE.LineSegments(geometry, material)
    this.graticule.visible = this.layers.graticule
    this.scene.add(this.graticule)
  }

  private buildBorders(geojson: { features?: Array<{ geometry: BorderPolygon }> }): void {
    const positions: number[] = []
    const radius = 1.0018
    const addLine = (coords: number[][]) => {
      for (let i = 0; i < coords.length - 1; i++) {
        const [lon1, lat1] = coords[i]
        const [lon2, lat2] = coords[i + 1]
        if (Math.abs(lon1 - lon2) > 180) continue
        const a = latLonToVec3(lat1, lon1, radius)
        const b = latLonToVec3(lat2, lon2, radius)
        positions.push(a.x, a.y, a.z, b.x, b.y, b.z)
      }
    }
    for (const feature of geojson.features ?? []) {
      const geom = feature.geometry
      if (!geom) continue
      if (geom.type === 'LineString') addLine(geom.coordinates as number[][])
      else if (geom.type === 'MultiLineString') {
        for (const line of geom.coordinates as number[][][]) addLine(line)
      } else if (geom.type === 'Polygon') {
        for (const ring of geom.coordinates as number[][][]) addLine(ring)
      } else if (geom.type === 'MultiPolygon') {
        for (const polygon of geom.coordinates as number[][][][]) {
          for (const ring of polygon) addLine(ring)
        }
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    const material = new THREE.LineBasicMaterial({
      color: 0xffb45c,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
    this.borders = new THREE.LineSegments(geometry, material)
    this.borders.visible = this.layers.borders
    this.scene.add(this.borders)
  }

  private buildCountries(features: CountryFeature[]): void {
    this.countries = features
      .filter((f) => Array.isArray(f.polygons) && f.polygons.length > 0)
      .map((f) => ({
        ...f,
        bboxes: f.polygons.map((polygon) => ringBBox(polygon[0])),
      }))
  }

  private drawCountry(country: CountryRecord | null): void {
    for (const line of this.countryLines) {
      line.geometry.dispose()
      ;(line.material as THREE.Material).dispose()
      this.countryLayer.remove(line)
    }
    this.countryLines = []
    this.selectedCountry = country?.name ?? null
    if (!country) return

    const material = new THREE.LineBasicMaterial({
      color: 0xffb45c,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    })
    for (const polygon of country.polygons) {
      for (const ring of polygon) {
        const positions: number[] = []
        for (const [lon, lat] of ring) {
          const p = latLonToVec3(lat, lon, 1.0035)
          positions.push(p.x, p.y, p.z)
        }
        if (positions.length < 6) continue
        const first = ring[0]
        const close = latLonToVec3(first[1], first[0], 1.0035)
        positions.push(close.x, close.y, close.z)
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
        const line = new THREE.Line(geometry, material)
        line.raycast = () => undefined
        this.countryLines.push(line)
        this.countryLayer.add(line)
      }
    }
  }

  private elevationAt(lat: number, lon: number): number {
    if (!this.elevation) return 0
    const x = THREE.MathUtils.clamp(Math.floor(((lon + 180) / 360) * ELEV_W), 0, ELEV_W - 1)
    const y = THREE.MathUtils.clamp(Math.floor(((90 - lat) / 180) * ELEV_H), 0, ELEV_H - 1)
    return this.elevation[y * ELEV_W + x]
  }

  private pick(event: PointerEvent): HoverPoint | null {
    if (!this.globe) return null
    const rect = this.canvas.getBoundingClientRect()
    this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const hit = this.raycaster.intersectObject(this.globe, false)[0]
    if (!hit) return null
    const { lat, lon } = vec3ToLatLon(hit.point)
    return { lat, lon, elevation: this.elevationAt(lat, lon) }
  }

  private onPointerDown = (event: PointerEvent): void => {
    this.pointerStart = { x: event.clientX, y: event.clientY, t: performance.now() }
  }

  private onPointerMove = (event: PointerEvent): void => {
    const now = performance.now()
    if (now - this.lastHover < 55) return
    this.lastHover = now
    const hit = this.pick(event)
    this.cb.onHover(hit)
    this.canvas.style.cursor = hit ? 'crosshair' : 'grab'
  }

  private onPointerUp = (event: PointerEvent): void => {
    const start = this.pointerStart
    this.pointerStart = null
    if (!start) return
    const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y)
    if (moved > 6 || performance.now() - start.t > 800) return
    const hit = this.pick(event)
    if (!hit) return
    this.cb.onPlace(hit)
    this.cb.onCountry(this.selectCountryAt(hit.lat, hit.lon))
  }

  private onContextLost = (event: Event): void => {
    event.preventDefault()
    this.cb.onError('The GPU context was lost. Reload the page to rebuild the globe — if it repeats, try a browser with hardware WebGL.')
  }

  private onContextRestored = (): void => {
    // three re-uploads its resources on restore; clear the message and keep the simulation alive.
    this.cb.onError('')
    this.cb.onReady()
  }

  private buildLandHistogram(): void {
    if (!this.elevation) return
    const histogram = new Uint32Array(9001)
    let total = 0
    for (let i = 0; i < this.elevation.length; i++) {
      const value = this.elevation[i]
      if (value > 0) {
        total++
        if (value < histogram.length) histogram[value]++
      }
    }
    for (let i = 1; i < histogram.length; i++) histogram[i] += histogram[i - 1]
    this.landHistogram = histogram
    this.landTotal = total
  }

  private floodedFraction(seaLevel: number): number {
    if (!this.landHistogram || this.landTotal === 0 || seaLevel <= 0) return 0
    const index = Math.min(this.landHistogram.length - 1, Math.floor(seaLevel))
    return this.landHistogram[index] / this.landTotal
  }

  private onPointerLeave = (): void => {
    this.cb.onHover(null)
  }

  private tick = (): void => {
    if (this.disposed) return
    const now = performance.now()
    const dt = Math.min(0.25, (now - this.lastTick) / 1000)
    this.lastTick = now

    const date = new Date(this.simTime(now))
    this.sun.copy(sunDirection(date))

    const target = equilibriumTemperature(this.scenario.solar)
    this.temperature += (target - this.temperature) * (1 - Math.exp(-dt / 5.5))
    this.iceLine = iceLineForTemp(this.temperature)
    this.applySimulation()

    if (this.uniforms) this.uniforms.uSun.value.copy(this.sun)
    if (this.atmosphereUniforms) {
      const solar = THREE.MathUtils.clamp(this.scenario.solar, 0, 1)
      this.atmosphereUniforms.uSun.value.copy(this.sun)
      this.atmosphereUniforms.uIntensity.value = 0.92 * (0.06 + 0.94 * solar)
      const cam = this.camera.matrixWorld
      this.tmpRight.setFromMatrixColumn(cam, 0)
      this.tmpUp.setFromMatrixColumn(cam, 1)
      this.atmosphereUniforms.uRight.value.copy(this.tmpRight)
      this.atmosphereUniforms.uUp.value.copy(this.tmpUp)
    }
    if (this.atmosphere) this.atmosphere.quaternion.copy(this.camera.quaternion)

    this.controls.update()
    if (this.tween) {
      const t = Math.min(1, (now - this.tween.start) / this.tween.duration)
      const eased = t * t * (3 - 2 * t)
      this.camera.position.lerpVectors(this.tween.from, this.tween.to, eased)
      this.camera.lookAt(0, 0, 0)
      if (t >= 1) this.tween = null
    }

    if (now - this.lastReadout > 160) {
      this.lastReadout = now
      const { lat, lon } = vec3ToLatLon(this.camera.position.clone().normalize())
      this.cb.onCamera({ lat, lon, altKm: (this.camera.position.length() - 1) * EARTH_RADIUS_KM })
    }

    this.frames++
    if (now - this.fpsTime > 1000) {
      this.cb.onFps(Math.round((this.frames * 1000) / (now - this.fpsTime)))
      this.frames = 0
      this.fpsTime = now
    }

    this.pushSim(now)
    this.renderer.render(this.scene, this.camera)
  }

  private resize(): void {
    const parent = this.canvas.parentElement
    const width = parent?.clientWidth ?? this.canvas.clientWidth
    const height = parent?.clientHeight ?? this.canvas.clientHeight
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / Math.max(1, height)
    this.camera.updateProjectionMatrix()
  }

  dispose(): void {
    this.disposed = true
    this.renderer.setAnimationLoop(null)
    this.canvas.removeEventListener('pointerdown', this.onPointerDown)
    this.canvas.removeEventListener('pointermove', this.onPointerMove)
    this.canvas.removeEventListener('pointerup', this.onPointerUp)
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave)
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost)
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored)
    this.resizeObserver?.disconnect()
    this.controls.dispose()
    this.traverseTextures(this.scene)
    this.renderer.dispose()
  }

  private traverseTextures(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const withMaterial = obj as THREE.Mesh
      const material = withMaterial.material as THREE.Material | THREE.Material[] | undefined
      if (!material) return
      const materials = Array.isArray(material) ? material : [material]
      for (const mat of materials) {
        mat.dispose()
        const map = (mat as THREE.MeshStandardMaterial).map
        if (map) map.dispose()
      }
      const geometry = (obj as THREE.Mesh).geometry
      if (geometry) geometry.dispose()
    })
  }
}
