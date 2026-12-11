// A robot cell: floor, fence with Schutztür, tables and obstacles as simple boxes, the robot arm as a chain of
// spheres for the collision check. Pure TS: no DOM. The scene (src/ui/scenes) draws what is here.

import { Controller, type Env, type Joints, type Vec3, type Xform, add, compose, poseToXform, scale, sub, type Pose } from '../engine'
import { Devices, type DevicesDef, type Part } from './devices'

export interface Box {
  id: string
  /** shown in the scene and in the collision message */
  name: string
  min: Vec3
  max: Vec3
  kind: 'fence' | 'table' | 'pallet' | 'post' | 'band' | 'box' | 'door'
  /** collisions ignored (drawn only) */
  ghost?: boolean
}

/** A target shown in the scene: a point the player has to reach */
export interface Marker { id: string; at: Vec3; label?: string; radius?: number }

export interface CellDef {
  id: string
  name: string
  boxes: Box[]
  /** fence area (inside), for drawing; the door is one of the boxes with kind 'door' */
  fence: { min: [number, number]; max: [number, number]; height: number }
  home: Joints
  /** tool frames to preset, index = UTOOL number */
  tools?: Record<number, Pose & { comment?: string }>
  /** user frames to preset, index = UFRAME number */
  frames?: Record<number, Pose & { comment?: string }>
  markers?: Marker[]
  /** the Greifer mounted on the flange (always there, whatever UTOOL is active): its tip relative to the flange */
  gripper?: Pose
  /** Greifer signals, Band, Palette, parts, partner SPS */
  devices?: DevicesDef
  /** comments of signals, shown on the I/O screen */
  io?: Partial<Record<'DI' | 'DO' | 'RI' | 'RO', Record<number, string>>>
}

/** Radii of the arm parts in mm, for the collision spheres */
const R_UPPER = 90
const R_FORE = 70
const R_WRIST = 65
const R_TOOL = 30

/** Distance from a point to a box (0 inside) and the depth inside (positive inside) */
function signedDist(p: Vec3, b: Box): number {
  const dx = Math.max(b.min[0] - p[0], 0, p[0] - b.max[0])
  const dy = Math.max(b.min[1] - p[1], 0, p[1] - b.max[1])
  const dz = Math.max(b.min[2] - p[2], 0, p[2] - b.max[2])
  const out = Math.hypot(dx, dy, dz)
  if (out > 0) return out
  // inside: negative distance to the nearest face
  return -Math.min(p[0] - b.min[0], b.max[0] - p[0], p[1] - b.min[1], b.max[1] - p[1], p[2] - b.min[2], b.max[2] - p[2])
}

export interface Hit { depth: number; what: string }

export class Cell implements Env {
  def: CellDef
  c: Controller
  /** door of the fence open */
  doorOpen = false
  /** what was hit last */
  lastHit = ''
  markers: Marker[]
  dev: Devices

  constructor(def: CellDef, c?: Controller) {
    this.def = def
    this.dev = new Devices(def.devices ?? {})
    this.markers = [...(def.markers ?? [])]
    this.c = c ?? new Controller({ joints: def.home })
    this.c.env = this
    this.c.home = [...def.home] as Joints
    for (const [n, t] of Object.entries(def.tools ?? {})) {
      this.c.utools[Number(n)] = { x: t.x, y: t.y, z: t.z, w: t.w, p: t.p, r: t.r }
      if (t.comment) this.c.frameComments.ut[Number(n)] = t.comment
    }
    for (const [k, list] of Object.entries(def.io ?? {})) {
      for (const [n, t] of Object.entries(list ?? {})) this.c.ioComment[k as 'DI'][Number(n)] = t
    }
    for (const [n, f] of Object.entries(def.frames ?? {})) {
      this.c.uframes[Number(n)] = { x: f.x, y: f.y, z: f.z, w: f.w, p: f.p, r: f.r }
      if (f.comment) this.c.frameComments.uf[Number(n)] = f.comment
    }
  }

  setDoor(open: boolean) {
    this.doorOpen = open
    this.c.fenceOpen = open
  }

  /** Sample spheres along the arm and the tool */
  spheres(c: Controller = this.c): { p: Vec3; r: number }[] {
    const ch = c.chain()
    const out: { p: Vec3; r: number }[] = []
    const seg = (a: Vec3, b: Vec3, r: number, n: number) => {
      for (let i = 0; i <= n; i++) out.push({ p: add(a, scale(sub(b, a), i / n)), r })
    }
    // upper arm from a bit above the shoulder (the base itself is not checked)
    seg(add(ch.shoulder, scale(sub(ch.elbow, ch.shoulder), 0.25)), ch.elbow, R_UPPER, 4)
    seg(ch.elbow, ch.forearm, R_FORE, 1)
    seg(ch.forearm, ch.wrist, R_FORE, 6)
    seg(ch.wrist, ch.flange.p, R_WRIST, 2)
    // the mounted Greifer: from the flange to its tip
    if (this.def.gripper) seg(ch.flange.p, compose(ch.flange, poseToXform(this.def.gripper)).p, R_TOOL, 4)
    // the part in the Greifer
    const h = this.dev.st.held
    if (h && c === this.c) {
      const r = Math.min(h.size[0], h.size[1], h.size[2]) * 0.4
      out.push({ p: add(h.pos, [0, 0, h.size[2] / 2]), r })
    }
    return out
  }

  /** Deepest overlap of the arm with the cell, and what it is */
  hit(c: Controller = this.c): Hit {
    let best: Hit = { depth: 0, what: '' }
    const sph = this.spheres(c)
    for (const s of sph) {
      // floor
      const df = s.r - s.p[2]
      if (df > best.depth) best = { depth: df, what: 'Boden' }
      for (const b of this.def.boxes) {
        if (b.ghost) continue
        if (b.kind === 'door' && this.doorOpen) continue
        const d = s.r - signedDist(s.p, b)
        if (d > best.depth) best = { depth: d, what: b.name }
      }
    }
    return best
  }

  penetration(c: Controller): number {
    const h = this.hit(c)
    if (h.depth > 0) this.lastHit = h.what
    return h.depth
  }

  /** Greifer tip as a frame (world) */
  tip(c: Controller = this.c): Xform {
    const ch = c.chain()
    return this.def.gripper ? compose(ch.flange, poseToXform(this.def.gripper)) : ch.flange
  }

  /** height of the surface under a part (its footprint) or a point: floor, tables, band, palettes and parts */
  support(at: Vec3, self?: Part): number {
    let z = 0
    const hx = self ? self.size[0] / 2 - 1 : 0, hy = self ? self.size[1] / 2 - 1 : 0
    const over = (min: Vec3, max: Vec3) => at[0] + hx >= min[0] && at[0] - hx <= max[0] && at[1] + hy >= min[1] && at[1] - hy <= max[1]
    for (const b of this.def.boxes) {
      if (b.kind === 'fence' || b.kind === 'door' || b.kind === 'post') continue
      if (over(b.min, b.max) && b.max[2] <= at[2] + 1) z = Math.max(z, b.max[2])
    }
    for (const p of this.dev.st.parts) {
      if (p === self || p.state === 'held') continue
      const min: Vec3 = [p.pos[0] - p.size[0] / 2, p.pos[1] - p.size[1] / 2, 0]
      const max: Vec3 = [p.pos[0] + p.size[0] / 2, p.pos[1] + p.size[1] / 2, 0]
      const top = p.pos[2] + p.size[2]
      if (over(min, max) && top <= at[2] + 1) z = Math.max(z, top)
    }
    return z
  }

  afterTick(c: Controller, dt: number) {
    this.dev.step(c, dt, () => this.tip(c), (at, self) => this.support(at, self))
  }

  tick(ms: number) { this.c.tick(ms) }
}

// ---------- cells ----------

const fenceBoxes = (x0: number, y0: number, x1: number, y1: number, h: number, doorFrom: number, doorTo: number): Box[] => {
  const t = 40
  return [
    { id: 'fence-back', name: 'Schutzzaun hinten', kind: 'fence', min: [x0 - t, y0 - t, 0], max: [x0, y1 + t, h] },
    { id: 'fence-left', name: 'Schutzzaun links', kind: 'fence', min: [x0, y1, 0], max: [x1, y1 + t, h] },
    { id: 'fence-right', name: 'Schutzzaun rechts', kind: 'fence', min: [x0, y0 - t, 0], max: [x1, y0, h] },
    // front side with the door between doorFrom and doorTo (y)
    { id: 'fence-front-a', name: 'Schutzzaun vorne', kind: 'fence', min: [x1, y0 - t, 0], max: [x1 + t, doorFrom, h] },
    { id: 'fence-front-b', name: 'Schutzzaun vorne', kind: 'fence', min: [x1, doorTo, 0], max: [x1 + t, y1 + t, h] },
    { id: 'door', name: 'Schutztür', kind: 'door', min: [x1, doorFrom, 0], max: [x1 + t, doorTo, h] }
  ]
}

/** The training cell of worlds 1-4: robot in the middle, a table in front, a post on the side */
export const TRAINING_CELL: CellDef = {
  id: 'training',
  name: 'Übungszelle',
  home: [0, 0, 0, 0, -90, 0],
  fence: { min: [-1600, -2000], max: [2400, 2000], height: 2000 },
  boxes: [
    ...fenceBoxes(-1600, -2000, 2400, 2000, 2000, -600, 600),
    { id: 'table', name: 'Tisch', kind: 'table', min: [1000, -500, 0], max: [1700, 500, 700] },
    { id: 'post', name: 'Säule', kind: 'post', min: [300, -1300, 0], max: [500, -1100, 1900] }
  ],
  gripper: { x: 0, y: 0, z: 220, w: 0, p: 0, r: 0 },
  tools: { 1: { x: 0, y: 0, z: 220, w: 0, p: 0, r: 0, comment: 'Greifer' } },
  frames: { 1: { x: 1000, y: -500, z: 700, w: 0, p: 0, r: 0, comment: 'Tisch' } }
}

/**
 * The line cell of worlds 5-9: a Band brings Karton from the right, a Lichtschranke near the end of the Band,
 * a Vakuumgreifer, a Palette on the left with 2 x 2 places and 2 layers, a stack of Zwischenlagen.
 */
export const LINE_CELL: CellDef = {
  id: 'linie',
  name: 'Linie: Band und Palette',
  home: [0, 0, 0, 0, -90, 0],
  fence: { min: [-1600, -2200], max: [2400, 2200], height: 2000 },
  boxes: [
    ...fenceBoxes(-1600, -2200, 2400, 2200, 2000, -600, 600),
    { id: 'band', name: 'Band', kind: 'band', min: [100, -1050, 0], max: [1200, -650, 700] },
    { id: 'pallet', name: 'Palette', kind: 'pallet', min: [800, 600, 0], max: [1400, 1200, 150] },
    { id: 'sheets', name: 'Zwischenlagen-Magazin', kind: 'table', min: [-400, 1000, 0], max: [200, 1600, 300] }
  ],
  gripper: { x: 0, y: 0, z: 220, w: 0, p: 0, r: 0 },
  tools: { 1: { x: 0, y: 0, z: 220, w: 0, p: 0, r: 0, comment: 'Vakuumgreifer' } },
  frames: { 1: { x: 800, y: 600, z: 150, w: 0, p: 0, r: 0, comment: 'Palette' } },
  io: {
    DI: { 1: 'Vakuum OK', 2: 'Lichtschranke Band', 3: 'Teil bereit', 5: 'Palette voll', 6: 'Palette da', 7: 'Taster Start', 8: 'Störung Band' },
    DO: { 1: 'Vakuum EIN', 3: 'Teil genommen', 5: 'Palette fertig', 8: 'Lampe Störung' }
  },
  devices: {
    grip: { type: 'vacuum', doOn: 1, diPart: 1, time: 200 },
    band: { from: [100, -850, 700], to: [1200, -850, 700], width: 400, speed: 200, ls: { at: 150, di: 2 }, feed: { every: 2500, count: 0, size: [280, 280, 200] } },
    palettes: [{ id: 'pal', name: 'Palette', origin: [800, 600, 150], cols: 2, rows: 2, layers: 2, pitch: [300, 300], layerH: 200, sheetH: 5, sps: { diFull: 5, doDone: 5, diPresent: 6 } }],
    sps: { diPartReady: 3, doTaken: 3 },
    // a stack of Zwischenlagen in the Magazin
    parts: Array.from({ length: 10 }, (_, i) => ({ pos: [-100, 1300, 300 + i * 5] as Vec3, size: [560, 560, 5] as Vec3, rz: 0, sheet: true }))
  }
}

export const CELLS: Record<string, CellDef> = { training: TRAINING_CELL, linie: LINE_CELL }

export function makeCell(id: string): Cell {
  const def = CELLS[id] ?? TRAINING_CELL
  return new Cell(def)
}
