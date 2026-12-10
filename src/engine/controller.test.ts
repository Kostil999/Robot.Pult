import { describe, expect, it } from 'vitest'
import { Controller, UI_, UO_ } from './controller'
import { type Joints } from './kinematics'
import { dist, pose, rotAngle, wprToMat } from './math'
import { T1_MAX_MM_S } from './safety'
import { type Program, DI, J, L, ON, R, cnt, cond, expr, fine, newProgram, num, programText } from './tp'

const HOME: Joints = [0, 0, 0, 0, -90, 0]

/** A controller in T1 with the pendant on, Deadman held and SHIFT held, ready to move */
function ready(): Controller {
  const c = new Controller({ joints: HOME })
  c.setDeadman('enabled')
  c.setShift(true)
  c.tick(10)
  c.reset()
  return c
}

/** Program with two cartesian points around home */
function twoPoints(c: Controller, moves: Program['lines']): Program {
  const p = newProgram('TEST')
  const home = c.tcpUser()
  p.points[1] = { pos: { kind: 'cart', pose: { ...home }, cfg: c.config(), uf: 0, ut: 0 } }
  p.points[2] = { pos: { kind: 'cart', pose: { ...home, x: home.x - 300, y: home.y + 400, z: home.z - 200 }, cfg: c.config(), uf: 0, ut: 0 } }
  p.lines = moves
  c.addProgram(p)
  c.select('TEST')
  return p
}

describe('safety', () => {
  it('Deadman released in T1 with TP ON gives SRVO-003, RESET clears it only while held', () => {
    const c = new Controller()
    c.tick(10)
    expect(c.alarms.map(a => a.code)).toContain('SRVO-003')
    expect(c.servoReady).toBe(false)
    c.reset()
    expect(c.alarms.map(a => a.code)).toContain('SRVO-003')
    c.setDeadman('enabled')
    c.reset()
    expect(c.alarms).toHaveLength(0)
    c.setDeadman('panic')
    c.tick(10)
    expect(c.alarms.map(a => a.code)).toContain('SRVO-003')
  })
  it('E-stops and the fence', () => {
    const c = ready()
    c.estopTP = true
    c.tick(10)
    expect(c.alarms[0].code).toBe('SRVO-002')
    c.estopTP = false
    c.estopCabinet = true
    c.tick(10)
    expect(c.reset()).toBe(false)
    c.estopCabinet = false
    expect(c.reset()).toBe(true)
    c.fenceOpen = true
    c.tick(10)
    expect(c.fault).toBe(false) // fence matters in AUTO only
    c.setMode('AUTO')
    c.tick(10)
    expect(c.alarms.map(a => a.code)).toContain('SRVO-004')
  })
  it('jog needs TP ON, Deadman and SHIFT', () => {
    const c = ready()
    c.setTp(false)
    expect(c.jogStart(1, 1)).toBe('TPIF-104')
    c.setTp(true)
    c.setShift(false)
    expect(c.jogStart(1, 1)).toBe('SHIFT')
    c.setShift(true)
    expect(c.jogStart(1, 1)).toBeNull()
  })
})

describe('jog', () => {
  it('JOINT jog moves one axis only', () => {
    const c = ready()
    c.override = 50
    c.jogStart(1, 1)
    c.run_for(500)
    c.jogStop()
    expect(c.joints[0]).toBeGreaterThan(5)
    expect(c.joints.slice(1)).toEqual(HOME.slice(1))
  })
  it('WORLD jog X keeps Y, Z and the orientation', () => {
    const c = ready()
    c.coord = 'WORLD'
    c.override = 30
    const before = c.tcpWorldPose()
    c.jogStart(1, -1)
    c.run_for(400)
    c.jogStop()
    const after = c.tcpWorldPose()
    expect(after.x).toBeLessThan(before.x - 10)
    expect(after.y).toBeCloseTo(before.y, 3)
    expect(after.z).toBeCloseTo(before.z, 3)
    expect(rotAngle(c.tcpWorld().R, wprToMat(before.w, before.p, before.r))).toBeLessThan(1e-3)
  })
  it('T1 never exceeds 250 mm/s, even at 100 %', () => {
    const c = ready()
    c.coord = 'WORLD'
    c.override = 100
    c.jogStart(3, -1)
    c.run_for(600)
    c.jogStop()
    expect(c.stats.maxSpeedT1).toBeLessThanOrEqual(T1_MAX_MM_S + 0.5)
    expect(c.stats.maxSpeedT1).toBeGreaterThan(200)
  })
  it('FINE override moves one tiny step per key press', () => {
    const c = ready()
    c.coord = 'WORLD'
    c.override = 'FINE'
    const x0 = c.tcpWorldPose().x
    c.jogStart(1, 1)
    c.run_for(200)
    expect(c.tcpWorldPose().x - x0).toBeCloseTo(0.023, 4)
  })
  it('jogging into the J1 limit stops with MOTN-017', () => {
    const c = ready()
    c.setJoints([168, 0, 0, 0, -90, 0])
    c.override = 100
    c.jogStart(1, 1)
    c.run_for(1000)
    expect(c.joints[0]).toBeLessThanOrEqual(170)
    expect(c.alarms.map(a => a.code)).toContain('MOTN-017')
  })
  it('override keys like FANUC', () => {
    const c = new Controller()
    c.override = 'VFINE'
    const seq: (number | string)[] = []
    for (let i = 0; i < 9; i++) { c.overrideUp(); seq.push(c.override) }
    expect(seq).toEqual(['FINE', 1, 2, 3, 4, 5, 10, 15, 20])
    c.overrideUp(true)
    expect(c.override).toBe(50)
    c.overrideUp(true)
    expect(c.override).toBe(100)
    c.overrideDown(true)
    expect(c.override).toBe(50)
  })
})

describe('motion and TP', () => {
  it('J and L reach the points; L moves in a straight line', () => {
    const c = ready()
    c.override = 100
    const p = twoPoints(c, [J(1), L(2, 200, fine), L(1, 200, fine)])
    c.mode = 'T2'
    c.run(true)
    // watch the TCP during the L move: it stays on the line P1-P2
    const a = p.points[1].pos!, b = p.points[2].pos!
    if (a.kind !== 'cart' || b.kind !== 'cart') throw new Error()
    const A = [a.pose.x, a.pose.y, a.pose.z] as [number, number, number]
    const B = [b.pose.x, b.pose.y, b.pose.z] as [number, number, number]
    let maxOff = 0
    for (let i = 0; i < 300; i++) {
      c.tick(20)
      if (c.current?.line === 1) {
        const t = c.tcpWorld().p
        const ab = dist(A, B), at = dist(A, t), tb = dist(t, B)
        maxOff = Math.max(maxOff, at + tb - ab)
      }
    }
    expect(maxOff).toBeLessThan(0.5)
    expect(c.task.status).toBe('ABORTED')
    expect(c.stats.runsFinished).toBe(1)
    expect(dist(c.tcpWorld().p, A)).toBeLessThan(0.01)
  })
  it('T1 program run is limited to 250 mm/s', () => {
    const c = ready()
    c.override = 100
    twoPoints(c, [J(1), L(2, 2000), J(1, 100)])
    c.run(true)
    c.run_for(10000)
    expect(c.stats.runsFinished).toBe(1)
    expect(c.stats.maxSpeedT1).toBeLessThanOrEqual(T1_MAX_MM_S + 0.5)
  })
  it('releasing SHIFT in T1 pauses, SHIFT+FWD continues', () => {
    const c = ready()
    c.override = 100
    twoPoints(c, [J(1), L(2, 100)])
    c.run(true)
    c.run_for(500)
    c.setShift(false)
    c.tick(20)
    expect(c.task.status).toBe('PAUSED')
    const pos = c.tcpWorld().p
    c.run_for(500)
    expect(dist(pos, c.tcpWorld().p)).toBe(0)
    c.setShift(true)
    expect(c.run(true)).toBe(true)
    c.run_for(10000)
    expect(c.stats.runsFinished).toBe(1)
  })
  it('STEP mode stops after each line, BWD goes back', () => {
    const c = ready()
    c.override = 100
    twoPoints(c, [J(1), L(2, 250), J(1)])
    c.stepMode = true
    c.run(true)
    c.run_for(5000)
    expect(c.task.status).toBe('PAUSED')
    expect(c.current?.line).toBe(1)
    c.run(true)
    c.run_for(5000)
    expect(c.current?.line).toBe(2)
    const p2 = c.tcpWorld().p
    expect(c.backward()).toBe(true)
    c.run_for(5000)
    expect(c.current?.line).toBe(0)
    expect(dist(p2, c.tcpWorld().p)).toBeGreaterThan(100)
  })
  it('CNT rounds the corner: the robot never stops at the middle point', () => {
    const c = ready()
    c.override = 100
    c.mode = 'T2'
    const p = twoPoints(c, [J(1), L(2, 500, cnt(100)), L(1, 500, fine)])
    const mid = p.points[2].pos!
    if (mid.kind !== 'cart') throw new Error()
    c.run(true)
    let closest = Infinity
    for (let i = 0; i < 500; i++) {
      c.tick(20)
      closest = Math.min(closest, dist(c.tcpWorld().p, [mid.pose.x, mid.pose.y, mid.pose.z]))
    }
    expect(c.stats.runsFinished).toBe(1)
    expect(closest).toBeGreaterThan(5)
  })
  it('registers, FOR, IF/JMP, SELECT, CALL and WAIT', () => {
    const c = ready()
    const sub = newProgram('ADD10')
    sub.lines = [{ t: 'R', n: 2, e: expr(R(2), ['+', num(10)]) }]
    c.addProgram(sub)
    const p = newProgram('MAIN')
    p.lines = [
      { t: 'R', n: 1, e: expr(num(0)) },
      { t: 'FOR', reg: 5, from: num(1), to: num(3) },
      { t: 'R', n: 1, e: expr(R(1), ['+', R(5)]) },
      { t: 'ENDFOR' },
      { t: 'LBL', n: 1 },
      { t: 'IF', cond: cond(R(1), '>=', num(10)), act: { k: 'JMP', lbl: 2 } },
      { t: 'R', n: 1, e: expr(R(1), ['+', num(1)]) },
      { t: 'JMP', n: 1 },
      { t: 'LBL', n: 2 },
      { t: 'R', n: 3, e: expr(num(2)) },
      { t: 'SELECT', reg: 3, v: 1, act: { k: 'JMP', lbl: 9 } },
      { t: 'CASE', v: 2, act: { k: 'CALL', prog: 'ADD10' } },
      { t: 'ELSE', act: { k: 'JMP', lbl: 9 } },
      { t: 'WAIT_C', cond: cond(DI(1), '=', ON) },
      { t: 'IO', io: 'DO', n: 4, v: 'ON' },
      { t: 'WAIT_T', v: num(0.5) },
      { t: 'LBL', n: 9 },
      { t: 'END' }
    ]
    c.addProgram(p)
    c.select('MAIN')
    c.run(true)
    c.run_for(200)
    expect(c.R[1]).toBe(10)
    expect(c.R[2]).toBe(10)
    expect(c.task.status).toBe('RUNNING') // waits for DI[1]
    expect(c.DO[4]).toBe(false)
    c.DI[1] = true
    c.run_for(100)
    expect(c.DO[4]).toBe(true)
    expect(c.task.status).toBe('RUNNING')
    c.run_for(600)
    expect(c.task.status).toBe('ABORTED')
    expect(c.stats.runsFinished).toBe(1)
    expect(programText(p)[0]).toBe('   1:  R[1]=0 ;')
    expect(programText(p)[5]).toBe('   6:  IF R[1]>=10,JMP LBL[2] ;')
  })
  it('missing label aborts with INTP-224', () => {
    const c = ready()
    const p = newProgram('BAD')
    p.lines = [{ t: 'JMP', n: 7 }]
    c.addProgram(p)
    c.select('BAD')
    c.run(true)
    c.tick(20)
    expect(c.alarms[0].code).toBe('INTP-224')
    expect(c.task.status).toBe('ABORTED')
  })
  it('point taught in another UFRAME gives INTP-252', () => {
    const c = ready()
    c.uframes[1] = pose(1000, 0, 0)
    const p = twoPoints(c, [{ t: 'UFRAME_NUM', v: 1 }, J(1)])
    void p
    c.run(true)
    c.run_for(100)
    expect(c.alarms.map(a => a.code)).toContain('INTP-252')
    expect(c.task.status).toBe('PAUSED')
  })
  it('PR and Offset', () => {
    const c = ready()
    c.override = 100
    c.mode = 'T2'
    const p = twoPoints(c, [
      { t: 'PR', n: 1, a: { k: 'LPOS' } },
      { t: 'PR', n: 2, a: { k: 'LPOS' }, op: '-', b: { k: 'LPOS' } },
      { t: 'PRe', n: 2, i: 3, e: expr(num(-100)) },
      { t: 'MOVE', m: 'L', pos: { k: 'PR', n: 1 }, speed: 500, unit: 'mm/sec', term: fine, offset: 2 }
    ])
    void p
    const z0 = c.tcpWorldPose().z
    c.run(true)
    c.run_for(3000)
    expect(c.stats.runsFinished).toBe(1)
    expect(c.tcpWorldPose().z).toBeCloseTo(z0 - 100, 3)
  })
  it('a collision stops with SRVO-050 at the obstacle', () => {
    const floorZ = 900
    const c = ready()
    c.env = { penetration: cc => Math.max(0, floorZ - cc.tcpWorld().p[2]) }
    c.coord = 'WORLD'
    c.override = 100
    c.jogStart(3, -1)
    c.run_for(5000)
    expect(c.alarms.map(a => a.code)).toContain('SRVO-050')
    expect(c.tcpWorld().p[2]).toBeGreaterThanOrEqual(floorZ - 1e-6)
    // moving away is allowed after RESET
    c.reset()
    c.jogStart(3, 1)
    c.run_for(200)
    expect(c.tcpWorld().p[2]).toBeGreaterThan(floorZ + 1)
  })
  it('battery: BLAL warns, BZAL needs RES_PCA and mastering', () => {
    const c = ready()
    c.battery = 'low'
    c.tick(10)
    expect(c.alarms.map(a => a.code)).toContain('SRVO-065')
    expect(c.fault).toBe(false)
    c.battery = 'zero'
    c.tick(10)
    expect(c.alarms.map(a => a.code)).toContain('SRVO-062')
    expect(c.reset()).toBe(false)
    c.replaceBatteries()
    expect(c.resetPulseCoder()).toBe(true)
    c.reset()
    c.coord = 'WORLD'
    expect(c.jogStart(1, 1)).toBe('SRVO-075')
    c.coord = 'JOINT'
    c.override = 100
    c.jogStart(5, 1)
    c.run_for(2000)
    c.jogStop()
    expect(c.masterZero()).toBe(c.joints.every(j => Math.abs(j) <= 1))
    c.setJoints([0, 0, 0, 0, 0.5, 0])
    expect(c.masterZero()).toBe(true)
    expect(c.mastered).toBe(true)
  })
  it('UOP: PNS selects, PROD_START runs, *HOLD holds, FAULT and CMDENBL', () => {
    const c = new Controller({ joints: HOME })
    c.uopEnabled = true
    c.setMode('AUTO')
    c.setTp(false)
    for (const n of [UI_.IMSTP, UI_.HOLD, UI_.SFSPD, UI_.ENBL]) c.UI[n] = true
    c.tick(10)
    c.reset()
    c.tick(10)
    expect(c.UO[UO_.CMDENBL]).toBe(true)
    expect(c.UO[UO_.SYSRDY]).toBe(true)
    const p = newProgram('PNS0003')
    p.lines = [{ t: 'WAIT_T', v: num(2) }]
    c.addProgram(p)
    c.UI[UI_.PNS1] = true
    c.UI[UI_.PNS1 + 1] = true
    c.tick(10)
    c.UI[UI_.PNSTROBE] = true
    c.tick(10)
    expect(c.selected).toBe('PNS0003')
    expect(c.UO[UO_.SNACK]).toBe(true)
    c.UI[UI_.PROD_START] = true
    c.tick(10)
    expect(c.UO[UO_.PROGRUN]).toBe(true)
    c.UI[UI_.HOLD] = false
    c.tick(10)
    expect(c.UO[UO_.HELD]).toBe(true)
    c.UI[UI_.HOLD] = true
    c.UI[UI_.START] = true
    c.tick(10)
    expect(c.UO[UO_.PROGRUN]).toBe(true)
    c.UI[UI_.IMSTP] = false
    c.tick(10)
    expect(c.UO[UO_.FAULT]).toBe(true)
    expect(c.UO[UO_.CMDENBL]).toBe(false)
  })
})
