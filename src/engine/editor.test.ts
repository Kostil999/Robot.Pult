import { describe, expect, it } from 'vitest'
import { Controller } from './controller'
import { Pendant } from './pendant'
import { fieldRanges, fieldsOf, renumber } from './editor'
import { J, L, instrText, newProgram } from './tp'

function setup() {
  const c = new Controller({ joints: [0, 0, 0, 0, -90, 0] })
  const tp = new Pendant(c)
  c.setDeadman('enabled')
  c.tick(10)
  tp.tap('RESET')
  tp.tap('SELECT', 'F2')
  tp.typeText('test')
  tp.tap('ENTER')
  return { c, tp }
}
const rows = (tp: Pendant) => tp.view().rows.map(r => r.text)

describe('TP editor', () => {
  it('fields of a motion line are found in its text', () => {
    const ins = L(3, 500, { k: 'CNT', v: 50 })
    const f = fieldsOf(ins, [])
    const text = instrText(ins)
    const r = fieldRanges(text, f)
    expect(f.map(x => x.show)).toEqual(['L', 'P[', '3', '500', 'mm/sec', 'CNT', '50', ''])
    expect(text.slice(r[3][0], r[3][1])).toBe('500')
    expect(text.slice(r[6][0], r[6][1])).toBe('50')
  })

  it('INST inserts an instruction, the value is typed in its field', () => {
    const { c, tp } = setup()
    tp.tap('NEXT', 'F1')
    expect(tp.view().popup?.items[0]).toBe('1 Registers')
    tp.tap('1') // Registers
    tp.tap('1') // R[ ]=...
    expect(rows(tp)[0]).toBe('   1:  R[1]=0 ;')
    // cursor stands on the register number
    expect(tp.field).toBe(0)
    tp.tap('5', 'ENTER')
    tp.tap('RIGHT', 'RIGHT') // kind field is skipped: field 1 is the value (constant)
    tp.tap('LEFT')
    tp.tap('7', 'ENTER')
    expect(rows(tp)[0]).toBe('   1:  R[5]=7 ;')
    // the highlighted range is on the value
    const r = tp.view().rows[0]
    expect(r.text.slice(r.field![0], r.field![1])).toBe('7')
    // run it with SHIFT+FWD
    tp.tap('UP')
    tp.press('SHIFT'); tp.tap('FWD')
    c.run_for(500)
    tp.release('SHIFT')
    expect(c.R[5]).toBe(7)
  })

  it('CHOICE changes J to L and FINE to CNT', () => {
    const { c, tp } = setup()
    tp.press('SHIFT'); tp.tap('F1'); tp.release('SHIFT')
    expect(rows(tp)[0]).toBe('   1:  J P[1] 100% FINE ;')
    tp.tap('RIGHT') // J
    tp.tap('F4')
    expect(tp.view().popup?.items).toEqual(['1 J', '2 L'])
    tp.tap('2')
    expect(rows(tp)[0]).toBe('   1:  L P[1] 100mm/sec FINE ;')
    tp.tap('RIGHT', 'RIGHT', 'RIGHT') // speed
    tp.tap('2', '5', '0', 'ENTER')
    tp.tap('RIGHT', 'RIGHT') // FINE
    tp.tap('ENTER') // choice
    tp.tap('2') // CNT
    expect(rows(tp)[0]).toBe('   1:  L P[1] 250mm/sec CNT100 ;')
    tp.tap('RIGHT', '5', '0', 'ENTER')
    expect(rows(tp)[0]).toBe('   1:  L P[1] 250mm/sec CNT50 ;')
    expect(c.programs.TEST.lines[0]).toMatchObject({ m: 'L', speed: 250, term: { k: 'CNT', v: 50 } })
  })

  it('EDCMD insert, delete, copy/paste and undo', () => {
    const { tp } = setup()
    tp.press('SHIFT'); tp.tap('F1'); tp.tap('F1'); tp.release('SHIFT')
    expect(rows(tp).length).toBe(3)
    tp.tap('UP') // line 1
    tp.tap('NEXT', 'F2', '1') // Insert
    tp.tap('2', 'ENTER')
    expect(rows(tp)[0]).toBe('   1:  ')
    expect(rows(tp)[2]).toBe('   3:  J P[1] 100% FINE ;')
    // INST on an empty line replaces it
    tp.tap('F1', '5', '1') // JMP/LBL, LBL[ ]
    expect(rows(tp)[0]).toBe('   1:  LBL[1]')
    // delete line 1
    tp.tap('F2', '2')
    expect(tp.view().prompt).toBe('Delete line(s)?')
    tp.tap('F4')
    expect(rows(tp)[0]).toBe('   1:  ')
    // copy the motion line 2 and paste it on line 1
    tp.tap('DOWN', 'F2', '3', '1')
    tp.tap('UP', 'F2', '3', '2')
    expect(rows(tp)[0]).toBe('   1:  J P[1] 100% FINE ;')
    // undo twice: paste and delete come back
    tp.tap('F2', '5')
    tp.tap('F2', '5')
    expect(rows(tp)[0]).toBe('   1:  LBL[1]')
  })

  it('Renumber orders points by line', () => {
    const p = newProgram('X')
    p.lines = [J(5), L(2), J(5)]
    p.points = { 5: { pos: { kind: 'joint', j: [0, 0, 0, 0, 0, 0] } }, 2: { pos: { kind: 'joint', j: [1, 0, 0, 0, 0, 0] } } } as unknown as typeof p.points
    renumber(p)
    expect(p.lines.map(l => (l.t === 'MOVE' ? l.pos.n : 0))).toEqual([1, 2, 1])
    expect((p.points[2].pos as { j: number[] }).j[0]).toBe(1)
  })

  it('a comment is typed as text', () => {
    const { tp } = setup()
    tp.tap('NEXT', 'F1')
    tp.tap('DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'ENTER') // Miscellaneous
    tp.tap('5') // Remark
    tp.tap('ENTER')
    expect(tp.view().input?.text).toBe(true)
    tp.setText('Greifer zu')
    tp.tap('ENTER')
    expect(rows(tp)[0]).toBe('   1:  !Greifer zu')
  })

  it('POSITION shows the point of the line, a value can be changed', () => {
    const { c, tp } = setup()
    tp.press('SHIFT'); tp.tap('F1'); tp.release('SHIFT')
    tp.tap('UP', 'NEXT', 'F3')
    expect(tp.view().title).toBe('Position Detail P[1]')
    tp.tap('DOWN', 'DOWN') // Z
    tp.tap('1', '0', '0', '0', 'ENTER')
    const pos = c.programs.TEST.points[1].pos!
    expect(pos.kind === 'cart' && pos.pose.z).toBe(1000)
    tp.tap('F2') // DONE
    expect(tp.screen).toBe('EDIT')
  })

  it('no edits while TP is off or the program runs', () => {
    const { c, tp } = setup()
    c.setTp(false)
    tp.press('SHIFT'); tp.tap('F1'); tp.release('SHIFT')
    expect(rows(tp)[0]).toBe('[End]')
    expect(tp.view().prompt).toContain('TPIF-104')
  })
})
