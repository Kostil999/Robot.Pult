import { CONTENT } from '../content'
import type { Challenge, Lesson, World } from '../content/types'
import { WORLDS, type WorldMeta } from './worlds'

export function findLesson(id: string): { lesson: Lesson; world: World; meta: WorldMeta; index: number } | null {
  for (const meta of WORLDS) {
    const w = CONTENT[meta.id]
    const i = w?.lessons.findIndex(l => l.id === id) ?? -1
    if (w && i >= 0) return { lesson: w.lessons[i], world: w, meta, index: i }
  }
  return null
}

export function findChallenge(id: string): { challenge: Challenge; world: World; meta: WorldMeta; index: number } | null {
  for (const meta of WORLDS) {
    const w = CONTENT[meta.id]
    const i = w?.challenges.findIndex(c => c.id === id) ?? -1
    if (w && i >= 0) return { challenge: w.challenges[i], world: w, meta, index: i }
  }
  return null
}
