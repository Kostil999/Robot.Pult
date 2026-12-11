// The iPendant as a state machine: a key press changes the screen, the menus, the cursor and the number entry.
// The UI only draws what view() returns and sends keys. Pure TS.

import { alarmDef } from './alarms'
import { type Xform, frameFromThreePoints, tcpFromThreePoints, xformToPose } from './math'
import type { Controller, Override } from './controller'
import { EDCMD, type Field, INST_MENU, fieldRanges, fieldsOf, renumber } from './editor'
import { type IoKind, type Instr, type Program, type Term, cloneProgram, instrText, isMotion, newProgram, nextPointNumber, programText, validProgramName } from './tp'

export type JogKey = 'J1+' | 'J1-' | 'J2+' | 'J2-' | 'J3+' | 'J3-' | 'J4+' | 'J4-' | 'J5+' | 'J5-' | 'J6+' | 'J6-'
export type Key =
  | 'F1' | 'F2' | 'F3' | 'F4' | 'F5'
  | 'PREV' | 'NEXT' | 'SHIFT' | 'MENU' | 'SELECT' | 'EDIT' | 'DATA' | 'FCTN' | 'DISP'
  | 'STEP' | 'HOLD' | 'FWD' | 'BWD' | 'RESET' | 'ENTER' | 'ITEM' | 'BACKSPACE'
  | 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | 'COORD' | 'OVR+' | 'OVR-' | 'POSN' | 'IO'
  | JogKey
  | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | '-' | ','

export const JOG_KEYS: JogKey[] = ['J1+', 'J1-', 'J2+', 'J2-', 'J3+', 'J3-', 'J4+', 'J4-', 'J5+', 'J5-', 'J6+', 'J6-']

export type Screen =
  | 'HINTS' | 'SELECT' | 'EDIT' | 'DATA' | 'PR_DETAIL' | 'POSITION' | 'ALARM' | 'IO'
  | 'FRAMES' | 'FRAME_DETAIL' | 'MASTER' | 'USER' | 'FILE'

export interface Row {
  text: string
  /** cursor on this row */
  cur?: boolean
  /** the program is executing this line */
  run?: boolean
  /** dim text (headers, [End]) */
  dim?: boolean
  /** EDIT: the field under the cursor, as a [start, end) range in text */
  field?: [number, number]
}

export interface Popup { title: string; items: string[]; cursor: number }

export interface PendantView {
  /** status lamps at the top of the iPendant */
  lamps: { busy: boolean; step: boolean; hold: boolean; fault: boolean; run: boolean; io: boolean; prod: boolean; tcyc: boolean }
  /** top line: program, line, mode, state, coord, override */
  status: { prog: string; line: string; mode: string; state: string; coord: string; override: string }
  /** latest alarm line (red), or empty */
  alarm: string
  title: string
  titleRight: string
  rows: Row[]
  /** input / message line above the function keys */
  prompt: string
  fkeys: [string, string, string, string, string]
  popup?: Popup
  /** number or text entry in progress; text = the UI should offer a keyboard */
  input?: { label: string; buf: string; text: boolean }
  /** Russian explanation of an alarm, shown by the trainer next to the pendant */
  help?: { code: string; text: string; what: string; todo: string }
}

type PopupKind = 'MENU' | 'FCTN' | 'TYPE' | 'FRAMESEL' | 'DEFMOTION' | 'CONFIRM' | 'INST' | 'EDCMD' | 'CHOICE'

interface PopupState extends Popup {
  kind: PopupKind
  page?: number
  onPick: (i: number) => void
}

interface Input {
  label: string
  buf: string
  /** numbers or text */
  text?: boolean
  /** text is upper case only (program names) */
  upper?: boolean
  apply: (s: string) => void
}

const MENU_P1 = ['1 UTILITIES', '2 TEST CYCLE', '3 MANUAL FCTNS', '4 ALARM', '5 I/O', '6 SETUP', '7 FILE', '8', '9 USER', '0 -- NEXT --']
const MENU_P2 = ['1 SELECT', '2 EDIT', '3 DATA', '4 STATUS', '5 POSITION', '6 SYSTEM', '7', '8', '9', '0 -- NEXT --']
const FCTN_ITEMS = ['1 ABORT (ALL)', '2 Disable FWD/BWD', '3 CHANGE GROUP', '4 RELEASE WAIT', '5 QUICK/FULL MENUS', '6 SAVE', '7 PRINT SCREEN', '8 CYCLE POWER']

/** Default motion lines like on the real pendant (F1 POINT without SHIFT) */
export const DEFAULT_MOTIONS: { m: 'J' | 'L'; speed: number; unit: '%' | 'mm/sec'; term: Term }[] = [
  { m: 'J', speed: 100, unit: '%', term: { k: 'FINE' } },
  { m: 'J', speed: 100, unit: '%', term: { k: 'CNT', v: 100 } },
  { m: 'L', speed: 100, unit: 'mm/sec', term: { k: 'FINE' } },
  { m: 'L', speed: 100, unit: 'mm/sec', term: { k: 'CNT', v: 100 } }
]

const ovrText = (o: Override) => (typeof o === 'number' ? `${o}%` : o)
const f3 = (v: number) => v.toFixed(3).padStart(10)

export class Pendant {
  c: Controller
  screen: Screen = 'HINTS'
  private history: Screen[] = []
  private popup: PopupState | null = null
  private input: Input | null = null
  private confirm: { text: string; yes: () => void } | null = null
  message = ''
  /** cursor row per screen */
  cursor: Record<string, number> = {}
  fpage = 0
  posView: 'JOINT' | 'USER' | 'WORLD' = 'JOINT'
  dataType: 'R' | 'PR' = 'R'
  ioType: IoKind = 'DI'
  alarmView: 'ACTIVE' | 'HIST' = 'ACTIVE'
  frameType: 'TOOL' | 'USER' = 'TOOL'
  /** register or frame number open in a detail screen */
  detail = 1
  /** PR_DETAIL shows a position register or a point P[] of the selected program */
  detailOf: 'PR' | 'P' = 'PR'
  /** FRAME_DETAIL: Direct Entry or Three Point, and the recorded points per frame */
  frameMethod: 'DIRECT' | 'THREE' = 'DIRECT'
  threePts: Record<string, (Xform | null)[]> = {}
  /** default motion for SHIFT+POINT */
  defMotion = 0
  /** Disable FWD/BWD from FCTN */
  fwdDisabled = false
  /** DISP: two windows (the UI decides how) */
  split = false
  helpOpen = false
  /** EDIT: field under the cursor on the line, -1 = line number */
  field = -1
  /** EDCMD Copy/Paste buffer */
  clip: Instr[] = []
  /** EDCMD Undo: copies of the program before each change */
  private undoStack: Program[] = []
  /** the USB stick UD1: in the pendant, with the backups made from the FILE screen */
  usb: { what: string; time: number; programs: Record<string, Program>; R?: number[] }[] = []
  /** keys currently held (for jog keys and SHIFT) */
  private held = new Set<Key>()

  constructor(c: Controller) {
    this.c = c
  }

  // =====================================================================
  // input
  // =====================================================================

  get shift() { return this.c.shift }

  /** A key goes down. Jog keys and SHIFT act while held, everything else on press. */
  press(k: Key) {
    if (this.held.has(k) && (k === 'SHIFT' || k.startsWith('J'))) return
    this.held.add(k)
    if (k === 'SHIFT') { this.c.setShift(true); return }
    if ((JOG_KEYS as string[]).includes(k)) { this.jog(k as JogKey); return }
    this.key(k)
  }

  /** A key comes up. */
  release(k: Key) {
    this.held.delete(k)
    if (k === 'SHIFT') { this.c.setShift(false); return }
    if ((JOG_KEYS as string[]).includes(k)) {
      if (![...this.held].some(h => (JOG_KEYS as string[]).includes(h))) this.c.jogStop()
    }
  }

  /** press and release, for tests and simple buttons */
  tap(...keys: Key[]) {
    for (const k of keys) { this.press(k); this.release(k) }
  }

  /** text typed on the on-screen keyboard (program names, comments) */
  typeText(s: string) {
    if (this.input?.text) this.input.buf = (this.input.buf + (this.input.upper ? s.toUpperCase() : s)).slice(0, 36)
  }

  /** the whole text of the entry, from a phone keyboard field */
  setText(s: string) {
    if (this.input?.text) this.input.buf = (this.input.upper ? s.toUpperCase() : s).slice(0, 36)
  }

  private jog(k: JogKey) {
    const axis = Number(k[1])
    const dir = k[2] === '+' ? 1 : -1
    if (!this.c.shift) { this.message = 'Для движения держите SHIFT'; return }
    const r = this.c.jogStart(axis, dir)
    if (r === 'TPIF-104') this.message = 'TPIF-104 Teach Pendant is disabled'
    else if (r === 'FAULT') this.message = 'Сначала RESET'
    else if (r === 'SRVO-075') this.message = 'SRVO-075 Только JOINT до Mastering'
    else if (r === null) this.message = ''
  }

  private key(k: Key) {
    const c = this.c
    // keys that always work
    switch (k) {
      case 'RESET': c.reset(); this.message = ''; return
      case 'HOLD': c.hold(); return
      case 'STEP': c.stepMode = !c.stepMode; return
      case 'OVR+': c.overrideUp(c.shift); return
      case 'OVR-': c.overrideDown(c.shift); return
      case 'FWD': if (c.shift) this.fwd(); return
      case 'BWD': if (c.shift) this.bwd(); return
    }
    if (this.confirm) {
      if (k === 'F4') { const y = this.confirm.yes; this.confirm = null; y() }
      else if (k === 'F5' || k === 'PREV') this.confirm = null
      return
    }
    if (this.popup) { this.popupKey(k); return }
    if (this.input) { this.inputKey(k); return }
    switch (k) {
      case 'MENU': this.openMenu(); return
      case 'FCTN': this.openFctn(); return
      case 'SELECT': this.go('SELECT'); return
      case 'EDIT': this.openEdit(); return
      case 'DATA': this.go(this.dataType === 'PR' && this.screen === 'PR_DETAIL' ? 'PR_DETAIL' : 'DATA'); return
      case 'POSN': this.go('POSITION'); return
      case 'IO': this.go('IO'); return
      case 'DISP': this.split = !this.split; return
      case 'PREV': this.back(); return
      case 'NEXT': this.fpage = (this.fpage + 1) % this.fpages().length; return
      case 'COORD':
        if (c.shift) this.openFrameSel()
        else c.nextCoord()
        return
      case 'UP': this.moveCursor(-1); return
      case 'DOWN': this.moveCursor(1); return
      case 'LEFT': case 'RIGHT':
        if (this.screen === 'EDIT') this.moveField(k === 'LEFT' ? -1 : 1)
        return
      case 'ITEM': this.startInput('Введите номер:', s => this.setCursor(Number(s) - 1)); return
      case 'ENTER': this.enter(); return
      case 'BACKSPACE': return
    }
    if (/^[0-9.\-]$/.test(k)) { this.digit(k); return }
    if (/^F[1-5]$/.test(k)) this.fkey(Number(k[1]) as 1 | 2 | 3 | 4 | 5)
  }

  // =====================================================================
  // navigation
  // =====================================================================

  go(s: Screen) {
    if (s !== this.screen) {
      this.history.push(this.screen)
      if (this.history.length > 20) this.history.shift()
    }
    this.screen = s
    this.fpage = 0
    this.message = ''
    this.helpOpen = false
  }
  private back() {
    const s = this.history.pop()
    if (s) { this.screen = s; this.fpage = 0 }
  }

  private openEdit() {
    if (!this.c.selected || !this.c.programs[this.c.selected]) {
      this.go('SELECT')
      this.message = 'Программа не выбрана'
      return
    }
    this.go('EDIT')
  }

  private rowsCount(): number {
    const c = this.c
    switch (this.screen) {
      case 'SELECT': return this.programList().length
      case 'EDIT': return (this.prog()?.lines.length ?? 0) + 1
      case 'DATA': return this.dataType === 'R' ? 200 : 100
      case 'PR_DETAIL': case 'FRAME_DETAIL': return 6
      case 'ALARM': return Math.max(1, (this.alarmView === 'ACTIVE' ? c.alarms : c.history).length)
      case 'IO': return 64
      case 'FRAMES': return this.frameType === 'TOOL' ? 10 : 9
      case 'MASTER': return 7
      case 'FILE': return Math.max(1, this.usb.length)
      default: return 1
    }
  }
  private cur(): number { return this.cursor[this.screen] ?? 0 }
  private setCursor(n: number) {
    const max = this.rowsCount() - 1
    this.cursor[this.screen] = Math.max(0, Math.min(max, n))
    if (this.screen === 'EDIT') this.c.setLine(this.cursor.EDIT)
  }
  private moveCursor(d: number) {
    // SHIFT + arrow jumps a page
    this.setCursor(this.cur() + d * (this.c.shift ? 8 : 1))
    if (this.screen === 'EDIT') this.field = Math.min(this.field, this.lineFields().length - 1)
  }

  prog(): Program | undefined { return this.c.programs[this.c.selected] }
  programList(): Program[] { return Object.values(this.c.programs).sort((a, b) => a.name.localeCompare(b.name)) }

  // =====================================================================
  // popups, confirm and number entry
  // =====================================================================

  private openMenu() {
    const page = 0
    this.popup = {
      kind: 'MENU', title: 'MENU', items: MENU_P1, cursor: 0, page,
      onPick: i => this.menuPick(this.popup?.page ?? 0, i)
    }
  }
  private menuPick(page: number, i: number) {
    const item = (page === 0 ? MENU_P1 : MENU_P2)[i]
    if (item.startsWith('0')) {
      // next page
      const p = page === 0 ? 1 : 0
      this.popup = { kind: 'MENU', title: 'MENU', items: p === 0 ? MENU_P1 : MENU_P2, cursor: 0, page: p, onPick: j => this.menuPick(p, j) }
      return
    }
    this.popup = null
    const name = item.slice(2)
    switch (name) {
      case 'UTILITIES': this.go('HINTS'); return
      case 'ALARM': this.go('ALARM'); return
      case 'I/O': this.go('IO'); return
      case 'SETUP': this.go('FRAMES'); return
      case 'USER': this.go('USER'); return
      case 'FILE': this.go('FILE'); return
      case 'SELECT': this.go('SELECT'); return
      case 'EDIT': this.openEdit(); return
      case 'DATA': this.go('DATA'); return
      case 'POSITION': this.go('POSITION'); return
      case 'SYSTEM': this.go('MASTER'); return
      default: this.message = `${name}: в этом тренажёре пока нет`
    }
  }

  private openFctn() {
    this.popup = {
      kind: 'FCTN', title: 'FUNCTION', items: FCTN_ITEMS, cursor: 0,
      onPick: i => {
        this.popup = null
        switch (i) {
          case 0: this.c.abort(); this.message = 'Программа прервана (ABORT)'; break
          case 1: this.fwdDisabled = !this.fwdDisabled; break
          case 3: this.c.releaseWait(); break
          case 7: this.c.abort(); this.c.reset(); this.screen = 'HINTS'; this.history = []; this.message = 'Перезапуск контроллера'; break
          default: this.message = 'В этом тренажёре пока нет'
        }
      }
    }
  }

  private openFrameSel() {
    const c = this.c
    const items = () => [`Tool   ${c.ut}`, `User   ${c.uf}`]
    this.popup = {
      kind: 'FRAMESEL', title: 'Frame select (цифра = номер)', items: items(), cursor: 0,
      onPick: () => { this.popup = null }
    }
  }

  private popupKey(k: Key) {
    const p = this.popup!
    if (k === 'PREV' || k === 'MENU' && p.kind === 'MENU' || k === 'FCTN' && p.kind === 'FCTN') { this.popup = null; return }
    if (k === 'UP') { p.cursor = (p.cursor + p.items.length - 1) % p.items.length; return }
    if (k === 'DOWN') { p.cursor = (p.cursor + 1) % p.items.length; return }
    if (k === 'ENTER') { p.onPick(p.cursor); return }
    if (/^[0-9]$/.test(k)) {
      const n = Number(k)
      if (p.kind === 'FRAMESEL') {
        if (p.cursor === 0 && n <= 10) this.c.ut = n
        if (p.cursor === 1 && n <= 9) this.c.uf = n
        p.items = [`Tool   ${this.c.ut}`, `User   ${this.c.uf}`]
        return
      }
      // number keys pick a menu line: 1..9, 0 = 10th
      const idx = n === 0 ? 9 : n - 1
      if (idx < p.items.length && p.items[idx].trim() !== String(n)) { p.cursor = idx; p.onPick(idx) }
    }
  }

  private startInput(label: string, apply: (s: string) => void, text = false, first = '', upper = false) {
    this.input = { label, buf: first, apply, text, upper }
  }

  private inputKey(k: Key) {
    const inp = this.input!
    if (k === 'ENTER') {
      this.input = null
      if (inp.buf !== '') inp.apply(inp.buf)
      return
    }
    if (k === 'PREV') { this.input = null; return }
    if (k === 'BACKSPACE') { inp.buf = inp.buf.slice(0, -1); return }
    if (/^[0-9.\-]$/.test(k)) inp.buf += k
    else if (inp.text && k === ',') inp.buf += k
  }

  private digit(k: Key) {
    const c = this.c
    const row = this.cur()
    switch (this.screen) {
      case 'DATA':
        if (this.dataType === 'R') {
          this.startInput(`R[${row + 1}] =`, s => { const v = Number(s); if (Number.isFinite(v)) c.R[row + 1] = v }, false, k)
        }
        return
      case 'PR_DETAIL': {
        this.startInput('Значение:', s => this.setPrElement(row, Number(s)), false, k)
        return
      }
      case 'FRAME_DETAIL': {
        if (this.frameMethod === 'DIRECT') this.startInput('Значение:', s => this.setFrameElement(row, Number(s)), false, k)
        return
      }
      case 'EDIT': {
        const f = this.lineFields()[this.field]
        if (f?.kind === 'num') this.editField(f, k)
        else this.startInput('Номер строки:', s => this.setCursor(Number(s) - 1), false, k)
        return
      }
    }
  }

  // =====================================================================
  // function keys and ENTER per screen
  // =====================================================================

  private fpages(): string[][] {
    switch (this.screen) {
      case 'SELECT': return [['[TYPE]', 'CREATE', 'DELETE', 'MONITOR', '[ATTR]'], ['COPY', 'DETAIL', 'LOAD', 'SAVE AS', 'PRINT']]
      case 'EDIT': return [['POINT', '', '', '[CHOICE]', 'TOUCHUP'], ['[INST]', '[EDCMD]', 'POSITION', '[CHOICE]', '']]
      case 'DATA': return this.dataType === 'R'
        ? [['[TYPE]', '', '', '', '']]
        : [['[TYPE]', 'MOVE_TO', 'RECORD', 'POSITION', 'CLEAR']]
      case 'PR_DETAIL': return [['CONFIG', 'DONE', '', '', '[REPRE]']]
      case 'POSITION': return [['', 'JNT', 'USER', 'WRLD', '']]
      case 'ALARM': return [['[TYPE]', '', this.alarmView === 'ACTIVE' ? 'HIST' : 'ACTIVE', this.alarmView === 'HIST' ? 'CLEAR' : '', 'HELP']]
      case 'IO': return [['[TYPE]', 'CONFIG', 'IN/OUT', 'ON', 'OFF']]
      case 'FRAMES': return [['[TYPE]', 'DETAIL', '[OTHER]', 'CLEAR', 'SETIND']]
      case 'FRAME_DETAIL': return this.frameMethod === 'THREE'
        ? [['[TYPE]', '[METHOD]', 'FRAME', 'MOVE_TO', 'RECORD'], ['DONE', '', '', '', '']]
        : [['[TYPE]', '[METHOD]', 'FRAME', '', 'DONE']]
      case 'MASTER': return [['[TYPE]', 'LOAD', 'RES_PCA', '', 'DONE']]
      case 'FILE': return [['[TYPE]', '[DIR]', 'RESTORE', '[BACKUP]', '[UTIL]']]
      default: return [['', '', '', '', '']]
    }
  }

  private fkey(n: 1 | 2 | 3 | 4 | 5) {
    const c = this.c
    const label = this.fpages()[this.fpage]?.[n - 1] ?? ''
    const row = this.cur()
    switch (this.screen) {
      case 'SELECT': {
        if (label === 'CREATE') {
          this.startInput('Program Name:', s => this.createProgram(s), true, '', true)
        } else if (label === 'DELETE') {
          const p = this.programList()[row]
          if (!p) return
          if (c.task.status !== 'ABORTED' && c.selected === p.name) { this.message = 'Программа выполняется, сначала ABORT'; return }
          this.confirm = { text: `Delete ${p.name}?`, yes: () => { delete c.programs[p.name]; if (c.selected === p.name) c.selected = ''; this.setCursor(row) } }
        } else if (label) this.message = `${label}: в этом тренажёре пока нет`
        return
      }
      case 'EDIT': {
        if (label === 'POINT') {
          if (c.shift) this.recordPoint(this.defMotion)
          else this.popup = {
            kind: 'DEFMOTION', title: 'Default motion', cursor: this.defMotion,
            items: DEFAULT_MOTIONS.map((d, i) => `${i + 1} ${d.m} P[] ${d.speed}${d.unit} ${d.term.k === 'FINE' ? 'FINE' : 'CNT' + d.term.v}`),
            onPick: i => { this.popup = null; this.defMotion = i; this.recordPoint(i) }
          }
        } else if (label === 'TOUCHUP') {
          if (c.shift) this.touchup()
          else this.message = 'TOUCHUP: держите SHIFT'
        } else if (label === '[CHOICE]') {
          const f = this.lineFields()[this.field]
          if (f?.choices) this.openChoice(f)
          else this.message = 'Здесь нет выбора: поставьте курсор на поле (стрелки влево и вправо)'
        } else if (label === '[INST]') this.openInst()
        else if (label === '[EDCMD]') this.openEdcmd()
        else if (label === 'POSITION') {
          const p = this.prog()
          const l = p?.lines[row]
          if (!p || !isMotion(l)) { this.message = 'POSITION: курсор на строку движения'; return }
          if (l.pos.k === 'PR') { this.detailOf = 'PR'; this.detail = l.pos.n; this.go('PR_DETAIL'); return }
          if (!p.points[l.pos.n]?.pos) { this.message = `P[${l.pos.n}] не записана: SHIFT+TOUCHUP`; return }
          this.detailOf = 'P'; this.detail = l.pos.n; this.cursor.PR_DETAIL = 0; this.go('PR_DETAIL')
        }
        return
      }
      case 'DATA': {
        if (label === '[TYPE]') {
          this.popup = {
            kind: 'TYPE', title: 'TYPE', items: ['1 Registers', '2 Position Reg'], cursor: this.dataType === 'R' ? 0 : 1,
            onPick: i => { this.popup = null; this.dataType = i === 0 ? 'R' : 'PR'; this.cursor.DATA = 0 }
          }
        } else if (label === 'RECORD') {
          if (!c.shift) { this.message = 'RECORD: держите SHIFT'; return }
          c.PR[row + 1] = c.currentCart()
          this.message = `Позиция записана в PR[${row + 1}]`
        } else if (label === 'POSITION') {
          this.detail = row + 1
          if (!c.PR[this.detail]) c.PR[this.detail] = { kind: 'cart', pose: { x: 0, y: 0, z: 0, w: 0, p: 0, r: 0 }, cfg: 'N U T, 0, 0, 0', uf: c.uf, ut: c.ut }
          this.detailOf = 'PR'
          this.go('PR_DETAIL')
        } else if (label === 'CLEAR') {
          this.confirm = { text: `Clear PR[${row + 1}]?`, yes: () => { c.PR[row + 1] = null } }
        } else if (label === 'MOVE_TO') this.message = 'MOVE_TO: будет позже'
        return
      }
      case 'PR_DETAIL': {
        if (label === 'DONE') this.back()
        else if (label === '[REPRE]') {
          if (this.detailOf === 'P') { this.message = 'REPRE для P[] в этом тренажёре нет'; return }
          const pr = c.PR[this.detail]
          this.popup = {
            kind: 'TYPE', title: 'REPRE', items: ['1 Cartesian', '2 Joint'], cursor: pr?.kind === 'joint' ? 1 : 0,
            onPick: i => {
              this.popup = null
              c.PR[this.detail] = i === 0
                ? { kind: 'cart', pose: { x: 0, y: 0, z: 0, w: 0, p: 0, r: 0 }, cfg: 'N U T, 0, 0, 0', uf: c.uf, ut: c.ut }
                : { kind: 'joint', j: [0, 0, 0, 0, 0, 0], uf: c.uf, ut: c.ut }
            }
          }
        }
        return
      }
      case 'POSITION': {
        if (label === 'JNT') this.posView = 'JOINT'
        if (label === 'USER') this.posView = 'USER'
        if (label === 'WRLD') this.posView = 'WORLD'
        return
      }
      case 'ALARM': {
        if (label === 'HIST' || label === 'ACTIVE') { this.alarmView = label === 'HIST' ? 'HIST' : 'ACTIVE'; this.cursor.ALARM = 0 }
        else if (label === 'CLEAR' && c.shift) { c.history = []; this.cursor.ALARM = 0 }
        else if (label === 'CLEAR') this.message = 'CLEAR: держите SHIFT'
        else if (label === 'HELP') this.helpOpen = !this.helpOpen
        return
      }
      case 'IO': {
        if (label === '[TYPE]') {
          this.popup = {
            kind: 'TYPE', title: 'TYPE', items: ['1 Digital', '2 Robot', '3 UOP'], cursor: 0,
            onPick: i => {
              this.popup = null
              const isOut = this.ioType.endsWith('O')
              this.ioType = ([['DI', 'DO'], ['RI', 'RO'], ['UI', 'UO']] as IoKind[][])[i][isOut ? 1 : 0]
              this.cursor.IO = 0
            }
          }
        } else if (label === 'IN/OUT') {
          const t = this.ioType
          this.ioType = (t[0] + (t[1] === 'I' ? 'O' : 'I')) as IoKind
          this.cursor.IO = 0
        } else if (label === 'ON' || label === 'OFF') {
          if (this.ioType !== 'DO' && this.ioType !== 'RO') { this.message = 'Входы меняет только оборудование'; return }
          c[this.ioType][row + 1] = label === 'ON'
        }
        return
      }
      case 'FRAMES': {
        if (label === '[TYPE]' || label === '[OTHER]') {
          this.frameType = this.frameType === 'TOOL' ? 'USER' : 'TOOL'
          this.cursor.FRAMES = 0
        } else if (label === 'DETAIL') {
          this.detail = row + 1
          this.go('FRAME_DETAIL')
        } else if (label === 'CLEAR') {
          const n = row + 1
          this.confirm = { text: `Clear ${this.frameType === 'TOOL' ? 'Tool' : 'User'} Frame ${n}?`, yes: () => {
            const arr = this.frameType === 'TOOL' ? c.utools : c.uframes
            arr[n] = { x: 0, y: 0, z: 0, w: 0, p: 0, r: 0 }
          } }
        } else if (label === 'SETIND') {
          this.startInput(`Активный ${this.frameType === 'TOOL' ? 'UTOOL' : 'UFRAME'} номер:`, s => {
            const n = Math.round(Number(s))
            if (this.frameType === 'TOOL' && n >= 0 && n <= 10) c.ut = n
            if (this.frameType === 'USER' && n >= 0 && n <= 9) c.uf = n
          })
        }
        return
      }
      case 'FRAME_DETAIL': {
        if (label === 'DONE') this.back()
        else if (label === '[METHOD]') {
          this.popup = {
            kind: 'TYPE', title: 'METHOD', items: ['1 Three Point', '2 Direct Entry'], cursor: this.frameMethod === 'THREE' ? 0 : 1,
            onPick: i => { this.popup = null; this.frameMethod = i === 0 ? 'THREE' : 'DIRECT'; this.cursor.FRAME_DETAIL = 0 }
          }
        } else if (label === 'RECORD') {
          if (!c.shift) { this.message = 'RECORD: держите SHIFT'; return }
          this.recordFramePoint(row)
        } else if (label === 'MOVE_TO') this.message = 'MOVE_TO в этом тренажёре нет: подведите робота клавишами'
        return
      }
      case 'FILE': {
        if (label === '[BACKUP]') {
          this.popup = {
            kind: 'TYPE', title: 'BACKUP to UD1:', items: ['1 TP programs', '2 All of above'], cursor: 1,
            onPick: i => {
              this.popup = null
              this.confirm = { text: 'Backup to UD1:?', yes: () => {
                this.usb.unshift({ what: i === 0 ? 'TP programs' : 'All of above', time: c.time, programs: JSON.parse(JSON.stringify(c.programs)), R: i === 1 ? [...c.R] : undefined })
                this.cursor.FILE = 0
                this.message = 'Backup completed'
              } }
            }
          }
        } else if (label === 'RESTORE') {
          const b = this.usb[row]
          if (!b) { this.message = 'На UD1: нет Backup'; return }
          if (c.task.status !== 'ABORTED') { this.message = 'Сначала ABORT программы'; return }
          this.confirm = { text: 'Restore programs from UD1:?', yes: () => {
            for (const [k, p] of Object.entries(b.programs)) c.programs[k] = JSON.parse(JSON.stringify(p))
            if (b.R) c.R = [...b.R]
            this.message = `Восстановлено программ: ${Object.keys(b.programs).length}`
          } }
        } else if (label) this.message = `${label}: в этом тренажёре нет`
        return
      }
      case 'MASTER': {
        if (label === 'RES_PCA') {
          this.confirm = { text: 'Reset pulse coder alarm?', yes: () => {
            this.message = c.resetPulseCoder() ? 'Pulse coder alarm reset. Теперь RESET и Mastering' : 'Сначала заменить батареи'
          } }
        } else if (label === 'DONE') this.back()
        return
      }
    }
  }

  private enter() {
    const c = this.c
    const row = this.cur()
    switch (this.screen) {
      case 'SELECT': {
        const p = this.programList()[row]
        if (!p) return
        if (c.task.status !== 'ABORTED') { this.message = 'Сначала ABORT текущей программы'; return }
        c.select(p.name)
        this.cursor.EDIT = 0
        this.go('EDIT')
        return
      }
      case 'MASTER': {
        if (row === 1) {
          this.confirm = { text: 'Master at zero position?', yes: () => {
            this.message = c.masterZero() ? 'Mastered! Mastering завершён' : 'Робот не на нулевых метках (все оси 0)'
          } }
        } else this.message = 'В этом тренажёре только ZERO POSITION MASTER'
        return
      }
      case 'FRAMES': this.detail = row + 1; this.go('FRAME_DETAIL'); return
      case 'EDIT': {
        const f = this.lineFields()[this.field]
        if (!f) { this.setCursor(row + 1); this.field = -1; return }
        if (f.kind === 'num') this.editField(f, '')
        else if (f.kind === 'text') this.editField(f, '')
        else this.openChoice(f)
        return
      }
      case 'DATA':
        if (this.dataType === 'PR') { this.detail = row + 1; this.fkey(4) }
        return
    }
  }

  private createProgram(raw: string) {
    const name = raw.toUpperCase()
    const c = this.c
    if (!validProgramName(name)) { this.message = 'Имя: латинская буква, потом буквы, цифры, _'; return }
    if (c.programs[name]) { this.message = `${name} уже есть`; return }
    if (c.task.status !== 'ABORTED') { this.message = 'Сначала ABORT текущей программы'; return }
    c.addProgram(newProgram(name))
    c.select(name)
    this.cursor.EDIT = 0
    this.go('EDIT')
  }

  // =====================================================================
  // EDIT: fields, INST, EDCMD
  // =====================================================================

  private progNames(): string[] {
    return this.programList().map(p => p.name).filter(n => n !== this.c.selected)
  }

  /** editable fields of the cursor line */
  lineFields(): Field[] {
    const p = this.prog()
    const l = p?.lines[this.cur()]
    return l ? fieldsOf(l, this.progNames()) : []
  }

  private moveField(d: number) {
    const n = this.lineFields().length
    this.field = Math.max(-1, Math.min(n - 1, this.field + d))
  }

  /** program changes are allowed only while it does not run; keeps a copy for Undo */
  private beginEdit(): Program | null {
    const p = this.prog()
    if (!p) return null
    if (this.c.task.status === 'RUNNING') { this.message = 'Программа выполняется: сначала HOLD или ABORT'; return null }
    if (!this.c.tpEnabled) { this.message = 'TPIF-104 Teach Pendant is disabled: включите TP'; return null }
    this.undoStack.push(cloneProgram(p))
    if (this.undoStack.length > 30) this.undoStack.shift()
    return p
  }

  private editField(f: Field, first: string) {
    if (f.kind === 'text') {
      const cur = f.show === '!' || f.show === 'MESSAGE[' ? '' : f.show
      this.startInput('Текст:', s => { if (this.beginEdit()) f.set(s) }, true, first || cur)
      return
    }
    this.startInput('Значение:', s => {
      const v = Number(s)
      if (!Number.isFinite(v)) return
      if (this.beginEdit()) f.set(v)
    }, false, first)
  }

  private openChoice(f: Field) {
    const items = f.choices ?? []
    if (!items.length) { this.message = 'Выбирать не из чего (нет других программ)'; return }
    this.popup = {
      kind: 'CHOICE', title: 'CHOICE', items: items.map((it, i) => `${(i + 1) % 10} ${it}`), cursor: Math.max(0, f.current ?? 0),
      onPick: i => {
        this.popup = null
        if (this.beginEdit()) (f.pick ?? f.set)(i)
        this.field = Math.min(this.field, this.lineFields().length - 1)
      }
    }
  }

  private openInst() {
    this.popup = {
      kind: 'INST', title: 'Instruction', items: INST_MENU.map((g, i) => `${i + 1} ${g.label}`), cursor: 0,
      onPick: i => {
        const g = INST_MENU[i]
        this.popup = {
          kind: 'INST', title: g.label, items: g.items.map((it, j) => `${j + 1} ${it.label}`), cursor: 0,
          onPick: j => { this.popup = null; this.insertInstr(g.items[j].make(this.progNames())) }
        }
      }
    }
  }

  /** INST: on an empty line the instruction takes its place, otherwise it goes in above the cursor line; on [End] it is added at the end */
  insertInstr(ins: Instr) {
    const p = this.beginEdit()
    if (!p) return
    const at = this.cur()
    if (p.lines[at]?.t === 'EMPTY') p.lines[at] = ins
    else p.lines.splice(at, 0, ins)
    this.cursor.EDIT = at
    this.field = fieldsOf(ins, this.progNames()).length ? 0 : -1
    this.message = ''
  }

  private openEdcmd() {
    this.popup = {
      kind: 'EDCMD', title: 'EDCMD', items: [...EDCMD], cursor: 0,
      onPick: i => {
        this.popup = null
        switch (i) {
          case 0: this.startInput('Сколько пустых строк вставить:', s => this.insertLines(Number(s))); return
          case 1: this.confirm = { text: 'Delete line(s)?', yes: () => this.deleteLines(1) }; return
          case 2: this.popup = {
            kind: 'EDCMD', title: 'Copy/Paste', items: ['1 COPY строку', '2 PASTE над курсором'], cursor: 0,
            onPick: j => { this.popup = null; if (j === 0) this.copyLine(); else this.pasteLines() }
          }; return
          case 3: { const p = this.beginEdit(); if (p) { renumber(p); this.message = 'Точки перенумерованы' } return }
          case 4: this.undo(); return
        }
      }
    }
  }

  insertLines(n: number) {
    if (!Number.isFinite(n) || n < 1) return
    const p = this.beginEdit()
    if (!p) return
    const at = this.cur()
    p.lines.splice(at, 0, ...Array.from({ length: Math.min(99, Math.round(n)) }, () => ({ t: 'EMPTY' }) as Instr))
    this.field = -1
  }

  deleteLines(n: number) {
    const p = this.prog()
    const at = this.cur()
    if (!p || at >= p.lines.length) { this.message = '[End] удалить нельзя'; return }
    if (!this.beginEdit()) return
    p.lines.splice(at, n)
    // points no longer used by any line go away, like on the pendant
    const used = new Set(p.lines.flatMap(l => (l.t === 'MOVE' && l.pos.k === 'P' ? [l.pos.n] : [])))
    for (const k of Object.keys(p.points)) if (!used.has(Number(k))) delete p.points[Number(k)]
    this.setCursor(at)
    this.field = -1
  }

  copyLine() {
    const p = this.prog()
    const l = p?.lines[this.cur()]
    if (!l) { this.message = 'Курсор на [End]: копировать нечего'; return }
    this.clip = [JSON.parse(JSON.stringify(l)) as Instr]
    this.message = `Скопирована строка ${this.cur() + 1}`
  }

  pasteLines() {
    if (!this.clip.length) { this.message = 'Сначала COPY'; return }
    const p = this.beginEdit()
    if (!p) return
    const at = this.cur()
    const lines = this.clip.map(l => JSON.parse(JSON.stringify(l)) as Instr)
    // a pasted motion line keeps its point number, like PASTE LOGIC on the pendant
    p.lines.splice(at, 0, ...lines)
    this.message = 'Вставлено'
  }

  undo() {
    const prev = this.undoStack.pop()
    if (!prev || prev.name !== this.c.selected) { this.message = 'Отменять нечего'; this.undoStack = []; return }
    if (this.c.task.status === 'RUNNING') { this.message = 'Программа выполняется'; this.undoStack.push(prev); return }
    this.c.programs[prev.name] = prev
    this.setCursor(this.cur())
    this.field = -1
    this.message = 'Undo'
  }

  // =====================================================================
  // EDIT: points and touchup
  // =====================================================================

  /** SHIFT+POINT: add a motion line with a new point at the current position */
  recordPoint(defIdx = this.defMotion) {
    const c = this.c
    const p = this.prog()
    if (!p) return
    if (!this.beginEdit()) return
    const d = DEFAULT_MOTIONS[defIdx]
    const n = nextPointNumber(p)
    p.points[n] = { pos: c.currentCart() }
    const line: Instr = { t: 'MOVE', m: d.m, pos: { k: 'P', n }, speed: d.speed, unit: d.unit, term: { ...d.term } }
    const cur = this.cur()
    // on [End] append, otherwise insert below the cursor line
    const at = cur >= p.lines.length ? p.lines.length : cur + 1
    p.lines.splice(at, 0, line)
    this.cursor.EDIT = at
    if (c.task.status === 'ABORTED') c.setLine(at)
    this.message = `Точка P[${n}] записана`
  }

  /** SHIFT+TOUCHUP: overwrite the point of the cursor line with the current position */
  touchup() {
    const c = this.c
    const p = this.prog()
    const l = p?.lines[this.cur()]
    if (!p || !isMotion(l)) { this.message = 'TOUCHUP только на строке движения'; return }
    if (!this.beginEdit()) return
    if (l.pos.k === 'P') {
      p.points[l.pos.n] = { ...p.points[l.pos.n], pos: c.currentCart() }
      this.message = `Position has been recorded to P[${l.pos.n}].`
    } else {
      c.PR[l.pos.n] = c.currentCart()
      this.message = `Position has been recorded to PR[${l.pos.n}].`
    }
  }

  /** the EDIT cursor follows the line of the running or paused program (moving the cursor moves that line too) */
  private follow() {
    const c = this.c
    const top = c.current
    if (top && top.prog === c.selected && c.task.status !== 'ABORTED') this.cursor.EDIT = top.line
  }

  private fwd() {
    this.follow()
    const c = this.c
    if (this.fwdDisabled) { this.message = 'FWD/BWD отключены (FCTN)'; return }
    if (c.task.status === 'RUNNING') return
    const line = this.screen === 'EDIT' ? this.cur() : undefined
    if (c.run(true, line)) this.message = ''
    else this.message = c.lastWarn ? `${c.lastWarn.code} ${c.lastWarn.text}${c.lastWarn.detail ? ': ' + c.lastWarn.detail : ''}` : ''
  }
  private bwd() {
    const c = this.c
    if (this.fwdDisabled) { this.message = 'FWD/BWD отключены (FCTN)'; return }
    if (c.backward()) this.message = ''
    else this.message = c.lastWarn ? `${c.lastWarn.code} ${c.lastWarn.text}${c.lastWarn.detail ? ': ' + c.lastWarn.detail : ''}` : ''
  }

  private detailPos() {
    return this.detailOf === 'P' ? this.prog()?.points[this.detail]?.pos ?? null : this.c.PR[this.detail]
  }
  private setPrElement(row: number, v: number) {
    if (!Number.isFinite(v)) return
    if (this.detailOf === 'P' && !this.beginEdit()) return
    const pr = this.detailPos()
    if (!pr) return
    if (pr.kind === 'joint') pr.j[row] = v
    else pr.pose[(['x', 'y', 'z', 'w', 'p', 'r'] as const)[row]] = v
  }
  private threeKey() { return `${this.frameType}${this.detail}` }
  /** SHIFT+RECORD in Three Point: tool frame records the flange, user frame records the TCP */
  recordFramePoint(row: number) {
    const c = this.c
    if (row > 2) { this.message = 'Курсор на строку точки (1, 2 или 3)'; return }
    const key = this.threeKey()
    const pts = this.threePts[key] ?? (this.threePts[key] = [null, null, null])
    pts[row] = this.frameType === 'TOOL' ? c.flange() : c.tcpWorld()
    this.message = 'Position has been recorded'
    if (pts.every(Boolean)) {
      const x = pts as Xform[]
      if (this.frameType === 'TOOL') {
        const t = tcpFromThreePoints(x)
        if (!t || x.some((a, i) => x.some((b, j) => j > i && Math.acos(Math.min(1, Math.max(-1, (a.R[0] * b.R[0] + a.R[3] * b.R[3] + a.R[6] * b.R[6] + a.R[1] * b.R[1] + a.R[4] * b.R[4] + a.R[7] * b.R[7] + a.R[2] * b.R[2] + a.R[5] * b.R[5] + a.R[8] * b.R[8] - 1) / 2))) * 180 / Math.PI < 20))) {
          this.message = 'Точки слишком похожи: поверните запястье сильнее (больше 20 градусов)'
          return
        }
        const f = c.utools[this.detail]
        c.utools[this.detail] = { ...f, x: t[0], y: t[1], z: t[2] }
        this.message = 'Tool Frame посчитан'
      } else {
        const fr = frameFromThreePoints(x[0].p, x[1].p, x[2].p)
        if (!fr) { this.message = 'Точки на одной линии: X и Y должны расходиться'; return }
        c.uframes[this.detail] = xformToPose(fr)
        this.message = 'User Frame посчитан'
      }
    }
  }

  private setFrameElement(row: number, v: number) {
    if (!Number.isFinite(v)) return
    const arr = this.frameType === 'TOOL' ? this.c.utools : this.c.uframes
    arr[this.detail][(['x', 'y', 'z', 'w', 'p', 'r'] as const)[row]] = v
  }

  // =====================================================================
  // view
  // =====================================================================

  view(): PendantView {
    const c = this.c
    this.follow()
    const top = c.current
    const { title, titleRight, rows } = this.screenRows()
    const st = c.task.status
    const a = c.alarms[0]
    const fk = this.confirm ? ['', '', '', 'YES', 'NO'] : (this.fpages()[this.fpage] ?? ['', '', '', '', ''])
    const nextMark = !this.confirm && this.fpages().length > 1
    let prompt = this.message
    if (this.input) prompt = `${this.input.label} ${this.input.buf}_`
    if (this.confirm) prompt = this.confirm.text
    const helpCode = this.screen === 'ALARM' && this.helpOpen
      ? (this.alarmView === 'ACTIVE' ? c.alarms : c.history)[this.cur()]?.code
      : undefined
    const def = helpCode ? alarmDef(helpCode) : null
    const lineNo = top ? (top.line >= (c.programs[top.prog]?.lines.length ?? 0) ? 'END' : String(top.line + 1)) : ''
    return {
      lamps: {
        busy: c.busy, step: c.stepMode, hold: st === 'PAUSED' && c.task.pauseReason === 'hold', fault: c.fault,
        run: st === 'RUNNING', io: c.uopEnabled, prod: c.mode === 'AUTO' && st === 'RUNNING', tcyc: false
      },
      status: {
        prog: top?.prog ?? c.selected, line: lineNo ? `LINE ${lineNo}` : '', mode: c.mode,
        state: st === 'RUNNING' ? 'RUNNING' : st === 'PAUSED' ? 'PAUSED' : 'ABORTED',
        coord: c.coord, override: ovrText(c.override)
      },
      alarm: a ? `${a.code} ${a.text}` : c.lastWarn ? `${c.lastWarn.code} ${c.lastWarn.text}` : '',
      title, titleRight, rows, prompt,
      fkeys: fk.map((s, i) => (i === 4 && nextMark && !s ? '>' : s)) as PendantView['fkeys'],
      popup: this.popup ? { title: this.popup.title, items: this.popup.items, cursor: this.popup.cursor } : undefined,
      input: this.input ? { label: this.input.label, buf: this.input.buf, text: !!this.input.text } : undefined,
      help: def ? { code: def.code, text: def.text, what: def.what, todo: def.todo } : undefined
    }
  }

  private screenRows(): { title: string; titleRight: string; rows: Row[] } {
    const c = this.c
    const cur = this.cur()
    const mark = (rows: Row[]) => rows.map((r, i) => (i === cur ? { ...r, cur: true } : r))
    switch (this.screen) {
      case 'HINTS':
        return {
          title: 'UTILITIES Hints', titleRight: '',
          rows: [
            { text: 'FANUC R-30iB Plus' },
            { text: 'Robot.Pult trainer' },
            { text: '' },
            { text: 'SELECT - список программ' },
            { text: 'EDIT   - программа' },
            { text: 'DATA   - регистры R[] и PR[]' },
            { text: 'MENU   - все экраны' },
            { text: 'SHIFT + J1..J6 - движение (Jog)' },
            { text: 'RESET  - сбросить Alarm' }
          ]
        }
      case 'SELECT': {
        const list = this.programList()
        const rows = list.map((p, i) => ({ text: `${String(i + 1).padStart(3)} ${p.name.padEnd(12)} ${p.comment}`, run: c.selected === p.name }))
        return { title: 'Select', titleRight: `${list.length} programs`, rows: rows.length ? mark(rows) : [{ text: 'Нет программ. F2 CREATE', dim: true }] }
      }
      case 'EDIT': {
        const p = this.prog()
        if (!p) return { title: 'EDIT', titleRight: '', rows: [] }
        const text = programText(p, { prComment: n => c.prComment[n] || undefined, rComment: n => c.rComment[n] || undefined })
        const top = c.current
        const runLine = top && top.prog === p.name && c.task.status !== 'ABORTED' ? top.line : -1
        const rows: Row[] = text.map((t, i) => ({ text: t, run: i === runLine, dim: i === p.lines.length }))
        const l = p.lines[cur]
        if (l && this.field >= 0) {
          const ctx = { prComment: (n: number) => c.prComment[n] || undefined, rComment: (n: number) => c.rComment[n] || undefined }
          const r = fieldRanges(instrText(l, p, ctx), fieldsOf(l, this.progNames()))[this.field]
          const off = rows[cur].text.indexOf(':  ') + 3
          if (r) rows[cur].field = [r[0] + off, Math.max(r[1], r[0] + 1) + off]
        }
        return { title: p.name, titleRight: `${Math.min(cur + 1, p.lines.length + 1)}/${p.lines.length + 1}`, rows: mark(rows) }
      }
      case 'DATA': {
        if (this.dataType === 'R') {
          const rows = Array.from({ length: 200 }, (_, i) => ({ text: `R[${String(i + 1).padStart(3)}:${(c.rComment[i + 1] || '').padEnd(12)}] = ${fmt(c.R[i + 1])}` }))
          return { title: 'DATA Registers', titleRight: '', rows: mark(rows) }
        }
        const rows = Array.from({ length: 100 }, (_, i) => ({ text: `PR[${String(i + 1).padStart(3)}:${(c.prComment[i + 1] || '').padEnd(12)}] = ${c.PR[i + 1] ? 'R' : '*'}` }))
        return { title: 'DATA Position Reg', titleRight: '', rows: mark(rows) }
      }
      case 'PR_DETAIL': {
        const pr = this.detailPos()
        const rows: Row[] = !pr ? [] : pr.kind === 'joint'
          ? pr.j.map((v, i) => ({ text: `J${i + 1} ${f3(v)} deg` }))
          : (['X', 'Y', 'Z', 'W', 'P', 'R'] as const).map((k, i) => ({ text: `${k} ${f3([pr.pose.x, pr.pose.y, pr.pose.z, pr.pose.w, pr.pose.p, pr.pose.r][i])} ${i < 3 ? 'mm' : 'deg'}` }))
        return { title: `Position Detail ${this.detailOf}[${this.detail}]`, titleRight: pr ? `UF:${pr.uf} UT:${pr.ut}  ${pr.kind === 'cart' ? pr.cfg : 'JOINT'}` : '', rows: mark(rows) }
      }
      case 'POSITION': {
        let rows: Row[]
        if (this.posView === 'JOINT') rows = c.joints.map((v, i) => ({ text: `J${i + 1} ${f3(v)} deg` }))
        else {
          const p = this.posView === 'USER' ? c.tcpUser() : c.tcpWorldPose()
          rows = [
            { text: `X ${f3(p.x)} mm   W ${f3(p.w)} deg` },
            { text: `Y ${f3(p.y)} mm   P ${f3(p.p)} deg` },
            { text: `Z ${f3(p.z)} mm   R ${f3(p.r)} deg` },
            { text: '' },
            { text: `Config: ${c.config()}` }
          ]
        }
        return { title: `Position  ${this.posView === 'JOINT' ? 'Joint' : this.posView === 'USER' ? 'User Frame' : 'World'}`, titleRight: `Tool: ${c.ut}  Frame: ${this.posView === 'WORLD' ? 0 : c.uf}`, rows }
      }
      case 'ALARM': {
        const list = this.alarmView === 'ACTIVE' ? c.alarms : c.history
        const rows = list.map((a, i) => ({ text: `${String(i + 1).padStart(3)} ${a.code} ${a.text}${a.detail ? ` (${a.detail})` : ''}` }))
        return { title: this.alarmView === 'ACTIVE' ? 'Alarm: Active' : 'Alarm: Hist', titleRight: `${list.length}`, rows: rows.length ? mark(rows) : [{ text: 'Нет активных Alarm', dim: true }] }
      }
      case 'IO': {
        const t = this.ioType
        const arr = c[t]
        const rows = Array.from({ length: 64 }, (_, i) => ({ text: `${t}[${String(i + 1).padStart(3)}]  ${arr[i + 1] ? 'ON ' : 'OFF'}  ${c.ioComment[t][i + 1] ?? (t === 'UI' ? UI_NAMES[i + 1] ?? '' : t === 'UO' ? UO_NAMES[i + 1] ?? '' : '')}` }))
        return { title: `I/O ${t === 'DI' || t === 'DO' ? 'Digital' : t === 'RI' || t === 'RO' ? 'Robot' : 'UOP'} ${t.endsWith('I') ? 'In' : 'Out'}`, titleRight: '', rows: mark(rows) }
      }
      case 'FRAMES': {
        const tool = this.frameType === 'TOOL'
        const arr = tool ? c.utools : c.uframes
        const n = tool ? 10 : 9
        const rows = Array.from({ length: n }, (_, i) => {
          const f = arr[i + 1]
          return { text: `${String(i + 1).padStart(2)} ${f.x.toFixed(1).padStart(8)} ${f.y.toFixed(1).padStart(8)} ${f.z.toFixed(1).padStart(8)}  ${(tool ? c.frameComments.ut : c.frameComments.uf)[i + 1] ?? ''}` }
        })
        return { title: tool ? 'Tool Frame Setup / Direct Entry' : 'User Frame Setup / Direct Entry', titleRight: `Active ${tool ? 'TOOL' : 'UFRAME'} $MNUFRAMENUM=${tool ? c.ut : c.uf}`, rows: mark(rows) }
      }
      case 'FRAME_DETAIL': {
        const f = (this.frameType === 'TOOL' ? c.utools : c.uframes)[this.detail]
        if (this.frameMethod === 'THREE') {
          const pts = this.threePts[this.threeKey()] ?? [null, null, null]
          const names = this.frameType === 'TOOL' ? ['Approach point 1', 'Approach point 2', 'Approach point 3'] : ['Orient Origin Point', 'X Direction Point', 'Y Direction Point']
          const rows: Row[] = names.map((n, i) => ({ text: `${i + 1} ${n.padEnd(20)} ${pts[i] ? 'RECORDED' : 'UNINIT'}` }))
          rows.push({ text: '' }, { text: `X ${f3(f.x)}  Y ${f3(f.y)}  Z ${f3(f.z)}`, dim: true }, { text: `W ${f3(f.w)}  P ${f3(f.p)}  R ${f3(f.r)}`, dim: true })
          return { title: `${this.frameType === 'TOOL' ? 'Tool' : 'User'} Frame ${this.detail}`, titleRight: 'Three Point', rows: mark(rows) }
        }
        const rows = (['X', 'Y', 'Z', 'W', 'P', 'R'] as const).map((k, i) => ({ text: `${k}: ${f3([f.x, f.y, f.z, f.w, f.p, f.r][i])}` }))
        return { title: `${this.frameType === 'TOOL' ? 'Tool' : 'User'} Frame ${this.detail}`, titleRight: 'Direct Entry', rows: mark(rows) }
      }
      case 'MASTER': {
        const rows = ['1 FIXTURE POSITION MASTER', '2 ZERO POSITION MASTER', '3 QUICK MASTER', '4 QUICK MASTER FOR SINGLE AXIS', '5 SINGLE AXIS MASTER', '6 SET QUICK MASTER REF', '7 CALIBRATE'].map(text => ({ text }))
        return { title: 'SYSTEM Master/Cal', titleRight: c.mastered ? 'Mastered' : 'NOT MASTERED', rows: mark(rows) }
      }
      case 'FILE': {
        const rows: Row[] = this.usb.length
          ? this.usb.map((b, i) => ({ text: `${String(i + 1).padStart(2)} BACKUP ${b.what.padEnd(14)} ${Object.keys(b.programs).length} TP` }))
          : [{ text: 'UD1: пусто. F4 [BACKUP]', dim: true }]
        return { title: 'FILE  UD1: USB', titleRight: `${this.usb.length} backup`, rows: this.usb.length ? mark(rows) : rows }
      }
      case 'USER':
        return { title: 'USER', titleRight: '', rows: c.userMessages.slice(0, 12).map(text => ({ text })) }
    }
  }
}

const fmt = (v: number | undefined) => (v === undefined ? '0' : Number.isInteger(v) ? String(v) : v.toFixed(3))

export const UI_NAMES: Record<number, string> = {
  1: '*IMSTP', 2: '*HOLD', 3: '*SFSPD', 4: 'CSTOPI', 5: 'RESET', 6: 'START', 7: 'HOME', 8: 'ENBL',
  9: 'PNS1/RSR1', 10: 'PNS2/RSR2', 11: 'PNS3/RSR3', 12: 'PNS4/RSR4', 13: 'PNS5/RSR5', 14: 'PNS6/RSR6', 15: 'PNS7/RSR7', 16: 'PNS8/RSR8',
  17: 'PNSTROBE', 18: 'PROD_START'
}
export const UO_NAMES: Record<number, string> = {
  1: 'CMDENBL', 2: 'SYSRDY', 3: 'PROGRUN', 4: 'PAUSED', 5: 'HELD', 6: 'FAULT', 7: 'ATPERCH', 8: 'TPENBL', 9: 'BATALM', 10: 'BUSY',
  11: 'ACK1/SNO1', 12: 'ACK2/SNO2', 13: 'ACK3/SNO3', 14: 'ACK4/SNO4', 15: 'ACK5/SNO5', 16: 'ACK6/SNO6', 17: 'ACK7/SNO7', 18: 'ACK8/SNO8',
  19: 'SNACK', 20: 'Reserved'
}

