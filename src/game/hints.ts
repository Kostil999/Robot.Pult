// Hint ladder: author hints first, then hints built from the solution, then the answer. Pure TS.
import type { Act } from '../content/types'
import { programText } from '../engine'
import { actKeys, actText, keyName } from './run'

export interface Hint { kind: 'author' | 'keys' | 'steps'; text: string }

export function hintLadder(hint: string | string[] | undefined, solution: Act[] | undefined): Hint[] {
  const out: Hint[] = []
  for (const h of hint === undefined ? [] : Array.isArray(hint) ? hint : [hint]) out.push({ kind: 'author', text: h })
  if (solution?.length) {
    out.push({ kind: 'keys', text: `Понадобится: ${actKeys(solution).join(', ')}.` })
    out.push({ kind: 'steps', text: `Начало: ${firstHalf(solution)}` })
  }
  return out
}

/** The full answer as numbered steps */
export const answerSteps = (solution: Act[] | undefined) => (solution ?? []).map(actText)

/** The first half of a solution, so the hint does not give the whole answer away (long key lists and programs too) */
function firstHalf(solution: Act[]): string {
  if (solution.length === 1 || solution.length === 2 && solution[1].a === 'fwd') {
    const a = solution[0]
    if (a.a === 'tap' && a.keys.length > 2) return `Нажми ${a.keys.slice(0, Math.ceil(a.keys.length / 2)).map(keyName).join(', ')} ...`
    if (a.a === 'program') {
      const lines = programText(a.prog).slice(0, -1)
      return `программа ${a.prog.name} начинается так:\n${lines.slice(0, Math.ceil(lines.length / 2)).join('\n')}\n...`
    }
  }
  const steps = solution.map(a => (a.a === 'program' ? `Программа ${a.prog.name} (${a.prog.lines.length} строк)` : actText(a)))
  const half = Math.max(1, Math.ceil(steps.length / 2))
  return `${steps.slice(0, half).join('. ')}.`
}
