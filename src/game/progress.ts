// Player progress and unlock rules. Pure TS: the UI stores it in localStorage.
import type { World } from '../content/types'
import { WORLDS } from './worlds'

export interface Progress {
  v: 1
  lessons: Record<string, true>
  step: Record<string, number>
  /** best stars per challenge (1..3) */
  stars: Record<string, number>
  xp: number
  streak: { day: string; count: number }
  daily: { day: string; ids: string[]; done: string[] }
  settings: { unlockAll: boolean; sound: boolean }
}

export const freshProgress = (): Progress => ({
  v: 1, lessons: {}, step: {}, stars: {}, xp: 0,
  streak: { day: '', count: 0 },
  daily: { day: '', ids: [], done: [] },
  settings: { unlockAll: false, sound: true }
})

export function normalize(x: unknown): Progress {
  const f = freshProgress()
  if (!x || typeof x !== 'object') return f
  const p = x as Partial<Progress>
  return {
    ...f, ...p,
    settings: { ...f.settings, ...(p.settings ?? {}) },
    streak: { ...f.streak, ...(p.streak ?? {}) },
    daily: { ...f.daily, ...(p.daily ?? {}) }
  } as Progress
}

export const XP = { lesson: 50, star: 20, daily: 30 }

export function worldDone(p: Progress, w: World | undefined): boolean {
  if (!w || (!w.lessons.length && !w.challenges.length)) return false
  return w.lessons.every(l => p.lessons[l.id]) && w.challenges.every(c => (p.stars[c.id] ?? 0) > 0)
}

export function worldUnlocked(p: Progress, n: number, content: Record<string, World>): boolean {
  if (n === 1 || p.settings.unlockAll) return true
  const prev = WORLDS.find(w => w.n === n - 1)
  return Boolean(prev && worldDone(p, content[prev.id]))
}

export const lessonUnlocked = (p: Progress, w: World, i: number) => p.settings.unlockAll || i === 0 || Boolean(p.lessons[w.lessons[i - 1].id])
export const challengesUnlocked = (p: Progress, w: World) => p.settings.unlockAll || w.lessons.every(l => p.lessons[l.id])

/** 3 stars without hints, 2 with hints, 1 if the answer was shown */
export const starsFor = (hintsUsed: number, answerShown: boolean) => (answerShown ? 1 : hintsUsed > 0 ? 2 : 3)

/** Ranks like on the shop floor */
export const RANKS = [
  { xp: 0, name: 'Praktikant' },
  { xp: 150, name: 'Azubi' },
  { xp: 450, name: 'Bediener' },
  { xp: 900, name: 'Einrichter' },
  { xp: 1500, name: 'Schichtführer' },
  { xp: 2300, name: 'Instandhalter' },
  { xp: 3300, name: 'Roboterprogrammierer' },
  { xp: 4600, name: 'Inbetriebnehmer' },
  { xp: 6200, name: 'Meister' }
]

export function rankOf(xp: number) {
  let i = 0
  while (i + 1 < RANKS.length && xp >= RANKS[i + 1].xp) i++
  return { ...RANKS[i], next: RANKS[i + 1] }
}

export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Mark today as played: the streak grows if yesterday was played too */
export function touchStreak(p: Progress, day = today()): Progress {
  if (p.streak.day === day) return p
  const y = new Date(day + 'T12:00:00')
  y.setDate(y.getDate() - 1)
  const count = p.streak.day === today(y) ? p.streak.count + 1 : 1
  return { ...p, streak: { day, count } }
}

/** Simple string hash for a stable daily choice */
function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

/**
 * Daily mission: up to three challenges, only from worlds whose lessons are all done,
 * without repeating yesterday's choice when there is enough to choose from.
 */
export function dailyIds(p: Progress, content: Record<string, World>, day = today()): string[] {
  const pool: string[] = []
  for (const w of Object.values(content)) {
    if (!w.lessons.length || !w.lessons.every(l => p.lessons[l.id])) continue
    pool.push(...w.challenges.map(c => c.id))
  }
  if (!pool.length) return []
  const prev = p.daily.day !== day ? p.daily.ids : []
  const fresh = pool.filter(id => !prev.includes(id))
  const from = fresh.length >= Math.min(3, pool.length) ? fresh : pool
  // unsolved first, then by a daily shuffle
  const sorted = [...from].sort((a, b) => (p.stars[a] ? 1 : 0) - (p.stars[b] ? 1 : 0) || hash(day + a) - hash(day + b))
  return sorted.slice(0, 3)
}
