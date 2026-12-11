import { useEffect, useMemo, useRef, useState } from 'react'
import { makeCtx } from '../game/run'
import { applySave, saveOf } from '../game/sandbox'
import { CELLS } from '../sim/cell'
import { go } from './nav'
import { TopBar } from './TopBar'
import { useSim } from './useSim'
import { Workbench } from './Workbench'

const KEY = 'robot-pult-sandbox-v1'
const CELL_KEY = 'robot-pult-sandbox-cell'

function loadSave(cell: string): unknown {
  try { return JSON.parse(localStorage.getItem(`${KEY}-${cell}`) ?? 'null') } catch { return null }
}

export function Sandbox() {
  const [cell, setCell] = useState(() => {
    const c = (() => { try { return localStorage.getItem(CELL_KEY) } catch { return null } })()
    return c && CELLS[c] ? c : 'training'
  })
  const [gen, setGen] = useState(0)
  const skipSave = useRef(false)
  const x = useMemo(() => {
    const ctx = makeCtx(cell)
    applySave(ctx.c, loadSave(cell))
    return ctx
    // gen: a fresh cell on "Сбросить ячейку"
  }, [cell, gen]) // eslint-disable-line react-hooks/exhaustive-deps
  useSim(x)

  // keep the work on the device: every 2 s and when the page is hidden
  useEffect(() => {
    skipSave.current = false
    const save = () => { if (skipSave.current) return; try { localStorage.setItem(`${KEY}-${cell}`, JSON.stringify(saveOf(x.c, cell))) } catch { /* storage full or private mode */ } }
    const t = setInterval(save, 2000)
    const vis = () => { if (document.visibilityState === 'hidden') save() }
    document.addEventListener('visibilitychange', vis)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); save() }
  }, [x, cell])

  const pick = (id: string) => {
    try { localStorage.setItem(CELL_KEY, id) } catch { /* ignore */ }
    setCell(id)
  }
  const wipe = () => {
    if (!confirm('Удалить все программы, R[], PR[] и Frames этой ячейки?')) return
    try { localStorage.removeItem(`${KEY}-${cell}`) } catch { /* ignore */ }
    skipSave.current = true
    setGen(g => g + 1)
  }
  const n = Object.keys(x.c.programs).length

  return (
    <div className="shell work theme-pult">
      <Workbench x={x} top={<TopBar onBack={() => go({ name: 'home' })} kicker="Без заданий" title="Песочница" />}>
        <div className="step">
          <div className="seg" role="tablist">
            {Object.values(CELLS).map(cd => (
              <button key={cd.id} role="tab" aria-selected={cd.id === cell} className={`seg-b${cd.id === cell ? ' on' : ''}`} onClick={() => pick(cd.id)}>{cd.name}</button>
            ))}
          </div>
          <p>Свободная ячейка: всё, что есть на пульте. Программы, R[], PR[] и Frames сохраняются на этом устройстве, отдельно для каждой ячейки. Сейчас программ: {n}.</p>
          {cell === 'linie' && <p className="small">В ячейке Linie: <code>DO[1]</code> включает Vakuum, <code>DI[1]</code> Vakuum OK, <code>DI[2]</code> Lichtschranke, <code>DI[3]</code> Teil bereit, Palette в <code>UFRAME 1</code>, Greifer в <code>UTOOL 1</code>. После <code>DO[5]</code> Palette fertig SPS меняет Palette.</p>}
          <div className="row-btns">
            <button className="btn ghost" onClick={() => setGen(g => g + 1)}>Сбросить ячейку</button>
            <button className="btn ghost" onClick={wipe}>Удалить всё</button>
          </div>
          <p className="dim small">ПК: пробел держит Deadman, Shift это SHIFT. С Shift: 1..6 = +J, Q..Y = -J, Enter = FWD, Backspace = BWD. Без Shift: M = MENU, S = SELECT, D = DATA, P = POSN, C = COORD, R = RESET, F1..F5, стрелки, Enter, Esc = PREV.</p>
        </div>
      </Workbench>
    </div>
  )
}
