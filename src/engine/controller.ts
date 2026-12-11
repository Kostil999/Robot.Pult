// R-30iB Plus controller as a state machine: mode, servo, override, frames, registers, I/O, alarms,
// motion (J and L, FINE and CNT), jog and the TP interpreter. Pure TS, simulated time: tick(ms).

import { ALARMS, SEVERITY_RANK, type Severity, alarmDef } from './alarms'
import { type Joints, M20, type RobotModel, checkLimits, chain, configString, fk, ikTcp } from './kinematics'
import {
  type Pose, type Xform, IDENT, ZERO_POSE, compose, dist, interpXform, inverse, mmul, poseToXform, rotAngle,
  rotAxis, rotX, rotY, rotZ, xformToPose, col, add, scale, mvec
} from './math'
import { type Deadman, type Mode, type SafetyInputs, manualMode, manualMoveBlock, presentCauses, speedLimit } from './safety'
import {
  type Action, type Cond, type Expr, type Instr, type IoKind, type Operand, type PosOperand, type Position,
  type Program, type SpeedUnit, type Term, clonePosition, isMotion, matchEndfor, matchFor
} from './tp'

export type Coord = 'JOINT' | 'WORLD' | 'TOOL' | 'USER'
export const COORDS: Coord[] = ['JOINT', 'WORLD', 'TOOL', 'USER']
/** Override: 1..100 %, or the incremental jog steps FINE and VFINE */
export type Override = number | 'FINE' | 'VFINE'

export interface ActiveAlarm {
  code: string
  text: string
  severity: Severity
  /** simulated time in ms */
  time: number
  /** program and line or other detail, shown after the text */
  detail?: string
  seq: number
}

export interface Payload { mass: number; cog: [number, number, number] }

export type TaskStatus = 'ABORTED' | 'RUNNING' | 'PAUSED'

interface Frame { prog: string; line: number }

type Wait =
  | { k: 'motion'; line: number }
  | { k: 'time'; until: number }
  | { k: 'cond'; cond: Cond; started: number; timeoutLbl?: number }

export interface Task {
  status: TaskStatus
  stack: Frame[]
  wait: Wait | null
  /** started from the pendant (T1/T2): needs SHIFT and Deadman */
  fromTP: boolean
  /** why it paused: hold, step, alarm, shift, end */
  pauseReason: string
}

interface Motion {
  kind: 'J' | 'L'
  fromJ: Joints
  toJ: Joints
  fromX: Xform
  toX: Xform
  tool: Xform
  /** duration at 100 % override, s */
  duration: number
  s: number
  term: Term
  /** remaining fraction below which a CNT motion lets the program go on */
  release: number
  /** program line that started it (-1 for BWD or other) */
  line: number
  prog: string
  done: boolean
}

interface Jog { axis: number; dir: 1 | -1 }

/** The world around the robot. The cell (src/sim) implements it. */
export interface Env {
  /** how deep the robot (with Greifer and load) is inside an obstacle, mm; 0 = free */
  penetration(c: Controller): number
  /** called every tick after the robot moved */
  afterTick?(c: Controller, dtMs: number): void
}

export interface Stats {
  /** highest TCP speed seen in T1, mm/s */
  maxSpeedT1: number
  maxSpeed: number
  /** every alarm code raised, in order */
  raised: string[]
  /** finished top level program runs */
  runsFinished: number
  /** programs held (HOLD key, *HOLD) */
  holds: number
}

/** UOP inputs and outputs (FANUC standard assignment) */
export const UI_ = { IMSTP: 1, HOLD: 2, SFSPD: 3, CSTOPI: 4, RESET: 5, START: 6, HOME: 7, ENBL: 8, RSR1: 9, PNS1: 9, PNSTROBE: 17, PROD_START: 18 } as const
export const UO_ = { CMDENBL: 1, SYSRDY: 2, PROGRUN: 3, PAUSED: 4, HELD: 5, FAULT: 6, ATPERCH: 7, TPENBL: 8, BATALM: 9, BUSY: 10, ACK1: 11, SNO1: 11, SNACK: 19 } as const

const IO_SIZE = 257
const bits = () => new Array<boolean>(IO_SIZE).fill(false)

export interface ControllerOptions { model?: RobotModel; joints?: Joints; env?: Env }

export class Controller {
  model: RobotModel
  env?: Env
  /** simulated time, ms */
  time = 0

  // ---- safety inputs ----
  mode: Mode = 'T1'
  tpEnabled = true
  deadman: Deadman = 'released'
  estopTP = false
  estopCabinet = false
  fenceOpen = false
  externalStop = false
  battery: 'ok' | 'low' | 'zero' = 'ok'
  /** after SRVO-062: false until Mastering */
  mastered = true
  /** after RES_PCA and restart: pulse coder alarm reset, only JOINT jog until mastered */
  pulseReset = false
  /** SHIFT on the pendant is held */
  shift = false

  // ---- state ----
  joints: Joints
  override: Override = 10
  coord: Coord = 'JOINT'
  uf = 0
  ut = 0
  payloadNum = 0
  uframes: Pose[] = Array.from({ length: 10 }, () => ({ ...ZERO_POSE }))
  utools: Pose[] = Array.from({ length: 11 }, () => ({ ...ZERO_POSE }))
  payloads: Payload[] = Array.from({ length: 11 }, () => ({ mass: 0, cog: [0, 0, 0] }))
  frameComments = { uf: new Array<string>(10).fill(''), ut: new Array<string>(11).fill('') }

  R: number[] = new Array(201).fill(0)
  rComment: string[] = new Array(201).fill('')
  PR: (Position | null)[] = new Array(101).fill(null)
  prComment: string[] = new Array(101).fill('')
  timers: { running: boolean; ms: number }[] = Array.from({ length: 11 }, () => ({ running: false, ms: 0 }))

  DI = bits(); DO = bits(); RI = bits(); RO = bits(); UI = bits(); UO = bits()
  /** comments for I/O, like on the I/O screens */
  ioComment: Record<IoKind, string[]> = { DI: [], DO: [], RI: [], RO: [], UI: [], UO: [] }

  /** UOP enabled (signals from the SPS); off = the pendant and the operator panel only */
  uopEnabled = false
  /** program selection by the SPS */
  progSelect: 'PNS' | 'RSR' = 'PNS'
  /** RSR: program number for RSR1..RSR8 */
  rsrNum = [1, 2, 3, 4, 5, 6, 7, 8]
  /** home position for UO[7] ATPERCH */
  home: Joints = [0, 0, 0, 0, -90, 0]
  /** messages from MESSAGE[] lines */
  userMessages: string[] = []

  alarms: ActiveAlarm[] = []
  history: ActiveAlarm[] = []
  private seq = 0

  programs: Record<string, Program> = {}
  selected = ''
  task: Task = { status: 'ABORTED', stack: [], wait: null, fromTP: false, pauseReason: '' }
  stepMode = false
  /** offsets for Offset / Tool_Offset without a PR number */
  offsetCond = 0
  toolOffsetCond = 0

  motion: Motion | null = null
  private jog: Jog | null = null
  tcpSpeed = 0
  stats: Stats = { maxSpeedT1: 0, maxSpeed: 0, raised: [], runsFinished: 0, holds: 0 }
  /** last collision: what was hit */
  collision = ''

  private prevUI = bits()

  constructor(o: ControllerOptions = {}) {
    this.model = o.model ?? M20
    this.joints = [...(o.joints ?? this.home)] as Joints
    this.env = o.env
  }

  // =====================================================================
  // frames and positions
  // =====================================================================

  ufXform(n = this.uf): Xform { return n === 0 ? IDENT : poseToXform(this.uframes[n]) }
  utXform(n = this.ut): Xform { return n === 0 ? IDENT : poseToXform(this.utools[n]) }

  flange(): Xform { return fk(this.model, this.joints) }
  tcpWorld(): Xform { return compose(this.flange(), this.utXform()) }
  /** current TCP in the active user frame, as shown in POSITION USER */
  tcpUser(): Pose { return xformToPose(compose(inverse(this.ufXform()), this.tcpWorld())) }
  tcpWorldPose(): Pose { return xformToPose(this.tcpWorld()) }
  chain() { return chain(this.model, this.joints) }
  config(): string { return configString(this.joints) }

  /** Current position as a cartesian point in the active frames (what SHIFT+POINT records) */
  currentCart(): Position {
    return { kind: 'cart', pose: this.tcpUser(), cfg: this.config(), uf: this.uf, ut: this.ut }
  }
  currentJoint(): Position { return { kind: 'joint', j: [...this.joints] as Joints, uf: this.uf, ut: this.ut } }

  /** World TCP target of a position, using its own frames (or the active ones for PR) */
  private positionTarget(p: Position, uf: number): { kind: 'cart'; x: Xform } | { kind: 'joint'; j: Joints } {
    if (p.kind === 'joint') return { kind: 'joint', j: [...p.j] as Joints }
    return { kind: 'cart', x: compose(this.ufXform(uf), poseToXform(p.pose)) }
  }

  // =====================================================================
  // alarms
  // =====================================================================

  raise(code: string, detail?: string) {
    if (this.alarms.some(a => a.code === code)) return
    const d = alarmDef(code)
    const a: ActiveAlarm = { code, text: d.text, severity: d.severity, time: this.time, detail, seq: ++this.seq }
    this.alarms.unshift(a)
    this.history.unshift(a)
    if (this.history.length > 100) this.history.pop()
    this.stats.raised.push(code)
    this.applySeverity(d.severity, code)
  }

  /** Message that does not stay in the active list (only in the history), like WARN alarms after they are shown */
  warn(code: string, detail?: string) {
    const d = alarmDef(code)
    const a: ActiveAlarm = { code, text: d.text, severity: 'WARN', time: this.time, detail, seq: ++this.seq }
    this.history.unshift(a)
    if (this.history.length > 100) this.history.pop()
    this.stats.raised.push(code)
    this.lastWarn = a
  }
  lastWarn: ActiveAlarm | null = null

  private applySeverity(s: Severity, code: string) {
    if (SEVERITY_RANK[s] >= SEVERITY_RANK.STOP) {
      this.jog = null
      if (this.motion) this.motion.done = this.motion.done // keep it for resume
    }
    if (s === 'ABORT') this.abort()
    else if (SEVERITY_RANK[s] >= SEVERITY_RANK.PAUSE && this.task.status === 'RUNNING') this.pause('alarm ' + code)
  }

  /** Highest severity among active alarms */
  get worst(): Severity | null {
    let w: Severity | null = null
    for (const a of this.alarms) if (!w || SEVERITY_RANK[a.severity] > SEVERITY_RANK[w]) w = a.severity
    return w
  }
  /** FAULT lamp: any active alarm stronger than WARN */
  get fault(): boolean { return this.alarms.some(a => a.severity !== 'WARN') }
  /** Servo power is on */
  get servoReady(): boolean { return !this.alarms.some(a => a.severity === 'SERVO') && this.battery !== 'zero' }

  private safetyInputs(): SafetyInputs {
    return {
      mode: this.mode, tpEnabled: this.tpEnabled, deadman: this.deadman, estopTP: this.estopTP,
      estopCabinet: this.estopCabinet, fenceOpen: this.fenceOpen, externalStop: this.externalStop,
      imstp: this.uopEnabled && !this.UI[UI_.IMSTP], battery: this.battery
    }
  }

  /** RESET: clear every alarm whose cause is gone. Returns true if nothing stronger than WARN is left. */
  reset(): boolean {
    const present = new Set(presentCauses(this.safetyInputs()))
    if (this.battery === 'zero' || (!this.mastered && !this.pulseReset)) present.add('SRVO-062')
    this.alarms = this.alarms.filter(a => present.has(a.code))
    this.lastWarn = null
    this.collision = ''
    return !this.fault
  }

  private checkSafety() {
    for (const code of presentCauses(this.safetyInputs())) this.raise(code)
    if (this.battery === 'zero' && this.mastered) {
      this.mastered = false
      this.pulseReset = false
      this.raise('SRVO-062')
    }
  }

  // =====================================================================
  // batteries and mastering
  // =====================================================================

  /** Batteries replaced (with the cabinet on). Clears BLAL; after BZAL the robot still needs mastering. */
  replaceBatteries() {
    this.battery = 'ok'
    this.alarms = this.alarms.filter(a => a.code !== 'SRVO-065')
  }
  /** SYSTEM Master/Cal F3 RES_PCA + restart: pulse coder alarm reset, only JOINT jog until mastered */
  resetPulseCoder(): boolean {
    if (this.battery === 'zero') return false
    if (this.mastered) return true
    this.pulseReset = true
    this.alarms = this.alarms.filter(a => a.code !== 'SRVO-062')
    this.raise('SRVO-075')
    return true
  }
  /** Zero position mastering: the robot must stand at the witness marks (all axes 0 within 1 deg) */
  masterZero(): boolean {
    if (!this.pulseReset && !this.mastered) return false
    if (this.joints.some(j => Math.abs(j) > 1)) return false
    this.joints = [0, 0, 0, 0, 0, 0]
    this.mastered = true
    this.pulseReset = false
    this.alarms = this.alarms.filter(a => a.code !== 'SRVO-075' && a.code !== 'SRVO-062')
    return true
  }

  // =====================================================================
  // mode, keys and switches
  // =====================================================================

  setMode(m: Mode) {
    if (m === this.mode) return
    this.mode = m
    this.jog = null
    if (this.task.status === 'RUNNING') this.pause('mode')
  }
  setTp(on: boolean) {
    this.tpEnabled = on
    if (!on) this.jog = null
    if (this.task.status === 'RUNNING' && this.task.fromTP && !on) this.pause('tp')
  }
  setDeadman(d: Deadman) {
    this.deadman = d
    if (d !== 'enabled') this.jog = null
  }
  setShift(on: boolean) {
    this.shift = on
    if (!on) {
      this.jog = null
      if (this.task.status === 'RUNNING' && this.task.fromTP && manualMode(this.mode)) this.pause('shift')
    }
  }

  overrideValue(): number {
    return this.override === 'FINE' || this.override === 'VFINE' ? 1 : this.override
  }

  /** +% key. With SHIFT: VFINE, FINE, 5, 50, 100. Without: VFINE, FINE, 1..5 by 1, then by 5. */
  overrideUp(shift = false) {
    const o = this.override
    if (shift) {
      this.override = o === 'VFINE' ? 'FINE' : o === 'FINE' ? 5 : o < 5 ? 5 : o < 50 ? 50 : 100
      return
    }
    if (o === 'VFINE') this.override = 'FINE'
    else if (o === 'FINE') this.override = 1
    else if (o < 5) this.override = o + 1
    else this.override = Math.min(100, o + 5)
  }
  overrideDown(shift = false) {
    const o = this.override
    if (o === 'VFINE') return
    if (o === 'FINE') { this.override = 'VFINE'; return }
    if (shift) { this.override = o > 50 ? 50 : o > 5 ? 5 : 'FINE'; return }
    if (o > 5) this.override = o - 5
    else if (o > 1) this.override = o - 1
    else this.override = 'FINE'
  }

  nextCoord() {
    this.coord = COORDS[(COORDS.indexOf(this.coord) + 1) % COORDS.length]
  }

  // =====================================================================
  // jog
  // =====================================================================

  /** SHIFT + jog key. axis 1..6 (X Y Z W P R in cartesian coords). Returns the reason if refused. */
  jogStart(axis: number, dir: 1 | -1): string | null {
    const block = manualMoveBlock(this.safetyInputs())
    if (block) {
      if (block === 'SRVO-003') this.raise(block)
      else this.warn(block)
      return block
    }
    if (!this.shift) return 'SHIFT'
    if (!this.servoReady || this.fault) {
      this.warn('SYST-011', 'сначала RESET')
      return 'FAULT'
    }
    if (this.task.status === 'RUNNING') return 'RUNNING'
    if (!this.mastered && this.coord !== 'JOINT') {
      this.warn('SRVO-075')
      return 'SRVO-075'
    }
    if (this.override === 'FINE' || this.override === 'VFINE') {
      // incremental jog: one small step per key press
      const step = this.coord === 'JOINT'
        ? (this.override === 'FINE' ? 0.001 : 0.0001)
        : (this.override === 'FINE' ? 0.023 : 0.001)
      this.jogStep(axis, dir, step)
      return null
    }
    this.jog = { axis, dir }
    return null
  }
  jogStop() { this.jog = null }
  get jogging() { return this.jog !== null }

  /** Speed of a continuous jog at the current override: deg/s for JOINT and rotations, mm/s for XYZ */
  private jogRate(axis: number): number {
    const k = this.overrideValue() / 100
    if (this.coord === 'JOINT') return this.model.maxSpeed[axis - 1] * 0.5 * k
    if (axis <= 3) return this.model.maxLinear * k
    return 120 * k
  }

  /** Move by `amount` (deg or mm) on one jog axis. Returns false if blocked. */
  private jogStep(axis: number, dir: 1 | -1, amount: number): boolean {
    const d = amount * dir
    let target: Joints
    if (this.coord === 'JOINT') {
      target = [...this.joints] as Joints
      target[axis - 1] += d
      const lim = checkLimits(this.model, target)
      if (!lim.ok) {
        this.raise('MOTN-017', `J${lim.axis === 23 ? '2/J3' : lim.axis}`)
        return false
      }
    } else {
      const cur = this.tcpWorld()
      let R: Xform['R'] = cur.R
      let p = cur.p
      // axis directions of the jog frame
      const frameR = this.coord === 'WORLD' ? IDENT.R : this.coord === 'USER' ? this.ufXform().R : cur.R
      const ax = col(frameR, (axis - 1) % 3)
      if (axis <= 3) p = add(p, scale(ax, d))
      else R = mmul(rotAxis(ax, d), R)
      const res = ikTcp(this.model, { R, p }, this.utXform(), this.joints)
      if (!res.ok) {
        if (res.reason === 'reach') this.raise('MOTN-018')
        else this.raise('MOTN-017', `J${res.axis === 23 ? '2/J3' : res.axis}`)
        return false
      }
      target = res.j
    }
    return this.moveJointsTo(target)
  }

  /** Put the arm to new joints if nothing is hit. Returns false on a collision. */
  private moveJointsTo(j: Joints): boolean {
    const before = this.joints
    const depthBefore = this.env ? this.env.penetration(this) : 0
    this.joints = j
    if (this.env) {
      const depth = this.env.penetration(this)
      if (depth > 0 && depth >= depthBefore - 1e-9) {
        this.joints = before
        this.raise('SRVO-050')
        this.motion = null
        return false
      }
    }
    return true
  }

  // =====================================================================
  // motion
  // =====================================================================

  private speedLimitNow(): number {
    return Math.min(speedLimit(this.mode), this.model.maxLinear)
  }

  /** Start a motion to a position. Returns an alarm code if the target is impossible. */
  startMotion(kind: 'J' | 'L', target: { kind: 'cart'; x: Xform } | { kind: 'joint'; j: Joints }, speed: number, unit: SpeedUnit, term: Term, line = -1, prog = ''): string | null {
    const tool = this.utXform()
    let toJ: Joints
    let toX: Xform
    if (target.kind === 'joint') {
      const lim = checkLimits(this.model, target.j)
      if (!lim.ok) { this.raise('MOTN-017', `J${lim.axis === 23 ? '2/J3' : lim.axis}`); return 'MOTN-017' }
      toJ = target.j
      toX = compose(fk(this.model, toJ), tool)
    } else {
      const res = ikTcp(this.model, target.x, tool, this.joints)
      if (!res.ok) {
        if (res.reason === 'reach') { this.raise('MOTN-018'); return 'MOTN-018' }
        this.raise('MOTN-017', `J${res.axis === 23 ? '2/J3' : res.axis}`)
        return 'MOTN-017'
      }
      toJ = res.j
      toX = target.x
    }
    const fromJ = [...this.joints] as Joints
    const fromX = this.tcpWorld()
    let duration: number
    if (unit === 'sec') duration = speed
    else if (kind === 'J' || unit === '%') {
      const pct = unit === '%' ? speed : 100
      duration = 0
      for (let i = 0; i < 6; i++) duration = Math.max(duration, Math.abs(toJ[i] - fromJ[i]) / (this.model.maxSpeed[i] * pct / 100))
      if (kind === 'L') {
        const v = this.model.maxLinear * pct / 100
        duration = Math.max(duration, dist(fromX.p, toX.p) / v)
      }
    } else {
      const v = unit === 'cm/min' ? speed * 10 / 60 : speed
      duration = Math.max(dist(fromX.p, toX.p) / Math.min(v, this.model.maxLinear), rotAngle(fromX.R, toX.R) / 180)
    }
    duration = Math.max(duration, 0.02)
    let release = 0
    if (term.k === 'CNT' && term.v > 0) {
      // rounding: up to half the segment, at most ~150 mm of path
      const len = kind === 'L' ? dist(fromX.p, toX.p) : Math.max(dist(fromX.p, toX.p), 1)
      release = Math.min(0.5, (term.v / 100) * Math.min(0.5, 150 / Math.max(len, 1)))
    }
    this.motion = { kind, fromJ, toJ, fromX, toX, tool, duration, s: 0, term, release, line, prog, done: false }
    return null
  }

  /** May the robot move right now? (servo on, safety ok, and in T1/T2 the pendant conditions) */
  private motionAllowed(): boolean {
    if (!this.servoReady) return false
    if (this.alarms.some(a => SEVERITY_RANK[a.severity] >= SEVERITY_RANK.STOP)) return false
    if (manualMode(this.mode) && this.task.fromTP) {
      if (!this.tpEnabled || this.deadman !== 'enabled' || !this.shift) return false
    }
    if (this.mode === 'AUTO' && this.fenceOpen) return false
    return true
  }

  private stepMotion(dt: number) {
    const m = this.motion
    if (!m || m.done) return
    if (this.task.status !== 'RUNNING') return // HOLD or pause: the motion waits
    if (!this.motionAllowed()) return
    const ovr = this.overrideValue() / 100
    let ds = Math.min((dt / m.duration) * ovr, 1 - m.s)
    const vmax = this.speedLimitNow()
    // try the step; if the TCP or the flange would be too fast, shrink it
    for (let attempt = 0; attempt < 4; attempt++) {
      const s = Math.min(1, m.s + ds)
      const next = this.motionAt(m, s)
      if (!next) return
      const curTcp = this.tcpWorld()
      const nextTcp = compose(fk(this.model, next), m.tool)
      const v = Math.max(dist(curTcp.p, nextTcp.p), dist(this.flange().p, fk(this.model, next).p)) / dt
      if (v > vmax * 1.0001 && attempt < 3) { ds *= (vmax / v) * 0.999; continue }
      if (m.kind === 'L') {
        // singularity: the wrist would have to turn faster than it can
        for (let i = 3; i < 6; i++)
          if (Math.abs(next[i] - this.joints[i]) / dt > this.model.maxSpeed[i] * 1.5) {
            this.raise('MOTN-023')
            this.motion = null
            return
          }
      }
      if (!this.moveJointsTo(next)) return
      m.s = s
      if (s >= 1) m.done = true
      return
    }
  }

  private motionAt(m: Motion, s: number): Joints | null {
    if (m.kind === 'J') return m.fromJ.map((a, i) => a + (m.toJ[i] - a) * s) as Joints
    if (s >= 1) return [...m.toJ] as Joints
    const x = interpXform(m.fromX, m.toX, s)
    const res = ikTcp(this.model, x, m.tool, this.joints)
    if (!res.ok) {
      if (res.reason === 'reach') this.raise('MOTN-018')
      else this.raise('MOTN-017', `J${res.axis}`)
      this.motion = null
      return null
    }
    return res.j
  }

  private stepJog(dt: number) {
    const j = this.jog
    if (!j) return
    if (manualMoveBlock(this.safetyInputs()) || !this.shift || this.fault) { this.jog = null; return }
    let amount = this.jogRate(j.axis) * dt
    const before = this.tcpWorld()
    const beforeJ = this.joints
    if (!this.jogStep(j.axis, j.dir, amount)) { this.jog = null; return }
    // T1 limit for the jog
    const after = this.tcpWorld()
    const v = dist(before.p, after.p) / dt
    const vmax = this.speedLimitNow()
    if (v > vmax) {
      this.joints = beforeJ
      amount *= vmax / v * 0.999
      this.jogStep(j.axis, j.dir, amount)
    }
  }

  // =====================================================================
  // programs
  // =====================================================================

  addProgram(p: Program) { this.programs[p.name] = p }
  select(name: string): boolean {
    if (!this.programs[name]) return false
    if (this.task.status !== 'ABORTED') return false
    this.selected = name
    this.task.stack = [{ prog: name, line: 0 }]
    return true
  }
  get current(): Frame | undefined { return this.task.stack[this.task.stack.length - 1] }

  /** Why a start would fail right now, or null */
  startBlock(fromTP: boolean): string | null {
    if (!this.selected || !this.programs[this.selected]) return 'нет выбранной программы'
    if (this.fault || !this.servoReady) return 'активен Alarm, сначала RESET'
    if (!this.mastered) return 'робот не откалиброван (Mastering)'
    if (fromTP) {
      if (!manualMode(this.mode)) return 'в AUTO запуск только от SPS'
      if (!this.tpEnabled) return 'пульт выключен (TP OFF)'
      if (this.deadman !== 'enabled') return 'Deadman не в среднем положении'
      if (!this.shift) return 'нужно держать SHIFT'
    } else {
      if (this.mode !== 'AUTO') return 'ключ не в AUTO'
      if (this.tpEnabled) return 'пульт включён (TP ON)'
      if (this.fenceOpen) return 'Schutztür открыта'
    }
    return null
  }

  /**
   * Start or continue the selected program at a line (0-based), like SHIFT+FWD.
   * If the program is paused at that same line it continues the interrupted motion.
   */
  run(fromTP: boolean, line?: number): boolean {
    const why = this.startBlock(fromTP)
    if (why) {
      if (fromTP && !this.tpEnabled) this.warn('TPIF-104')
      else if (!fromTP && this.tpEnabled) this.warn('TPIF-106')
      else this.warn('INTP-105', why)
      return false
    }
    const t = this.task
    const top = this.current
    if (t.status === 'PAUSED' && top && (line === undefined || line === top.line)) {
      // the interrupted motion was lost (collision, limit): plan it again from here
      if (t.wait?.k === 'motion' && t.wait.line !== -2 && !this.motion) t.wait = null
      t.status = 'RUNNING'
      t.fromTP = fromTP
      t.pauseReason = ''
      return true
    }
    // fresh start (or the cursor was moved): from the given line of the selected program
    this.motion = null
    t.stack = [{ prog: this.selected, line: line ?? (t.status === 'PAUSED' && top ? top.line : 0) }]
    t.wait = null
    t.status = 'RUNNING'
    t.fromTP = fromTP
    t.pauseReason = ''
    return true
  }

  hold() {
    if (this.task.status === 'RUNNING') { this.pause('hold'); this.stats.holds++ }
    this.jog = null
  }
  pause(reason: string) {
    this.task.status = 'PAUSED'
    this.task.pauseReason = reason
  }
  /** FCTN ABORT (ALL) */
  abort() {
    const t = this.task
    t.status = 'ABORTED'
    t.wait = null
    t.pauseReason = ''
    // keep the cursor line of the top program
    const top = t.stack[0]
    t.stack = top ? [{ prog: this.selected || top.prog, line: t.stack[t.stack.length - 1]?.prog === top.prog ? t.stack[t.stack.length - 1].line : top.line }] : []
    this.motion = null
  }
  /** FCTN RELEASE WAIT: skip the current WAIT */
  releaseWait() {
    const w = this.task.wait
    if (w && (w.k === 'time' || w.k === 'cond')) {
      this.task.wait = null
      const f = this.current
      if (f) f.line++
    }
  }

  /** Move the cursor of a paused or aborted program */
  setLine(line: number) {
    const f = this.current
    if (!f || this.task.status === 'RUNNING') return
    const p = this.programs[f.prog]
    f.line = Math.max(0, Math.min(line, p ? p.lines.length : 0))
    if (this.task.status === 'PAUSED') { this.motion = null; this.task.wait = null }
  }

  /** SHIFT+BWD: move back to the previous motion line's point, always one step */
  backward(): boolean {
    if (this.task.status === 'RUNNING') return false
    const why = this.startBlock(true)
    if (why) { this.warn('INTP-105', why); return false }
    const f = this.current
    if (!f) return false
    const p = this.programs[f.prog]
    let k = Math.min(f.line, p.lines.length) - 1
    // from a paused motion line: go back to the point before it
    if (this.task.status === 'PAUSED' && this.motion && !this.motion.done) k = f.line - 1
    const here = this.tcpWorld()
    let ins: Extract<Instr, { t: 'MOVE' }> | null = null
    let tgt: ReturnType<Controller['moveTarget']> = ''
    for (; k >= 0; k--) {
      const l = p.lines[k]
      if (!isMotion(l)) continue
      tgt = this.moveTarget(p, l)
      if (typeof tgt === 'string') return false
      const x = tgt.kind === 'cart' ? tgt.x : compose(fk(this.model, tgt.j), this.utXform())
      // the robot already stands on this point: go one more back
      if (dist(x.p, here.p) < 0.5 && rotAngle(x.R, here.R) < 0.1) continue
      ins = l
      break
    }
    if (!ins || typeof tgt === 'string') { this.warn('INTP-105', 'выше нет движения'); return false }
    this.task.stack = [{ prog: f.prog, line: k }]
    if (this.startMotion(ins.m, tgt, ins.speed, ins.unit, { k: 'FINE' }, -1, f.prog)) return false
    this.task.status = 'RUNNING'
    this.task.fromTP = true
    this.task.wait = { k: 'motion', line: -2 }
    return true
  }

  // =====================================================================
  // interpreter
  // =====================================================================

  private val(o: Operand): number {
    switch (o.k) {
      case 'num': return o.v
      case 'R': return this.R[o.n] ?? 0
      case 'io': return this[o.io][o.n] ? 1 : 0
      case 'ON': return 1
      case 'OFF': return 0
      case 'TIMER': return Math.round((this.timers[o.n]?.ms ?? 0)) / 1000
      case 'PRe': {
        const p = this.PR[o.n]
        if (!p) { this.raise('INTP-311', `PR[${o.n}]`); return 0 }
        if (p.kind === 'joint') return p.j[o.i - 1] ?? 0
        return [p.pose.x, p.pose.y, p.pose.z, p.pose.w, p.pose.p, p.pose.r][o.i - 1] ?? 0
      }
    }
  }

  evalExpr(e: Expr): number {
    let v = this.val(e.first)
    for (const [op, o] of e.rest) {
      const b = this.val(o)
      switch (op) {
        case '+': v += b; break
        case '-': v -= b; break
        case '*': v *= b; break
        case '/': v = b === 0 ? 0 : v / b; break
        case 'DIV': v = b === 0 ? 0 : Math.trunc(v / b); break
        case 'MOD': v = b === 0 ? 0 : v % b; break
      }
    }
    return v
  }

  evalCond(c: Cond): boolean {
    const one = (l: number, op: string, r: number) => {
      switch (op) {
        case '=': return Math.abs(l - r) < 1e-9
        case '<>': return Math.abs(l - r) >= 1e-9
        case '<': return l < r
        case '>': return l > r
        case '<=': return l <= r + 1e-9
        default: return l >= r - 1e-9
      }
    }
    const res = c.items.map(i => one(this.val(i.l), i.op, this.val(i.r)))
    return c.join === 'AND' ? res.every(Boolean) : res.some(Boolean)
  }

  private posOperand(o: PosOperand, p: Program): Position | null {
    switch (o.k) {
      case 'LPOS': return this.currentCart()
      case 'JPOS': return this.currentJoint()
      case 'P': return p.points[o.n]?.pos ? clonePosition(p.points[o.n].pos!) : null
      case 'PR': return this.PR[o.n] ? clonePosition(this.PR[o.n]!) : null
    }
  }

  /** World target of a motion line, or an alarm code */
  private moveTarget(p: Program, ins: Extract<Instr, { t: 'MOVE' }>): { kind: 'cart'; x: Xform } | { kind: 'joint'; j: Joints } | string {
    let pos: Position | null
    let checkFrames = false
    if (ins.pos.k === 'P') {
      pos = p.points[ins.pos.n]?.pos ?? null
      checkFrames = true
      if (!pos) { this.raise('INTP-311', `P[${ins.pos.n}] не записана`); return 'INTP-311' }
    } else {
      pos = this.PR[ins.pos.n]
      if (!pos) { this.raise('INTP-311', `PR[${ins.pos.n}]`); return 'INTP-311' }
    }
    if (checkFrames && pos.kind === 'cart') {
      if (pos.uf !== this.uf) { this.raise('INTP-252', `точка UF ${pos.uf}, активен ${this.uf}`); return 'INTP-252' }
      if (pos.ut !== this.ut) { this.raise('INTP-253', `точка UT ${pos.ut}, активен ${this.ut}`); return 'INTP-253' }
    }
    // offsets need a cartesian target
    let tgt = this.positionTarget(pos, this.uf)
    const offPr = ins.offset === 'COND' ? this.offsetCond : ins.offset
    const toolPr = ins.toolOffset === 'COND' ? this.toolOffsetCond : ins.toolOffset
    if (offPr !== undefined || toolPr !== undefined) {
      let x = tgt.kind === 'cart' ? tgt.x : compose(fk(this.model, tgt.j), this.utXform())
      if (offPr !== undefined) {
        const o = this.PR[offPr]
        if (!o || o.kind !== 'cart') { this.raise('INTP-311', `PR[${offPr}]`); return 'INTP-311' }
        // offset in the user frame: shift the position, add the angles
        const uf = this.ufXform()
        const local = compose(inverse(uf), x)
        const lp = xformToPose(local)
        const moved = { x: lp.x + o.pose.x, y: lp.y + o.pose.y, z: lp.z + o.pose.z, w: lp.w + o.pose.w, p: lp.p + o.pose.p, r: lp.r + o.pose.r }
        x = compose(uf, poseToXform(moved))
      }
      if (toolPr !== undefined) {
        const o = this.PR[toolPr]
        if (!o || o.kind !== 'cart') { this.raise('INTP-311', `PR[${toolPr}]`); return 'INTP-311' }
        x = compose(x, poseToXform(o.pose))
      }
      tgt = { kind: 'cart', x }
    }
    return tgt
  }

  private jumpTo(p: Program, lbl: number): boolean {
    const i = p.lines.findIndex(l => l.t === 'LBL' && l.n === lbl)
    if (i < 0) { this.raise('INTP-224', `LBL[${lbl}]`); return false }
    this.current!.line = i
    return true
  }

  private doAction(p: Program, a: Action, nextLine: number): boolean {
    if (a.k === 'JMP') return this.jumpTo(p, a.lbl)
    return this.call(a.prog, nextLine)
  }

  private call(name: string, returnLine: number): boolean {
    if (!this.programs[name]) { this.raise('INTP-320', name); return false }
    if (this.task.stack.length >= 30) { this.raise('INTP-302'); return false }
    this.current!.line = returnLine
    this.task.stack.push({ prog: name, line: 0 })
    return true
  }

  /** Execute lines until something blocks. Called from tick. */
  private interpret() {
    const t = this.task
    let budget = 200
    while (t.status === 'RUNNING' && budget-- > 0) {
      // waiting for something?
      if (t.wait) {
        const w = t.wait
        if (w.k === 'motion') {
          const m = this.motion
          if (w.line === -2) {
            // BWD: always one step
            if (!m || m.done) { t.wait = null; this.pause('step') }
            return
          }
          const stepping = this.stepMode
          if (m && !m.done && (stepping || m.release === 0 || 1 - m.s > m.release)) return
          if (!m && this.fault) return
          t.wait = null
          this.current!.line++
          if (stepping) { this.pause('step'); return }
          continue
        }
        if (w.k === 'time') {
          if (this.time < w.until) return
          t.wait = null
          this.current!.line++
          if (this.stepMode) { this.pause('step'); return }
          continue
        }
        if (w.k === 'cond') {
          if (!this.evalCond(w.cond)) {
            if (w.timeoutLbl !== undefined && this.time - w.started >= this.waitTimeout) {
              t.wait = null
              const p = this.programs[this.current!.prog]
              if (!this.jumpTo(p, w.timeoutLbl)) return
              continue
            }
            return
          }
          t.wait = null
          this.current!.line++
          if (this.stepMode) { this.pause('step'); return }
          continue
        }
      }
      const f = this.current
      if (!f) { this.finish(); return }
      const p = this.programs[f.prog]
      if (!p) { this.raise('INTP-320', f.prog); return }
      if (f.line >= p.lines.length) {
        // end of program: return to the caller
        if (t.stack.length > 1) { t.stack.pop(); continue }
        this.finish()
        return
      }
      const ins = p.lines[f.line]
      const r = this.exec(p, ins)
      if (r === 'block') return
      if (r === 'stop') return
      if (r === 'next') f.line++
      // 'jump': the line was set by the instruction
      if (this.stepMode && t.status === 'RUNNING' && ins.t !== 'EMPTY' && ins.t !== 'REM' && ins.t !== 'LBL') {
        this.pause('step')
        return
      }
    }
  }

  /** WAIT ... TIMEOUT time ($WAITTMOUT), ms */
  waitTimeout = 3000

  private finish() {
    const t = this.task
    t.status = 'ABORTED'
    t.wait = null
    t.pauseReason = 'end'
    const name = t.stack[0]?.prog ?? this.selected
    const p = this.programs[name]
    t.stack = [{ prog: name, line: p ? p.lines.length : 0 }]
    this.stats.runsFinished++
  }

  private exec(p: Program, ins: Instr): 'next' | 'jump' | 'block' | 'stop' {
    const f = this.current!
    switch (ins.t) {
      case 'EMPTY': case 'REM': case 'LBL': return 'next'
      case 'MOVE': {
        const tgt = this.moveTarget(p, ins)
        if (typeof tgt === 'string') return 'stop'
        if (this.startMotion(ins.m, tgt, ins.speed, ins.unit, ins.term, f.line, p.name)) return 'stop'
        this.task.wait = { k: 'motion', line: f.line }
        return 'block'
      }
      case 'WAIT_T': {
        this.task.wait = { k: 'time', until: this.time + this.val(ins.v) * 1000 }
        return 'block'
      }
      case 'WAIT_C': {
        if (this.evalCond(ins.cond)) return 'next'
        this.task.wait = { k: 'cond', cond: ins.cond, started: this.time, timeoutLbl: ins.timeoutLbl }
        return 'block'
      }
      case 'IO': {
        const arr = this[ins.io]
        if (typeof ins.v === 'string') arr[ins.n] = ins.v === 'ON'
        else if ('pulse' in ins.v) { arr[ins.n] = true; this.pulses.push({ io: ins.io, n: ins.n, until: this.time + ins.v.pulse * 1000 }) }
        else arr[ins.n] = this.val(ins.v) !== 0
        return 'next'
      }
      case 'R': {
        this.R[ins.n] = this.evalExpr(ins.e)
        return 'next'
      }
      case 'PR': {
        const a = this.posOperand(ins.a, p)
        if (!a) { this.raise('INTP-311', 'PR'); return 'stop' }
        let res = a
        if (ins.op && ins.b) {
          const b = this.posOperand(ins.b, p)
          if (!b) { this.raise('INTP-311', 'PR'); return 'stop' }
          res = addPositions(a, b, ins.op === '+' ? 1 : -1)
        }
        this.PR[ins.n] = res
        return 'next'
      }
      case 'PRe': {
        const v = this.evalExpr(ins.e)
        let pr = this.PR[ins.n]
        if (!pr) pr = this.PR[ins.n] = { kind: 'cart', pose: { ...ZERO_POSE }, cfg: 'N U T, 0, 0, 0', uf: this.uf, ut: this.ut }
        if (pr.kind === 'joint') pr.j[ins.i - 1] = v
        else {
          const keys = ['x', 'y', 'z', 'w', 'p', 'r'] as const
          pr.pose[keys[ins.i - 1]] = v
        }
        return 'next'
      }
      case 'JMP': return this.jumpTo(p, ins.n) ? 'jump' : 'stop'
      case 'IF': {
        if (!this.evalCond(ins.cond)) return 'next'
        return this.doAction(p, ins.act, f.line + 1) ? 'jump' : 'stop'
      }
      case 'SELECT': {
        const v = this.R[ins.reg] ?? 0
        // the SELECT block: this line plus the CASE and ELSE lines below it
        const cases: { v: number; act: Action }[] = [{ v: ins.v, act: ins.act }]
        let elseAct: Action | null = null
        let end = f.line
        for (let i = f.line + 1; i < p.lines.length; i++) {
          const l = p.lines[i]
          if (l.t === 'CASE') { cases.push({ v: l.v, act: l.act }); end = i }
          else if (l.t === 'ELSE') { elseAct = l.act; end = i; break }
          else break
        }
        const hit = cases.find(c => Math.abs(c.v - v) < 1e-9)?.act ?? elseAct
        if (!hit) { f.line = end + 1; return 'jump' }
        return this.doAction(p, hit, end + 1) ? 'jump' : 'stop'
      }
      case 'CASE': case 'ELSE': return 'next' // reached only by falling through after a CALL returned
      case 'CALL': return this.call(ins.prog, f.line + 1) ? 'jump' : 'stop'
      case 'FOR': {
        const from = this.val(ins.from), to = this.val(ins.to)
        this.R[ins.reg] = from
        if (ins.down ? from < to : from > to) {
          const e = matchEndfor(p, f.line)
          f.line = e < 0 ? p.lines.length : e + 1
          return 'jump'
        }
        return 'next'
      }
      case 'ENDFOR': {
        const s = matchFor(p, f.line)
        if (s < 0) return 'next'
        const fo = p.lines[s] as Extract<Instr, { t: 'FOR' }>
        const to = this.val(fo.to)
        const v = (this.R[fo.reg] ?? 0) + (fo.down ? -1 : 1)
        this.R[fo.reg] = v
        if (fo.down ? v >= to : v <= to) { f.line = s + 1; return 'jump' }
        return 'next'
      }
      case 'UFRAME_NUM': this.uf = ins.v; return 'next'
      case 'UTOOL_NUM': this.ut = ins.v; return 'next'
      case 'PAYLOAD': this.payloadNum = ins.n; return 'next'
      case 'OFFSET_COND': this.offsetCond = ins.pr; return 'next'
      case 'TOOL_OFFSET_COND': this.toolOffsetCond = ins.pr; return 'next'
      case 'TIMER': {
        const tm = this.timers[ins.n]
        if (!tm) return 'next'
        if (ins.op === 'START') tm.running = true
        else if (ins.op === 'STOP') tm.running = false
        else { tm.running = false; tm.ms = 0 }
        return 'next'
      }
      case 'MESSAGE': this.userMessages.unshift(ins.text); return 'next'
      case 'PAUSE': f.line++; this.pause('PAUSE'); return 'stop'
      case 'ABORT': this.abort(); return 'stop'
      case 'END': {
        if (this.task.stack.length > 1) { this.task.stack.pop(); return 'jump' }
        this.finish()
        return 'stop'
      }
    }
  }

  private pulses: { io: 'DO' | 'RO' | 'UO'; n: number; until: number }[] = []

  // =====================================================================
  // UOP: signals from and to the SPS
  // =====================================================================

  private uop() {
    const ui = this.UI, uo = this.UO, prev = this.prevUI
    const rise = (n: number) => ui[n] && !prev[n]
    if (this.uopEnabled) {
      if (prev[UI_.HOLD] && !ui[UI_.HOLD]) this.hold()
      if (rise(UI_.RESET)) this.reset()
      if (rise(UI_.CSTOPI)) this.abort()
      const remote = this.cmdEnabled()
      if (remote && this.progSelect === 'RSR') {
        for (let k = 0; k < 8; k++) if (rise(UI_.RSR1 + k)) {
          const name = `RSR${String(this.rsrNum[k]).padStart(4, '0')}`
          if (this.task.status === 'ABORTED' && this.programs[name]) {
            this.selected = name
            this.task.stack = [{ prog: name, line: 0 }]
            this.run(false, 0)
            uo[UO_.ACK1 + k] = true
            this.pulses.push({ io: 'UO', n: UO_.ACK1 + k, until: this.time + 400 })
          }
        }
      }
      if (remote && this.progSelect === 'PNS' && rise(UI_.PNSTROBE)) {
        let n = 0
        for (let k = 0; k < 8; k++) if (ui[UI_.PNS1 + k]) n |= 1 << k
        const name = `PNS${String(n).padStart(4, '0')}`
        if (this.task.status === 'ABORTED' && this.programs[name]) {
          this.selected = name
          this.task.stack = [{ prog: name, line: 0 }]
          for (let k = 0; k < 8; k++) uo[UO_.SNO1 + k] = Boolean(n & (1 << k))
          uo[UO_.SNACK] = true
          this.pulses.push({ io: 'UO', n: UO_.SNACK, until: this.time + 400 })
        }
      }
      if (remote && rise(UI_.PROD_START) && this.task.status === 'ABORTED' && this.selected) this.run(false, 0)
      if (remote && rise(UI_.START) && this.task.status === 'PAUSED') this.run(false)
    }
    for (let i = 0; i < IO_SIZE; i++) prev[i] = ui[i]

    uo[UO_.CMDENBL] = this.cmdEnabled()
    uo[UO_.SYSRDY] = this.servoReady
    uo[UO_.PROGRUN] = this.task.status === 'RUNNING'
    uo[UO_.PAUSED] = this.task.status === 'PAUSED'
    uo[UO_.HELD] = this.task.status === 'PAUSED' && this.task.pauseReason === 'hold'
    uo[UO_.FAULT] = this.fault
    uo[UO_.ATPERCH] = this.joints.every((a, i) => Math.abs(a - this.home[i]) < 0.5)
    uo[UO_.TPENBL] = this.tpEnabled
    uo[UO_.BATALM] = this.battery !== 'ok'
    uo[UO_.BUSY] = this.busy
  }

  /** CMDENBL: the SPS may start programs */
  cmdEnabled(): boolean {
    return this.uopEnabled && this.mode === 'AUTO' && !this.tpEnabled && this.UI[UI_.ENBL] && this.UI[UI_.SFSPD] && this.UI[UI_.IMSTP] && !this.fault
  }

  get busy(): boolean {
    return this.task.status === 'RUNNING' || this.jog !== null
  }

  // =====================================================================
  // tick
  // =====================================================================

  /** Advance the simulated time. dtMs is usually 10..50. */
  tick(dtMs: number) {
    const dt = dtMs / 1000
    this.time += dtMs
    this.checkSafety()
    for (const tm of this.timers) if (tm.running) tm.ms += dtMs
    this.pulses = this.pulses.filter(p => {
      if (this.time >= p.until) { this[p.io][p.n] = false; return false }
      return true
    })
    this.uop()
    // the program may continue only with the conditions of its mode
    if (this.task.status === 'RUNNING' && this.task.fromTP && manualMode(this.mode) && (!this.shift || this.deadman !== 'enabled' || !this.tpEnabled))
      this.pause(!this.shift ? 'shift' : 'deadman')
    if (this.task.status === 'RUNNING' && !this.servoReady) this.pause('servo')
    const before = this.tcpWorld()
    this.stepJog(dt)
    this.interpret()
    this.stepMotion(dt)
    // CNT: a motion that released the program may still finish on its own
    this.interpret()
    const after = this.tcpWorld()
    this.tcpSpeed = dist(before.p, after.p) / dt
    if (this.mode === 'T1') this.stats.maxSpeedT1 = Math.max(this.stats.maxSpeedT1, this.tcpSpeed)
    this.stats.maxSpeed = Math.max(this.stats.maxSpeed, this.tcpSpeed)
    this.env?.afterTick?.(this, dtMs)
  }

  /** Run ticks for a duration (tests and fast forward) */
  run_for(ms: number, dtMs = 20) {
    for (let t = 0; t < ms; t += dtMs) this.tick(dtMs)
  }

  // helpers for tests and the sim
  setJoints(j: Joints) { this.joints = [...j] as Joints }
  /** world rotation helpers re-exported for the jog frames */
  static rot = { rotX, rotY, rotZ, mvec }
}

/** PR arithmetic: component by component */
export function addPositions(a: Position, b: Position, sign: 1 | -1): Position {
  if (a.kind === 'joint' && b.kind === 'joint') return { ...a, j: a.j.map((v, i) => v + sign * b.j[i]) as Joints }
  if (a.kind === 'cart' && b.kind === 'cart') {
    const p = a.pose, q = b.pose
    return { ...a, pose: { x: p.x + sign * q.x, y: p.y + sign * q.y, z: p.z + sign * q.z, w: p.w + sign * q.w, p: p.p + sign * q.p, r: p.r + sign * q.r } }
  }
  return a
}

export { ALARMS }
