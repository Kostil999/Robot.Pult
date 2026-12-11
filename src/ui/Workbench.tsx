// Work layout: the cell in 3D, the task text and the pendant.
// PC: cell and text on the left, the whole pendant on the right.
// Phone: cell and text scroll above, the pendant is a sheet fixed to the bottom; drag it by the whole top strip.
import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { Ctx } from '../content/types'
import type { Marker } from '../sim/cell'
import { PendantPanel, capture, usePendantKeyboard } from './Pendant'
import { RobotScene } from './scenes/RobotScene'
import { SignalPanel } from './SignalPanel'

const isWide = () => window.matchMedia('(min-width: 1000px)').matches

function useWide() {
  const [wide, setWide] = useState(isWide)
  useEffect(() => {
    const m = window.matchMedia('(min-width: 1000px)')
    const on = () => setWide(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return wide
}

/** The pendant sheet on the phone: three snap heights, dragged by the whole top strip (about 1.5 cm) */
function Sheet({ children, strip }: { children: ReactNode; strip: ReactNode }) {
  const STRIP = 58
  const snaps = () => [STRIP, Math.round(window.innerHeight * 0.46), Math.round(window.innerHeight * 0.92)]
  const [h, setH] = useState(() => snaps()[1])
  const drag = useRef<{ y: number; h: number; moved: boolean } | null>(null)
  useEffect(() => {
    document.documentElement.style.setProperty('--sheet-h', `${h}px`)
    return () => { document.documentElement.style.removeProperty('--sheet-h') }
  }, [h])
  const onDown = (e: React.PointerEvent) => {
    capture(e)
    drag.current = { y: e.clientY, h, moved: false }
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dy = d.y - e.clientY
    if (Math.abs(dy) > 4) d.moved = true
    setH(Math.max(STRIP, Math.min(window.innerHeight * 0.95, d.h + dy)))
  }
  const onUp = () => {
    const d = drag.current
    drag.current = null
    if (!d) return
    const s = snaps()
    if (!d.moved) {
      // a tap on the strip toggles between closed and half open
      setH(d.h <= STRIP + 10 ? s[1] : STRIP)
      return
    }
    // snap to the nearest height
    setH(cur => s.reduce((a, b) => (Math.abs(b - cur) < Math.abs(a - cur) ? b : a)))
  }
  return (
    <div className="sheet" style={{ height: h }} data-touch="own">
      <div className="sheet-strip" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <div className="sheet-grip" />
        {strip}
      </div>
      <div className="sheet-body">{children}</div>
    </div>
  )
}

export function Workbench({ x, markers, children, top }: { x: Ctx; markers?: Marker[]; children: ReactNode; top: ReactNode }) {
  const wide = useWide()
  usePendantKeyboard(x.c, x.tp)
  const v = x.tp.view()
  const pendant = <PendantPanel c={x.c} tp={x.tp} cell={x.cell} compact={!wide} />
  if (wide) {
    return (
      <div className="bench wide">
        <div className="bench-left">
          {top}
          <RobotScene cell={x.cell} markers={markers} className="big" />
          <div className="bench-text">{children}</div>
          <SignalPanel c={x.c} cell={x.cell} />
        </div>
        <div className="bench-right">{pendant}</div>
      </div>
    )
  }
  return (
    <div className="bench phone">
      {top}
      <RobotScene cell={x.cell} markers={markers} />
      <div className="bench-text">{children}</div>
      <SignalPanel c={x.c} cell={x.cell} />
      <div className="sheet-spacer" />
      <Sheet strip={
        <div className="strip-status mono">
          <span className={`strip-mode m-${x.c.mode}`}>{x.c.mode}</span>
          <span>{v.status.coord}</span>
          <span>{v.status.override}</span>
          <span className={`strip-alarm${v.alarm ? ' on' : ''}`}>{v.alarm ? v.alarm.split(' ')[0] : 'ok'}</span>
        </div>
      }>{pendant}</Sheet>
    </div>
  )
}
