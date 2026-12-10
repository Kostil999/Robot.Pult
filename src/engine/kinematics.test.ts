import { describe, expect, it } from 'vitest'
import { M20, type Joints, checkLimits, chain, fk, ik, ikTcp, tcp, configString } from './kinematics'
import { IDENT, poseToXform, xformToPose, rotAngle, dist, frameFromThreePoints, tcpFromThreePoints, compose, apply, pose, wprToMat, matToWpr } from './math'

const close = (a: number[], b: number[], eps = 1e-6) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 4 + Math.round(-Math.log10(eps)) - 6))

describe('math', () => {
  it('W P R round trip', () => {
    for (const [w, p, r] of [[180, 0, 0], [10, 20, 30], [-170, 45, -90], [0, 89, 0]]) {
      const back = matToWpr(wprToMat(w, p, r))
      expect(rotAngle(wprToMat(back[0], back[1], back[2]), wprToMat(w, p, r))).toBeLessThan(1e-6)
    }
  })
  it('user frame from three points', () => {
    const f = frameFromThreePoints([1000, 0, 0], [1100, 0, 0], [1000, 50, 0])!
    expect(f).not.toBeNull()
    close(apply(f, [10, 20, 30]), [1010, 20, 30])
  })
  it('TCP from three approach points', () => {
    const tool = poseToXform(pose(0, 0, 250))
    const tip: [number, number, number] = [1200, 100, 300]
    const flanges = [pose(0, 0, 0, 180, 0, 0), pose(0, 0, 0, 150, 20, 10), pose(0, 0, 0, 200, -25, 40)].map(o => {
      const R = poseToXform(o).R
      // flange such that flange * tool lands on the tip
      const t = compose({ R, p: [0, 0, 0] }, tool)
      return { R, p: [tip[0] - t.p[0], tip[1] - t.p[1], tip[2] - t.p[2]] as [number, number, number] }
    })
    close(tcpFromThreePoints(flanges)!, [0, 0, 250])
  })
})

describe('kinematics', () => {
  it('all zero: flange points forward at the expected place', () => {
    const f = fk(M20, [0, 0, 0, 0, 0, 0])
    close(f.p, [M20.a1 + M20.d4 + M20.d6, 0, M20.d1 + M20.a2 + M20.a3])
    // tool Z = +X
    close([f.R[2], f.R[5], f.R[8]], [1, 0, 0])
  })
  it('J5 = -90 points the tool down with W P R 180 0 0', () => {
    const p = xformToPose(fk(M20, [0, 0, 0, 0, -90, 0]))
    expect(Math.abs(p.w)).toBeCloseTo(180, 6)
    expect(p.p).toBeCloseTo(0, 6)
    expect(p.r).toBeCloseTo(0, 6)
  })
  it('IK inverts FK for many poses', () => {
    const samples: Joints[] = [
      [0, 0, 0, 0, -90, 0], [30, 20, -10, 0, -60, 45], [-60, 40, 10, 30, -45, -20],
      [100, -10, 30, -50, -100, 120], [-150, 60, -20, 90, 45, -200], [10, 10, 10, 10, 10, 10]
    ]
    for (const j of samples) {
      const f = fk(M20, j)
      const r = ik(M20, f, j)
      expect(r.ok).toBe(true)
      if (!r.ok) continue
      const g = fk(M20, r.j)
      expect(dist(f.p, g.p)).toBeLessThan(1e-6)
      expect(rotAngle(f.R, g.R)).toBeLessThan(1e-5)
      close(r.j, j)
    }
  })
  it('IK keeps the wrist close to the current axes', () => {
    const j: Joints = [0, 10, 0, 0, -90, 0]
    const r = ik(M20, fk(M20, j), [0, 10, 0, 0, -89, 0])
    expect(r.ok && r.j[4]).toBeCloseTo(-90, 6)
  })
  it('too far is unreachable', () => {
    expect(ik(M20, poseToXform(pose(3000, 0, 500, 180, 0, 0)), [0, 0, 0, 0, -90, 0])).toEqual({ ok: false, reason: 'reach' })
  })
  it('behind the J1 limit is a limit error', () => {
    const r = ik(M20, poseToXform(pose(-1200, 50, 500, 180, 0, 0)), [0, 0, 0, 0, -90, 0])
    expect(r.ok).toBe(false)
    expect(!r.ok && r.reason).toBe('limit')
  })
  it('limits', () => {
    expect(checkLimits(M20, [0, 0, 0, 0, 0, 0]).ok).toBe(true)
    expect(checkLimits(M20, [171, 0, 0, 0, 0, 0])).toEqual({ ok: false, axis: 1 })
    expect(checkLimits(M20, [0, 0, 0, 0, 141, 0])).toEqual({ ok: false, axis: 5 })
  })
  it('TCP with a tool and back', () => {
    const tool = poseToXform(pose(0, 0, 200))
    const j: Joints = [20, 30, -5, 0, -70, 10]
    const t = tcp(M20, j, tool)
    const r = ikTcp(M20, t, tool, j)
    expect(r.ok).toBe(true)
    if (r.ok) close(r.j, j)
  })
  it('chain and config string', () => {
    const c = chain(M20, [0, 0, 0, 0, 0, 0])
    close(c.shoulder, [150, 0, 525])
    expect(configString([0, 0, 0, 0, -90, 0])).toBe('N U T, 0, 0, 0')
    expect(IDENT.p).toEqual([0, 0, 0])
  })
})
