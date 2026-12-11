// TP editor on the pendant: the editable fields of each line, the INST menu templates and EDCMD. Pure TS.
// A field is a part of the line text that the cursor can stand on: a number to type, a choice (F4 [CHOICE]) or text.

import type { Action, Cmp, Instr, Operand, PosOperand, Program, SpeedUnit } from './tp'
import { instrText } from './tp'

export interface Field {
  /** the text of this field as it appears in the line */
  show: string
  kind: 'num' | 'choice' | 'text'
  /** choices for kind 'choice' */
  choices?: string[]
  /** current choice index */
  current?: number
  set: (v: number | string) => void
  /** a choice picked from the list (when it differs from typing a value into the field) */
  pick?: (i: number) => void
}

const OPERAND_KINDS = ['Constant', 'R[ ]', 'DI[ ]', 'DO[ ]', 'RI[ ]', 'RO[ ]', 'UI[ ]', 'UO[ ]', 'TIMER[ ]', 'ON', 'OFF'] as const

function operandKind(o: Operand): number {
  switch (o.k) {
    case 'num': return 0
    case 'R': return 1
    case 'io': return { DI: 2, DO: 3, RI: 4, RO: 5, UI: 6, UO: 7 }[o.io]
    case 'TIMER': return 8
    case 'ON': return 9
    case 'OFF': return 10
    case 'PRe': return 1
  }
}

function operandOfKind(i: number, n = 1): Operand {
  switch (i) {
    case 0: return { k: 'num', v: n }
    case 1: return { k: 'R', n }
    case 2: return { k: 'io', io: 'DI', n }
    case 3: return { k: 'io', io: 'DO', n }
    case 4: return { k: 'io', io: 'RI', n }
    case 5: return { k: 'io', io: 'RO', n }
    case 6: return { k: 'io', io: 'UI', n }
    case 7: return { k: 'io', io: 'UO', n }
    case 8: return { k: 'TIMER', n }
    case 9: return { k: 'ON' }
    default: return { k: 'OFF' }
  }
}

const fmt = (v: number) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 1000) / 1000))
const int = (v: number | string) => Math.max(0, Math.round(Number(v)))

/** Fields for an operand stored at holder[key]: its kind (choice) and its number or value */
function operandFields(get: () => Operand, put: (o: Operand) => void): Field[] {
  const o = get()
  const out: Field[] = []
  const kindShow = o.k === 'num' ? fmt(o.v) : o.k === 'ON' || o.k === 'OFF' ? o.k : o.k === 'R' ? 'R[' : o.k === 'io' ? `${o.io}[` : o.k === 'TIMER' ? 'TIMER[' : 'PR['
  out.push({
    show: kindShow, kind: 'choice', choices: [...OPERAND_KINDS], current: operandKind(o),
    set: v => put(operandOfKind(Number(v)))
  })
  if (o.k === 'num') {
    // a constant: typing changes the number, the choice list changes the kind
    const pick = out[0].set
    out[0] = { ...out[0], kind: 'num', set: v => { if (Number.isFinite(Number(v))) put({ k: 'num', v: Number(v) }) }, pick: i => pick(i) }
  }
  if (o.k === 'R' || o.k === 'io' || o.k === 'TIMER') out.push({ show: String(o.n), kind: 'num', set: v => put({ ...o, n: int(v) } as Operand) })
  return out
}

const OPS = ['=', '<>', '<', '>', '<=', '>='] as const
const ARITH = ['+', '-', '*', '/', 'DIV', 'MOD'] as const

function condFields(items: Cmp[]): Field[] {
  const out: Field[] = []
  items.forEach(c => {
    out.push(...operandFields(() => c.l, o => { c.l = o }))
    out.push({ show: c.op, kind: 'choice', choices: [...OPS], current: OPS.indexOf(c.op), set: v => { c.op = OPS[Number(v)] } })
    out.push(...operandFields(() => c.r, o => { c.r = o }))
  })
  return out
}

function actionFields(get: () => Action, put: (a: Action) => void, programs: string[]): Field[] {
  const a = get()
  const out: Field[] = [{
    show: a.k === 'JMP' ? 'JMP' : 'CALL', kind: 'choice', choices: ['JMP LBL[ ]', 'CALL program'], current: a.k === 'JMP' ? 0 : 1,
    set: v => put(Number(v) === 0 ? { k: 'JMP', lbl: 1 } : { k: 'CALL', prog: programs[0] ?? '' })
  }]
  if (a.k === 'JMP') out.push({ show: String(a.lbl), kind: 'num', set: v => put({ k: 'JMP', lbl: int(v) }) })
  else out.push({ show: a.prog || '...', kind: 'choice', choices: programs, current: programs.indexOf(a.prog), set: v => put({ k: 'CALL', prog: programs[Number(v)] ?? '' }) })
  return out
}

const POS_KINDS = ['LPOS', 'JPOS', 'P[ ]', 'PR[ ]'] as const
function posOperandFields(get: () => PosOperand, put: (p: PosOperand) => void): Field[] {
  const p = get()
  const idx = p.k === 'LPOS' ? 0 : p.k === 'JPOS' ? 1 : p.k === 'P' ? 2 : 3
  const out: Field[] = [{
    show: p.k === 'LPOS' || p.k === 'JPOS' ? p.k : `${p.k}[`, kind: 'choice', choices: [...POS_KINDS], current: idx,
    set: v => put([{ k: 'LPOS' }, { k: 'JPOS' }, { k: 'P', n: 1 }, { k: 'PR', n: 1 }][Number(v)] as PosOperand)
  }]
  if (p.k === 'P' || p.k === 'PR') out.push({ show: String(p.n), kind: 'num', set: v => put({ ...p, n: int(v) }) })
  return out
}

const UNITS_J: SpeedUnit[] = ['%', 'sec']
const UNITS_L: SpeedUnit[] = ['mm/sec', 'cm/min', 'sec']
const MOTION_OPTS = ['(нет)', 'Offset', 'Offset,PR[ ]', 'Tool_Offset', 'Tool_Offset,PR[ ]']

/** All editable fields of a line, in the order they appear in its text */
export function fieldsOf(ins: Instr, programs: string[]): Field[] {
  switch (ins.t) {
    case 'EMPTY': case 'END': case 'PAUSE': case 'ABORT': case 'ENDFOR': return []
    case 'REM': return [{ show: '!', kind: 'text', set: v => { ins.text = String(v) } }]
    case 'MESSAGE': return [{ show: ins.text || 'MESSAGE[', kind: 'text', set: v => { ins.text = String(v).slice(0, 24) } }]
    case 'MOVE': {
      const units = ins.m === 'J' ? UNITS_J : UNITS_L
      const out: Field[] = [
        { show: ins.m, kind: 'choice', choices: ['J', 'L'], current: ins.m === 'J' ? 0 : 1, set: v => {
          ins.m = Number(v) === 0 ? 'J' : 'L'
          if (ins.m === 'J' && ins.unit !== '%' && ins.unit !== 'sec') { ins.unit = '%'; ins.speed = Math.min(100, ins.speed) }
          if (ins.m === 'L' && ins.unit === '%') { ins.unit = 'mm/sec'; ins.speed = 100 }
        } },
        { show: ins.pos.k === 'P' ? 'P[' : 'PR[', kind: 'choice', choices: ['P[ ]', 'PR[ ]'], current: ins.pos.k === 'P' ? 0 : 1, set: v => { ins.pos = { k: Number(v) === 0 ? 'P' : 'PR', n: ins.pos.n } } },
        { show: String(ins.pos.n), kind: 'num', set: v => { ins.pos = { ...ins.pos, n: Math.max(1, int(v)) } } },
        { show: ins.unit === 'sec' ? ins.speed.toFixed(1) : fmt(ins.speed), kind: 'num', set: v => {
          const n = Number(v)
          if (!Number.isFinite(n) || n <= 0) return
          ins.speed = ins.unit === '%' ? Math.min(100, n) : ins.unit === 'mm/sec' ? Math.min(2000, n) : n
        } },
        { show: ins.unit, kind: 'choice', choices: units, current: units.indexOf(ins.unit), set: v => { ins.unit = units[Number(v)] ?? ins.unit } },
        { show: ins.term.k === 'FINE' ? 'FINE' : 'CNT', kind: 'choice', choices: ['FINE', 'CNT'], current: ins.term.k === 'FINE' ? 0 : 1, set: v => { ins.term = Number(v) === 0 ? { k: 'FINE' } : { k: 'CNT', v: 100 } } }
      ]
      if (ins.term.k === 'CNT') {
        const t = ins.term
        out.push({ show: String(t.v), kind: 'num', set: v => { t.v = Math.min(100, int(v)) } })
      }
      const optIdx = ins.offset !== undefined ? (ins.offset === 'COND' ? 1 : 2) : ins.toolOffset !== undefined ? (ins.toolOffset === 'COND' ? 3 : 4) : 0
      out.push({ show: optIdx === 0 ? '' : optIdx <= 2 ? 'Offset' : 'Tool_Offset', kind: 'choice', choices: MOTION_OPTS, current: optIdx, set: v => {
        delete ins.offset; delete ins.toolOffset
        const i = Number(v)
        if (i === 1) ins.offset = 'COND'
        if (i === 2) ins.offset = 1
        if (i === 3) ins.toolOffset = 'COND'
        if (i === 4) ins.toolOffset = 1
      } })
      if (typeof ins.offset === 'number') out.push({ show: String(ins.offset), kind: 'num', set: v => { ins.offset = Math.max(1, int(v)) } })
      if (typeof ins.toolOffset === 'number') out.push({ show: String(ins.toolOffset), kind: 'num', set: v => { ins.toolOffset = Math.max(1, int(v)) } })
      return out
    }
    case 'WAIT_T':
      return operandFields(() => ins.v, o => { ins.v = o })
    case 'WAIT_C': {
      const out = condFields(ins.cond.items)
      out.push({ show: ins.timeoutLbl !== undefined ? 'TIMEOUT' : '', kind: 'choice', choices: ['(без TIMEOUT)', 'TIMEOUT,LBL[ ]'], current: ins.timeoutLbl !== undefined ? 1 : 0, set: v => { if (Number(v) === 1) ins.timeoutLbl = 1; else delete ins.timeoutLbl } })
      if (ins.timeoutLbl !== undefined) out.push({ show: String(ins.timeoutLbl), kind: 'num', set: v => { ins.timeoutLbl = int(v) } })
      return out
    }
    case 'IO': {
      const vals = ['ON', 'OFF', 'PULSE', 'R[ ]']
      const cur = typeof ins.v === 'string' ? (ins.v === 'ON' ? 0 : 1) : 'pulse' in ins.v ? 2 : 3
      const out: Field[] = [
        { show: ins.io, kind: 'choice', choices: ['DO', 'RO'], current: ins.io === 'RO' ? 1 : 0, set: v => { ins.io = Number(v) === 1 ? 'RO' : 'DO' } },
        { show: String(ins.n), kind: 'num', set: v => { ins.n = Math.max(1, int(v)) } },
        { show: typeof ins.v === 'string' ? ins.v : 'pulse' in ins.v ? 'PULSE' : 'R[', kind: 'choice', choices: vals, current: cur, set: v => {
          const i = Number(v)
          ins.v = i === 0 ? 'ON' : i === 1 ? 'OFF' : i === 2 ? { pulse: 0.5 } : { k: 'R', n: 1 }
        } }
      ]
      if (typeof ins.v === 'object' && 'pulse' in ins.v) { const pv = ins.v; out.push({ show: pv.pulse.toFixed(1), kind: 'num', set: v => { pv.pulse = Math.max(0.1, Number(v)) } }) }
      else if (typeof ins.v === 'object' && 'k' in ins.v && ins.v.k === 'R') { const rv = ins.v; out.push({ show: String(rv.n), kind: 'num', set: v => { rv.n = int(v) } }) }
      return out
    }
    case 'R': case 'PRe': {
      const out: Field[] = [{ show: String(ins.n), kind: 'num', set: v => { ins.n = Math.max(1, int(v)) } }]
      if (ins.t === 'PRe') out.push({ show: String(ins.i), kind: 'num', set: v => { ins.i = Math.min(6, Math.max(1, int(v))) } })
      out.push(...operandFields(() => ins.e.first, o => { ins.e.first = o }))
      ins.e.rest.forEach((pair, k) => {
        out.push({ show: pair[0], kind: 'choice', choices: [...ARITH, '(убрать)'], current: ARITH.indexOf(pair[0] as typeof ARITH[number]), set: v => {
          const i = Number(v)
          if (i >= ARITH.length) ins.e.rest.splice(k, 1)
          else pair[0] = ARITH[i]
        } })
        out.push(...operandFields(() => pair[1], o => { pair[1] = o }))
      })
      // one more operation at the end
      out.push({ show: '', kind: 'choice', choices: ['(конец)', '+ ...', '- ...', '* ...', '/ ...'], current: 0, set: v => {
        const i = Number(v)
        if (i > 0) ins.e.rest.push([ARITH[i - 1], { k: 'num', v: 1 }])
      } })
      return out
    }
    case 'PR': {
      const out: Field[] = [{ show: String(ins.n), kind: 'num', set: v => { ins.n = Math.max(1, int(v)) } }]
      out.push(...posOperandFields(() => ins.a, p => { ins.a = p }))
      out.push({ show: ins.op ?? '', kind: 'choice', choices: ['(конец)', '+', '-'], current: ins.op === '+' ? 1 : ins.op === '-' ? 2 : 0, set: v => {
        const i = Number(v)
        if (i === 0) { delete ins.op; delete ins.b } else { ins.op = i === 1 ? '+' : '-'; ins.b = ins.b ?? { k: 'PR', n: 1 } }
      } })
      if (ins.b) out.push(...posOperandFields(() => ins.b!, p => { ins.b = p }))
      return out
    }
    case 'LBL': return [{ show: String(ins.n), kind: 'num', set: v => { ins.n = int(v) } }, { show: ins.c ?? '', kind: 'text', set: v => { ins.c = String(v).slice(0, 16) || undefined } }]
    case 'JMP': return [{ show: String(ins.n), kind: 'num', set: v => { ins.n = int(v) } }]
    case 'IF': {
      const out = condFields(ins.cond.items)
      if (ins.cond.items.length > 1) out.push({ show: ins.cond.join, kind: 'choice', choices: ['AND', 'OR'], current: ins.cond.join === 'AND' ? 0 : 1, set: v => { ins.cond.join = Number(v) === 0 ? 'AND' : 'OR' } })
      out.push(...actionFields(() => ins.act, a => { ins.act = a }, programs))
      return out
    }
    case 'SELECT': return [
      { show: String(ins.reg), kind: 'num', set: v => { ins.reg = Math.max(1, int(v)) } },
      { show: fmt(ins.v), kind: 'num', set: v => { ins.v = Number(v) } },
      ...actionFields(() => ins.act, a => { ins.act = a }, programs)
    ]
    case 'CASE': return [{ show: fmt(ins.v), kind: 'num', set: v => { ins.v = Number(v) } }, ...actionFields(() => ins.act, a => { ins.act = a }, programs)]
    case 'ELSE': return actionFields(() => ins.act, a => { ins.act = a }, programs)
    case 'CALL': return [{ show: ins.prog || '...', kind: 'choice', choices: programs, current: programs.indexOf(ins.prog), set: v => { ins.prog = programs[Number(v)] ?? ins.prog } }]
    case 'FOR': return [
      { show: String(ins.reg), kind: 'num', set: v => { ins.reg = Math.max(1, int(v)) } },
      ...operandFields(() => ins.from, o => { ins.from = o }),
      { show: ins.down ? 'DOWNTO' : 'TO', kind: 'choice', choices: ['TO', 'DOWNTO'], current: ins.down ? 1 : 0, set: v => { ins.down = Number(v) === 1 } },
      ...operandFields(() => ins.to, o => { ins.to = o })
    ]
    case 'UFRAME_NUM': case 'UTOOL_NUM': return [{ show: String(ins.v), kind: 'num', set: v => { ins.v = Math.min(ins.t === 'UFRAME_NUM' ? 9 : 10, int(v)) } }]
    case 'PAYLOAD': return [{ show: String(ins.n), kind: 'num', set: v => { ins.n = Math.min(10, Math.max(1, int(v))) } }]
    case 'OFFSET_COND': case 'TOOL_OFFSET_COND': return [{ show: String(ins.pr), kind: 'num', set: v => { ins.pr = Math.max(1, int(v)) } }]
    case 'TIMER': return [
      { show: String(ins.n), kind: 'num', set: v => { ins.n = Math.min(10, Math.max(1, int(v))) } },
      { show: ins.op, kind: 'choice', choices: ['START', 'STOP', 'RESET'], current: ['START', 'STOP', 'RESET'].indexOf(ins.op), set: v => { ins.op = (['START', 'STOP', 'RESET'] as const)[Number(v)] } }
    ]
  }
}

/** Where each field's text is in the line text (start, end), searched left to right */
export function fieldRanges(text: string, fields: Field[]): [number, number][] {
  const out: [number, number][] = []
  let pos = 0
  for (const f of fields) {
    if (!f.show) { out.push([text.length, text.length]); continue }
    const i = text.indexOf(f.show, pos)
    if (i < 0) { out.push([pos, pos]); continue }
    out.push([i, i + f.show.length])
    pos = i + f.show.length
  }
  return out
}

// ---------- INST menu ----------

export interface InstItem { label: string; make: (programs: string[]) => Instr }
export interface InstCategory { label: string; items: InstItem[] }

const R1: Operand = { k: 'R', n: 1 }
const c1: Operand = { k: 'num', v: 1 }

export const INST_MENU: InstCategory[] = [
  { label: 'Registers', items: [
    { label: 'R[ ]=...', make: () => ({ t: 'R', n: 1, e: { first: { k: 'num', v: 0 }, rest: [] } }) },
    { label: 'R[ ]=R[ ]+...', make: () => ({ t: 'R', n: 1, e: { first: R1, rest: [['+', c1]] } }) },
    { label: 'R[ ]=R[ ]-...', make: () => ({ t: 'R', n: 1, e: { first: R1, rest: [['-', c1]] } }) },
    { label: 'PR[ ]=LPOS', make: () => ({ t: 'PR', n: 1, a: { k: 'LPOS' } }) },
    { label: 'PR[ ]=PR[ ]+PR[ ]', make: () => ({ t: 'PR', n: 1, a: { k: 'PR', n: 1 }, op: '+', b: { k: 'PR', n: 2 } }) },
    { label: 'PR[i,j]=...', make: () => ({ t: 'PRe', n: 1, i: 1, e: { first: { k: 'num', v: 0 }, rest: [] } }) }
  ] },
  { label: 'I/O', items: [
    { label: 'DO[ ]=ON', make: () => ({ t: 'IO', io: 'DO', n: 1, v: 'ON' }) },
    { label: 'DO[ ]=OFF', make: () => ({ t: 'IO', io: 'DO', n: 1, v: 'OFF' }) },
    { label: 'DO[ ]=PULSE', make: () => ({ t: 'IO', io: 'DO', n: 1, v: { pulse: 0.5 } }) },
    { label: 'RO[ ]=ON', make: () => ({ t: 'IO', io: 'RO', n: 1, v: 'ON' }) },
    { label: 'RO[ ]=OFF', make: () => ({ t: 'IO', io: 'RO', n: 1, v: 'OFF' }) }
  ] },
  { label: 'IF/SELECT', items: [
    { label: 'IF R[ ]=...,JMP LBL[ ]', make: () => ({ t: 'IF', cond: { items: [{ l: R1, op: '=', r: c1 }], join: 'AND' }, act: { k: 'JMP', lbl: 1 } }) },
    { label: 'IF DI[ ]=ON,JMP LBL[ ]', make: () => ({ t: 'IF', cond: { items: [{ l: { k: 'io', io: 'DI', n: 1 }, op: '=', r: { k: 'ON' } }], join: 'AND' }, act: { k: 'JMP', lbl: 1 } }) },
    { label: 'IF ... AND ...,JMP', make: () => ({ t: 'IF', cond: { items: [{ l: R1, op: '=', r: c1 }, { l: { k: 'io', io: 'DI', n: 1 }, op: '=', r: { k: 'ON' } }], join: 'AND' }, act: { k: 'JMP', lbl: 1 } }) },
    { label: 'IF R[ ]=...,CALL', make: p => ({ t: 'IF', cond: { items: [{ l: R1, op: '=', r: c1 }], join: 'AND' }, act: { k: 'CALL', prog: p[0] ?? '' } }) },
    { label: 'SELECT R[ ]=...,JMP', make: () => ({ t: 'SELECT', reg: 1, v: 1, act: { k: 'JMP', lbl: 1 } }) },
    { label: '   =...,JMP (CASE)', make: () => ({ t: 'CASE', v: 2, act: { k: 'JMP', lbl: 2 } }) },
    { label: '   ELSE,JMP', make: () => ({ t: 'ELSE', act: { k: 'JMP', lbl: 9 } }) }
  ] },
  { label: 'WAIT', items: [
    { label: 'WAIT (sec)', make: () => ({ t: 'WAIT_T', v: { k: 'num', v: 1 } }) },
    { label: 'WAIT DI[ ]=ON', make: () => ({ t: 'WAIT_C', cond: { items: [{ l: { k: 'io', io: 'DI', n: 1 }, op: '=', r: { k: 'ON' } }], join: 'AND' } }) },
    { label: 'WAIT DI[ ]=OFF', make: () => ({ t: 'WAIT_C', cond: { items: [{ l: { k: 'io', io: 'DI', n: 1 }, op: '=', r: { k: 'OFF' } }], join: 'AND' } }) },
    { label: 'WAIT RI[ ]=ON', make: () => ({ t: 'WAIT_C', cond: { items: [{ l: { k: 'io', io: 'RI', n: 1 }, op: '=', r: { k: 'ON' } }], join: 'AND' } }) },
    { label: 'WAIT R[ ]>=...', make: () => ({ t: 'WAIT_C', cond: { items: [{ l: R1, op: '>=', r: c1 }], join: 'AND' } }) }
  ] },
  { label: 'JMP/LBL', items: [
    { label: 'LBL[ ]', make: () => ({ t: 'LBL', n: 1 }) },
    { label: 'JMP LBL[ ]', make: () => ({ t: 'JMP', n: 1 }) }
  ] },
  { label: 'CALL', items: [{ label: 'CALL program', make: p => ({ t: 'CALL', prog: p[0] ?? '' }) }] },
  { label: 'Payload', items: [{ label: 'PAYLOAD[ ]', make: () => ({ t: 'PAYLOAD', n: 1 }) }] },
  { label: 'Offset/Frames', items: [
    { label: 'OFFSET CONDITION PR[ ]', make: () => ({ t: 'OFFSET_COND', pr: 1 }) },
    { label: 'TOOL_OFFSET CONDITION PR[ ]', make: () => ({ t: 'TOOL_OFFSET_COND', pr: 1 }) },
    { label: 'UFRAME_NUM=...', make: () => ({ t: 'UFRAME_NUM', v: 1 }) },
    { label: 'UTOOL_NUM=...', make: () => ({ t: 'UTOOL_NUM', v: 1 }) }
  ] },
  { label: 'Program control', items: [
    { label: 'PAUSE', make: () => ({ t: 'PAUSE' }) },
    { label: 'ABORT', make: () => ({ t: 'ABORT' }) },
    { label: 'END', make: () => ({ t: 'END' }) }
  ] },
  { label: 'FOR/ENDFOR', items: [
    { label: 'FOR R[ ]=... TO ...', make: () => ({ t: 'FOR', reg: 1, from: { k: 'num', v: 1 }, to: { k: 'num', v: 3 } }) },
    { label: 'ENDFOR', make: () => ({ t: 'ENDFOR' }) }
  ] },
  { label: 'Miscellaneous', items: [
    { label: 'TIMER[ ]=START', make: () => ({ t: 'TIMER', n: 1, op: 'START' }) },
    { label: 'TIMER[ ]=STOP', make: () => ({ t: 'TIMER', n: 1, op: 'STOP' }) },
    { label: 'TIMER[ ]=RESET', make: () => ({ t: 'TIMER', n: 1, op: 'RESET' }) },
    { label: 'MESSAGE[ ]', make: () => ({ t: 'MESSAGE', text: '' }) },
    { label: 'Remark (!)', make: () => ({ t: 'REM', text: '' }) }
  ] }
]

export const EDCMD = ['1 Insert', '2 Delete', '3 Copy/Paste', '4 Renumber', '5 Undo'] as const

/** Renumber the P[] of motion lines in order of appearance, like EDCMD Renumber */
export function renumber(p: Program) {
  const map = new Map<number, number>()
  let next = 1
  for (const l of p.lines) if (l.t === 'MOVE' && l.pos.k === 'P' && !map.has(l.pos.n)) map.set(l.pos.n, next++)
  const pts: Program['points'] = {}
  for (const [o, n] of map) if (p.points[o]) pts[n] = p.points[o]
  for (const l of p.lines) if (l.t === 'MOVE' && l.pos.k === 'P') l.pos = { k: 'P', n: map.get(l.pos.n)! }
  p.points = pts
}

/** Line text of one instruction, for the editor tests */
export const lineText = (ins: Instr, p?: Program) => instrText(ins, p)
