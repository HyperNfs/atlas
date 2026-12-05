import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { clampLat, latLonToVec3, sunDirection, vec3ToLatLon } from '../lib/geo'
import type { CameraReadout, HoverPoint, Layers, Place } from '../store'
import { atmosphereFragment, atmosphereVertex, globeFragment, globeVertex } from './shaders'

interface GlobeCallbacks {
  onPlace: (p: Place) => void
  onHover: (p: HoverPoint | null) => void
  onCamera: (c: CameraReadout) => void
  onFps: (fps: number) => void
  onProgress: (progress: number) => void
  onReady: () => void
  onError: (message: string) => void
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

const ELEV_W = 1024
const ELEV_H = 512

const asset = (name: string) => new URL(`earth/${name}`, document.baseURI).href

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
  private uniforms: Record<string, THREE.IUniform> | null = null
  private atmosphereUniforms: Record<string, THREE.IUniform> | null = null

  private elevation: Int16Array | null = null
  private layers: Layers
  private sun = new THREE.Vector3(1, 0, 0)
  private tween: Tween | null = null
  private disposed = false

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

    this.resizeObserver = new ResizeObserver(() => this.resize())
    if (canvas.parentElement) this.resizeObserver.observe(canvas.parentElement)
    this.resize()

    this.scene.add(this.buildStars())
  }

  async start(): Promise<void> {
    if (this.started) return
    this.started = true
    try {
      this.cb.onProgress(0.04)
      const loader = new THREE.TextureLoader()
      const [albedo, night, relief] = await Promise.all([
        loader.loadAsync(asset(this.compact ? 'albedo_2048.jpg' : 'albedo_4096.jpg')),
        loader.loadAsync(asset(this.compact ? 'night_2048.jpg' : 'night_4096.jpg')),
        loader.loadAsync(asset(this.compact ? 'relief_1024.png' : 'relief_2048.png')),
      ])
      if (this.disposed) return
      albedo.colorSpace = THREE.SRGBColorSpace
      night.colorSpace = THREE.SRGBColorSpace
      const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
      for (const tex of [albedo, night, relief]) {
        tex.wrapS = THREE.RepeatWrapping
        tex.anisotropy = maxAniso
        tex.needsUpdate = true
      }
      this.cb.onProgress(0.42)
      this.buildGlobe(albedo, night, relief)

      const [elevBuffer, borderJson] = await Promise.all([
        fetch(asset('elevation_1024.bin')).then((r) => {
          if (!r.ok) throw new Error(`elevation ${r.status}`)
          return r.arrayBuffer()
        }),
        fetch(asset('borders.json'))
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ])
      if (this.disposed) return
      this.elevation = new Int16Array(elevBuffer)
      this.cb.onProgress(0.74)

      this.buildGraticule()
      if (borderJson) this.buildBorders(borderJson)
      this.cb.onProgress(0.94)

      this.setLayers(this.layers)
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
    }
  }

  sampleElevation(lat: number, lon: number): number {
    return this.elevationAt(clampLat(lat), lon)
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

  private buildGlobe(albedo: THREE.Texture, night: THREE.Texture, relief: THREE.Texture): void {
    this.uniforms = {
      uAlbedo: { value: albedo },
      uNight: { value: night },
      uRelief: { value: relief },
      uSun: { value: new THREE.Vector3(1, 0, 0) },
      uReliefOn: { value: this.layers.relief ? 1 : 0 },
      uNightOn: { value: this.layers.night ? 1 : 0 },
    }
    const geometry = new THREE.SphereGeometry(1, this.compact ? 160 : 288, this.compact ? 80 : 144)
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: globeVertex,
      fragmentShader: globeFragment,
    })
    this.globe = new THREE.Mesh(geometry, material)
    this.scene.add(this.globe)

    this.atmosphereUniforms = {
      uSun: { value: new THREE.Vector3(1, 0, 0) },
      uRight: { value: new THREE.Vector3(1, 0, 0) },
      uUp: { value: new THREE.Vector3(0, 1, 0) },
      uIntensity: { value: 0.9 },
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
    if (hit) this.cb.onPlace(hit)
  }

  private onPointerLeave = (): void => {
    this.cb.onHover(null)
  }

  private resize(): void {
    const parent = this.canvas.parentElement
    const width = parent?.clientWidth || this.canvas.clientWidth
    const height = parent?.clientHeight || this.canvas.clientHeight
    if (!width || !height) return
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
  }

  private tick = (): void => {
    if (this.disposed) return
    const now = performance.now()
    this.controls.update()

    this.sun.copy(sunDirection(new Date()))
    if (this.uniforms) (this.uniforms.uSun.value as THREE.Vector3).copy(this.sun)
    if (this.atmosphereUniforms) {
      ;(this.atmosphereUniforms.uSun.value as THREE.Vector3).copy(this.sun)
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0)
      const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1)
      ;(this.atmosphereUniforms.uRight.value as THREE.Vector3).copy(right)
      ;(this.atmosphereUniforms.uUp.value as THREE.Vector3).copy(up)
    }
    if (this.atmosphere) this.atmosphere.quaternion.copy(this.camera.quaternion)

    if (this.tween) {
      const t = Math.min(1, (now - this.tween.start) / this.tween.duration)
      const e = t * t * (3 - 2 * t)
      this.camera.position.lerpVectors(this.tween.from, this.tween.to, e)
      this.controls.update()
      if (t >= 1) this.tween = null
    }

    if (now - this.lastReadout > 160) {
      this.lastReadout = now
      const ll = vec3ToLatLon(this.camera.position)
      this.cb.onCamera({
        lat: ll.lat,
        lon: ll.lon,
        altKm: (this.camera.position.length() - 1) * 6371,
      })
    }

    this.frames++
    if (now - this.fpsTime > 1000) {
      this.cb.onFps(Math.round((this.frames * 1000) / (now - this.fpsTime)))
      this.frames = 0
      this.fpsTime = now
    }

    this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    this.disposed = true
    this.started = false
    this.renderer.setAnimationLoop(null)
    this.controls.dispose()
    this.resizeObserver?.disconnect()
    this.canvas.removeEventListener('pointerdown', this.onPointerDown)
    this.canvas.removeEventListener('pointermove', this.onPointerMove)
    this.canvas.removeEventListener('pointerup', this.onPointerUp)
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave)
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (mesh.geometry) mesh.geometry.dispose()
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(material)) material.forEach((m) => m.dispose())
      else material?.dispose()
    })
    this.scene.clear()
    this.renderer.dispose()
  }
}
