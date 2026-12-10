// Vectors, rotation matrices, frames and FANUC positions (X Y Z W P R). Pure TS.
// Angles in the public API are degrees, lengths are millimetres.

export type Vec3 = [number, number, number]
/** 3x3 rotation matrix, row-major */
export type Mat3 = [number, number, number, number, number, number, number, number, number]

/** Rigid transform: rotation and translation */
export interface Xform { R: Mat3; p: Vec3 }

/** Cartesian position as shown on the pendant. W, P, R are fixed angles about X, Y, Z (R = Rz(r) Ry(p) Rx(w)). */
export interface Pose { x: number; y: number; z: number; w: number; p: number; r: number }

export const DEG = Math.PI / 180
export const rad = (d: number) => d * DEG
export const deg = (r: number) => r / DEG

export const v3 = (x = 0, y = 0, z = 0): Vec3 => [x, y, z]
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const norm = (a: Vec3) => Math.hypot(a[0], a[1], a[2])
export const dist = (a: Vec3, b: Vec3) => norm(sub(a, b))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
export function unit(a: Vec3): Vec3 {
  const n = norm(a)
  return n < 1e-12 ? [0, 0, 0] : scale(a, 1 / n)
}

export const I3: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1]

export function rotX(d: number): Mat3 {
  const c = Math.cos(rad(d)), s = Math.sin(rad(d))
  return [1, 0, 0, 0, c, -s, 0, s, c]
}
export function rotY(d: number): Mat3 {
  const c = Math.cos(rad(d)), s = Math.sin(rad(d))
  return [c, 0, s, 0, 1, 0, -s, 0, c]
}
export function rotZ(d: number): Mat3 {
  const c = Math.cos(rad(d)), s = Math.sin(rad(d))
  return [c, -s, 0, s, c, 0, 0, 0, 1]
}

export function mmul(a: Mat3, b: Mat3): Mat3 {
  const r = new Array(9).fill(0) as Mat3
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]
  return r
}
export const mT = (a: Mat3): Mat3 => [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]]
export const mvec = (a: Mat3, v: Vec3): Vec3 => [
  a[0] * v[0] + a[1] * v[1] + a[2] * v[2],
  a[3] * v[0] + a[4] * v[1] + a[5] * v[2],
  a[6] * v[0] + a[7] * v[1] + a[8] * v[2]
]
/** column i of a rotation = direction of local axis i in the parent frame */
export const col = (a: Mat3, i: number): Vec3 => [a[i], a[3 + i], a[6 + i]]

/** Rotation by angle (deg) about an arbitrary unit axis */
export function rotAxis(axis: Vec3, d: number): Mat3 {
  const [x, y, z] = unit(axis)
  const c = Math.cos(rad(d)), s = Math.sin(rad(d)), t = 1 - c
  return [
    t * x * x + c, t * x * y - s * z, t * x * z + s * y,
    t * x * y + s * z, t * y * y + c, t * y * z - s * x,
    t * x * z - s * y, t * y * z + s * x, t * z * z + c
  ]
}

export const IDENT: Xform = { R: I3, p: [0, 0, 0] }
export const xf = (R: Mat3, p: Vec3): Xform => ({ R, p })
export const compose = (a: Xform, b: Xform): Xform => ({ R: mmul(a.R, b.R), p: add(a.p, mvec(a.R, b.p)) })
export function inverse(a: Xform): Xform {
  const Rt = mT(a.R)
  return { R: Rt, p: scale(mvec(Rt, a.p), -1) }
}
export const apply = (a: Xform, v: Vec3): Vec3 => add(a.p, mvec(a.R, v))

export function wprToMat(w: number, p: number, r: number): Mat3 {
  return mmul(rotZ(r), mmul(rotY(p), rotX(w)))
}

/** Extract W, P, R (deg) from a rotation matrix */
export function matToWpr(R: Mat3): [number, number, number] {
  const r20 = R[6]
  const cp = Math.hypot(R[0], R[3])
  const p = Math.atan2(-r20, cp)
  if (cp < 1e-9) {
    // gimbal lock: P = +-90, put everything in R
    return [0, deg(p), deg(Math.atan2(-R[1], R[4]))]
  }
  return [deg(Math.atan2(R[7], R[8])), deg(p), deg(Math.atan2(R[3], R[0]))]
}

export const pose = (x = 0, y = 0, z = 0, w = 0, p = 0, r = 0): Pose => ({ x, y, z, w, p, r })
export const ZERO_POSE: Pose = pose()

export function poseToXform(q: Pose): Xform {
  return { R: wprToMat(q.w, q.p, q.r), p: [q.x, q.y, q.z] }
}
export function xformToPose(t: Xform): Pose {
  const [w, p, r] = matToWpr(t.R)
  return { x: t.p[0], y: t.p[1], z: t.p[2], w, p, r }
}

/** Wrap an angle to (-180, 180] */
export function wrap180(d: number): number {
  let a = ((d + 180) % 360 + 360) % 360 - 180
  if (a === -180) a = 180
  return a
}

/** Angle (deg) of the rotation between two matrices */
export function rotAngle(a: Mat3, b: Mat3): number {
  const m = mmul(mT(a), b)
  const c = Math.max(-1, Math.min(1, (m[0] + m[4] + m[8] - 1) / 2))
  return deg(Math.acos(c))
}

// ---------- quaternions, for smooth orientation in linear moves ----------

export type Quat = [number, number, number, number] // w, x, y, z

export function matToQuat(m: Mat3): Quat {
  const tr = m[0] + m[4] + m[8]
  let q: Quat
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2
    q = [s / 4, (m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s]
  } else if (m[0] > m[4] && m[0] > m[8]) {
    const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2
    q = [(m[7] - m[5]) / s, s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s]
  } else if (m[4] > m[8]) {
    const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2
    q = [(m[2] - m[6]) / s, (m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s]
  } else {
    const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2
    q = [(m[3] - m[1]) / s, (m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4]
  }
  const n = Math.hypot(...q)
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n]
}

export function quatToMat([w, x, y, z]: Quat): Mat3 {
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)
  ]
}

export function slerp(a: Quat, b: Quat, t: number): Quat {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
  let bb = b
  if (d < 0) { d = -d; bb = [-b[0], -b[1], -b[2], -b[3]] }
  if (d > 0.9995) {
    const q: Quat = [lerp(a[0], bb[0], t), lerp(a[1], bb[1], t), lerp(a[2], bb[2], t), lerp(a[3], bb[3], t)]
    const n = Math.hypot(...q)
    return [q[0] / n, q[1] / n, q[2] / n, q[3] / n]
  }
  const th = Math.acos(d), s = Math.sin(th)
  const ka = Math.sin((1 - t) * th) / s, kb = Math.sin(t * th) / s
  return [a[0] * ka + bb[0] * kb, a[1] * ka + bb[1] * kb, a[2] * ka + bb[2] * kb, a[3] * ka + bb[3] * kb]
}

/** Interpolate two transforms: straight line for the position, slerp for the orientation */
export function interpXform(a: Xform, b: Xform, t: number): Xform {
  return { R: quatToMat(slerp(matToQuat(a.R), matToQuat(b.R), t)), p: lerp3(a.p, b.p, t) }
}

/**
 * User frame from three taught points, like the FANUC three point method:
 * origin, a point on +X, a point in the XY plane on the +Y side.
 */
export function frameFromThreePoints(orig: Vec3, xPoint: Vec3, yPoint: Vec3): Xform | null {
  const x = unit(sub(xPoint, orig))
  const yRaw = sub(yPoint, orig)
  const z = unit(cross(x, yRaw))
  if (norm(x) < 0.5 || norm(z) < 0.5) return null
  const y = cross(z, x)
  return { R: [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], p: orig }
}

/**
 * Tool frame (TCP) from three approach points: the same tip touched from three flange orientations.
 * Least squares for the tip offset t in flange coordinates: R_i t + p_i = c for all i.
 * Returns the TCP offset or null if the approaches are too similar.
 */
export function tcpFromThreePoints(flanges: Xform[]): Vec3 | null {
  if (flanges.length < 3) return null
  // Pairwise differences: (R_i - R_j) t = p_j - p_i. Solve normal equations A^T A t = A^T b.
  const AtA = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  const Atb = [0, 0, 0]
  for (let i = 0; i < flanges.length; i++)
    for (let j = i + 1; j < flanges.length; j++) {
      const a = flanges[i], b = flanges[j]
      const D = a.R.map((v, k) => v - b.R[k])
      const rhs = sub(b.p, a.p)
      for (let r = 0; r < 3; r++)
        for (let c = 0; c < 3; c++) {
          let s = 0
          for (let k = 0; k < 3; k++) s += D[k * 3 + r] * D[k * 3 + c]
          AtA[r * 3 + c] += s
        }
      for (let r = 0; r < 3; r++) {
        let s = 0
        for (let k = 0; k < 3; k++) s += D[k * 3 + r] * rhs[k]
        Atb[r] += s
      }
    }
  return solve3(AtA, Atb)
}

function solve3(A: number[], b: number[]): Vec3 | null {
  const det = (m: number[]) => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6])
  const d = det(A)
  if (Math.abs(d) < 1e-6) return null
  const out: Vec3 = [0, 0, 0]
  for (let c = 0; c < 3; c++) {
    const m = A.slice()
    for (let r = 0; r < 3; r++) m[r * 3 + c] = b[r]
    out[c] = det(m) / d
  }
  return out
}

export const round = (v: number, digits = 3) => {
  const k = 10 ** digits
  return Math.round(v * k) / k
}

export const atan2d = (y: number, x: number) => Math.atan2(y, x) / DEG
