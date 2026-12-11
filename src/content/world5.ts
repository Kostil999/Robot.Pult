// World 5: Greifer and signals. Vakuumgreifer, DO and RO, WAIT DI, Pick and Place from the Band.
import { DI, type Instr, J, L, ON, OFF, cond, num } from '../engine'
import { cart, down, goHome, motions, prog, putTcp, ready, tcpP } from './helpers'
import type { Act, Ctx, World } from './types'

/** pick and place points of the cell Linie (Greifer tip, world, UTOOL 1) */
export const PICK_UP: [number, number, number] = [1060, -850, 1100]
export const PICK: [number, number, number] = [1060, -850, 900]
export const SLOT = (i: number, layer = 0): [number, number, number] => [950 + 300 * (i % 2), 750 + 300 * Math.floor(i / 2), 150 + 200 * (layer + 1)]
export const above = (p: [number, number, number], dz = 250): [number, number, number] => [p[0], p[1], p[2] + dz]

const DO = (n: number, on: boolean): Instr => ({ t: 'IO', io: 'DO', n, v: on ? 'ON' : 'OFF' })
const waitDI = (n: number, on: boolean): Instr => ({ t: 'WAIT_C', cond: cond(DI(n), '=', on ? ON : OFF) })
const wait = (s: number): Instr => ({ t: 'WAIT_T', v: num(s) })

/** a cell Linie ready: T1, UTOOL 1, robot at home; with `fill` the Band runs until a Karton waits at the end */
export function lineReady(x: Ctx, fill = true) {
  ready(x)
  goHome(x, 1)
  x.c.override = 50
  if (fill) for (let i = 0; i < 400; i++) x.cell.tick(20)
}

const runsSince = (x: Ctx) => x.c.stats.runsFinished > 0
const filled = (x: Ctx) => x.cell.dev.slotsFilled('pal')
const dropped = (x: Ctx) => x.cell.dev.st.stats.dropped

/** one full Pick and Place cycle into slot i (points numbered from n) */
export function cycleLines(i: number, base = 1): { lines: Instr[]; points: Record<number, ReturnType<typeof cart>> } {
  const b = base
  return {
    lines: [
      J(b), waitDI(2, true), L(b + 1, 300), DO(1, true), waitDI(1, true), L(b, 300),
      J(b + 2), L(b + 3, 300), DO(1, false), waitDI(1, false), L(b + 2, 300)
    ],
    points: {
      [b]: cart(down(...PICK_UP)), [b + 1]: cart(down(...PICK)),
      [b + 2]: cart(down(...above(SLOT(i)))), [b + 3]: cart(down(...SLOT(i)))
    }
  }
}

const fwd: Act = { a: 'fwd' }

export const world5: World = {
  id: 'w5',
  lessons: [
    {
      id: 'w5-l1',
      title: 'Сигналы: DI и DO',
      cell: 'linie',
      setup: x => lineReady(x, false),
      steps: [
        {
          text: 'Это новая ячейка: **Band** привозит Karton, в конце Band стоит **Lichtschranke** (световой барьер), слева **Palette**. На руке **Vakuumgreifer**: присоска, которая держит Karton воздухом.\n\nРобот общается с оборудованием **сигналами**. Сигнал это провод: есть ток (ON) или нет (OFF).\n\n**DI** (Digital Input): вход, робот **слушает**. Например, Lichtschranke говорит: Karton тут.\n**DO** (Digital Output): выход, робот **командует**. Например, включить Vakuum.\n**RI** и **RO** то же самое, но разъём прямо на руке робота, для Greifer.\n\nВ этой ячейке: `DO[1]` Vakuum EIN, `DI[1]` Vakuum OK, `DI[2]` Lichtschranke Band.',
          quiz: {
            q: 'Робот должен узнать, что Karton приехал. Это какой сигнал?',
            options: ['DO, робот же что-то делает', 'DI, это вход: робот слушает Lichtschranke', 'UO', 'Никакой, робот видит камерой'],
            correct: 1,
            explain: 'Lichtschranke сообщает роботу. Для робота это вход, DI.'
          }
        },
        {
          text: 'Экран сигналов открывает кнопка **I/O**.\n\n**F3 IN/OUT** переключает входы и выходы.\n**F4 ON** и **F5 OFF** включают и выключают выход под курсором. Так проверяют Greifer руками. Входы так не переключить: их меняет оборудование.\n\nПример: чтобы проверить лампу на `DO[8]`, I/O, F3 на выходы, курсор на строку 8, F4 ON.',
          task: 'Включи Vakuum руками: DO[1] = ON.',
          hint: 'I/O, F3 IN/OUT, курсор на DO[1], F4.',
          check: x => x.c.DO[1] || 'DO[1] ещё OFF',
          solution: [{ a: 'tap', keys: ['IO', 'F3', 'F4'] }]
        },
        {
          text: 'Посмотри на присоску в сцене: она светится, Vakuum включён. Но `DI[1]` Vakuum OK не горит: присоска ничего не держит, воздух уходит.\n\nВыключать так же, F5 OFF.',
          task: 'Выключи Vakuum.',
          check: x => !x.c.DO[1] || 'DO[1] ещё ON',
          solution: [{ a: 'tap', keys: ['F5'] }]
        }
      ]
    },
    {
      id: 'w5-l2',
      title: 'Взять Karton руками',
      cell: 'linie',
      setup: x => { lineReady(x); putTcp(x, PICK_UP); x.c.coord = 'WORLD' },
      steps: [
        {
          text: 'Сделаем захват руками, по шагам, как при наладке.\n\n**1.** Опустить присоску на крышку Karton. Последние сантиметры медленно, 5 %.\n**2.** Включить Vakuum (`DO[1]`).\n**3.** Дождаться `DI[1]` Vakuum OK. Без него поднимать нельзя: Karton упадёт.\n**4.** Поднять.\n\nКрышка Karton сейчас на Z = 900. Кончик присоски должен встать на крышку (не выше 5 мм и не глубже 15 мм).',
          task: 'Возьми Karton с конца Band и подними его на 200 мм.',
          markers: [{ id: 'top', at: PICK, label: 'Deckel', radius: 6 }],
          hint: ['В WORLD SHIFT и -Z до Z 900.', 'I/O, выходы, DO[1], F4 ON. Дождись DI[1], потом +Z.'],
          check: x => {
            if (!x.cell.dev.st.held) return 'Karton не в Greifer'
            return tcpP(x.c)[2] >= PICK[2] + 195 || 'Подними выше'
          },
          solution: [
            { a: 'jogTo', to: PICK, say: 'Опусти присоску на крышку Karton (Z 900)' },
            { a: 'tap', keys: ['IO', 'F3', 'F4'] },
            { a: 'wait', ms: 400 },
            { a: 'jogTo', to: [PICK[0], PICK[1], PICK[2] + 200], say: 'Подними на 200 мм' }
          ]
        }
      ]
    },
    {
      id: 'w5-l3',
      title: 'Сигналы в программе',
      cell: 'linie',
      setup: x => {
        lineReady(x)
        x.c.programs.GREIF = prog('GREIF', [J(1), L(2, 300), L(1, 300)], { 1: cart(down(...PICK_UP)), 2: cart(down(...PICK)) })
        x.c.select('GREIF')
        x.tp.go('EDIT')
      },
      steps: [
        {
          text: 'В программе сигналы пишут строками:\n\n`DO[1]=ON` включить выход.\n`WAIT DI[1]=ON` ждать, пока вход станет ON. Программа стоит на этой строке.\n`WAIT 0.50(sec)` просто подождать.\n\nВставлять строки: **NEXT**, потом **F1 [INST]**. Откроется список групп: I/O, WAIT и другие. Цифрой выбрать группу, потом шаблон. Строка встанет **над курсором**, номер сигнала меняют стрелками и цифрами.\n\nПример на других данных: чтобы перед строкой 5 включить лампу `DO[8]`, курсор на 5, NEXT, F1, I/O, DO[ ]=ON, вправо на номер, 8, ENTER.\n\nПрограмма GREIF: строка 1 над Karton, строка 2 вниз на крышку, строка 3 вверх. Но Vakuum в ней не включается.',
          task: 'Вставь между строками 2 и 3: включить Vakuum и ждать Vakuum OK. Потом прогони GREIF: в конце Karton должен висеть на присоске.',
          hint: ['Курсор на строку 3, NEXT, F1, 2 (I/O), 1 (DO[ ]=ON).', 'Курсор на строку с L P[1] (теперь 4), F1, 4 (WAIT), 2 (WAIT DI[ ]=ON). Потом курсор на 1 и SHIFT + FWD.'],
          check: x => {
            const p = x.c.programs.GREIF
            const i = p.lines.findIndex(l => l.t === 'IO' && l.io === 'DO' && l.n === 1 && l.v === 'ON')
            const w = p.lines.findIndex(l => l.t === 'WAIT_C' && l.cond.items[0].l.k === 'io' && l.cond.items[0].l.n === 1 && l.cond.items[0].r.k === 'ON')
            if (i < 0) return 'Нет строки DO[1]=ON'
            if (w < 0) return 'Нет строки WAIT DI[1]=ON'
            if (!(i < w)) return 'Сначала DO[1]=ON, потом WAIT'
            const m = motions(p)
            if (m.length !== 3 || p.lines.indexOf(m[1]) > i || p.lines.indexOf(m[2]) < w) return 'Новые строки должны стоять между строками движения 2 и 3'
            if (!runsSince(x)) return 'Прогони программу до конца'
            return !!x.cell.dev.st.held || 'Karton не в Greifer'
          },
          solution: [
            { a: 'tap', keys: ['DOWN', 'DOWN', 'NEXT', 'F1', '2', '1', 'DOWN', 'F1', '4', '2', 'UP', 'UP', 'UP', 'UP'] },
            fwd
          ]
        }
      ]
    },
    {
      id: 'w5-l4',
      title: 'Pick and Place',
      cell: 'linie',
      setup: x => { lineReady(x, false); x.c.override = 100 },
      steps: [
        {
          text: 'Полный цикл **Pick and Place** (взять и положить):\n\n**1.** `J` в точку над местом захвата.\n**2.** `WAIT DI[2]=ON` ждать Karton у Lichtschranke.\n**3.** `L` вниз на крышку, `DO[1]=ON`, `WAIT DI[1]=ON`.\n**4.** `L` вверх.\n**5.** `J` над местом укладки, `L` вниз.\n**6.** `DO[1]=OFF`, `WAIT DI[1]=OFF`: Vakuum ушёл, Karton свободен.\n**7.** `L` вверх.\n\nТочки захвата и укладки всегда **FINE**: робот должен стоять, когда включает или выключает Vakuum.\n\nPalette имеет 4 места в слое. Место 1 ближе всего к роботу, Karton кладут так, чтобы его дно легло на Palette: крышка будет на Z = 350.',
          quiz: {
            q: 'Зачем ждать DI[1]=OFF после DO[1]=OFF?',
            options: ['Так быстрее', 'Иначе присоска поднимется, пока Karton ещё присосан, и потащит его', 'Чтобы Band остановился', 'Это не нужно'],
            correct: 1,
            explain: 'Vakuum уходит не сразу. Пока DI[1] ON, Karton держится.'
          }
        },
        {
          text: 'Программа PICK уже берёт Karton с Band. Допиши укладку: J над местом 1 Palette, вниз (L, FINE, крышка на Z 350), Vakuum выключить, дождаться, вверх.\n\nТочки записывай SHIFT + POINT: подвёл, записал. Строку J или L выбирай через F1 POINT без SHIFT.',
          task: 'Допиши PICK и прогони: Karton должен лечь в место 1 Palette и не упасть.',
          setup: x => {
            const c = cycleLines(0)
            x.c.programs.PICK = prog('PICK', c.lines.slice(0, 6), { 1: c.points[1], 2: c.points[2] })
            x.c.select('PICK')
            x.tp.go('EDIT')
            x.tp.cursor.EDIT = 6
          },
          markers: [{ id: 'slot', at: SLOT(0), label: 'Platz 1', radius: 8 }],
          hint: ['Над местом: TCP на X 950, Y 750, Z 600, F1 POINT, J. Вниз до Z 350, F1, L FINE.', 'NEXT, F1 [INST], I/O, DO[ ]=OFF. Потом WAIT DI[ ]=OFF. Потом вверх и ещё точка.'],
          check: x => {
            if (!runsSince(x)) return 'Прогони PICK до конца'
            if (dropped(x)) return 'Karton упал: Vakuum выключили слишком высоко'
            return filled(x) >= 1 || 'Karton не лежит в месте 1'
          },
          solution: [{ a: 'program', prog: (() => { const c = cycleLines(0); return prog('PICK', c.lines, c.points) })() }, fwd]
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'w5-c1',
      title: 'Два Karton',
      cell: 'linie',
      text: 'Напиши программу ZWEI: два цикла Pick and Place подряд. Первый Karton в место 1 Palette (X 950, Y 750), второй в место 2 (X 1250, Y 750). Прогони её.',
      setup: x => { lineReady(x, false); x.c.override = 100 },
      markers: [{ id: 's1', at: SLOT(0), label: '1', radius: 8 }, { id: 's2', at: SLOT(1), label: '2', radius: 8 }],
      hint: ['Захват одинаковый, разные только точки укладки.', 'Второй цикл можно начать с той же точки над Band.'],
      check: x => {
        if (!x.c.programs.ZWEI) return 'Нет программы ZWEI'
        if (!runsSince(x)) return 'Прогони ZWEI до конца'
        if (dropped(x)) return 'Karton упал'
        return filled(x) >= 2 || `На Palette ${filled(x)} из 2`
      },
      solution: [{
        a: 'program', prog: (() => {
          const a = cycleLines(0, 1), b = cycleLines(1, 1)
          return prog('ZWEI', [...a.lines, ...b.lines.map(l => (l.t === 'MOVE' && l.pos.n >= 3 ? { ...l, pos: { ...l.pos, n: l.pos.n + 2 } } : l))], { ...a.points, 5: b.points[3], 6: b.points[4] })
        })()
      }, fwd]
    },
    {
      id: 'w5-c2',
      title: 'Karton остаётся на Band',
      cell: 'linie',
      text: 'Программа HEBEN поднимается без Karton: присоска уходит вверх, а Karton остаётся на Band. Почини её, чтобы Karton лёг в место 1 Palette.',
      setup: x => {
        lineReady(x)
        x.c.override = 100
        const c = cycleLines(0)
        const lines = c.lines.filter((_, i) => i !== 4 && i !== 9)
        x.c.programs.HEBEN = prog('HEBEN', lines, c.points)
        x.c.select('HEBEN')
        x.tp.go('EDIT')
      },
      hint: ['Включить Vakuum мало, его надо дождаться.', 'После DO[1]=ON нужна строка WAIT DI[1]=ON. И после DO[1]=OFF тоже ждать.'],
      check: x => {
        if (!runsSince(x)) return 'Прогони HEBEN до конца'
        if (dropped(x)) return 'Karton упал'
        return filled(x) >= 1 || 'Karton не на Palette'
      },
      solution: [{ a: 'program', prog: (() => { const c = cycleLines(0); return prog('HEBEN', c.lines, c.points) })() }, fwd]
    },
    {
      id: 'w5-c3',
      title: 'Пустой Band',
      cell: 'linie',
      text: 'Band только запустили, Karton ещё едут. Программа LEER опускается на пустое место и уезжает ни с чем. Почини её: робот должен дождаться Karton и положить его в место 1.',
      setup: x => {
        lineReady(x, false)
        x.c.override = 100
        const c = cycleLines(0)
        x.c.programs.LEER = prog('LEER', [c.lines[0], wait(0.5), ...c.lines.slice(2)], c.points)
        x.c.select('LEER')
        x.tp.go('EDIT')
      },
      hint: ['Какой вход говорит, что Karton приехал?', 'Перед спуском WAIT DI[2]=ON вместо паузы.'],
      check: x => {
        if (!runsSince(x)) return 'Прогони LEER до конца'
        return filled(x) >= 1 || 'Karton не на Palette'
      },
      solution: [{ a: 'program', prog: (() => { const c = cycleLines(0); return prog('LEER', c.lines, c.points) })() }, fwd]
    }
  ]
}
