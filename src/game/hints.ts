// Hint ladder: author hints first, then hints built from the solution, then the answer. Pure TS.
import type { Act } from '../content/types'
import { actKeys, actText } from './run'

export interface Hint { kind: 'author' | 'keys' | 'steps'; text: string }

export function hintLadder(hint: string | string[] | undefined, solution: Act[] | undefined): Hint[] {
  const out: Hint[] = []
  for (const h of hint === undefined ? [] : Array.isArray(hint) ? hint : [hint]) out.push({ kind: 'author', text: h })
  if (solution?.length) {
    out.push({ kind: 'keys', text: `Понадобится: ${actKeys(solution).join(', ')}.` })
    // the first half of the steps, the rest stays for the answer
    const steps = solution.map(actText)
    const half = Math.max(1, Math.ceil(steps.length / 2))
    out.push({ kind: 'steps', text: `Начало: ${steps.slice(0, half).join('. ')}.` })
  }
  return out
}

/** The full answer as numbered steps */
export const answerSteps = (solution: Act[] | undefined) => (solution ?? []).map(actText)
