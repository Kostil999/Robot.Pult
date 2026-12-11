import { it } from 'vitest'
import { beginStep, makeCtx, runActs } from './game/run'
import { world4 } from './content/world4'
it('probe', () => {
  const l = world4.lessons[1]
  const x = makeCtx(l.cell)
  beginStep(x, l.setup); beginStep(x, l.steps[0].setup)
  runActs(x, [{ a: 'tap', keys: ['STEP'] }, { a: 'fwd' }])
  console.log(x.c.task, x.c.tcpWorld().p, x.c.lastWarn, x.c.alarms, x.tp.view().prompt)
  runActs(x, [{ a: 'fwd' }])
  console.log(x.c.task, x.c.tcpWorld().p, x.c.lastWarn)
})
