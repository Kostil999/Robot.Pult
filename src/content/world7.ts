// World 7: Palette. PR[], OFFSET, Lagenbild, Zwischenlage, full Palette.
import { DI, type Instr, J, L, ON, OFF, R, cond, expr, num, type Vec3 } from '../engine'
import { cart, down, prog, tcpP, dist } from './helpers'
import { PICK, PICK_UP, SLOT, above, lineReady } from './world5'
import type { Act, Ctx, World } from './types'

const DO = (n: number, on: boolean): Instr => ({ t: 'IO', io: 'DO', n, v: on ? 'ON' : 'OFF' })
const waitDI = (n: number, on: boolean): Instr => ({ t: 'WAIT_C', cond: cond(DI(n), '=', on ? ON : OFF) })
const setR = (n: number, e: ReturnType<typeof expr>): Instr => ({ t: 'R', n, e })
const prEl = (n: number, i: number, e: ReturnType<typeof expr>): Instr => ({ t: 'PRe', n, i, e })
const lbl = (n: number): Instr => ({ t: 'LBL', n })
const off = (l: Instr, pr = 1): Instr => (l.t === 'MOVE' ? { ...l, offset: pr } : l)
const fwd: Act = { a: 'fwd' }

const zeroPR = (x: Ctx, n: number) => { x.c.PR[n] = { kind: 'cart', pose: { x: 0, y: 0, z: 0, w: 0, p: 0, r: 0 }, cfg: 'N U T, 0, 0, 0', uf: 0, ut: 1 } }
const filled = (x: Ctx) => x.cell.dev.slotsFilled('pal')
const SHEET_TOP: Vec3 = [-100, 1300, 350]
const PAL_MID: Vec3 = [1100, 900, 0]

/** put Karton on the Palette right away: layer 0 (and a Zwischenlage on top) */
function fillLayer(x: Ctx, layer: number, sheet = false) {
  const st = x.cell.dev.st
  for (let i = 0; i < 4; i++) {
    const s = SLOT(i, layer)
    st.parts.push({ id: st.nextId++, pos: [s[0], s[1], s[2] - 200 + (layer > 0 ? 5 : 0)], size: [280, 280, 200], rz: 0, state: 'loose', color: '#c79a5b' })
  }
  if (sheet) {
    const top = st.parts.filter(p => p.sheet).sort((a, b) => b.pos[2] - a.pos[2])[0]
    if (top) { top.pos = [PAL_MID[0], PAL_MID[1], 150 + 200 * (layer + 1)]; top.state = 'loose' }
  }
}

/** pick from the Band, place at P[3]/P[4] shifted by PR[1] */
const cycleOffset = (): Instr[] => [
  J(1), waitDI(2, true), L(2, 300), DO(1, true), waitDI(1, true), L(1, 300),
  off(J(3)), off(L(4, 300)), DO(1, false), waitDI(1, false), off(L(3, 300))
]
const placePoints = (layerTop = 350) => ({
  1: cart(down(...PICK_UP)), 2: cart(down(...PICK)),
  3: cart(down(SLOT(0)[0], SLOT(0)[1], layerTop + 250)), 4: cart(down(SLOT(0)[0], SLOT(0)[1], layerTop))
})

/** the layer program: R[1] place 0..3, R[2] column, R[3] row */
function lageLines(withRow: boolean, z = 0): Instr[] {
  return [
    setR(1, expr(num(0))), lbl(1),
    setR(2, expr(R(1), ['MOD', num(2)])), setR(3, expr(R(1), ['DIV', num(2)])),
    prEl(1, 1, expr(R(2), ['*', num(300)])),
    ...(withRow ? [prEl(1, 2, expr(R(3), ['*', num(300)]))] : []),
    prEl(1, 3, expr(num(z))),
    ...cycleOffset(),
    setR(1, expr(R(1), ['+', num(1)])),
    { t: 'IF', cond: cond(R(1), '<', num(4)), act: { k: 'JMP', lbl: 1 } },
    J(1)
  ]
}

function open(x: Ctx, name: string) {
  if (x.c.task.status !== 'ABORTED') x.c.abort()
  x.c.select(name)
  x.tp.go('EDIT')
  x.tp.cursor.EDIT = 0
  x.tp.field = -1
}

export const world7: World = {
  id: 'w7',
  lessons: [
    {
      id: 'w7-l1',
      title: 'PR[]: позиция в регистре',
      cell: 'linie',
      setup: x => lineReady(x, false),
      steps: [
        {
          text: '**PR[]** (Position Register) это регистр, в котором лежит не число, а целая позиция: X, Y, Z, W, P, R. Их 100.\n\nЗачем: позицию из PR можно менять числами прямо в программе, а точку P[] нет. Поэтому PR используют для смещений, Palette и общих точек вроде Home.\n\nНа пульте: **DATA**, потом **F1 [TYPE]**, пункт **Position Reg**. Курсор на номер:\n\n**SHIFT + F3 RECORD** записать туда текущую позицию TCP.\n**F4 POSITION** открыть числа X..R и поменять их, как в Tool Frame.',
          task: 'Запиши текущую позицию робота в PR[2].',
          check: x => {
            const p = x.c.PR[2]
            if (!p || p.kind !== 'cart') return 'PR[2] пустой'
            return dist([p.pose.x, p.pose.y, p.pose.z], tcpP(x.c)) < 1 || 'В PR[2] не та позиция'
          },
          solution: [{ a: 'tap', keys: ['DATA', 'F1', '2', 'DOWN'] }, { a: 'hold', key: 'SHIFT' }, { a: 'tap', keys: ['F3'] }, { a: 'release', key: 'SHIFT' }]
        },
        {
          text: 'PR для смещения хранит не место, а **сдвиг**: на сколько миллиметров уйти по X, Y, Z. Например, PR со значениями X 0, Y 0, Z 50 значит на 50 мм выше.\n\nЧисла меняют в деталях: курсор на номер PR, **F4 POSITION**, курсор на строку, цифры, ENTER. **PREV** назад к списку.',
          task: 'Запиши в PR[3] сдвиг: X 0, Y 300, Z 0, углы 0.',
          check: x => {
            const p = x.c.PR[3]
            if (!p || p.kind !== 'cart') return 'PR[3] пустой'
            const q = p.pose
            return (q.x === 0 && q.y === 300 && q.z === 0 && q.w === 0 && q.p === 0 && q.r === 0) || `PR[3]: X ${q.x} Y ${q.y} Z ${q.z}`
          },
          solution: [{ a: 'tap', keys: ['DOWN', 'F4', 'DOWN', '3', '0', '0', 'ENTER', 'PREV'] }]
        }
      ]
    },
    {
      id: 'w7-l2',
      title: 'Offset: та же точка, но сдвинутая',
      cell: 'linie',
      setup: x => {
        lineReady(x, false)
        x.c.override = 100
        zeroPR(x, 1)
        x.c.programs.OFF = prog('OFF', [J(3), L(4, 300)], { 3: cart(down(...above(SLOT(0)))), 4: cart(down(...SLOT(0))) })
        open(x, 'OFF')
      },
      steps: [
        {
          text: 'В конце строки движения можно дописать **Offset,PR[1]**:\n\n`L P[4] 300mm/sec FINE Offset,PR[1]`\n\nРобот едет не в P[4], а в P[4] плюс сдвиг из PR[1]. Точку P[4] учат один раз, на место 1 Palette, а остальные места получаются сдвигом.\n\nДобавить Offset: курсор на строку, **вправо до конца строки** (пустое поле после FINE), **F4 [CHOICE]**, пункт `Offset,PR[ ]`.\n\nPalette в этой ячейке: 2 места вдоль X и 2 вдоль Y, шаг 300 мм. Место 2 правее места 1 на 300 мм по X.',
          task: 'Сделай так, чтобы строка 2 программы OFF ехала в место 2 Palette: впиши сдвиг X 300 в PR[1], добавь Offset,PR[1] к строке 2 и прогони OFF.',
          markers: [{ id: 's2', at: SLOT(1), label: 'Platz 2', radius: 8 }],
          hint: ['DATA, F1 Position Reg, PR[1], F4 POSITION, X 300, ENTER. Потом EDIT.', 'Курсор на строку 2, вправо до пустого поля в конце, F4, Offset,PR[ ].'],
          check: x => {
            const l = x.c.programs.OFF.lines[1]
            if (l.t !== 'MOVE' || l.offset !== 1) return 'В строке 2 нет Offset,PR[1]'
            return dist(tcpP(x.c), SLOT(1)) < 1 || 'Робот не в месте 2'
          },
          solution: [
            { a: 'tap', keys: ['DATA', 'F1', '2', 'F4', '3', '0', '0', 'ENTER', 'EDIT', 'DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'F4', '3', 'UP'] },
            fwd
          ]
        }
      ]
    },
    {
      id: 'w7-l3',
      title: 'Lagenbild: место считается',
      cell: 'linie',
      setup: x => {
        lineReady(x, false)
        x.c.override = 100
        zeroPR(x, 1)
        x.c.programs.LAGE = prog('LAGE', lageLines(false), placePoints(), 'Lage 1')
        open(x, 'LAGE')
      },
      steps: [
        {
          text: '**Lagenbild** это схема слоя: где на Palette какой Karton. У нас слой 2 на 2, места по порядку:\n\n`место 1` X 0, Y 0\n`место 2` X 300, Y 0\n`место 3` X 0, Y 300\n`место 4` X 300, Y 300\n\nНомер места хранится в `R[1]` (0, 1, 2, 3). Из него считают колонку и ряд:\n\n`R[2]=R[1] MOD 2` колонка (остаток от деления на 2).\n`R[3]=R[1] DIV 2` ряд (целая часть).\n\nА потом сдвиг в PR по элементам: `PR[1,1]` это X в PR[1], `PR[1,2]` это Y, `PR[1,3]` это Z.\n\nПример на других данных: если колонок 3, а шаг 250 мм, то `R[2]=R[1] MOD 3` и `PR[1,1]=R[2]*250`.',
          quiz: {
            q: 'R[1] = 3 (четвёртое место). Чему равны R[2]=R[1] MOD 2 и R[3]=R[1] DIV 2?',
            options: ['R[2]=1, R[3]=1', 'R[2]=0, R[3]=1', 'R[2]=1, R[3]=0', 'R[2]=3, R[3]=0'],
            correct: 0,
            explain: '3 MOD 2 = 1 (остаток), 3 DIV 2 = 1 (целая часть). Место 4: колонка 1, ряд 1.'
          }
        },
        {
          text: 'Программа LAGE берёт 4 Karton и кладёт их со сдвигом PR[1]. X она уже считает (`PR[1,1]=R[2]*300`), а строки для Y нет: все Karton ложатся в первый ряд.\n\nШаблон: **NEXT, F1, 1 Registers, PR[i,j]=...** Появится `PR[1,1]=0`. Части по порядку: номер PR, номер элемента, потом выражение.\n\nВ выражении: F4 на числе меняет его на `R[ ]`. Пустое поле в конце, F4, добавляет действие, например `* ...`.',
          task: 'Вставь перед строкой PR[1,3]=0 строку PR[1,2]=R[3]*300 и прогони LAGE: на Palette 4 Karton, весь слой.',
          hint: ['Курсор на строку 6 (PR[1,3]=0), NEXT, F1, 1, 6.', 'Вправо на 1 (элемент), 2, ENTER. Вправо, F4, R[ ]. Вправо, 3, ENTER. Вправо, F4, * .... Вправо, 300, ENTER.'],
          check: x => {
            const p = x.c.programs.LAGE
            if (!p.lines.some(l => l.t === 'PRe' && l.n === 1 && l.i === 2)) return 'Нет строки PR[1,2]=...'
            return filled(x) >= 4 || `На Palette ${filled(x)} из 4`
          },
          solution: [
            { a: 'tap', keys: ['DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'NEXT', 'F1', '1', '6', 'RIGHT', '2', 'ENTER', 'RIGHT', 'F4', '2', 'RIGHT', '3', 'ENTER', 'RIGHT', 'F4', '4', 'RIGHT', '3', '0', '0', 'ENTER', 'UP', 'UP', 'UP', 'UP', 'UP'] },
            fwd
          ]
        }
      ]
    },
    {
      id: 'w7-l4',
      title: 'Zwischenlage и полная Palette',
      cell: 'linie',
      setup: x => { lineReady(x, false); fillLayer(x, 0, true); fillLayer(x, 1) },
      steps: [
        {
          text: '**Zwischenlage** это лист картона между слоями. Он держит верхний слой ровно. Робот берёт его присоской из **Magazin** и кладёт на готовый слой по центру Palette.\n\nПосле листа второй слой кладут на **5 мм выше**: толщина листа. Для этого в PR сдвига меняют Z: высота слоя плюс лист.\n\nКогда все места всех слоёв заняты, Palette **voll**. Дальше Handshake (обмен сигналами) с SPS:\n\n**1.** SPS видит полную Palette: `DI[5]` Palette voll.\n**2.** Робот сообщает, что закончил: `DO[5]` Palette fertig = ON.\n**3.** SPS увозит Palette: `DI[6]` Palette da уходит в OFF. Потом привозит пустую, `DI[6]` снова ON.\n**4.** Робот убирает `DO[5]`.',
          quiz: {
            q: 'Второй слой кладут на 5 мм выше первого плюс высота Karton. Почему 5 мм?',
            options: ['Для запаса', 'Это толщина Zwischenlage', 'Так требует Payload', 'Из-за CNT'],
            correct: 1,
            explain: 'Лист лежит между слоями и поднимает следующий слой на свою толщину.'
          }
        },
        {
          text: 'Palette сейчас полная: два слоя и лист между ними. Посмотри на `DI[5]`.\n\nСделай Handshake руками, через экран I/O: включи `DO[5]`, дождись, пока SPS поменяет Palette, и выключи `DO[5]`.',
          task: 'Отдай полную Palette: DO[5] ON, дождись новой Palette (DI[6] снова ON), DO[5] OFF.',
          hint: ['I/O, F3 на выходы, курсор на DO[5], F4 ON.', 'Через пару секунд Palette пустая. Потом F5 OFF.'],
          check: x => {
            if (x.cell.dev.st.palettesDone < 1) return 'Palette ещё не поменяли'
            if (!x.c.DI[6]) return 'Новая Palette ещё не приехала'
            return !x.c.DO[5] || 'Убери DO[5]'
          },
          solution: [{ a: 'tap', keys: ['IO', 'F3', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'F4'] }, { a: 'wait', ms: 2600 }, { a: 'tap', keys: ['F5'] }]
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'w7-c1',
      title: 'Второй слой',
      cell: 'linie',
      text: 'Первый слой и Zwischenlage уже лежат. Напиши программу LAGE2: 4 Karton вторым слоем. Крышка второго слоя на Z = 555 (350 + 200 + 5 мм лист). Используй Offset, как в уроке.',
      setup: x => { lineReady(x, false); x.c.override = 100; zeroPR(x, 1); fillLayer(x, 0, true) },
      hint: ['Можно взять LAGE из урока и поменять PR[1,3].', 'PR[1,3]=205: слой 200 плюс лист 5.'],
      check: x => {
        if (!x.c.programs.LAGE2) return 'Нет программы LAGE2'
        return filled(x) >= 8 || `На Palette ${filled(x)} из 8`
      },
      solution: [{ a: 'program', prog: prog('LAGE2', lageLines(true, 205), placePoints()) }, fwd]
    },
    {
      id: 'w7-c2',
      title: 'Лист на слой',
      cell: 'linie',
      text: 'Первый слой готов. Возьми одну Zwischenlage из Magazin и положи её на слой по центру Palette (центр X 1100, Y 900, не дальше 30 мм). Как, решай сам: руками или программой.',
      setup: x => { lineReady(x, false); x.c.override = 100; fillLayer(x, 0) },
      markers: [{ id: 'mid', at: [1100, 900, 360], label: 'Mitte', radius: 8 }, { id: 'mag', at: SHEET_TOP, label: 'Magazin', radius: 8 }],
      hint: ['Верхний лист в Magazin на Z 350. Присоска на него, DO[1] ON, ждать DI[1].', 'На слой: крышки на Z 350, лист ляжет на 355. Опусти до 356, DO[1] OFF.'],
      check: x => {
        const s = x.cell.dev.st.parts.find(p => p.sheet && p.state === 'loose' && p.pos[0] > 700)
        if (!s) return 'Листа на Palette нет'
        if (s.dropped) return 'Лист упал'
        return dist([s.pos[0], s.pos[1], 0], PAL_MID) <= 30 || 'Лист не по центру'
      },
      solution: [{
        a: 'program', prog: prog('BLATT', [
          J(1), L(2, 300), DO(1, true), waitDI(1, true), L(1, 300),
          J(3), L(4, 300), DO(1, false), waitDI(1, false), L(3, 300)
        ], {
          1: cart(down(SHEET_TOP[0], SHEET_TOP[1], 700)), 2: cart(down(...SHEET_TOP)),
          3: cart(down(PAL_MID[0], PAL_MID[1], 700)), 4: cart(down(PAL_MID[0], PAL_MID[1], 356))
        })
      }, fwd]
    },
    {
      id: 'w7-c3',
      title: 'Palette voll',
      cell: 'linie',
      text: 'Напиши программу WECHSEL для полной Palette: если DI[5] ON, сделать Handshake с SPS (DO[5] ON, ждать DI[6] OFF, ждать DI[6] ON, DO[5] OFF). Прогони её на полной Palette.',
      setup: x => { lineReady(x, false); fillLayer(x, 0, true); fillLayer(x, 1) },
      hint: ['IF DI[5]=OFF,JMP LBL[9] в начале, LBL[9] в конце.', 'Шаблоны WAIT DI[ ]=OFF и WAIT DI[ ]=ON, номер поменяй на 6.'],
      check: x => {
        const p = x.c.programs.WECHSEL
        if (!p) return 'Нет программы WECHSEL'
        if (x.cell.dev.st.palettesDone < 1) return 'Palette не поменяли'
        if (x.c.DO[5]) return 'DO[5] остался ON'
        return x.c.stats.runsFinished > 0 || 'Прогони WECHSEL до конца'
      },
      solution: [{
        a: 'program', prog: prog('WECHSEL', [
          { t: 'IF', cond: cond(DI(5), '=', OFF), act: { k: 'JMP', lbl: 9 } },
          DO(5, true), waitDI(6, false), waitDI(6, true), DO(5, false),
          lbl(9)
        ])
      }, fwd]
    }
  ]
}
