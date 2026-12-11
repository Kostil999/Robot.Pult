// A robot cell: floor, fence with Schutztür, tables and obstacles as simple boxes, the robot arm as a chain of
// spheres for the collision check. Pure TS: no DOM. The scene (src/ui/scenes) draws what is here.

import { Controller, type Env, type Joints, type Vec3, add, compose, poseToXform, scale, sub, type Pose } from '../engine'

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

  constructor(def: CellDef, c?: Controller) {
    this.def = def
    this.markers = [...(def.markers ?? [])]
    this.c = c ?? new Controller({ joints: def.home })
    this.c.env = this
    this.c.home = [...def.home] as Joints
    for (const [n, t] of Object.entries(def.tools ?? {})) {
      this.c.utools[Number(n)] = { x: t.x, y: t.y, z: t.z, w: t.w, p: t.p, r: t.r }
      if (t.comment) this.c.frameComments.ut[Number(n)] = t.comment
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

export const CELLS: Record<string, CellDef> = { training: TRAINING_CELL }

export function makeCell(id: string): Cell {
  const def = CELLS[id] ?? TRAINING_CELL
  return new Cell(def)
}
