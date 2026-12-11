// Next to the cell: position, frames, speed, signals and registers. Read only.
import { type Controller, UI_NAMES, UO_NAMES } from '../engine'

const bitsRow = (label: string, arr: boolean[], n = 8, names?: Record<number, string>) => (
  <div className="sig-row">
    <span className="sig-l">{label}</span>
    {Array.from({ length: n }, (_, i) => (
      <span key={i} className={`led${arr[i + 1] ? ' on' : ''}`} title={names?.[i + 1] ?? `${label}[${i + 1}]`}>{i + 1}</span>
    ))}
  </div>
)

export function SignalPanel({ c }: { c: Controller }) {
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
          {bitsRow('DI', c.DI)}
          {bitsRow('DO', c.DO)}
          {bitsRow('RI', c.RI)}
          {bitsRow('RO', c.RO)}
          {bitsRow('UI', c.UI, 18, UI_NAMES)}
          {bitsRow('UO', c.UO, 20, UO_NAMES)}
          <div className="sig-h">R[]</div>
          <div>{[1, 2, 3, 4, 5].map(n => <span key={n} className="kv">R[{n}] <b>{c.R[n]}</b></span>)}</div>
          <div className="sig-h">PR[]</div>
          <div>{[1, 2, 3, 4, 5].map(n => <span key={n} className="kv">PR[{n}] <b>{c.PR[n] ? 'R' : '*'}</b></span>)}</div>
        </div>
      </div>
    </details>
  )
}
