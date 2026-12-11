import { CONTENT } from '../content'
import { findChallenge } from '../game/lookup'
import { dailyIds, lessonUnlocked, rankOf, today, worldDone, worldUnlocked } from '../game/progress'
import { WORLDS } from '../game/worlds'
import { go } from './nav'
import { setProgress, useProgress } from './store'

export function Home() {
  const p = useProgress()
  const rank = rankOf(p.xp)
  const day = today()
  const ids = p.daily.day === day ? p.daily.ids : dailyIds(p, CONTENT, day)
  const doneToday = p.daily.day === day ? p.daily.done : []
  let next: { kicker: string; label: string; go: () => void } | null = null
  for (const meta of WORLDS) {
    const w = CONTENT[meta.id]
    if (!w || !worldUnlocked(p, meta.n, CONTENT)) continue
    const li = w.lessons.findIndex((l, i) => !p.lessons[l.id] && lessonUnlocked(p, w, i))
    if (li >= 0) { const l = w.lessons[li]; next = { kicker: `Мир ${meta.n} · урок ${li + 1}`, label: l.title, go: () => go({ name: 'lesson', id: l.id }) }; break }
    const c = w.challenges.find(x => !p.stars[x.id])
    if (c) { next = { kicker: `Мир ${meta.n} · испытание`, label: c.title, go: () => go({ name: 'challenge', id: c.id }) }; break }
  }
  const startDaily = (id: string) => {
    if (p.daily.day !== day) setProgress(q => ({ ...q, daily: { day, ids, done: [] } }))
    go({ name: 'challenge', id, daily: true })
  }
  const span = rank.next ? rank.next.xp - rank.xp : 1
  const fill = rank.next ? Math.min(1, (p.xp - rank.xp) / span) : 1
  const segs = 20

  return (
    <div className="shell">
      <header className="console">
        <div className="console-bar mono">
          <span className="led-tag on">SYSRDY</span>
          <span className="led-tag">FAULT</span>
          <span className="led-tag amber">T1</span>
          <span className="console-brand">R-30iB Plus · iPendant</span>
          <button className="tool-btn" onClick={() => go({ name: 'settings' })} aria-label="Настройки">⚙</button>
        </div>
        <div className="console-id">
          <div className="plate-mark mono">TP</div>
          <div>
            <h1>Robot.Pult</h1>
            <p>Тренажёр пульта FANUC и языка TP. От первой кнопки до Wiederanlauf ячейки.</p>
          </div>
        </div>
        <div className="level">
          <div className="level-row">
            <span className="level-name">{rank.name}</span>
            <span className="level-xp mono">{p.xp} XP</span>
            <span className="level-streak mono">{p.streak.count} дн.</span>
          </div>
          <div className="gauge" aria-label={`${Math.round(fill * 100)} %`}>
            {Array.from({ length: segs }, (_, i) => <span key={i} className={i < Math.round(fill * segs) ? 'on' : ''} />)}
          </div>
          {rank.next && <div className="level-next">до {rank.next.name}: {rank.next.xp - p.xp} XP</div>}
        </div>
      </header>

      <section className="deck">
        {next && (
          <button className="resume" onClick={next.go}>
            <span className="resume-k mono">{next.kicker}</span>
            <span className="resume-t">{next.label}</span>
            <span className="resume-go mono">FWD ▸</span>
          </button>
        )}
        <div className={`panel mission${ids.length ? '' : ' off'}`}>
          <div className="panel-h"><span className="label">Смена дня</span><span className="mono dim">10-15 мин</span></div>
          {ids.length === 0 ? (
            <p className="dim">Откроется после уроков первого мира: каждый день до трёх испытаний по пройденному, без повторов.</p>
          ) : (
            <ul className="checklist">
              {ids.map(id => {
                const f = findChallenge(id)
                const ok = doneToday.includes(id)
                return f && (
                  <li key={id}>
                    <button className={ok ? 'ok' : ''} onClick={() => startDaily(id)}>
                      <span className="box mono">{ok ? '✓' : ''}</span>
                      <span>{f.challenge.title}</span>
                      <span className="mono dim">W{f.meta.n}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </section>

      <h2 className="label section">Миры</h2>
      <section className="tiles">
        {WORLDS.map(w => {
          const open = Boolean(w.ready && CONTENT[w.id]) && worldUnlocked(p, w.n, CONTENT)
          const done = worldDone(p, CONTENT[w.id])
          return (
            <button key={w.id} className={`tile theme-${w.theme}${open ? '' : ' off'}${done ? ' done' : ''}`} disabled={!open} onClick={() => go({ name: 'world', id: w.id })}>
              <span className="tile-n mono">{String(w.n).padStart(2, '0')}</span>
              <span className="tile-t">{w.title}</span>
              <span className="tile-d">{w.tagline}</span>
              <span className="tile-s mono">{done ? 'ГОТОВО' : !w.ready ? 'СКОРО' : open ? 'ОТКРЫТ' : 'ЗАКРЫТ'}</span>
            </button>
          )
        })}
      </section>

      <section className="deck">
        <button className="panel link" onClick={() => go({ name: 'sandbox' })}>
          <span className="label">Свободная ячейка</span>
          <span>Робот и пульт без заданий: попробовать всё самому.</span>
        </button>
        <div className="panel warn">
          <span className="label">Безопасность</span>
          <span>Это тренажёр. Он не заменяет инструктаж по безопасности и обучение у FANUC.</span>
        </div>
      </section>
      <footer className="foot mono">Версия от {__BUILD__}</footer>
    </div>
  )
}
