import { useMemo, useState } from 'react'
import { findChallenge } from '../game/lookup'
import { XP, starsFor, today, touchStreak } from '../game/progress'
import { beginStep, makeCtx } from '../game/run'
import { Hints } from './Hints'
import { go } from './nav'
import { TopBar } from './TopBar'
import { Rich } from './Rich'
import { setProgress } from './store'
import { useSim } from './useSim'
import { Workbench } from './Workbench'

export function ChallengeScreen({ id, daily }: { id: string; daily?: boolean }) {
  const f = findChallenge(id)
  const [run, setRun] = useState(0)
  const x = useMemo(() => {
    if (!f) return null
    const x = makeCtx(f.challenge.cell)
    beginStep(x, f.challenge.setup)
    return x
  }, [id, run]) // eslint-disable-line react-hooks/exhaustive-deps
  const [hints, setHints] = useState(0)
  const [answer, setAnswer] = useState(false)
  const [won, setWon] = useState<number | null>(null)
  const [missing, setMissing] = useState('')
  const sim = useSim(x, () => {
    if (!x || !f || won !== null) return
    const r = f.challenge.check(x)
    if (r === true) {
      const stars = starsFor(hints, answer)
      setWon(stars)
      setProgress(p => {
        const q = touchStreak(p)
        const best = q.stars[id] ?? 0
        const gain = Math.max(0, stars - best) * XP.star
        const day = today()
        const dailyDone = daily && q.daily.day === day && !q.daily.done.includes(id)
        return {
          ...q,
          stars: { ...q.stars, [id]: Math.max(best, stars) },
          xp: q.xp + gain + (dailyDone ? XP.daily : 0),
          daily: dailyDone ? { ...q.daily, done: [...q.daily.done, id] } : q.daily
        }
      })
    } else if (r !== missing) setMissing(r)
  })
  if (!f || !x) return <div className="void">Испытание не найдено. <a href="#/">На главную</a></div>
  const { challenge, meta } = f
  return (
    <div className={`shell work theme-${meta.theme}`}>
      <Workbench key={run} x={x} markers={challenge.markers} top={
        <TopBar onBack={() => go(daily ? { name: 'home' } : { name: 'world', id: meta.id })} kicker={`Мир ${meta.n} · испытание${daily ? ' дня' : ''}`} title={challenge.title} />
      }>
        <div className="step">
          <Rich text={challenge.text} />
          <div className={`task${won !== null ? ' done' : ''}`}>
            <div className="task-k">{won !== null ? 'Готово' : 'Проверка'}</div>
            {won !== null
              ? <div className="stars">{[1, 2, 3].map(i => <i key={i} className={i <= won ? 'on' : ''} />)}</div>
              : <div className="task-missing">{missing}</div>}
          </div>
          {won === null && (
            <Hints challenge hint={challenge.hint} solution={challenge.solution}
              onHint={() => setHints(h => h + 1)} onAnswer={() => setAnswer(true)} onPlay={() => sim.play(challenge.solution)} />
          )}
          <div className="step-nav">
            <button className="btn ghost" onClick={() => { setRun(r => r + 1); setWon(null); setHints(0); setAnswer(false); setMissing('') }}>Сначала</button>
            {won !== null && <button className="btn primary" onClick={() => go(daily ? { name: 'home' } : { name: 'world', id: meta.id })}>Дальше</button>}
          </div>
        </div>
      </Workbench>
    </div>
  )
}
