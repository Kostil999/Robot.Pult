// Lessons and challenges. Pure data plus small check functions (no DOM).
import type { Controller, Deadman, JogKey, Key, Mode, Pendant, Pose } from '../engine'
import type { Cell, Marker } from '../sim/cell'

/** State at the moment a step or challenge started, so checks can compare with it */
export interface Snapshot {
  joints: number[]
  tcp: Pose
  /** number of alarms raised before the step */
  raised: number
  time: number
}

export interface Ctx {
  cell: Cell
  c: Controller
  tp: Pendant
  start: Snapshot
}

/** true = done, a string = what is still missing (shown to the player) */
export type Check = (x: Ctx) => true | string

/** One action of a ready solution. The UI can show it as text or play it. */
export type Act =
  | { a: 'tap'; keys: Key[] }
  | { a: 'hold'; key: Key }
  | { a: 'release'; key: Key }
  | { a: 'deadman'; d: Deadman }
  | { a: 'mode'; m: Mode }
  | { a: 'tp'; on: boolean }
  | { a: 'estop'; where: 'tp' | 'cabinet'; on: boolean }
  | { a: 'door'; open: boolean }
  | { a: 'type'; text: string }
  | { a: 'wait'; ms: number }
  /** hold SHIFT and a jog key for some time or until a condition holds */
  | { a: 'jog'; key: JogKey; ms?: number; until?: (c: Controller) => boolean; say?: string }

export interface Quiz {
  q: string
  options: string[]
  correct: number
  explain: string
}

export interface Step {
  /** Explanation. Supports **bold**, `code` and blank lines. */
  text: string
  quiz?: Quiz
  task?: string
  check?: Check
  hint?: string | string[]
  solution?: Act[]
  /** prepares the cell when the step begins (for example puts the robot next to an obstacle) */
  setup?: (x: Ctx) => void
  markers?: Marker[]
}

export interface Lesson {
  id: string
  title: string
  cell: string
  setup?: (x: Ctx) => void
  steps: Step[]
}

export interface Challenge {
  id: string
  title: string
  cell: string
  text: string
  setup?: (x: Ctx) => void
  check: Check
  hint?: string | string[]
  solution: Act[]
  markers?: Marker[]
}

export interface World {
  id: string
  lessons: Lesson[]
  challenges: Challenge[]
}
