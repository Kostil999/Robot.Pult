// Simplified 6 axis robot like a FANUC M-20iA: forward and inverse kinematics, axis limits, reach. Pure TS.
//
// Geometry (all in mm, angles in deg, FANUC sign conventions as far as a simple model allows):
//   J1 turns the whole arm about the vertical base axis.
//   J2 tilts the upper arm, 0 = straight up, + = forward.
//   J3 is the forearm angle to the horizontal (FANUC J2/J3 interaction), 0 = horizontal, + = up.
//   J4 rolls the forearm, J5 bends the wrist, J6 turns the flange.
//   All zero: upper arm up, forearm forward, the flange points forward (+X).
//   J5 = -90: tool points straight down, W P R = 180 0 0.

import {
  type Mat3, type Pose, type Vec3, type Xform,
  add, atan2d, compose, inverse, mT, mmul, mvec, poseToXform, rotX, rotY, rotZ, sub, xformToPose
} from './math'

export type Joints = [number, number, number, number, number, number]

export interface RobotModel {
  name: string
  /** shoulder (J2) height above the base plate */
  d1: number
  /** shoulder offset forward from the J1 axis */
  a1: number
  /** upper arm length J2 -> J3 */
  a2: number
  /** elbow offset, perpendicular to the forearm */
  a3: number
  /** forearm length J3 -> wrist centre */
  d4: number
  /** wrist centre -> flange */
  d6: number
  /** axis limits [min, max] in deg */
  limits: [number, number][]
  /** J2/J3 interaction: allowed range of J3 + J2 - 90 */
  interaction: [number, number]
  /** max axis speed deg/s */
  maxSpeed: number[]
  /** max linear speed mm/s */
  maxLinear: number
  /** max payload kg */
  maxPayload: number
}

export const M20: RobotModel = {
  name: 'M-20iA',
  d1: 525, a1: 150, a2: 790, a3: 150, d4: 835, d6: 100,
  limits: [[-170, 170], [-100, 160], [-120, 200], [-200, 200], [-140, 140], [-270, 270]],
  interaction: [-150, 110],
  maxSpeed: [195, 175, 180, 360, 360, 550],
  maxLinear: 2000,
  maxPayload: 20
}

/** Fixed rotation from the wrist frame to the FANUC flange frame (tool Z out of the flange) */
const FLANGE: Mat3 = mmul(rotY(90), rotZ(180))
const FLANGE_T: Mat3 = mT(FLANGE)

/** Positions of the arm parts in world coordinates, for drawing and collision checks */
export interface ArmChain {
  base: Vec3
  shoulder: Vec3
  elbow: Vec3
  /** end of the elbow offset, start of the forearm */
  forearm: Vec3
  wrist: Vec3
  flange: Xform
  /** orientation of the forearm (J1..J3) */
  R3: Mat3
}

export function chain(m: RobotModel, j: Joints): ArmChain {
  const R1 = rotZ(j[0])
  const shoulder = mvec(R1, [m.a1, 0, m.d1])
  const s2 = Math.sin(j[1] * Math.PI / 180), c2 = Math.cos(j[1] * Math.PI / 180)
  const elbow = add(shoulder, mvec(R1, [m.a2 * s2, 0, m.a2 * c2]))
  const R3 = mmul(R1, rotY(-j[2]))
  const forearm = add(elbow, mvec(R3, [0, 0, m.a3]))
  const wrist = add(elbow, mvec(R3, [m.d4, 0, m.a3]))
  const Rw = mmul(R3, mmul(rotX(j[3]), mmul(rotY(-j[4]), rotX(j[5]))))
  const flangeP = add(wrist, mvec(Rw, [m.d6, 0, 0]))
  return { base: [0, 0, 0], shoulder, elbow, forearm, wrist, flange: { R: mmul(Rw, FLANGE), p: flangeP }, R3 }
}

/** Forward kinematics: flange pose in world */
export const fk = (m: RobotModel, j: Joints): Xform => chain(m, j).flange

/** TCP in world = flange * tool */
export const tcp = (m: RobotModel, j: Joints, tool: Xform): Xform => compose(fk(m, j), tool)

export type LimitCheck = { ok: true } | { ok: false; axis: number }

/** Check all axis limits. axis 1..6, 23 for the J2/J3 interaction. */
export function checkLimits(m: RobotModel, j: Joints): LimitCheck {
  for (let i = 0; i < 6; i++) {
    const [lo, hi] = m.limits[i]
    if (j[i] < lo - 1e-6 || j[i] > hi + 1e-6) return { ok: false, axis: i + 1 }
  }
  const inter = j[2] + j[1] - 90
  if (inter < m.interaction[0] || inter > m.interaction[1]) return { ok: false, axis: 23 }
  return { ok: true }
}

export type IkResult =
  | { ok: true; j: Joints }
  | { ok: false; reason: 'reach' }
  | { ok: false; reason: 'limit'; axis: number; j: Joints }

/**
 * Inverse kinematics for a flange pose. Elbow up, front (FANUC config U T).
 * Among the wrist solutions takes the one closest to `near` (the current axes), so the wrist does not flip on its own.
 */
export function ik(m: RobotModel, target: Xform, near: Joints): IkResult {
  const R = target.R
  // wrist centre: back from the flange along the tool Z axis (flange Z = wrist X)
  const zF: Vec3 = [R[2], R[5], R[8]]
  const W = sub(target.p, [zF[0] * m.d6, zF[1] * m.d6, zF[2] * m.d6])

  const rxy = Math.hypot(W[0], W[1])
  let j1 = rxy < 1e-6 ? near[0] : atan2d(W[1], W[0])
  // keep J1 close to the current value if both are valid (+-360 never fits the limits here)
  if (Math.abs(j1 - near[0]) > 180) j1 += j1 < near[0] ? 360 : -360
  if (j1 < m.limits[0][0] || j1 > m.limits[0][1]) j1 = atan2d(W[1], W[0])

  const r = rxy - m.a1
  const z = W[2] - m.d1
  const L3 = Math.hypot(m.d4, m.a3)
  const phi = atan2d(m.a3, m.d4)
  const D = Math.hypot(r, z)
  if (D > m.a2 + L3 - 1e-6 || D < Math.abs(m.a2 - L3) + 1e-6) return { ok: false, reason: 'reach' }
  const alpha = atan2d(z, r)
  const beta = Math.acos(Math.max(-1, Math.min(1, (m.a2 * m.a2 + D * D - L3 * L3) / (2 * m.a2 * D)))) * 180 / Math.PI
  const up = alpha + beta
  const j2 = 90 - up
  const Ex = m.a2 * Math.cos(up * Math.PI / 180), Ez = m.a2 * Math.sin(up * Math.PI / 180)
  const psi = atan2d(z - Ez, r - Ex)
  const j3 = psi - phi

  // wrist: R3^T R F^T = Rx(J4) Ry(-J5) Rx(J6)
  const R3 = mmul(rotZ(j1), rotY(-j3))
  const M = mmul(mT(R3), mmul(R, FLANGE_T))
  const cb = Math.max(-1, Math.min(1, M[0]))
  const sols: [number, number, number][] = []
  if (Math.abs(M[3]) < 1e-9 && Math.abs(M[6]) < 1e-9) {
    // wrist singularity (J5 = 0): only J4 + J6 is defined, keep J4
    const sum = atan2d(M[7], M[4])
    sols.push([near[3], 0, sum - near[3]])
  } else {
    const b = Math.acos(cb) * 180 / Math.PI
    for (const bb of [b, -b]) {
      const sb = Math.sin(bb * Math.PI / 180)
      const a = atan2d(M[3] / sb, -M[6] / sb)
      const c = atan2d(M[1] / sb, M[2] / sb)
      sols.push([a, -bb, c])
    }
  }

  let best: Joints | null = null
  let bestCost = Infinity
  let firstLimit: { axis: number; j: Joints } | null = null
  for (const [a4, a5, a6] of sols) {
    for (const k4 of [-360, 0, 360])
      for (const k6 of [-360, 0, 360]) {
        const j: Joints = [j1, j2, j3, a4 + k4, a5, a6 + k6]
        const lim = checkLimits(m, j)
        const cost = Math.abs(j[3] - near[3]) + Math.abs(j[4] - near[4]) + Math.abs(j[5] - near[5])
        if (!lim.ok) {
          if (!firstLimit || (k4 === 0 && k6 === 0)) firstLimit = firstLimit ?? { axis: lim.axis, j }
          continue
        }
        if (cost < bestCost) { bestCost = cost; best = j }
      }
  }
  if (best) return { ok: true, j: best }
  return { ok: false, reason: 'limit', axis: firstLimit?.axis ?? 1, j: firstLimit?.j ?? near }
}

/** IK for a TCP pose with a tool: flange = tcp * tool^-1 */
export function ikTcp(m: RobotModel, tcpWorld: Xform, tool: Xform, near: Joints): IkResult {
  return ik(m, compose(tcpWorld, inverse(tool)), near)
}

/** FANUC style configuration string, for example N U T, 0, 0, 0 */
export function configString(j: Joints): string {
  const flip = j[4] > 0 ? 'F' : 'N'
  const turn = (a: number) => (a > 180 ? 1 : a < -180 ? -1 : 0)
  return `${flip} U T, ${turn(j[0])}, ${turn(j[3])}, ${turn(j[5])}`
}

/** Is a TCP pose reachable at all (ignoring obstacles)? */
export function reachable(m: RobotModel, p: Pose, tool: Xform, near: Joints): boolean {
  return ikTcp(m, poseToXform(p), tool, near).ok
}

export const tcpPose = (m: RobotModel, j: Joints, tool: Xform): Pose => xformToPose(tcp(m, j, tool))
