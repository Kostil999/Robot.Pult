import { WORLDS } from '../game/worlds'
import { go } from './nav'

export function Home() {
  return (
    <div className="home">
      <header className="home-head">
        <div className="hazard" />
        <div className="home-title">
          <span className="logo">TP</span>
          <div>
            <h1>Robot.Pult</h1>
            <p>Тренажёр пульта FANUC: iPendant, R-30iB Plus и язык TP</p>
          </div>
        </div>
      </header>

      <section className="cards">
        <button className="card continue-card" onClick={() => go({ name: 'lab' })}>
          <div className="card-kicker">Уже работает</div>
          <div className="card-title">Пульт и контроллер (прототип)</div>
          <p>Движок робота и пульт без уроков: SELECT, EDIT, POINT, Jog, SHIFT+FWD, Alarm и RESET.</p>
          <span className="card-go">Открыть</span>
        </button>
        <div className="card note">
          <div className="card-kicker">Важно</div>
          <p>Это тренажёр. Он не заменяет инструктаж по безопасности и обучение у FANUC.</p>
        </div>
      </section>

      <h2 className="section-title">Миры</h2>
      <section className="worlds">
        {WORLDS.map(w => (
          <div key={w.id} className={`world theme-${w.theme}${w.ready ? '' : ' locked'}`}>
            <div className="world-n">{w.n}</div>
            <div className="world-text">
              <div className="world-title">{w.title}</div>
              <div className="world-tag">{w.tagline}</div>
            </div>
            {!w.ready && <span className="soon">скоро</span>}
          </div>
        ))}
      </section>
      <p className="version dim">Версия от {__BUILD__}</p>
    </div>
  )
}
