// Runs a lesson or challenge in the simulation: start state, solution actions, checks. Pure TS.
import type { Controller, JogKey, Key } from '../engine'
import type { Act, Ctx, Snapshot } from '../content/types'
import { type Cell, makeCell } from '../sim/cell'
import { Pendant } from '../engine'

export const TICK_MS = 20

export function snapshot(c: Controller): Snapshot {
  return { joints: [...c.joints], tcp: c.tcpWorldPose(), raised: c.stats.raised.length, time: c.time }
}

/** A fresh cell with the controller ready in T1: pendant ON, Deadman released (like a real start) */
export function makeCtx(cellId: string): Ctx {
  const cell: Cell = makeCell(cellId)
  const tp = new Pendant(cell.c)
  cell.tick(TICK_MS)
  return { cell, c: cell.c, tp, start: snapshot(cell.c) }
}

export function beginStep(x: Ctx, setup?: (x: Ctx) => void) {
  setup?.(x)
  x.cell.tick(TICK_MS)
  x.start = snapshot(x.c)
}

const JOG_NAMES: Record<string, string> = { '1': 'J1 / X', '2': 'J2 / Y', '3': 'J3 / Z', '4': 'J4 / W', '5': 'J5 / P', '6': 'J6 / R' }
const KEY_NAMES: Partial<Record<Key, string>> = { 'OVR+': '+%', 'OVR-': '-%', UP: 'стрелка вверх', DOWN: 'стрелка вниз', LEFT: 'стрелка влево', RIGHT: 'стрелка вправо', IO: 'I/O' }
export const keyName = (k: Key) => KEY_NAMES[k] ?? k
export const jogName = (k: JogKey) => `${k[2]}${JOG_NAMES[k[1]]}`

/** One action as a short Russian instruction */
export function actText(a: Act): string {
  switch (a.a) {
    case 'tap': return `Нажми ${a.keys.map(keyName).join(', ')}`
    case 'hold': return `Нажми и держи ${keyName(a.key)}`
    case 'release': return `Отпусти ${keyName(a.key)}`
    case 'deadman': return a.d === 'enabled' ? 'Держи Deadman в среднем положении' : a.d === 'released' ? 'Отпусти Deadman' : 'Зажми Deadman до упора'
    case 'mode': return `Поверни ключ на шкафу в ${a.m}`
    case 'tp': return `Переключатель на пульте в TP ${a.on ? 'ON' : 'OFF'}`
    case 'estop': return `${a.on ? 'Нажми' : 'Вытяни'} Not-Halt ${a.where === 'tp' ? 'на пульте' : 'на шкафу'}`
    case 'door': return a.open ? 'Открой Schutztür' : 'Закрой Schutztür'
    case 'type': return `Набери ${a.text}`
    case 'wait': return `Подожди ${(a.ms / 1000).toFixed(1)} с`
    case 'jog': return a.say ?? `Держи SHIFT и ${jogName(a.key)}${a.ms ? ` примерно ${(a.ms / 1000).toFixed(1)} с` : ''}`
  }
}

/** Keys and switches a solution needs, for the second hint */
export function actKeys(acts: Act[]): string[] {
  const s = new Set<string>()
  for (const a of acts) {
    if (a.a === 'tap') a.keys.forEach(k => s.add(/^[0-9.\-]$/.test(k) ? 'цифры' : keyName(k)))
    else if (a.a === 'hold' || a.a === 'release') s.add(keyName(a.key))
    else if (a.a === 'jog') { s.add('SHIFT'); s.add(jogName(a.key)) }
    else if (a.a === 'deadman') s.add('Deadman')
    else if (a.a === 'mode') s.add('ключ режима')
    else if (a.a === 'tp') s.add('TP ON/OFF')
    else if (a.a === 'estop') s.add('Not-Halt')
    else if (a.a === 'door') s.add('Schutztür')
    else if (a.a === 'type') s.add('буквы')
  }
  return [...s]
}

/** Apply one action at once (instant part) and return how long it runs in ms */
export function* actSteps(x: Ctx, a: Act): Generator<void, void, void> {
  const { c, tp, cell } = x
  switch (a.a) {
    case 'tap': for (const k of a.keys) { tp.tap(k); yield } return
    case 'hold': tp.press(a.key); return
    case 'release': tp.release(a.key); return
    case 'deadman': c.setDeadman(a.d); return
    case 'mode': c.setMode(a.m); return
    case 'tp': c.setTp(a.on); return
    case 'estop': if (a.where === 'tp') c.estopTP = a.on; else c.estopCabinet = a.on; return
    case 'door': cell.setDoor(a.open); return
    case 'type': tp.typeText(a.text); return
    case 'wait': for (let t = 0; t < a.ms; t += TICK_MS) { cell.tick(TICK_MS); yield } return
    case 'jog': {
      // playing a solution: the hand on the Deadman is part of it
      if (c.deadman !== 'enabled') { c.setDeadman('enabled'); c.tick(TICK_MS); c.reset() }
      tp.press('SHIFT')
      tp.press(a.key)
      const limit = a.ms ?? 60000
      for (let t = 0; t < limit; t += TICK_MS) {
        if (a.until?.(c)) break
        cell.tick(TICK_MS)
        yield
      }
      tp.release(a.key)
      tp.release('SHIFT')
      return
    }
  }
}

/** Run a whole solution right away (tests) */
export function runActs(x: Ctx, acts: Act[]) {
  for (const a of acts) {
    for (const _ of actSteps(x, a)) void _
    x.cell.tick(TICK_MS)
  }
}
