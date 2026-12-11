import { useMemo } from 'react'
import { makeCtx } from '../game/run'
import { go } from './nav'
import { TopBar } from './TopBar'
import { useSim } from './useSim'
import { Workbench } from './Workbench'

export function Sandbox() {
  const x = useMemo(() => makeCtx('training'), [])
  useSim(x)
  return (
    <div className="shell work theme-pult">
      <Workbench x={x} top={<TopBar onBack={() => go({ name: 'home' })} kicker="Без заданий" title="Свободная ячейка" />}>
        <div className="step">
          <p>Здесь можно пробовать всё, что уже есть на пульте: Jog, COORD, POINT в программе, SHIFT+FWD, Alarm и RESET. Программы здесь пока не сохраняются, полная песочница будет в конце.</p>
          <p className="dim small">ПК: пробел держит Deadman, Shift это SHIFT. С Shift: 1..6 = +J, Q..Y = -J, Enter = FWD, Backspace = BWD. Без Shift: M = MENU, S = SELECT, D = DATA, P = POSN, C = COORD, R = RESET, F1..F5, стрелки, Enter, Esc = PREV.</p>
        </div>
      </Workbench>
    </div>
  )
}
