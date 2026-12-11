import { go } from './nav'
import { resetProgress, setProgress, useProgress } from './store'
import { TopBar } from './TopBar'

export function Settings() {
  const p = useProgress()
  return (
    <div className="shell narrow">
      <TopBar onBack={() => go({ name: 'home' })} kicker="SETUP" title="Настройки" />
      <div className="panel">
        <label className="toggle">
          <input type="checkbox" checked={p.settings.unlockAll} onChange={e => setProgress(q => ({ ...q, settings: { ...q.settings, unlockAll: e.target.checked } }))} />
          <span>Открыть все миры и уроки</span>
        </label>
      </div>
      <div className="panel">
        <span className="label">Прогресс</span>
        <span className="dim">Хранится только на этом устройстве.</span>
        <button className="btn ghost danger" onClick={() => { if (confirm('Стереть весь прогресс на этом устройстве?')) resetProgress() }}>Сбросить прогресс</button>
      </div>
      <div className="panel warn">
        <span className="label">Безопасность</span>
        <span>Это тренажёр. Он не заменяет инструктаж по безопасности и обучение у FANUC.</span>
      </div>
      <footer className="foot mono">Версия от {__BUILD__}</footer>
    </div>
  )
}
