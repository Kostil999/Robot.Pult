// Every step and challenge: the start state does not pass the check, the ready solution does.
import { describe, expect, it } from 'vitest'
import { beginStep, makeCtx, runActs } from '../game/run'
import { CONTENT } from '.'

for (const w of Object.values(CONTENT)) {
  describe(w.id, () => {
    for (const l of w.lessons) {
      it(`lesson ${l.id}: every step is solvable`, () => {
        const x = makeCtx(l.cell)
        beginStep(x, l.setup)
        l.steps.forEach((s, i) => {
          beginStep(x, s.setup)
          if (!s.check) {
            expect(s.quiz ?? s.text, `${l.id} step ${i + 1}`).toBeTruthy()
            return
          }
          expect(s.solution, `${l.id} step ${i + 1} has a solution`).toBeTruthy()
          expect(s.check(x), `${l.id} step ${i + 1} must not pass before`).not.toBe(true)
          runActs(x, s.solution!)
          expect(s.check(x), `${l.id} step ${i + 1} after the solution`).toBe(true)
          expect(x.c.stats.maxSpeedT1, 'T1 speed').toBeLessThanOrEqual(250.5)
        })
      })
    }
    for (const c of w.challenges) {
      it(`challenge ${c.id}: solution passes, start does not`, () => {
        const x = makeCtx(c.cell)
        beginStep(x, c.setup)
        expect(c.check(x)).not.toBe(true)
        runActs(x, c.solution)
        expect(c.check(x)).toBe(true)
      })
    }
  })
}

it('w2-c3 really starts after a collision', async () => {
  const { world2 } = await import('./world2')
  const c = world2.challenges.find(x => x.id === 'w2-c3')!
  const x = makeCtx(c.cell)
  beginStep(x, c.setup)
  expect(x.c.alarms.map(a => a.code)).toContain('SRVO-050')
  expect(x.cell.lastHit).toBe('Säule')
})
it('w2-l5 starts with the flange on the table', async () => {
  const { world2 } = await import('./world2')
  const l = world2.lessons.find(x => x.id === 'w2-l5')!
  const x = makeCtx(l.cell)
  beginStep(x, l.setup)
  beginStep(x, l.steps[0].setup)
  expect(x.c.alarms.map(a => a.code)).toContain('SRVO-050')
  expect(x.cell.lastHit).toBe('Tisch')
})
it('w9-l3 starts after a collision in the program', async () => {
  const { world9 } = await import('./world9')
  const l = world9.lessons.find(x => x.id === 'w9-l3')!
  const x = makeCtx(l.cell)
  beginStep(x, l.setup)
  expect(x.c.alarms.map(a => a.code)).toContain('SRVO-050')
  expect(x.cell.lastHit).toBe('Tisch')
  expect(x.c.task.status).toBe('PAUSED')
})
it('w9-c2 starts with SRVO-037 and a Karton in the Greifer', async () => {
  const { world9 } = await import('./world9')
  const c = world9.challenges.find(x => x.id === 'w9-c2')!
  const x = makeCtx(c.cell)
  beginStep(x, c.setup)
  expect(x.c.alarms.map(a => a.code)).toContain('SRVO-037')
  expect(x.cell.dev.st.held).not.toBeNull()
})
it('w9-l2 starts after Not-Halt in AUTO', async () => {
  const { world9 } = await import('./world9')
  const l = world9.lessons.find(x => x.id === 'w9-l2')!
  const x = makeCtx(l.cell)
  beginStep(x, l.setup)
  expect(x.c.mode).toBe('AUTO')
  expect(x.c.task.status).toBe('PAUSED')
  expect(x.c.fault).toBe(true)
})
