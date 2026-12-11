import { useMemo, useState } from 'react'
import type { Ctx } from '../content/types'
import { findLesson } from '../game/lookup'
import { XP, touchStreak } from '../game/progress'
import { beginStep, makeCtx, runActs } from '../game/run'
import { Hints } from './Hints'
import { go } from './nav'
import { TopBar } from './TopBar'
import { Rich } from './Rich'
import { getProgress, setProgress } from './store'
import { useSim } from './useSim'
import { Workbench } from './Workbench'

/** Build the cell for a lesson at a given step: earlier steps are replayed with their solutions */
function ctxAt(id: string, step: number): Ctx {
  const f = findLesson(id)!
  const x = makeCtx(f.lesson.cell)
  beginStep(x, f.lesson.setup)
  for (let i = 0; i < step; i++) {
    const s = f.lesson.steps[i]
    beginStep(x, s.setup)
    if (s.solution) runActs(x, s.solution)
  }
  beginStep(x, f.lesson.steps[step]?.setup)
  return x
}

export function LessonScreen({ id }: { id: string }) {
  const f = findLesson(id)
  const startStep = Math.min(getProgress().step[id] ?? 0, (f?.lesson.steps.length ?? 1) - 1)
  const [step, setStep] = useState(startStep)
  const x = useMemo(() => (f ? ctxAt(id, startStep) : null), [id]) // eslint-disable-line react-hooks/exhaustive-deps
  const [done, setDone] = useState<Record<number, boolean>>({})
  const [missing, setMissing] = useState('')
  const [quizPick, setQuizPick] = useState<number | null>(null)
  const sim = useSim(x, () => {
    const s = f?.lesson.steps[step]
    if (!x || !s?.check || done[step]) return
    const r = s.check(x)
    if (r === true) setDone(d => ({ ...d, [step]: true }))
    else if (r !== missing) setMissing(r)
  })
  if (!f || !x) return <div className="void">Урок не найден. <a href="#/">На главную</a></div>
  const { lesson, meta } = f
  const s = lesson.steps[step]
  const last = step === lesson.steps.length - 1
  const stepDone = done[step] || (!s.check && (!s.quiz || (quizPick !== null && quizPick === s.quiz.correct)))

  const next = () => {
    if (last) {
      setProgress(p => {
        const first = !p.lessons[id]
        const q = touchStreak(p)
        return { ...q, lessons: { ...q.lessons, [id]: true }, step: { ...q.step, [id]: 0 }, xp: q.xp + (first ? XP.lesson : 0) }
      })
      go({ name: 'world', id: meta.id })
      return
    }
    const n = step + 1
    beginStep(x, lesson.steps[n].setup)
    setStep(n)
    setQuizPick(null)
    setMissing('')
    setProgress(p => ({ ...p, step: { ...p.step, [id]: n } }))
  }

  return (
    <div className={`shell work theme-${meta.theme}`}>
      <Workbench x={x} markers={s.markers} top={
        <TopBar onBack={() => go({ name: 'world', id: meta.id })} kicker={`Мир ${meta.n} · урок`} title={lesson.title}
          extra={<div className="dots">{lesson.steps.map((_, i) => <span key={i} className={`dot${i < step ? ' done' : i === step ? ' cur' : ''}`} />)}</div>} />
      }>
        <div className="step">
          <Rich text={s.text} />
          {s.quiz && (
            <div className="quiz">
              <div className="quiz-q">{s.quiz.q}</div>
              {s.quiz.options.map((o, i) => (
                <button key={i} className={`quiz-o${quizPick === i ? (i === s.quiz!.correct ? ' ok' : ' bad') : ''}`} onClick={() => setQuizPick(i)}>{o}</button>
              ))}
              {quizPick !== null && <p className={quizPick === s.quiz.correct ? 'ok-text' : 'bad-text'}>{quizPick === s.quiz.correct ? 'Верно. ' : 'Не совсем. '}{s.quiz.explain}</p>}
            </div>
          )}
          {s.task && (
            <div className={`task${stepDone ? ' done' : ''}`}>
              <div className="task-k">{stepDone ? 'Готово' : 'Задание'}</div>
              <div>{s.task}</div>
              {!stepDone && missing && <div className="task-missing">{missing}</div>}
            </div>
          )}
          {s.task && !stepDone && (
            <Hints key={step} hint={s.hint} solution={s.solution} onPlay={() => s.solution && sim.play(s.solution)} />
          )}
          <div className="step-nav">
            <span className="dim">Шаг {step + 1} из {lesson.steps.length}</span>
            <button className="btn primary" disabled={!stepDone} onClick={next}>{last ? 'Завершить урок' : 'Дальше'}</button>
          </div>
        </div>
      </Workbench>
    </div>
  )
}
