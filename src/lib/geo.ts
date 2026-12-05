import * as THREE from 'three'

export const EARTH_RADIUS_KM = 6371
const DEG = Math.PI / 180
const RAD = 180 / Math.PI

export interface LatLon {
  lat: number
  lon: number
}

/** Unit sphere position for a geographic coordinate: +Y north, +Z at 0° longitude. */
export function latLonToVec3(lat: number, lon: number, radius = 1): THREE.Vector3 {
  const phi = lat * DEG
  const lambda = lon * DEG
  const c = Math.cos(phi)
  return new THREE.Vector3(radius * c * Math.sin(lambda), radius * Math.sin(phi), radius * c * Math.cos(lambda))
}

export function vec3ToLatLon(v: THREE.Vector3): LatLon {
  const r = v.length() || 1
  return {
    lat: Math.asin(THREE.MathUtils.clamp(v.y / r, -1, 1)) * RAD,
    lon: Math.atan2(v.x, v.z) * RAD,
  }
}

export function normalizeLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180
}

export function clampLat(lat: number): number {
  return THREE.MathUtils.clamp(lat, -90, 90)
}

function dayOfYear(date: Date): number {
  const start = Date.UTC(date.getUTCFullYear(), 0, 1)
  return (date.getTime() - start) / 86_400_000 + 1
}

/** Apparent solar declination, degrees (Cooper's approximation). */
export function solarDeclination(date: Date): number {
  return 23.44 * Math.sin(((360 / 365.2422) * (dayOfYear(date) - 81)) * DEG)
}

/** Geographical point where the sun is currently overhead. */
export function subsolarPoint(date: Date): LatLon {
  const utc = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600
  return { lat: solarDeclination(date), lon: normalizeLon(15 * (12 - utc)) }
}

export function sunDirection(date: Date): THREE.Vector3 {
  const s = subsolarPoint(date)
  return latLonToVec3(s.lat, s.lon)
}

/** Local apparent solar time in hours (0–24) for a longitude. */
export function localSolarTime(date: Date, lon: number): number {
  const utc = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600
  return (((utc + lon / 15) % 24) + 24) % 24
}

/** Solar elevation above the local horizon, degrees. */
export function solarElevation(lat: number, lon: number, date: Date): number {
  const n = latLonToVec3(lat, lon)
  const s = sunDirection(date)
  return Math.asin(THREE.MathUtils.clamp(n.dot(s), -1, 1)) * RAD
}

export function formatLat(lat: number): string {
  return `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}`
}

export function formatLon(lon: number): string {
  return `${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? 'E' : 'W'}`
}

export function formatCoord(lat: number, lon: number): string {
  return `${formatLat(lat)}  ${formatLon(lon)}`
}

export function formatElevation(m: number): string {
  const rounded = Math.round(m)
  return `${rounded >= 0 ? '+' : '−'}${Math.abs(rounded).toLocaleString('en-US')} m`
}

export function formatHours(h: number): string {
  const total = Math.round((((h % 24) + 24) % 24) * 60)
  const hh = Math.floor(total / 60) % 24
  const mm = total % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export function formatUtc(date: Date): string {
  const hh = String(date.getUTCHours()).padStart(2, '0')
  const mm = String(date.getUTCMinutes()).padStart(2, '0')
  const ss = String(date.getUTCSeconds()).padStart(2, '0')
  return `${hh}:${mm}:${ss}`
}

export function parseLatLon(input: string): LatLon | null {
  const m = input.match(/(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)/)
  if (!m) return null
  const lat = Number(m[1])
  const lon = Number(m[2])
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  return { lat, lon }
}

/** Mean surface temperature for a given solar multiplier, °C. */
export function equilibriumTemperature(solar: number): number {
  if (solar <= 0.003) return -240
  return 255 * Math.pow(solar, 0.25) + 33 - 273.15
}

/**
 * Latitude where the annual mean falls to the freezing threshold, given a
 * global mean in °C. Calibrated so 15 °C puts the ice edge near 70°, and
 * 0° means the whole planet is below freezing (snowball).
 */
export function iceLineForTemp(tempC: number): number {
  return Math.acos(THREE.MathUtils.clamp(1 - (tempC + 2) / 26, -1, 1)) * RAD
}

/** Fraction of the sphere covered by polar caps down to a latitude. */
export function iceCoverForLine(latDeg: number): number {
  return 1 - Math.sin(latDeg * DEG)
}

export function formatPopulation(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} B`
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)} M`
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)} k`
  return `${Math.round(n)}`
}

export function formatDateUTC(date: Date): string {
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`
}

/** Point-in-ring test for [lon, lat] coordinates. */
export function pointInRing(lon: number, lat: number, ring: number[][]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
