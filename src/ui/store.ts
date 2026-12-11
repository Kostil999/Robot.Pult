// Progress lives in localStorage on this device.
import { useSyncExternalStore } from 'react'
import { type Progress, freshProgress, normalize } from '../game/progress'

const KEY = 'robot-pult-v1'
let state: Progress = load()
const subs = new Set<() => void>()

function load(): Progress {
  try {
    return normalize(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return freshProgress()
  }
}

export function getProgress(): Progress {
  return state
}

export function setProgress(f: (p: Progress) => Progress): void {
  state = f(state)
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* storage full or private mode */ }
  subs.forEach(s => s())
}

export function resetProgress(): void {
  setProgress(() => freshProgress())
}

export function useProgress(): Progress {
  return useSyncExternalStore(cb => { subs.add(cb); return () => subs.delete(cb) }, () => state)
}
