// The iPendant on screen. It only draws what Pendant.view() returns and sends key presses.
// Every key is a hold button with pointer capture, so several fingers work at once (Deadman + SHIFT and a jog key).
import { useEffect, useRef } from 'react'
import type { Controller, Deadman, Key, Mode, Pendant as TP, PendantView, Row } from '../engine'
import type { Cell } from '../sim/cell'

/** keep the pointer on the button even if the finger slides off */
export function capture(e: React.PointerEvent) {
  try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* synthetic or finished pointer */ }
}

interface KProps { k: Key; tp: TP; label?: string; cls?: string }

function K({ k, tp, label, cls }: KProps) {
  return (
    <button
      className={`pk${cls ? ' ' + cls : ''}`}
      onPointerDown={e => { e.preventDefault(); capture(e); tp.press(k) }}
      onPointerUp={() => tp.release(k)}
      onPointerCancel={() => tp.release(k)}
      onContextMenu={e => e.preventDefault()}
    >{label ?? k}</button>
  )
}

/** A hold button for switches that are not pendant keys (Deadman) */
function Hold({ on, off, children, cls }: { on: () => void; off: () => void; children: React.ReactNode; cls?: string }) {
  return (
    <button
      className={cls}
      onPointerDown={e => { e.preventDefault(); capture(e); on() }}
      onPointerUp={off}
      onPointerCancel={off}
      onContextMenu={e => e.preventDefault()}
    >{children}</button>
  )
}

/** rows around the cursor */
function visible(rows: Row[], n: number): Row[] {
  const cur = Math.max(0, rows.findIndex(r => r.cur))
  const start = Math.max(0, Math.min(cur - Math.floor(n / 2), rows.length - n))
  return rows.slice(start, start + n)
}

export function TpScreen({ v, lines = 10 }: { v: PendantView; lines?: number }) {
  return (
    <div className="tp-screen mono">
      <div className="lamps">
        {Object.entries(v.lamps).map(([k, on]) => <span key={k} className={`lamp ${k}${on ? ' on' : ''}`}>{k.toUpperCase()}</span>)}
      </div>
      <div className="st">
        <span>{v.status.prog || '-'} {v.status.line}</span>
        <span>{v.status.mode} {v.status.state}</span>
        <span>{v.status.coord} {v.status.override}</span>
      </div>
      <div className={`al${v.alarm ? ' on' : ''}`}>{v.alarm || ' '}</div>
      <div className="ttl"><span>{v.title}</span><span>{v.titleRight}</span></div>
      <div className="rows" style={{ minHeight: `${lines * 1.5}em` }}>
        {visible(v.rows, lines).map((r, i) => (
          <div key={i} className={`row${r.cur ? ' cur' : ''}${r.run ? ' run' : ''}${r.dim ? ' dim' : ''}`}>
            {r.field ? <>{r.text.slice(0, r.field[0])}<span className="fld">{r.text.slice(r.field[0], r.field[1]) || ' '}</span>{r.text.slice(r.field[1])}</> : r.text || ' '}
          </div>
        ))}
      </div>
      {v.popup && (
        <div className="popup">
          <div className="popup-t">{v.popup.title}</div>
          {v.popup.items.map((it, i) => <div key={i} className={i === v.popup!.cursor ? 'cur' : ''}>{it}</div>)}
        </div>
      )}
      <div className="prompt">{v.prompt || ' '}</div>
      <div className="fk">{v.fkeys.map((f, i) => <span key={i}>{f}</span>)}</div>
    </div>
  )
}

const MAIN_KEYS: (Key | [Key, string])[] = [
  'PREV', 'SELECT', 'EDIT', 'DATA', 'FCTN',
  'MENU', 'DISP', 'POSN', ['IO', 'I/O'], 'NEXT',
  'RESET', 'STEP', 'HOLD', 'FWD', 'BWD',
  'COORD', ['OVR-', '-%'], ['OVR+', '+%'], 'ITEM', 'ENTER'
]
const NUM_KEYS: (Key | [Key, string])[] = ['7', '8', '9', ['BACKSPACE', 'BKSP'], ['UP', '↑'], '4', '5', '6', ['LEFT', '←'], ['RIGHT', '→'], '1', '2', '3', '0', ['DOWN', '↓'], '.', '-', ',']

export interface PendantProps {
  c: Controller
  tp: TP
  cell: Cell
  /** compact layout for the phone sheet */
  compact?: boolean
}

export function PendantPanel({ c, tp, cell, compact }: PendantProps) {
  const v = tp.view()
  const dm = (d: Deadman) => () => c.setDeadman(d)
  const mode = (m: Mode) => () => c.setMode(m)
  const cart = c.coord !== 'JOINT'
  const keyCls = (k: Key) => (k === 'RESET' ? 'reset' : k === 'STEP' && c.stepMode ? 'held' : '')
  const label = (x: Key | [Key, string]) => (Array.isArray(x) ? x : [x, x] as [Key, string])

  return (
    <div className={`pendant${compact ? ' compact' : ''}`} data-touch="own">
      <div className="tp-top">
        <button className={`tp-switch${c.tpEnabled ? ' on' : ''}`} onClick={() => c.setTp(!c.tpEnabled)}>TP {c.tpEnabled ? 'ON' : 'OFF'}</button>
        <span className="tp-brand">FANUC</span>
        <button className={`estop-btn${c.estopTP ? ' pressed' : ''}`} onClick={() => { c.estopTP = !c.estopTP }} aria-label="Not-Halt на пульте">STOP</button>
      </div>

      <TpScreen v={v} lines={compact ? 8 : 11} />
      {v.input?.text && (
        <form className="tp-text" onSubmit={e => { e.preventDefault(); tp.tap('ENTER') }}>
          <input
            className="mono" autoFocus value={v.input.buf} maxLength={36} enterKeyHint="done"
            autoCapitalize="off" autoCorrect="off" spellCheck={false}
            aria-label={v.input.label}
            onChange={e => tp.setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') tp.tap('PREV') }}
          />
          <button type="submit" className="pk">ENTER</button>
        </form>
      )}

      <div className="fkeys">
        {(['F1', 'F2', 'F3', 'F4', 'F5'] as Key[]).map((k, i) => <K key={k} k={k} tp={tp} label={v.fkeys[i] || k} cls="fkey" />)}
      </div>

      <div className="hold-row">
        <Hold cls={`dm-btn${c.deadman === 'enabled' && c.shift ? ' on' : ''}`} on={() => { c.setDeadman('enabled'); tp.press('SHIFT') }} off={() => { tp.release('SHIFT'); c.setDeadman('released') }}>
          <b>Deadman + SHIFT</b><small>держать</small>
        </Hold>
        <div className="jog">
          {[1, 2, 3, 4, 5, 6].map(n => {
            const name = cart ? ['X', 'Y', 'Z', 'W', 'P', 'R'][n - 1] : `J${n}`
            return (
              <div key={n} className="jog-pair">
                <K k={`J${n}+` as Key} tp={tp} label={`+${name}`} cls="jogk" />
                <K k={`J${n}-` as Key} tp={tp} label={`-${name}`} cls="jogk" />
              </div>
            )
          })}
        </div>
      </div>

      <div className="keys">
        <K k="SHIFT" tp={tp} cls={`shift${c.shift ? ' held' : ''}`} />
        {MAIN_KEYS.slice(0, 4).map(x => { const [k, l] = label(x); return <K key={k} k={k} tp={tp} label={l} cls={keyCls(k)} /> })}
        {MAIN_KEYS.slice(4).map(x => { const [k, l] = label(x); return <K key={k} k={k} tp={tp} label={l} cls={keyCls(k)} /> })}
      </div>
      <div className="numpad">
        {NUM_KEYS.map(x => { const [k, l] = label(x); return <K key={k} k={k} tp={tp} label={l} cls="num" /> })}
      </div>

      <div className="deadman">
        <span>Deadman:</span>
        <Hold cls={`chip${c.deadman === 'enabled' && !c.shift ? ' on' : ''}`} on={dm('enabled')} off={dm('released')}>держать</Hold>
        {([['released', 'отпущен'], ['enabled', 'середина'], ['panic', 'до упора']] as [Deadman, string][]).map(([d, t]) => (
          <button key={d} className={`chip${c.deadman === d ? ' on' : ''}${d === 'panic' && c.deadman === d ? ' bad' : ''}`} onClick={dm(d)}>{t}</button>
        ))}
      </div>

      <div className="cabinet">
        <span className="cab-label">Шкаф:</span>
        {(['T1', 'T2', 'AUTO'] as Mode[]).map(m => (
          <button key={m} className={`chip key${c.mode === m ? ' on' : ''}`} onClick={mode(m)}>{m}</button>
        ))}
        <button className={`chip estop${c.estopCabinet ? ' on' : ''}`} onClick={() => { c.estopCabinet = !c.estopCabinet }}>Not-Halt</button>
        <button className={`chip${cell.doorOpen ? ' on bad' : ''}`} onClick={() => cell.setDoor(!cell.doorOpen)}>Schutztür {cell.doorOpen ? 'открыта' : 'закрыта'}</button>
        {c.battery !== 'ok' && <button className="chip bad" onClick={() => c.replaceBatteries()}>Заменить батареи</button>}
      </div>
    </div>
  )
}

const KEYMAP: Record<string, Key> = {
  ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', Enter: 'ENTER', Backspace: 'BACKSPACE', Escape: 'PREV',
  F1: 'F1', F2: 'F2', F3: 'F3', F4: 'F4', F5: 'F5', PageDown: 'NEXT', Tab: 'ITEM', '+': 'OVR+', '=': 'OVR+'
}
const JOG_CODES: Record<string, Key> = {
  Digit1: 'J1+', Digit2: 'J2+', Digit3: 'J3+', Digit4: 'J4+', Digit5: 'J5+', Digit6: 'J6+',
  KeyQ: 'J1-', KeyW: 'J2-', KeyE: 'J3-', KeyR: 'J4-', KeyT: 'J5-', KeyY: 'J6-'
}
const LETTER_KEYS: Record<string, Key> = { KeyM: 'MENU', KeyS: 'SELECT', KeyD: 'DATA', KeyP: 'POSN', KeyF: 'FCTN', KeyC: 'COORD', KeyI: 'IO' }

/**
 * PC keyboard: space holds Deadman, Shift is SHIFT. With Shift: 1..6 = +J, Q..Y = -J (held), Enter = FWD, Backspace = BWD.
 * Without Shift: digits type numbers, arrows, Enter, Esc = PREV, F1..F5, letters M S D P F C I open screens, R = RESET, H = HOLD, minus = -%.
 * While a text entry is open (program name), letters type.
 */
export function usePendantKeyboard(c: Controller, tp: TP, enabled = true) {
  const held = useRef(new Set<string>())
  useEffect(() => {
    if (!enabled) return
    const typing = () => !!tp.view().input?.text
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.repeat) { if (e.code === 'Space' || JOG_CODES[e.code] || e.key === 'F5') e.preventDefault(); return }
      if (e.code === 'Space') { e.preventDefault(); c.setDeadman('enabled'); return }
      if (e.key === 'Shift') { tp.press('SHIFT'); return }
      if (e.shiftKey && JOG_CODES[e.code]) { e.preventDefault(); held.current.add(e.code); tp.press(JOG_CODES[e.code]); return }
      if (e.shiftKey && e.key === 'Enter') { e.preventDefault(); tp.tap('FWD'); return }
      if (e.shiftKey && e.key === 'Backspace') { e.preventDefault(); tp.tap('BWD'); return }
      if (typing() && e.key.length === 1 && !e.ctrlKey && !e.metaKey) { e.preventDefault(); tp.typeText(e.key); return }
      const k = KEYMAP[e.key] ?? (/^[0-9.\-,]$/.test(e.key) ? (e.key === '-' && !typing() && !tp.view().prompt.includes(':') ? 'OVR-' : e.key) as Key : undefined)
        ?? (e.code === 'KeyR' ? 'RESET' : e.code === 'KeyH' ? 'HOLD' : LETTER_KEYS[e.code])
      if (k && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); tp.tap(k) }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') { c.setDeadman('released'); return }
      if (e.key === 'Shift') {
        tp.release('SHIFT')
        for (const code of held.current) tp.release(JOG_CODES[code])
        held.current.clear()
        return
      }
      if (held.current.has(e.code)) { held.current.delete(e.code); tp.release(JOG_CODES[e.code]) }
    }
    const blur = () => {
      c.setDeadman('released')
      tp.release('SHIFT')
      for (const code of held.current) tp.release(JOG_CODES[code])
      held.current.clear()
    }
    addEventListener('keydown', down)
    addEventListener('keyup', up)
    addEventListener('blur', blur)
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', blur) }
  }, [c, tp, enabled])
}
