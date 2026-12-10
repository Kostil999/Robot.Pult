// Prototype screen for step 1: the real engine and pendant state machine, a simple drawing of the arm,
// the pendant screen and keys. The full pendant and the 3D cell come in step 2.
import { useEffect, useMemo, useReducer, useRef } from 'react'
import { Controller, type Deadman, type Key, type Mode, Pendant, type Row, type Vec3 } from '../engine'
import { go } from './nav'

const FRAME_MS = 20

function useLab() {
  const lab = useMemo(() => {
    const c = new Controller()
    const tp = new Pendant(c)
    // a small demo program so SELECT is not empty
    c.addProgram({
      name: 'DEMO', comment: 'Пример',
      points: {},
      lines: [
        { t: 'REM', text: 'Запиши точки: SHIFT+F1 POINT' },
        { t: 'UFRAME_NUM', v: 0 },
        { t: 'UTOOL_NUM', v: 0 }
      ]
    })
    return { c, tp }
  }, [])
  const [, force] = useReducer((x: number) => x + 1, 0)
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let acc = 0
    const loop = (now: number) => {
      acc += Math.min(200, now - last)
      last = now
      while (acc >= FRAME_MS) { lab.c.tick(FRAME_MS); acc -= FRAME_MS }
      force()
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [lab])
  return lab
}

/** Hold-to-press button with pointer capture: works with several fingers at once */
function K({ k, tp, label, wide, cls }: { k: Key; tp: Pendant; label?: string; wide?: boolean; cls?: string }) {
  return (
    <button
      className={`pk${wide ? ' wide' : ''}${cls ? ' ' + cls : ''}`}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); tp.press(k) }}
      onPointerUp={() => tp.release(k)}
      onPointerCancel={() => tp.release(k)}
      onContextMenu={e => e.preventDefault()}
    >{label ?? k}</button>
  )
}

/** 10 rows of the screen around the cursor */
function visible(rows: Row[], n = 10): Row[] {
  const cur = Math.max(0, rows.findIndex(r => r.cur))
  const start = Math.max(0, Math.min(cur - Math.floor(n / 2), rows.length - n))
  return rows.slice(start, start + n)
}

const KEYMAP: Record<string, Key> = {
  ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', Enter: 'ENTER', Backspace: 'BACKSPACE', Escape: 'PREV',
  F1: 'F1', F2: 'F2', F3: 'F3', F4: 'F4', F5: 'F5', PageDown: 'NEXT', Tab: 'ITEM'
}
const JOG_CODES: Record<string, Key> = {
  Digit1: 'J1+', Digit2: 'J2+', Digit3: 'J3+', Digit4: 'J4+', Digit5: 'J5+', Digit6: 'J6+',
  KeyQ: 'J1-', KeyW: 'J2-', KeyE: 'J3-', KeyR: 'J4-', KeyT: 'J5-', KeyY: 'J6-'
}

export function PendantLab() {
  const { c, tp } = useLab()
  const v = tp.view()
  const held = useRef(new Set<string>())

  // PC keyboard: space holds Deadman, Shift is SHIFT, with Shift 1..6 = J+ and Q..Y = J-
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat) { if (e.code === 'Space' || JOG_CODES[e.code]) e.preventDefault(); return }
      if (e.code === 'Space') { e.preventDefault(); c.setDeadman('enabled'); return }
      if (e.key === 'Shift') { tp.press('SHIFT'); return }
      if (e.shiftKey && JOG_CODES[e.code]) { e.preventDefault(); held.current.add(e.code); tp.press(JOG_CODES[e.code]); return }
      const k = KEYMAP[e.key] ?? (/^[0-9.\-]$/.test(e.key) ? e.key as Key : undefined)
      if (k) { e.preventDefault(); tp.tap(k); return }
      if (/^[a-zA-Z_]$/.test(e.key)) tp.typeText(e.key)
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
    addEventListener('keydown', down)
    addEventListener('keyup', up)
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up) }
  }, [c, tp])

  const ch = c.chain()
  const tcp = c.tcpWorld()
  const pts: Vec3[] = [ch.base, [0, 0, 450], ch.shoulder, ch.elbow, ch.forearm, ch.wrist, ch.flange.p, tcp.p]
  // side view (X-Z) and top view (X-Y), mm -> px
  const S = 0.12
  const side = pts.map(p => `${200 + p[0] * S},${300 - p[2] * S}`).join(' ')
  const top = pts.map(p => `${200 + p[0] * S},${200 - p[1] * S}`).join(' ')
  const dm = (d: Deadman) => () => c.setDeadman(d)
  const mode = (m: Mode) => () => c.setMode(m)

  return (
    <div className="lab">
      <div className="backbar">
        <button className="back" onClick={() => go({ name: 'home' })} aria-label="Назад">‹</button>
        <div>
          <div className="kicker">Прототип шага 1</div>
          <div className="backbar-title">Пульт и контроллер</div>
        </div>
      </div>

      <div className="lab-grid">
        <section className="lab-cell">
          <div className="views">
            <svg viewBox="0 0 400 330" className="view">
              <text x="8" y="18" className="svg-label">Сбоку (X-Z)</text>
              <line x1="0" y1="300" x2="400" y2="300" className="floor" />
              <polyline points={side} className="arm" />
              {pts.map((p, i) => <circle key={i} cx={200 + p[0] * S} cy={300 - p[2] * S} r={i === pts.length - 1 ? 5 : 7} className={i === pts.length - 1 ? 'tcp' : 'joint'} />)}
            </svg>
            <svg viewBox="0 0 400 330" className="view">
              <text x="8" y="18" className="svg-label">Сверху (X-Y)</text>
              <circle cx="200" cy="200" r={Math.round(1800 * S)} className="reach" />
              <polyline points={top} className="arm" />
              {pts.map((p, i) => <circle key={i} cx={200 + p[0] * S} cy={200 - p[1] * S} r={i === pts.length - 1 ? 5 : 7} className={i === pts.length - 1 ? 'tcp' : 'joint'} />)}
            </svg>
          </div>
          <div className="readout mono">
            <div>{c.joints.map((j, i) => `J${i + 1} ${j.toFixed(1)}`).join('  ')}</div>
            <div>{(() => { const p = c.tcpWorldPose(); return `X ${p.x.toFixed(1)}  Y ${p.y.toFixed(1)}  Z ${p.z.toFixed(1)}  W ${p.w.toFixed(1)}  P ${p.p.toFixed(1)}  R ${p.r.toFixed(1)}` })()}</div>
            <div>TCP {c.tcpSpeed.toFixed(0)} мм/с · UF {c.uf} · UT {c.ut} · R[1]={c.R[1]} · DO[1]={c.DO[1] ? 'ON' : 'OFF'}</div>
          </div>
          <div className="cabinet">
            <span className="cab-label">Ключ на шкафу</span>
            {(['T1', 'T2', 'AUTO'] as Mode[]).map(m => (
              <button key={m} className={`chip${c.mode === m ? ' on' : ''}`} onClick={mode(m)}>{m}</button>
            ))}
            <button className={`chip estop${c.estopCabinet ? ' on' : ''}`} onClick={() => { c.estopCabinet = !c.estopCabinet }}>Not-Halt шкаф</button>
            <button className={`chip${c.fenceOpen ? ' on' : ''}`} onClick={() => { c.fenceOpen = !c.fenceOpen }}>Schutztür {c.fenceOpen ? 'открыта' : 'закрыта'}</button>
          </div>
          {v.help && (
            <div className="help">
              <div className="help-code mono">{v.help.code} {v.help.text}</div>
              <p><b>Что случилось:</b> {v.help.what}</p>
              <p><b>Что делать:</b> {v.help.todo}</p>
            </div>
          )}
        </section>

        <section className="pendant" data-touch="own">
          <div className="tp-top">
            <button className={`tp-switch${c.tpEnabled ? ' on' : ''}`} onClick={() => c.setTp(!c.tpEnabled)}>TP {c.tpEnabled ? 'ON' : 'OFF'}</button>
            <button className={`estop-btn${c.estopTP ? ' pressed' : ''}`} onClick={() => { c.estopTP = !c.estopTP }} aria-label="Not-Halt пульт">STOP</button>
          </div>
          <div className="tp-screen mono">
            <div className="lamps">
              {Object.entries(v.lamps).map(([k, on]) => <span key={k} className={`lamp ${k}${on ? ' on' : ''}`}>{k.toUpperCase()}</span>)}
            </div>
            <div className="st">
              <span>{v.status.prog} {v.status.line}</span>
              <span>{v.status.mode} {v.status.state}</span>
              <span>{v.status.coord} {v.status.override}</span>
            </div>
            <div className={`al${v.alarm ? ' on' : ''}`}>{v.alarm || ' '}</div>
            <div className="ttl"><span>{v.title}</span><span>{v.titleRight}</span></div>
            <div className="rows">
              {visible(v.rows).map((r, i) => (
                <div key={i} className={`row${r.cur ? ' cur' : ''}${r.run ? ' run' : ''}${r.dim ? ' dim' : ''}`}>{r.text || ' '}</div>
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

          <div className="keys">
            {(['F1', 'F2', 'F3', 'F4', 'F5'] as Key[]).map(k => <K key={k} k={k} tp={tp} cls="fkey" />)}
            <K k="PREV" tp={tp} /><K k="SHIFT" tp={tp} cls={`shift${c.shift ? ' held' : ''}`} /><K k="MENU" tp={tp} /><K k="SELECT" tp={tp} /><K k="EDIT" tp={tp} />
            <K k="DATA" tp={tp} /><K k="FCTN" tp={tp} /><K k="DISP" tp={tp} /><K k="NEXT" tp={tp} /><K k="ITEM" tp={tp} />
            <K k="RESET" tp={tp} cls="reset" /><K k="STEP" tp={tp} cls={c.stepMode ? 'held' : ''} /><K k="HOLD" tp={tp} /><K k="FWD" tp={tp} /><K k="BWD" tp={tp} />
            <K k="COORD" tp={tp} /><K k="OVR-" tp={tp} label="-%" /><K k="OVR+" tp={tp} label="+%" /><K k="POSN" tp={tp} /><K k="IO" tp={tp} label="I/O" />
            <K k="UP" tp={tp} label="↑" /><K k="DOWN" tp={tp} label="↓" /><K k="LEFT" tp={tp} label="←" /><K k="RIGHT" tp={tp} label="→" /><K k="ENTER" tp={tp} />
            {(['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', '.', '-', 'BACKSPACE'] as Key[]).map(k => <K key={k} k={k} tp={tp} label={k === 'BACKSPACE' ? 'BKSP' : k} cls="num" />)}
          </div>
          <div className="jog">
            {[1, 2, 3, 4, 5, 6].map(n => {
              const cart = c.coord !== 'JOINT'
              const name = cart ? ['X', 'Y', 'Z', 'W', 'P', 'R'][n - 1] : `J${n}`
              return (
                <div key={n} className="jog-pair">
                  <K k={`J${n}-` as Key} tp={tp} label={`-${name}`} cls="jogk" />
                  <K k={`J${n}+` as Key} tp={tp} label={`+${name}`} cls="jogk" />
                </div>
              )
            })}
          </div>
          <div className="deadman">
            <span>Deadman (сзади пульта):</span>
            {([['released', 'отпущен'], ['enabled', 'середина'], ['panic', 'до упора']] as [Deadman, string][]).map(([d, t]) => (
              <button key={d} className={`chip${c.deadman === d ? ' on' : ''}`} onClick={dm(d)}>{t}</button>
            ))}
          </div>
          <p className="dim small">ПК: пробел держит Deadman, Shift это SHIFT, Shift+1..6 = J+, Shift+Q..Y = J-.</p>
        </section>
      </div>
    </div>
  )
}
