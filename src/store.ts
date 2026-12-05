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
  setReady: (v: boolean) => void
  setError: (v: string | null) => void
  setProgress: (v: number) => void
  setFps: (v: number) => void
  toggleLayer: (key: keyof Layers) => void
  setPlace: (p: Place | null) => void
  setHover: (p: HoverPoint | null) => void
  setCamera: (c: CameraReadout) => void
  setAbout: (v: boolean) => void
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
  setReady: (ready) => set({ ready }),
  setError: (error) => set({ error }),
  setProgress: (progress) => set({ progress }),
  setFps: (fps) => set({ fps }),
  toggleLayer: (key) => set((s) => ({ layers: { ...s.layers, [key]: !s.layers[key] } })),
  setPlace: (place) => set({ place }),
  setHover: (hover) => set({ hover }),
  setCamera: (camera) => set({ camera }),
  setAbout: (aboutOpen) => set({ aboutOpen }),
}))
