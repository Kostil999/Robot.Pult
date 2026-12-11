import { CONTENT } from '../content'
import { challengesUnlocked, lessonUnlocked } from '../game/progress'
import { WORLDS } from '../game/worlds'
import { go } from './nav'
import { useProgress } from './store'
import { TopBar } from './TopBar'

export function WorldScreen({ id }: { id: string }) {
  const p = useProgress()
  const meta = WORLDS.find(w => w.id === id)
  const w = CONTENT[id]
  if (!meta || !w) return <div className="void">Мир ещё в работе. <a href="#/">На главную</a></div>
  const chOpen = challengesUnlocked(p, w)
  const doneL = w.lessons.filter(l => p.lessons[l.id]).length
  return (
    <div className={`shell theme-${meta.theme}`}>
      <TopBar onBack={() => go({ name: 'home' })} kicker={`Мир ${String(meta.n).padStart(2, '0')}`} title={meta.title} />
      <div className="world-head">
        <span className="world-big mono">{String(meta.n).padStart(2, '0')}</span>
        <p>{meta.tagline}</p>
        <div className="mono dim">Уроки {doneL}/{w.lessons.length}</div>
      </div>
      <h2 className="label section">Уроки</h2>
      <ol className="rail">
        {w.lessons.map((l, i) => {
          const open = lessonUnlocked(p, w, i)
          const done = Boolean(p.lessons[l.id])
          return (
            <li key={l.id} className={`${done ? 'done' : ''}${open ? '' : ' off'}`}>
              <button disabled={!open} onClick={() => go({ name: 'lesson', id: l.id })}>
                <span className="rail-n mono">{done ? '✓' : String(i + 1).padStart(2, '0')}</span>
                <span className="rail-t">{l.title}</span>
                <span className="mono dim">{l.steps.length} шаг.</span>
              </button>
            </li>
          )
        })}
      </ol>
      <h2 className="label section">Испытания</h2>
      {!chOpen && <p className="dim">Откроются после всех уроков мира.</p>}
      <ol className="rail trials">
        {w.challenges.map(c => (
          <li key={c.id} className={chOpen ? '' : 'off'}>
            <button disabled={!chOpen} onClick={() => go({ name: 'challenge', id: c.id })}>
              <span className="rail-n mono">▲</span>
              <span className="rail-t">{c.title}</span>
              <span className="stars">{[1, 2, 3].map(i => <i key={i} className={i <= (p.stars[c.id] ?? 0) ? 'on' : ''} />)}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}
