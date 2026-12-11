// Small helpers shared by the worlds. Pure TS.
import { type Controller, type Instr, type Joints, type Pose, type Position, type Program, type Vec3, dist, ikTcp, pose, poseToXform } from '../engine'
import type { Ctx } from './types'

export const HOME: Joints = [0, 0, 0, 0, -90, 0]

/** Pendant ready for jogging: T1, TP ON, Deadman held, no Alarm */
export function ready(x: Ctx) {
  x.c.setMode('T1')
  x.c.setTp(true)
  x.c.setDeadman('enabled')
  x.c.tick(20)
  x.c.reset()
}

export function goHome(x: Ctx, ut = 0, uf = 0) {
  x.c.setJoints(HOME)
  x.c.ut = ut
  x.c.uf = uf
  x.c.coord = 'JOINT'
  x.c.override = 10
}

export const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol
export const tcpP = (c: Controller): Vec3 => c.tcpWorld().p

/** Put the robot so that the active tool tip is at a world point, tool down (W P R = 180 0 r) */
export function putTcp(x: Ctx, at: Vec3, r = 0) {
  const res = ikTcp(x.c.model, poseToXform(pose(at[0], at[1], at[2], 180, 0, r)), x.c.utXform(), x.c.joints)
  if (!res.ok) throw new Error(`content: ${at.join(',')} not reachable`)
  x.c.setJoints(res.j)
}

/** A cartesian position (as SHIFT+POINT records it) in a user frame */
export const cart = (p: Pose, uf = 0, ut = 1): Position => ({ kind: 'cart', pose: { ...p }, cfg: 'N U T, 0, 0, 0', uf, ut })
export const down = (x: number, y: number, z: number, r = 0): Pose => ({ x, y, z, w: 180, p: 0, r })

/** A program from lines and points */
export function prog(name: string, lines: Instr[], points: Record<number, Position> = {}, comment = ''): Program {
  const pts: Program['points'] = {}
  for (const [n, p] of Object.entries(points)) pts[Number(n)] = { pos: p }
  return { name, comment, lines, points: pts }
}

/** The selected program as it is now */
export const selectedProg = (c: Controller): Program | undefined => c.programs[c.selected]

/** All motion lines of a program */
export const motions = (p: Program) => p.lines.filter((l): l is Extract<Instr, { t: 'MOVE' }> => l.t === 'MOVE')

/** World point of a recorded P[n] (cartesian), with its user frame */
export function pointWorld(c: Controller, p: Program, n: number): Vec3 | null {
  const pos = p.points[n]?.pos
  if (!pos) return null
  if (pos.kind === 'joint') {
    const save = c.joints
    c.setJoints(pos.j)
    const w = c.tcpWorld().p
    c.setJoints(save)
    return w
  }
  const uf = c.ufXform(pos.uf)
  const q = pos.pose
  const v: Vec3 = [q.x, q.y, q.z]
  return [uf.p[0] + uf.R[0] * v[0] + uf.R[1] * v[1] + uf.R[2] * v[2], uf.p[1] + uf.R[3] * v[0] + uf.R[4] * v[1] + uf.R[5] * v[2], uf.p[2] + uf.R[6] * v[0] + uf.R[7] * v[1] + uf.R[8] * v[2]]
}

export const newAlarms = (x: Ctx) => x.c.stats.raised.slice(x.start.raised)
export const newCollision = (x: Ctx) => newAlarms(x).includes('SRVO-050')
export { dist }
