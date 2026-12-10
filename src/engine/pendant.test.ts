import { describe, expect, it } from 'vitest'
import { Controller } from './controller'
import { Pendant } from './pendant'
import { dist } from './math'

function setup() {
  const c = new Controller({ joints: [0, 0, 0, 0, -90, 0] })
  const tp = new Pendant(c)
  c.setDeadman('enabled')
  c.tick(10)
  tp.tap('RESET')
  return { c, tp }
}

describe('pendant', () => {
  it('starts on the Hints screen, MENU opens and number keys pick', () => {
    const { tp } = setup()
    expect(tp.view().title).toBe('UTILITIES Hints')
    tp.tap('MENU')
    expect(tp.view().popup?.items[0]).toBe('1 UTILITIES')
    tp.tap('4')
    expect(tp.screen).toBe('ALARM')
    tp.tap('MENU', '0')
    expect(tp.view().popup?.items[0]).toBe('1 SELECT')
    tp.tap('5')
    expect(tp.screen).toBe('POSITION')
    tp.tap('PREV')
    expect(tp.screen).toBe('ALARM')
  })
  it('status line shows mode, coord and override', () => {
    const { c, tp } = setup()
    tp.tap('COORD', 'OVR+')
    const v = tp.view()
    expect(v.status.mode).toBe('T1')
    expect(v.status.coord).toBe('WORLD')
    expect(v.status.override).toBe('15%')
    expect(c.coord).toBe('WORLD')
  })
  it('create a program, record points with SHIFT+POINT, run it with SHIFT+FWD', () => {
    const { c, tp } = setup()
    tp.tap('SELECT', 'F2')
    tp.typeText('pick1')
    tp.tap('ENTER')
    expect(tp.screen).toBe('EDIT')
    expect(c.selected).toBe('PICK1')
    tp.press('SHIFT')
    tp.tap('F1') // POINT: P[1] at home
    const p1 = c.tcpWorld().p
    // jog J1 a bit
    c.override = 50
    tp.press('J1+')
    c.run_for(800)
    tp.release('J1+')
    tp.tap('F1') // P[2]
    const p2 = c.tcpWorld().p
    expect(dist(p1, p2)).toBeGreaterThan(50)
    tp.release('SHIFT')
    const v = tp.view()
    expect(v.rows[0].text).toBe('   1:  J P[1] 100% FINE ;')
    expect(v.rows[1].text).toBe('   2:  J P[2] 100% FINE ;')
    expect(v.rows[2].text).toBe('[End]')
    // go to line 1 and run continuous
    tp.tap('UP')
    expect(tp.cursor.EDIT).toBe(0)
    tp.press('SHIFT')
    tp.tap('FWD')
    c.run_for(5000)
    expect(c.stats.runsFinished).toBe(1)
    expect(dist(c.tcpWorld().p, p2)).toBeLessThan(0.01)
    // back to line 1 with BWD
    tp.tap('BWD')
    c.run_for(5000)
    expect(dist(c.tcpWorld().p, p1)).toBeLessThan(0.01)
  })
  it('jog without SHIFT does nothing and says why', () => {
    const { c, tp } = setup()
    const j = [...c.joints]
    tp.press('J1+')
    c.run_for(300)
    tp.release('J1+')
    expect(c.joints).toEqual(j)
    expect(tp.view().prompt).toContain('SHIFT')
  })
  it('TOUCHUP rewrites the point of the cursor line', () => {
    const { c, tp } = setup()
    tp.tap('SELECT', 'F2')
    tp.typeText('T')
    tp.tap('ENTER')
    tp.press('SHIFT')
    tp.tap('F1')
    tp.press('J2+')
    c.run_for(300)
    tp.release('J2+')
    tp.tap('F5')
    tp.release('SHIFT')
    const pt = c.programs.T.points[1].pos!
    expect(pt.kind).toBe('cart')
    if (pt.kind === 'cart') expect(Math.abs(pt.pose.x - c.tcpUser().x)).toBeLessThan(1e-6)
    expect(tp.view().prompt).toContain('P[1]')
  })
  it('alarm screen with Russian help', () => {
    const { c, tp } = setup()
    c.setDeadman('released')
    c.tick(10)
    tp.tap('MENU', '4', 'F5')
    const v = tp.view()
    expect(v.rows[0].text).toContain('SRVO-003')
    expect(v.help?.todo).toContain('Deadman')
    expect(v.alarm).toContain('SRVO-003')
    expect(v.lamps.fault).toBe(true)
  })
  it('DATA: type a register value, PR record and detail', () => {
    const { c, tp } = setup()
    tp.tap('DATA', 'DOWN', '4', '2', 'ENTER')
    expect(c.R[2]).toBe(42)
    tp.tap('F1', '2')
    expect(tp.dataType).toBe('PR')
    tp.press('SHIFT')
    tp.tap('F3')
    tp.release('SHIFT')
    expect(c.PR[1]?.kind).toBe('cart')
    tp.tap('F4')
    expect(tp.screen).toBe('PR_DETAIL')
    tp.tap('DOWN', 'DOWN', '5', '0', '0', 'ENTER')
    const pr = c.PR[1]!
    expect(pr.kind === 'cart' && pr.pose.z).toBe(500)
  })
  it('I/O: outputs can be switched, inputs not', () => {
    const { c, tp } = setup()
    tp.tap('IO', 'F3', 'F4')
    expect(tp.ioType).toBe('DO')
    expect(c.DO[1]).toBe(true)
    tp.tap('F3', 'F4')
    expect(c.DI[1]).toBe(false)
  })
  it('SHIFT+COORD selects UTOOL and UFRAME', () => {
    const { c, tp } = setup()
    tp.press('SHIFT')
    tp.tap('COORD')
    tp.release('SHIFT')
    tp.tap('1', 'DOWN', '2', 'ENTER')
    expect(c.ut).toBe(1)
    expect(c.uf).toBe(2)
  })
  it('FCTN ABORT', () => {
    const { c, tp } = setup()
    tp.tap('SELECT', 'F2')
    tp.typeText('W')
    tp.tap('ENTER')
    c.programs.W.lines = [{ t: 'WAIT_T', v: { k: 'num', v: 5 } }]
    tp.tap('UP')
    tp.press('SHIFT')
    tp.tap('FWD')
    c.run_for(100)
    expect(c.task.status).toBe('RUNNING')
    tp.tap('FCTN', '1')
    expect(c.task.status).toBe('ABORTED')
  })
  it('mastering after BZAL from the Master/Cal screen', () => {
    const { c, tp } = setup()
    c.battery = 'zero'
    c.tick(10)
    c.replaceBatteries()
    tp.tap('MENU', '0', '6', 'F3', 'F4', 'RESET')
    expect(c.pulseReset).toBe(true)
    c.setJoints([0, 0, 0, 0, 0, 0])
    tp.tap('DOWN', 'ENTER', 'F4')
    expect(c.mastered).toBe(true)
  })
})
