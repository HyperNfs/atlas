import { create } from 'zustand'

export interface Layers {
  relief: boolean
  night: boolean
  borders: boolean
  graticule: boolean
  atmosphere: boolean
}

export interface Place {
  lat: number
  lon: number
  elevation: number
}

export interface HoverPoint {
  lat: number
  lon: number
  elevation: number
}

export interface CameraReadout {
  lat: number
  lon: number
  altKm: number
}

/** Knobs of the planetary simulator. */
export interface Scenario {
  /** Solar output multiplier. 1 = present day, 0 = extinguished. */
  solar: number
  /** Simulated seconds per real second. */
  speed: number
  /** Humans alive. */
  population: number
  /** Sea level relative to today, metres. */
  seaLevel: number
}

export interface SimReadout {
  date: number
  temperature: number
  iceLine: number
  iceCover: number
  /** Fraction of ice-free land submerged at the current sea level. */
  landFlooded: number
}

export interface CountryInfo {
  name: string
  iso: string
  continent: string
  population: number
  lat: number
  lon: number
}

export const BASE_POPULATION = 8_100_000_000

export const DEFAULT_SCENARIO: Scenario = {
  solar: 1,
  speed: 1,
  population: BASE_POPULATION,
  seaLevel: 0,
}

interface AtlasState {
  ready: boolean
  error: string | null
  progress: number
  fps: number
  layers: Layers
  place: Place | null
  hover: HoverPoint | null
  camera: CameraReadout
  aboutOpen: boolean
  scenario: Scenario
  sim: SimReadout
  country: CountryInfo | null
  survivor: { lat: number; lon: number } | null
  setReady: (v: boolean) => void
  setError: (v: string | null) => void
  setProgress: (v: number) => void
  setFps: (v: number) => void
  toggleLayer: (key: keyof Layers) => void
  setPlace: (p: Place | null) => void
  setHover: (p: HoverPoint | null) => void
  setCamera: (c: CameraReadout) => void
  setAbout: (v: boolean) => void
  setScenario: (patch: Partial<Scenario>) => void
  resetScenario: () => void
  setSim: (s: SimReadout) => void
  setCountry: (c: CountryInfo | null) => void
  setSurvivor: (s: { lat: number; lon: number } | null) => void
}

export const useAtlas = create<AtlasState>((set) => ({
  ready: false,
  error: null,
  progress: 0,
  fps: 0,
  layers: { relief: true, night: true, borders: true, graticule: false, atmosphere: true },
  place: null,
  hover: null,
  camera: { lat: 0, lon: 0, altKm: 0 },
  aboutOpen: false,
  scenario: { ...DEFAULT_SCENARIO },
  sim: { date: Date.now(), temperature: 15, iceLine: 70, iceCover: 0.06, landFlooded: 0 },
  country: null,
  survivor: null,
  setReady: (ready) => set({ ready }),
  setError: (error) => set({ error }),
  setProgress: (progress) => set({ progress }),
  setFps: (fps) => set({ fps }),
  toggleLayer: (key) => set((s) => ({ layers: { ...s.layers, [key]: !s.layers[key] } })),
  setPlace: (place) => set({ place }),
  setHover: (hover) => set({ hover }),
  setCamera: (camera) => set({ camera }),
  setAbout: (aboutOpen) => set({ aboutOpen }),
  setScenario: (patch) => set((s) => ({ scenario: { ...s.scenario, ...patch } })),
  resetScenario: () => set({ scenario: { ...DEFAULT_SCENARIO } }),
  setSim: (sim) => set({ sim }),
  setCountry: (country) => set({ country }),
  setSurvivor: (survivor) => set({ survivor }),
}))
