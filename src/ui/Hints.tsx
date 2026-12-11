// Hint ladder: one more hint per tap, then the answer as steps, then "do it for me".
import { useState } from 'react'
import type { Act } from '../content/types'
import { answerSteps, hintLadder } from '../game/hints'

export function Hints({ hint, solution, onHint, onAnswer, onPlay, challenge }: {
  hint?: string | string[]
  solution?: Act[]
  onHint?: () => void
  onAnswer?: () => void
  onPlay?: () => void
  challenge?: boolean
}) {
  const ladder = hintLadder(hint, solution)
  const [shown, setShown] = useState(0)
  const [answer, setAnswer] = useState(false)
  if (!ladder.length && !solution?.length) return null
  return (
    <div className="hints">
      {ladder.slice(0, shown).map((h, i) => (
        <div key={i} className={`hint hint-${h.kind}`}><span className="hint-n">{i + 1}</span>{h.text}</div>
      ))}
      {answer && (
        <ol className="answer">{answerSteps(solution).map((s, i) => <li key={i}>{s}</li>)}</ol>
      )}
      <div className="hint-btns">
        {shown < ladder.length && (
          <button className="btn ghost" onClick={() => { setShown(shown + 1); onHint?.() }}>Подсказка {shown + 1} из {ladder.length}</button>
        )}
        {shown >= ladder.length && !answer && solution?.length ? (
          <button className="btn ghost" onClick={() => { setAnswer(true); onAnswer?.() }}>Показать ответ{challenge ? ' (1 звезда)' : ''}</button>
        ) : null}
        {answer && onPlay && <button className="btn ghost" onClick={onPlay}>Сделать за меня</button>}
      </div>
    </div>
  )
}
