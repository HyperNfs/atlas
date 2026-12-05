#!/usr/bin/env node
/**
 * ATLAS Earth asset pipeline.
 *
 * Builds the M1 raster set from real, public-domain datasets:
 *   albedo + night lights  NASA Blue Marble / Black Marble (via three-globe assets)
 *   elevation + relief     AWS Terrain Tiles (Mapzen terrarium: SRTM, NED, ETOPO1)
 *   boundaries             Natural Earth 1:110m
 *
 * Requires: node >= 18, curl, ffmpeg. No npm dependencies.
 * Run from anywhere:  node tools/pipeline/build-earth.mjs
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { inflateSync } from 'node:zlib'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '../..')
const CACHE = path.join(ROOT, '.cache')
const OUT = path.join(ROOT, 'public/earth')
const Z = Number(process.env.TERRAIN_Z ?? 4)
const TILE = 256
const W = TILE * 2 ** Z
const H = TILE * 2 ** Z
const EW = 4096 // equirect width (2:1)
const EH = 2048 // equirect height
const R_EARTH = 6371000
const RELIEF_GAIN = 2.5 // horizontal gradient multiplier so relief reads at globe scale
const OCEAN = 0

mkdirSync(CACHE, { recursive: true })
mkdirSync(OUT, { recursive: true })

const SOURCES = {
  albedo:
    'https://upload.wikimedia.org/wikipedia/commons/0/04/Solarsystemscope_texture_8k_earth_daymap.jpg',
  night:
    'https://upload.wikimedia.org/wikipedia/commons/b/b3/Solarsystemscope_texture_8k_earth_nightmap.jpg',
  borders:
    'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_boundary_lines_land.geojson',
  terrain: (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`,
}

function fetchTo(url, dest) {
  if (existsSync(dest) && statSync(dest).size > 0) return
  mkdirSync(path.dirname(dest), { recursive: true })
  execFileSync('curl', ['-sSL', '--retry', '3', '--max-time', '120', '-o', dest, url])
  console.log(`  fetched ${path.relative(CACHE, dest)}`)
}

/** Minimal PNG decoder: 8-bit, non-interlaced, RGB / RGBA / grey. */
function decodePng(buf) {
  let p = 8
  let w = 0
  let h = 0
  let bd = 8
  let ct = 2
  const idat = []
  while (p < buf.length) {
    const len = buf.readUInt32BE(p)
    const type = buf.toString('ascii', p + 4, p + 8)
    const data = buf.subarray(p + 8, p + 8 + len)
    if (type === 'IHDR') {
      w = data.readUInt32BE(0)
      h = data.readUInt32BE(4)
      bd = data[8]
      ct = data[9]
      if (bd !== 8 || data[12] !== 0) throw new Error(`unsupported PNG (bd=${bd}, interlace=${data[12]})`)
    } else if (type === 'IDAT') idat.push(data)
    else if (type === 'IEND') break
    p += 12 + len
  }
  const ch = ct === 2 ? 3 : ct === 6 ? 4 : ct === 0 ? 1 : ct === 4 ? 2 : 0
  if (!ch) throw new Error(`unsupported PNG colour type ${ct}`)
  const raw = inflateSync(Buffer.concat(idat))
  const stride = w * ch
  const out = Buffer.alloc(stride * h)
  let pos = 0
  for (let y = 0; y < h; y++) {
    const filter = raw[pos++]
    const row = raw.subarray(pos, pos + stride)
    pos += stride
    const o = y * stride
    const prev = o - stride
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? out[o + x - ch] : 0
      const b = y > 0 ? out[prev + x] : 0
      const c = x >= ch && y > 0 ? out[prev + x - ch] : 0
      let v = row[x]
      if (filter === 1) v += a
      else if (filter === 2) v += b
      else if (filter === 3) v += (a + b) >> 1
      else if (filter === 4) {
        const pa = Math.abs(b - c)
        const pb = Math.abs(a - c)
        const pc = Math.abs(a + b - 2 * c)
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      out[o + x] = v & 255
    }
  }
  return { w, h, ch, data: out }
}

function terrariumElevation(tile, x, y) {
  const i = (y * tile.w + x) * tile.ch
  return tile.data[i] * 256 + tile.data[i + 1] + tile.data[i + 2] / 256 - 32768
}

function ffmpeg(args) {
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'ignore', 'inherit'] })
}

function resize(src, dest, w, h, q = 3) {
  ffmpeg(['-i', src, '-vf', `scale=${w}:${h}:flags=lanczos`, '-q:v', String(q), dest])
}

function sha1(file) {
  return createHash('sha1').update(readFileSync(file)).digest('hex').slice(0, 12)
}

// ---------------------------------------------------------------- imagery
console.log('imagery')
fetchTo(SOURCES.albedo, path.join(CACHE, 'albedo8k.jpg'))
fetchTo(SOURCES.night, path.join(CACHE, 'night8k.jpg'))
copyFileSync(path.join(CACHE, 'albedo8k.jpg'), path.join(OUT, 'albedo_8192.jpg'))
copyFileSync(path.join(CACHE, 'night8k.jpg'), path.join(OUT, 'night_8192.jpg'))
resize(path.join(CACHE, 'albedo8k.jpg'), path.join(OUT, 'albedo_4096.jpg'), 4096, 2048)
resize(path.join(CACHE, 'night8k.jpg'), path.join(OUT, 'night_4096.jpg'), 4096, 2048)
resize(path.join(CACHE, 'albedo8k.jpg'), path.join(OUT, 'albedo_2048.jpg'), 2048, 1024)
resize(path.join(CACHE, 'night8k.jpg'), path.join(OUT, 'night_2048.jpg'), 2048, 1024)

// ---------------------------------------------------------------- terrain
console.log(`terrain: z${Z} (${2 ** Z}×${2 ** Z} tiles, XYZ / Web Mercator)`)
const tilesX = 2 ** Z
const tilesY = tilesX
const MW = TILE * tilesX
const MH = TILE * tilesY
const merc = new Float32Array(MW * MH)
for (let ty = 0; ty < tilesY; ty++) {
  for (let tx = 0; tx < tilesX; tx++) {
    const dest = path.join(CACHE, 'terrarium', String(Z), String(tx), `${ty}.png`)
    fetchTo(SOURCES.terrain(Z, tx, ty), dest)
    const tile = decodePng(readFileSync(dest))
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        merc[(ty * TILE + y) * MW + (tx * TILE + x)] = terrariumElevation(tile, x, y)
      }
    }
  }
}
console.log(`  stitched ${MW}×${MH} mercator`)

// Debug preview of the raw stitched mosaic (also useful when inspecting tile seams).
{
  const pw = 1024
  const ph = 512
  const rgb = Buffer.alloc(pw * ph * 3)
  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      const v = merc[Math.floor((y / ph) * MH) * MW + Math.floor((x / pw) * MW)]
      const o = (y * pw + x) * 3
      if (v < 0) {
        const t = Math.min(1, -v / 8000)
        rgb[o] = 10
        rgb[o + 1] = 40 + 90 * (1 - t)
        rgb[o + 2] = 90 + 120 * (1 - t)
      } else {
        const t = Math.min(1, v / 6000)
        rgb[o] = 40 + 200 * t
        rgb[o + 1] = 90 + 120 * t
        rgb[o + 2] = 50 + 120 * t
      }
    }
  }
  const raw = path.join(CACHE, 'merc.rgb')
  writeFileSync(raw, rgb)
  ffmpeg(['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${pw}x${ph}`, '-i', raw, '-frames:v', '1', path.join(CACHE, 'merc.png')])
}


// Reproject Web Mercator → equirectangular, the sphere's UV space.
const MERC_LAT = 85.05112878
function mercY(latDeg) {
  const lat = Math.max(-MERC_LAT, Math.min(MERC_LAT, latDeg)) * (Math.PI / 180)
  return (1 - Math.log(Math.tan(Math.PI / 4 + lat / 2)) / Math.PI) / 2
}
function sampleMerc(x, y) {
  x = Math.max(0, Math.min(MW - 1.001, x))
  y = Math.max(0, Math.min(MH - 1.001, y))
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = x - x0
  const fy = y - y0
  const i = y0 * MW + x0
  const a = merc[i]
  const b = merc[i + 1]
  const c = merc[i + MW]
  const d = merc[i + MW + 1]
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
}
const z2 = new Float32Array(EW * EH)
for (let j = 0; j < EH; j++) {
  const lat = 90 - ((j + 0.5) * 180) / EH
  const my = mercY(lat) * MH
  for (let i = 0; i < EW; i++) {
    const mx = ((i + 0.5) / EW) * MW
    z2[j * EW + i] = sampleMerc(mx, my)
  }
}

// Relief normal map (tangent space: x east, y north, z outward) + ocean mask.
const normal = Buffer.alloc(EW * EH * 4)
const dLon = (2 * Math.PI) / EW
for (let j = 0; j < EH; j++) {
  const lat = ((90 - ((j + 0.5) * 180) / EH) * Math.PI) / 180
  const dx = Math.max(R_EARTH * Math.cos(lat) * dLon, 1)
  const dy = (R_EARTH * Math.PI) / EH
  const jn = Math.max(0, j - 1)
  const js = Math.min(EH - 1, j + 1)
  for (let i = 0; i < EW; i++) {
    const ip = (i + 1) % EW
    const im = (i - 1 + EW) % EW
    const z = z2[j * EW + i]
    const ocean = z <= OCEAN ? 1 : 0
    let nx = 0
    let ny = 0
    let nz = 1
    if (!ocean) {
      const dzdx = ((z2[j * EW + ip] - z2[j * EW + im]) / (2 * dx)) * RELIEF_GAIN
      const dzdn = ((z2[jn * EW + i] - z2[js * EW + i]) / (2 * dy)) * RELIEF_GAIN
      nx = -dzdx
      ny = -dzdn
      const len = Math.hypot(nx, ny, 1)
      nx /= len
      ny /= len
      nz = 1 / len
    }
    const o = (j * EW + i) * 4
    normal[o] = Math.round((nx * 0.5 + 0.5) * 255)
    normal[o + 1] = Math.round((ny * 0.5 + 0.5) * 255)
    normal[o + 2] = Math.round((nz * 0.5 + 0.5) * 255)
    normal[o + 3] = ocean ? 255 : 0
  }
}
const rawPath = path.join(CACHE, 'normal_4096.rgba')
writeFileSync(rawPath, normal)
ffmpeg(['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${EW}x${EH}`, '-i', rawPath, '-frames:v', '1', '-compression_level', '9', path.join(OUT, 'relief_4096.png')])
resize(path.join(OUT, 'relief_4096.png'), path.join(OUT, 'relief_2048.png'), 2048, 1024, 9)
resize(path.join(OUT, 'relief_4096.png'), path.join(OUT, 'relief_1024.png'), 1024, 512, 9)

// Metres, int16, north-up row 0. 2048×1024 is what the client loads; 1024 kept for parity.
function writeElevation(bw, bh, step, name) {
  const bin = Buffer.alloc(bw * bh * 2)
  for (let j = 0; j < bh; j++) {
    for (let i = 0; i < bw; i++) {
      let sum = 0
      for (let yy = 0; yy < step; yy++) {
        for (let xx = 0; xx < step; xx++) {
          sum += z2[(j * step + yy) * EW + i * step + xx]
        }
      }
      const v = Math.max(-11000, Math.min(9000, Math.round(sum / (step * step))))
      bin.writeInt16LE(v, (j * bw + i) * 2)
    }
  }
  writeFileSync(path.join(OUT, name), bin)
}
writeElevation(2048, 1024, 2, 'elevation_2048.bin')
writeElevation(1024, 512, 4, 'elevation_1024.bin')

// ---------------------------------------------------------------- borders
console.log('borders')
const borderPath = path.join(CACHE, 'borders.geojson')
fetchTo(SOURCES.borders, borderPath)
const gj = JSON.parse(readFileSync(borderPath, 'utf8'))
const lines = []
const pushLine = (coords) => {
  const out = []
  for (const [lon, lat] of coords) {
    const p = [Math.round(lon * 100) / 100, Math.round(lat * 100) / 100]
    const last = out[out.length - 1]
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p)
  }
  if (out.length > 1) lines.push(out)
}
for (const f of gj.features) {
  const g = f.geometry
  if (!g) continue
  if (g.type === 'LineString') pushLine(g.coordinates)
  else if (g.type === 'MultiLineString') g.coordinates.forEach(pushLine)
}
writeFileSync(path.join(OUT, 'borders.json'), JSON.stringify({ lines }))

// ---------------------------------------------------------------- manifest
const files = ['albedo_8192.jpg', 'albedo_4096.jpg', 'albedo_2048.jpg', 'night_8192.jpg', 'night_4096.jpg', 'night_2048.jpg', 'relief_4096.png', 'relief_2048.png', 'relief_1024.png', 'elevation_2048.bin', 'elevation_1024.bin', 'borders.json']
const manifest = {
  generated: new Date().toISOString(),
  raster: { width: 8192, height: 4096, projection: 'EPSG:4326 equirectangular', center: 0 },
  relief: { width: EW, height: EH, encoding: 'tangent normal x=east y=north z=outward, alpha=ocean', gain: RELIEF_GAIN },
  elevation: { width: 2048, height: 1024, encoding: 'int16 little-endian metres, north-up, row 0 = +90°' },
  sources: [
    { layer: 'albedo', dataset: 'Earth day map, 8192×4096 (based on NASA Blue Marble)', provider: 'Solar System Scope / INOVE', licence: 'CC BY 4.0', url: SOURCES.albedo },
    { layer: 'night', dataset: 'Earth night map, 8192×4096 (based on NASA Black Marble)', provider: 'Solar System Scope / INOVE', licence: 'CC BY 4.0', url: SOURCES.night },
    { layer: 'terrain', dataset: 'Terrain Tiles (SRTM, NED, ETOPO1 terrarium encoding)', provider: 'Mapzen / AWS Open Data', licence: 'public domain / CC0', url: 'https://registry.opendata.aws/terrain-tiles/' },
    { layer: 'borders', dataset: 'Admin 0 boundary lines, 1:110m', provider: 'Natural Earth', licence: 'public domain', url: SOURCES.borders },
  ],
  files: Object.fromEntries(files.map((f) => [f, { bytes: statSync(path.join(OUT, f)).size, sha1: sha1(path.join(OUT, f)) }])),
}
writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2))
console.log('done')
for (const f of files) console.log(`  ${f.padEnd(22)} ${(statSync(path.join(OUT, f)).size / 1e6).toFixed(2)} MB`)
