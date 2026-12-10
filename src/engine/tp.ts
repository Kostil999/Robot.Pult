// TP language: program lines as data and the text the pendant shows. Pure TS.
// The interpreter that runs these lines lives in controller.ts (it needs the robot and the I/O).

import type { Joints } from './kinematics'
import type { Pose } from './math'

// ---------- positions ----------

export type Position =
  | { kind: 'cart'; pose: Pose; cfg: string; uf: number; ut: number }
  | { kind: 'joint'; j: Joints; uf: number; ut: number }

export interface PointData { pos: Position | null; comment?: string }

// ---------- operands and expressions ----------

export type IoKind = 'DI' | 'DO' | 'RI' | 'RO' | 'UI' | 'UO'

export type Operand =
  | { k: 'num'; v: number }
  | { k: 'R'; n: number }
  | { k: 'io'; io: IoKind; n: number }
  | { k: 'ON' }
  | { k: 'OFF' }
  /** PR[n,i]: one element of a position register */
  | { k: 'PRe'; n: number; i: number }
  | { k: 'TIMER'; n: number }

export type ArithOp = '+' | '-' | '*' | '/' | 'DIV' | 'MOD'
export interface Expr { first: Operand; rest: [ArithOp, Operand][] }

export type CmpOp = '=' | '<>' | '<' | '>' | '<=' | '>='
export interface Cmp { l: Operand; op: CmpOp; r: Operand }
export interface Cond { items: Cmp[]; join: 'AND' | 'OR' }

export type PosOperand = { k: 'P'; n: number } | { k: 'PR'; n: number } | { k: 'LPOS' } | { k: 'JPOS' }

export type Action = { k: 'JMP'; lbl: number } | { k: 'CALL'; prog: string }

export type PosTarget = { k: 'P'; n: number } | { k: 'PR'; n: number }

export type SpeedUnit = '%' | 'mm/sec' | 'cm/min' | 'sec'
export type Term = { k: 'FINE' } | { k: 'CNT'; v: number }

// ---------- instructions: one per line ----------

export type Instr =
  | { t: 'EMPTY' }
  | { t: 'REM'; text: string }
  | {
      t: 'MOVE'; m: 'J' | 'L'; pos: PosTarget; speed: number; unit: SpeedUnit; term: Term
      /** Offset (uses OFFSET CONDITION) or Offset,PR[n] */
      offset?: 'COND' | number
      /** Tool_Offset (uses TOOL_OFFSET CONDITION) or Tool_Offset,PR[n] */
      toolOffset?: 'COND' | number
    }
  | { t: 'WAIT_T'; v: Operand }
  | { t: 'WAIT_C'; cond: Cond; timeoutLbl?: number }
  | { t: 'IO'; io: 'DO' | 'RO' | 'UO'; n: number; v: 'ON' | 'OFF' | { pulse: number } | Operand }
  | { t: 'R'; n: number; e: Expr }
  | { t: 'PR'; n: number; a: PosOperand; op?: '+' | '-'; b?: PosOperand }
  | { t: 'PRe'; n: number; i: number; e: Expr }
  | { t: 'LBL'; n: number; c?: string }
  | { t: 'JMP'; n: number }
  | { t: 'IF'; cond: Cond; act: Action }
  | { t: 'SELECT'; reg: number; v: number; act: Action }
  | { t: 'CASE'; v: number; act: Action }
  | { t: 'ELSE'; act: Action }
  | { t: 'CALL'; prog: string }
  | { t: 'FOR'; reg: number; from: Operand; to: Operand; down?: boolean }
  | { t: 'ENDFOR' }
  | { t: 'UFRAME_NUM'; v: number }
  | { t: 'UTOOL_NUM'; v: number }
  | { t: 'PAYLOAD'; n: number }
  | { t: 'OFFSET_COND'; pr: number }
  | { t: 'TOOL_OFFSET_COND'; pr: number }
  | { t: 'TIMER'; n: number; op: 'START' | 'STOP' | 'RESET' }
  | { t: 'MESSAGE'; text: string }
  | { t: 'PAUSE' }
  | { t: 'ABORT' }
  | { t: 'END' }

export interface Program {
  name: string
  comment: string
  lines: Instr[]
  points: Record<number, PointData>
}

export const newProgram = (name: string, comment = ''): Program => ({ name, comment, lines: [], points: {} })

/** Program names like on FANUC: letter first, letters, digits and _ , up to 36 characters */
export const validProgramName = (s: string) => /^[A-Z][A-Z0-9_]{0,35}$/.test(s)

// ---------- builders, to keep content files short ----------

export const num = (v: number): Operand => ({ k: 'num', v })
export const R = (n: number): Operand => ({ k: 'R', n })
export const DI = (n: number): Operand => ({ k: 'io', io: 'DI', n })
export const DO = (n: number): Operand => ({ k: 'io', io: 'DO', n })
export const RI = (n: number): Operand => ({ k: 'io', io: 'RI', n })
export const RO = (n: number): Operand => ({ k: 'io', io: 'RO', n })
export const UI = (n: number): Operand => ({ k: 'io', io: 'UI', n })
export const ON: Operand = { k: 'ON' }
export const OFF: Operand = { k: 'OFF' }
export const expr = (first: Operand, ...rest: [ArithOp, Operand][]): Expr => ({ first, rest })
export const cond = (l: Operand, op: CmpOp, r: Operand, ...more: Cmp[]): Cond => ({ items: [{ l, op, r }, ...more], join: 'AND' })
export const fine: Term = { k: 'FINE' }
export const cnt = (v: number): Term => ({ k: 'CNT', v })
export const J = (n: number, speed = 100, term: Term = fine): Instr => ({ t: 'MOVE', m: 'J', pos: { k: 'P', n }, speed, unit: '%', term })
export const L = (n: number, speed = 500, term: Term = fine): Instr => ({ t: 'MOVE', m: 'L', pos: { k: 'P', n }, speed, unit: 'mm/sec', term })

// ---------- text, as on the pendant ----------

export interface TextCtx {
  /** comments of position registers */
  prComment?: (n: number) => string | undefined
  rComment?: (n: number) => string | undefined
}

const fmtNum = (v: number) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 1000) / 1000))
const withC = (s: string, c?: string) => (c ? `${s}:${c}` : s)

export function operandText(o: Operand, ctx: TextCtx = {}): string {
  switch (o.k) {
    case 'num': return fmtNum(o.v)
    case 'R': return `R[${withC(String(o.n), ctx.rComment?.(o.n))}]`
    case 'io': return `${o.io}[${o.n}]`
    case 'ON': return 'ON'
    case 'OFF': return 'OFF'
    case 'PRe': return `PR[${o.n},${o.i}]`
    case 'TIMER': return `TIMER[${o.n}]`
  }
}

export const exprText = (e: Expr, ctx?: TextCtx) =>
  operandText(e.first, ctx) + e.rest.map(([op, o]) => (op === 'DIV' || op === 'MOD' ? ` ${op} ` : op) + operandText(o, ctx)).join('')

export function condText(c: Cond, ctx?: TextCtx): string {
  const parts = c.items.map(i => `${operandText(i.l, ctx)}${i.op}${operandText(i.r, ctx)}`)
  return parts.length > 1 ? `(${parts.join(` ${c.join} `)})` : parts[0] ?? ''
}

export const actionText = (a: Action) => (a.k === 'JMP' ? `JMP LBL[${a.lbl}]` : `CALL ${a.prog}`)

export function posOperandText(p: PosOperand, ctx: TextCtx = {}): string {
  switch (p.k) {
    case 'P': return `P[${p.n}]`
    case 'PR': return `PR[${withC(String(p.n), ctx.prComment?.(p.n))}]`
    case 'LPOS': return 'LPOS'
    case 'JPOS': return 'JPOS'
  }
}

export function speedText(v: number, unit: SpeedUnit): string {
  if (unit === '%') return `${fmtNum(v)}%`
  if (unit === 'sec') return `${v.toFixed(1)}sec`
  return `${fmtNum(v)}${unit}`
}

export const termText = (t: Term) => (t.k === 'FINE' ? 'FINE' : `CNT${t.v}`)

export function instrText(i: Instr, prog?: Program, ctx: TextCtx = {}): string {
  switch (i.t) {
    case 'EMPTY': return ''
    case 'REM': return `!${i.text}`
    case 'MOVE': {
      const pos = i.pos.k === 'P'
        ? `P[${withC(String(i.pos.n), prog?.points[i.pos.n]?.comment)}]`
        : `PR[${withC(String(i.pos.n), ctx.prComment?.(i.pos.n))}]`
      let s = `${i.m} ${pos} ${speedText(i.speed, i.unit)} ${termText(i.term)}`
      if (i.offset !== undefined) s += i.offset === 'COND' ? ' Offset' : ` Offset,PR[${i.offset}]`
      if (i.toolOffset !== undefined) s += i.toolOffset === 'COND' ? ' Tool_Offset' : ` Tool_Offset,PR[${i.toolOffset}]`
      return s
    }
    case 'WAIT_T': return i.v.k === 'num' ? `WAIT ${i.v.v.toFixed(2)}(sec)` : `WAIT ${operandText(i.v, ctx)}`
    case 'WAIT_C': return `WAIT ${condText(i.cond, ctx)}${i.timeoutLbl !== undefined ? ` TIMEOUT,LBL[${i.timeoutLbl}]` : ''}`
    case 'IO': {
      const v = typeof i.v === 'string' ? i.v : 'pulse' in i.v ? `PULSE,${i.v.pulse.toFixed(1)}sec` : operandText(i.v, ctx)
      return `${i.io}[${i.n}]=${v}`
    }
    case 'R': return `R[${withC(String(i.n), ctx.rComment?.(i.n))}]=${exprText(i.e, ctx)}`
    case 'PR': return `PR[${withC(String(i.n), ctx.prComment?.(i.n))}]=${posOperandText(i.a, ctx)}${i.op && i.b ? i.op + posOperandText(i.b, ctx) : ''}`
    case 'PRe': return `PR[${i.n},${i.i}]=${exprText(i.e, ctx)}`
    case 'LBL': return `LBL[${withC(String(i.n), i.c)}]`
    case 'JMP': return `JMP LBL[${i.n}]`
    case 'IF': return `IF ${condText(i.cond, ctx)},${actionText(i.act)}`
    case 'SELECT': return `SELECT R[${i.reg}]=${fmtNum(i.v)},${actionText(i.act)}`
    case 'CASE': return `       =${fmtNum(i.v)},${actionText(i.act)}`
    case 'ELSE': return `       ELSE,${actionText(i.act)}`
    case 'CALL': return `CALL ${i.prog}`
    case 'FOR': return `FOR R[${i.reg}]=${operandText(i.from, ctx)} ${i.down ? 'DOWNTO' : 'TO'} ${operandText(i.to, ctx)}`
    case 'ENDFOR': return 'ENDFOR'
    case 'UFRAME_NUM': return `UFRAME_NUM=${i.v}`
    case 'UTOOL_NUM': return `UTOOL_NUM=${i.v}`
    case 'PAYLOAD': return `PAYLOAD[${i.n}]`
    case 'OFFSET_COND': return `OFFSET CONDITION PR[${i.pr}]`
    case 'TOOL_OFFSET_COND': return `TOOL_OFFSET CONDITION PR[${i.pr}]`
    case 'TIMER': return `TIMER[${i.n}]=${i.op}`
    case 'MESSAGE': return `MESSAGE[${i.text}]`
    case 'PAUSE': return 'PAUSE'
    case 'ABORT': return 'ABORT'
    case 'END': return 'END'
  }
}

/** Whole program as text with line numbers, like the EDIT screen */
export function programText(p: Program, ctx?: TextCtx): string[] {
  const out = p.lines.map((l, i) => `${String(i + 1).padStart(4)}:  ${instrText(l, p, ctx)}${l.t === 'EMPTY' || l.t === 'LBL' || l.t === 'REM' || l.t === 'CASE' || l.t === 'ELSE' ? '' : ' ;'}`)
  out.push('[End]')
  return out
}

export const isMotion = (i: Instr | undefined): i is Extract<Instr, { t: 'MOVE' }> => i?.t === 'MOVE'

/** Point numbers used by the program's motion lines */
export function usedPoints(p: Program): number[] {
  const s = new Set<number>()
  for (const l of p.lines) if (l.t === 'MOVE' && l.pos.k === 'P') s.add(l.pos.n)
  return [...s].sort((a, b) => a - b)
}

/** Next free point number, like FANUC when recording a new point */
export function nextPointNumber(p: Program): number {
  const used = new Set([...usedPoints(p), ...Object.keys(p.points).map(Number)])
  let n = 1
  while (used.has(n)) n++
  return n
}

/** Find the line of the ENDFOR that closes the FOR at `line` (or -1) */
export function matchEndfor(p: Program, line: number): number {
  let depth = 0
  for (let i = line; i < p.lines.length; i++) {
    if (p.lines[i].t === 'FOR') depth++
    else if (p.lines[i].t === 'ENDFOR' && --depth === 0) return i
  }
  return -1
}

/** Find the line of the FOR that the ENDFOR at `line` closes (or -1) */
export function matchFor(p: Program, line: number): number {
  let depth = 0
  for (let i = line; i >= 0; i--) {
    if (p.lines[i].t === 'ENDFOR') depth++
    else if (p.lines[i].t === 'FOR' && --depth === 0) return i
  }
  return -1
}

export const clonePosition = (p: Position): Position =>
  p.kind === 'cart' ? { ...p, pose: { ...p.pose } } : { ...p, j: [...p.j] as Joints }

export const cloneProgram = (p: Program): Program => ({
  name: p.name, comment: p.comment,
  lines: JSON.parse(JSON.stringify(p.lines)) as Instr[],
  points: Object.fromEntries(Object.entries(p.points).map(([k, v]) => [k, { ...v, pos: v.pos ? clonePosition(v.pos) : null }]))
})
