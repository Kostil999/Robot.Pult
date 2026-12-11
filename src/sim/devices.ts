// Devices of a cell: parts (Karton), Greifer (Finger or Vakuum), Band with Lichtschranke and feeder, Palette,
// and a simple partner SPS. Pure TS. The Cell calls step() every tick.

import { type Controller, type Vec3, type Xform, add, apply, compose, inverse, poseToXform, rotZ, scale, sub, atan2d, type Pose } from '../engine'

export interface Part {
  id: number
  /** centre of the bottom face, world mm */
  pos: Vec3
  /** size x y z, mm */
  size: Vec3
  /** rotation about z, degrees */
  rz: number
  state: 'band' | 'held' | 'loose'
  /** distance along the band (state 'band') */
  s?: number
  /** fell from more than 30 mm */
  dropped?: boolean
  color?: string
  /** a Zwischenlage (thin sheet) instead of a Karton */
  sheet?: boolean
}

export interface GripDef {
  type: 'finger' | 'vacuum'
  /** DO that closes the fingers or switches the vacuum on */
  doOn: number
  /** finger: DO that opens (if missing, the fingers open when doOn is OFF) */
  doOff?: number
  /** finger: DI closed / DI open */
  diClosed?: number
  diOpen?: number
  /** DI: part in the Greifer (finger) or vacuum OK (vacuum) */
  diPart: number
  /** how long the fingers or the vacuum take, ms */
  time?: number
}

export interface BandDef {
  /** start and end of the conveying line (centre of the belt, top surface), world mm */
  from: Vec3
  to: Vec3
  width: number
  speed: number
  /** DO that runs the band; without it the band runs on its own (the SPS runs it) */
  runDO?: number
  /** Lichtschranke: distance from the band end (mm) and its DI */
  ls?: { at: number; di: number }
  /** new parts at the start every `every` ms, `count` in total (0 = endless) */
  feed?: { every: number; count: number; size: Vec3 }
}

export interface PaletteDef {
  id: string
  name: string
  /** corner of the loading surface (min x, min y, top z), world mm */
  origin: Vec3
  cols: number
  rows: number
  layers: number
  /** distance between slots in x and y, mm */
  pitch: [number, number]
  /** part height per layer, mm */
  layerH: number
  /** DI "Palette voll" set by the SPS and DO the robot uses to say "Palette fertig" */
  sps?: { diFull?: number; doDone?: number; diPresent?: number }
  /** a Zwischenlage (sheet) every layer: the stack height grows by this much per sheet */
  sheetH?: number
}

/** Partner SPS behaviour, configured per cell */
export interface SpsDef {
  /** keep *IMSTP, *HOLD, *SFSPD and ENBL on, like a running line */
  uopReady?: boolean
  /** DI the SPS sets when a part waits at the Lichtschranke and the band has stopped ("Teil bereit") */
  diPartReady?: number
  /** DO the robot sets after taking the part ("Teil genommen"); the SPS then clears diPartReady */
  doTaken?: number
  /** DI "Band läuft" */
  diBandRun?: number
}

const sizeHalf = (p: Part) => p.size[0] / 2

export interface DevState {
  parts: Part[]
  nextId: number
  /** finger: 0 open .. 1 closed; vacuum: 0 off .. 1 on */
  grip: number
  gripTarget: number
  held: Part | null
  /** part frame relative to the Greifer tip */
  heldRel: Xform | null
  fed: number
  feedT: number
  bandRunning: boolean
  /** messages for the trainer (Russian) */
  events: string[]
  stats: { picked: number; placed: number; dropped: number; sheets: number }
  /** sheets (Zwischenlagen) lying on each palette: count per palette id */
  sheets: Record<string, number>
  /** palette exchanged by the SPS, counts */
  palettesDone: number
  swapT: number
}

export function freshDevState(): DevState {
  return {
    parts: [], nextId: 1, grip: 0, gripTarget: 0, held: null, heldRel: null, fed: 0, feedT: 0, bandRunning: false,
    events: [], stats: { picked: 0, placed: 0, dropped: 0, sheets: 0 }, sheets: {}, palettesDone: 0, swapT: 0
  }
}

export function bandLength(b: BandDef) { return Math.hypot(b.to[0] - b.from[0], b.to[1] - b.from[1]) }
function bandDir(b: BandDef): Vec3 { const l = bandLength(b); return [(b.to[0] - b.from[0]) / l, (b.to[1] - b.from[1]) / l, 0] }
export const bandPoint = (b: BandDef, s: number): Vec3 => add(b.from, scale(bandDir(b), s))
export const bandRz = (b: BandDef) => atan2d(b.to[1] - b.from[1], b.to[0] - b.from[0])

/** Slot centre (bottom of the part) on a palette, index from 0, layer from 0 */
export function slotPos(p: PaletteDef, i: number, layer = 0, sheets = 0): Vec3 {
  const cx = i % p.cols, cy = Math.floor(i / p.cols)
  return [p.origin[0] + p.pitch[0] * (cx + 0.5), p.origin[1] + p.pitch[1] * (cy + 0.5), p.origin[2] + layer * p.layerH + sheets * (p.sheetH ?? 0)]
}

export interface DevicesDef { grip?: GripDef; band?: BandDef; palettes?: PaletteDef[]; sps?: SpsDef; parts?: Omit<Part, 'id' | 'state'>[] }

/** Tip of the Greifer as a frame (world) */
export type TipFn = () => Xform

/** surface height under a point: tables, band, palettes and parts below */
export type SupportFn = (at: Vec3, self: Part) => number

export class Devices {
  def: DevicesDef
  st: DevState
  constructor(def: DevicesDef) {
    this.def = def
    this.st = freshDevState()
    for (const p of def.parts ?? []) this.st.parts.push({ ...p, pos: [...p.pos] as Vec3, size: [...p.size] as Vec3, id: this.st.nextId++, state: 'loose' })
  }

  /** Lichtschranke covered */
  lsCovered(): boolean {
    const b = this.def.band
    if (!b?.ls) return false
    const sLs = bandLength(b) - b.ls.at
    return this.st.parts.some(p => p.state === 'band' && Math.abs((p.s ?? 0) - sLs) < sizeHalf(p))
  }

  /** the first part on the band stands at the end stop */
  partAtEnd(): Part | null {
    const b = this.def.band
    if (!b) return null
    const end = bandLength(b)
    return this.st.parts.find(p => p.state === 'band' && (p.s ?? 0) >= end - sizeHalf(p) - 0.5) ?? null
  }

  /** parts lying in slots of a palette (by xy within 20 mm, any height) */
  onPalette(pid: string): Part[] {
    const p = this.def.palettes?.find(x => x.id === pid)
    if (!p) return []
    return this.st.parts.filter(x => x.state === 'loose' && !x.dropped &&
      x.pos[0] > p.origin[0] && x.pos[0] < p.origin[0] + p.pitch[0] * p.cols &&
      x.pos[1] > p.origin[1] && x.pos[1] < p.origin[1] + p.pitch[1] * p.rows)
  }

  /** count of slot positions filled correctly (within 15 mm in xy and z) per layer */
  slotsFilled(pid: string): number {
    const p = this.def.palettes?.find(x => x.id === pid)
    if (!p) return 0
    const parts = this.onPalette(pid).filter(x => !x.sheet)
    let n = 0
    for (let l = 0; l < p.layers; l++) {
      for (let i = 0; i < p.cols * p.rows; i++) {
        const sp = slotPos(p, i, l, l)
        const sp0 = slotPos(p, i, l, 0)
        if (parts.some(x => Math.hypot(x.pos[0] - sp[0], x.pos[1] - sp[1]) < 15 && (Math.abs(x.pos[2] - sp[2]) < 15 || Math.abs(x.pos[2] - sp0[2]) < 15))) n++
      }
    }
    return n
  }

  spawn(b: BandDef, size: Vec3) {
    const s = size[0] / 2
    this.st.parts.push({ id: this.st.nextId++, pos: bandPoint(b, s), size: [...size] as Vec3, rz: bandRz(b), state: 'band', s, color: '#c79a5b' })
  }

  step(c: Controller, dt: number, tip: TipFn, support: SupportFn) {
    const st = this.st
    const g = this.def.grip
    // ---- Greifer ----
    if (g) {
      if (g.type === 'vacuum') st.gripTarget = c.DO[g.doOn] ? 1 : 0
      else if (g.doOff) {
        if (c.DO[g.doOn] && !c.DO[g.doOff]) st.gripTarget = 1
        if (c.DO[g.doOff] && !c.DO[g.doOn]) st.gripTarget = 0
      } else st.gripTarget = c.DO[g.doOn] ? 1 : 0
      const rate = dt / (g.time ?? (g.type === 'vacuum' ? 200 : 400))
      const before = st.grip
      st.grip = st.gripTarget > st.grip ? Math.min(1, st.grip + rate) : st.gripTarget < st.grip ? Math.max(0, st.grip - rate) : st.grip
      const t = tip()
      // grab when fully closed / vacuum built up
      if (!st.held && st.grip >= 1 && (before < 1 || g.type === 'vacuum')) {
        const tp = t.p
        // the top one of a stack
        const cand = st.parts.filter(p => p.state !== 'held').sort((a, b) => b.pos[2] - a.pos[2]).find(p =>
          Math.hypot(p.pos[0] - tp[0], p.pos[1] - tp[1]) < (g.type === 'vacuum' ? 40 : 20) &&
          tp[2] - (p.pos[2] + p.size[2]) < (g.type === 'vacuum' ? 5 : -p.size[2] * 0.2 + 25) &&
          tp[2] - (p.pos[2] + p.size[2]) > -(g.type === 'vacuum' ? 15 : p.size[2] * 0.8))
        if (cand) {
          if (g.type === 'finger' && before >= 1) { /* closed earlier over nothing: no grab */ }
          else {
            st.held = cand
            st.heldRel = compose(inverse(t), { R: rotZ(cand.rz), p: cand.pos })
            cand.state = 'held'
            cand.s = undefined
            cand.dropped = false
            st.stats.picked++
          }
        }
      }
      // release
      if (st.held && st.grip < (g.type === 'vacuum' ? 0.5 : 0.7)) {
        const p = st.held
        st.held = null
        st.heldRel = null
        p.state = 'loose'
        const sz = support(p.pos, p)
        if (p.pos[2] - sz > 30) {
          p.dropped = true
          st.stats.dropped++
          st.events.push('Teil fallen gelassen: Greifer открыт слишком высоко')
        }
        p.pos = [p.pos[0], p.pos[1], sz]
        // onto the band again?
        const b = this.def.band
        if (b && !p.dropped) {
          const d = bandDir(b)
          const rel = sub(p.pos, b.from)
          const s = rel[0] * d[0] + rel[1] * d[1]
          const off = Math.abs(rel[0] * d[1] - rel[1] * d[0])
          if (s > 0 && s < bandLength(b) && off < b.width / 2 && Math.abs(sz - b.from[2]) < 2) { p.state = 'band'; p.s = s }
        }
        if (p.state === 'loose' && !p.dropped) st.stats.placed++
      }
      if (st.held && st.heldRel) {
        const x = compose(tip(), st.heldRel)
        st.held.pos = x.p
        st.held.rz = atan2d(x.R[3], x.R[0])
      }
      // signals
      if (g.type === 'finger') {
        if (g.diClosed) c.DI[g.diClosed] = st.grip >= 1
        if (g.diOpen) c.DI[g.diOpen] = st.grip <= 0
        c.DI[g.diPart] = !!st.held && st.grip >= 1
      } else c.DI[g.diPart] = !!st.held && st.grip >= 1
    }

    // ---- Band ----
    const b = this.def.band
    if (b) {
      st.bandRunning = b.runDO ? !!c.DO[b.runDO] : true
      const len = bandLength(b)
      if (st.bandRunning) {
        const on = st.parts.filter(p => p.state === 'band').sort((x, y) => (y.s ?? 0) - (x.s ?? 0))
        let limit = len
        for (const p of on) {
          const half = sizeHalf(p)
          const s = Math.min((p.s ?? 0) + b.speed * dt / 1000, limit - half)
          p.s = Math.max(p.s ?? 0, s)
          p.pos = bandPoint(b, p.s)
          limit = p.s - half - 2
        }
        if (b.feed && (b.feed.count === 0 || st.fed < b.feed.count)) {
          st.feedT += dt
          const free = on.every(p => (p.s ?? 0) - sizeHalf(p) > b.feed!.size[0] + 10)
          if (st.feedT >= b.feed.every && free) { st.feedT = 0; st.fed++; this.spawn(b, b.feed.size) }
        }
      }
      if (b.ls) c.DI[b.ls.di] = this.lsCovered()
    }

    // ---- SPS partner ----
    const sps = this.def.sps
    if (sps) {
      if (sps.uopReady) for (const n of [1, 2, 3, 8]) c.UI[n] = true
      if (sps.diBandRun) c.DI[sps.diBandRun] = st.bandRunning
      if (sps.diPartReady) {
        const ready = !!this.partAtEnd()
        if (sps.doTaken && c.DO[sps.doTaken]) c.DI[sps.diPartReady] = false
        else c.DI[sps.diPartReady] = ready
      }
    }
    for (const p of this.def.palettes ?? []) {
      if (!p.sps) continue
      const full = this.slotsFilled(p.id) >= p.cols * p.rows * p.layers
      if (p.sps.diFull) c.DI[p.sps.diFull] = full
      if (p.sps.diPresent) c.DI[p.sps.diPresent] = st.swapT <= 0
      // robot reports "Palette fertig": the SPS takes the palette away and brings an empty one
      if (p.sps.doDone && c.DO[p.sps.doDone] && st.swapT <= 0 && this.onPalette(p.id).length) {
        st.swapT = 2000
      }
      if (st.swapT > 0) {
        st.swapT -= dt
        if (st.swapT <= 0) {
          const gone = new Set(this.onPalette(p.id).map(x => x.id))
          st.parts = st.parts.filter(x => !gone.has(x.id))
          st.sheets[p.id] = 0
          st.palettesDone++
          st.events.push(`SPS: ${p.name} gewechselt, новая пустая Palette`)
        }
      }
    }
  }
}

/** helper for content: a pose of the Greifer tip above a point, tool down */
export const above = (at: Vec3, dz: number, r = 0): Pose => ({ x: at[0], y: at[1], z: at[2] + dz, w: 180, p: 0, r })

export const tipOf = (flange: Xform, gripper: Pose): Xform => compose(flange, poseToXform(gripper))
export { apply }
