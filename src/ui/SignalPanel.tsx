// Next to the cell: position, frames, speed, signals and registers. Inputs (DI, RI, UI) can be clicked:
// that plays the button or the SPS outside the robot.
import { type Controller, UI_NAMES, UO_NAMES } from '../engine'
import type { Cell } from '../sim/cell'

const bitsRow = (label: string, arr: boolean[], n = 8, names?: Record<number, string>, comments?: string[], toggle?: boolean) => (
  <div className="sig-row">
    <span className="sig-l">{label}</span>
    {Array.from({ length: n }, (_, i) => {
      const title = `${label}[${i + 1}] ${comments?.[i + 1] || names?.[i + 1] || ''}`.trim()
      return toggle
        ? <button key={i} type="button" className={`led in${arr[i + 1] ? ' on' : ''}`} title={title} aria-label={title} onClick={() => { arr[i + 1] = !arr[i + 1] }}>{i + 1}</button>
        : <span key={i} className={`led${arr[i + 1] ? ' on' : ''}`} title={title}>{i + 1}</span>
    })}
  </div>
)

export function SignalPanel({ c, cell }: { c: Controller; cell?: Cell }) {
  const dev = cell?.dev
  const d = cell?.def.devices
  const w = c.tcpWorldPose()
  const u = c.tcpUser()
  const f = (v: number) => v.toFixed(1)
  return (
    <details className="signals" open>
      <summary>Позиция, сигналы, регистры</summary>
      <div className="sig-grid mono">
        <div className="sig-block">
          <div className="sig-h">JOINT</div>
          <div>{c.joints.map((j, i) => <span key={i} className="kv">J{i + 1} <b>{f(j)}</b></span>)}</div>
          <div className="sig-h">WORLD</div>
          <div><span className="kv">X <b>{f(w.x)}</b></span><span className="kv">Y <b>{f(w.y)}</b></span><span className="kv">Z <b>{f(w.z)}</b></span><span className="kv">W <b>{f(w.w)}</b></span><span className="kv">P <b>{f(w.p)}</b></span><span className="kv">R <b>{f(w.r)}</b></span></div>
          {c.uf !== 0 && <><div className="sig-h">USER {c.uf}</div>
            <div><span className="kv">X <b>{f(u.x)}</b></span><span className="kv">Y <b>{f(u.y)}</b></span><span className="kv">Z <b>{f(u.z)}</b></span></div></>}
          <div className="sig-h">Активно</div>
          <div><span className="kv">UFRAME <b>{c.uf}</b></span><span className="kv">UTOOL <b>{c.ut}</b></span><span className="kv">Override <b>{String(c.override)}</b></span><span className="kv">TCP <b>{c.tcpSpeed.toFixed(0)}</b> мм/с</span></div>
        </div>
        <div className="sig-block">
          {bitsRow('DI', c.DI, 8, undefined, c.ioComment.DI, true)}
          {bitsRow('DO', c.DO, 8, undefined, c.ioComment.DO)}
          {bitsRow('RI', c.RI, 8, undefined, c.ioComment.RI, true)}
          {bitsRow('RO', c.RO, 8, undefined, c.ioComment.RO)}
          {bitsRow('UI', c.UI, 18, UI_NAMES, undefined, true)}
          {bitsRow('UO', c.UO, 20, UO_NAMES)}
          <div className="sig-note">Входы DI, RI, UI можно нажать: это кнопка или SPS снаружи.</div>
          {dev && d && (d.grip || d.band || d.palettes) && <>
            <div className="sig-h">Ячейка</div>
            <div>
              {d.grip && <span className="kv">Greifer <b>{d.grip.type === 'vacuum' ? (dev.st.grip >= 1 ? 'Vakuum' : 'aus') : dev.st.grip >= 1 ? 'zu' : dev.st.grip <= 0 ? 'auf' : '...'}</b>{dev.st.held ? ' + Teil' : ''}</span>}
              {d.band && <span className="kv">Band <b>{dev.st.bandRunning ? 'läuft' : 'steht'}</b></span>}
              {(d.palettes ?? []).map(p => <span key={p.id} className="kv">{p.name} <b>{dev.slotsFilled(p.id)}/{p.cols * p.rows * p.layers}</b></span>)}
              {dev.st.stats.dropped > 0 && <span className="kv warn">упало <b>{dev.st.stats.dropped}</b></span>}
            </div>
          </>}
          <div className="sig-h">R[]</div>
          <div>{[1, 2, 3, 4, 5].map(n => <span key={n} className="kv">R[{n}] <b>{c.R[n]}</b></span>)}</div>
          <div className="sig-h">PR[]</div>
          <div>{[1, 2, 3, 4, 5].map(n => <span key={n} className="kv">PR[{n}] <b>{c.PR[n] ? 'R' : '*'}</b></span>)}</div>
        </div>
      </div>
    </details>
  )
}
