// Drives a lesson cell in real time: ticks the controller, plays solution steps, re-renders.
import { useEffect, useReducer, useRef } from 'react'
import type { Act, Ctx } from '../content/types'
import { TICK_MS, actSteps } from '../game/run'

export interface SimHandle {
  /** play a ready solution with visible pauses between actions */
  play(acts: Act[], onDone?: () => void): void
  playing: boolean
  stop(): void
}

export function useSim(x: Ctx | null, onFrame?: () => void): SimHandle {
  const [, force] = useReducer((n: number) => n + 1, 0)
  const play = useRef<{ gen: Generator<void, void, void> | null; queue: Act[]; wait: number; done?: () => void } | null>(null)
  const frameRef = useRef(onFrame)
  frameRef.current = onFrame
  useEffect(() => {
    if (!x) return
    let raf = 0
    let last = performance.now()
    let acc = 0
    const loop = (now: number) => {
      acc += Math.min(200, now - last)
      last = now
      while (acc >= TICK_MS) {
        acc -= TICK_MS
        const p = play.current
        if (p) {
          // a playing solution: actions that run over time (jog, wait) tick the cell themselves
          if (p.wait > 0) { p.wait -= TICK_MS; x.cell.tick(TICK_MS); continue }
          if (!p.gen) {
            const a = p.queue.shift()
            if (!a) { play.current = null; p.done?.(); x.cell.tick(TICK_MS); continue }
            p.gen = actSteps(x, a)
          }
          const r = p.gen.next()
          if (r.done) { p.gen = null; p.wait = 350 }
          // jog and wait tick inside the generator; other actions need a tick here
          continue
        }
        x.cell.tick(TICK_MS)
      }
      frameRef.current?.()
      force()
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [x])
  return {
    play(acts, onDone) { play.current = { gen: null, queue: [...acts], wait: 0, done: onDone } },
    get playing() { return play.current !== null },
    stop() { play.current = null }
  }
}
