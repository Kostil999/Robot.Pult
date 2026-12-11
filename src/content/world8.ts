// World 8: Robot and SPS. AUTO, UOP, PNS and RSR, Handshake, Störung from the SPS.
import { DI, type Instr, J, L, ON, OFF, R, UI_, UO_, cond, expr, num } from '../engine'
import { cart, down, goHome, prog, ready } from './helpers'
import { PICK, PICK_UP, SLOT, above } from './world5'
import type { Act, Ctx, World } from './types'

const DO = (n: number, on: boolean): Instr => ({ t: 'IO', io: 'DO', n, v: on ? 'ON' : 'OFF' })
const waitDI = (n: number, on: boolean): Instr => ({ t: 'WAIT_C', cond: cond(DI(n), '=', on ? ON : OFF) })
const setR = (n: number, v: number): Instr => ({ t: 'R', n, e: expr(num(v)) })
const lbl = (n: number): Instr => ({ t: 'LBL', n })
const HOME_P = cart(down(1000, 0, 1150))
const SIDE_P = cart(down(1000, -400, 1100))

/** a short program that moves and writes its number into R[n] */
const marker = (name: string, n: number) => prog(name, [J(1), J(2), setR(n, n), J(1)], { 1: HOME_P, 2: SIDE_P })

const ui = (n: number, on = true, say?: string): Act => ({ a: 'input', io: 'UI', n, on, say })
/** the SPS keeps the four "ready" signals ON */
const uopReady: Act[] = [
  ui(UI_.IMSTP, true, 'SPS: UI[1] *IMSTP = ON'), ui(UI_.HOLD, true, 'SPS: UI[2] *HOLD = ON'),
  ui(UI_.SFSPD, true, 'SPS: UI[3] *SFSPD = ON'), ui(UI_.ENBL, true, 'SPS: UI[8] ENBL = ON')
]
const toAuto: Act[] = [{ a: 'mode', m: 'AUTO' }, { a: 'tp', on: false }, { a: 'deadman', d: 'released' }, { a: 'tap', keys: ['RESET'] }]

/** the cell with UOP on, robot in T1 at home */
function spsCell(x: Ctx, auto = false, uiReady = false) {
  ready(x)
  goHome(x, 1)
  x.c.uopEnabled = true
  x.c.progSelect = 'PNS'
  x.c.override = 100
  if (uiReady) for (const n of [UI_.IMSTP, UI_.HOLD, UI_.SFSPD, UI_.ENBL]) x.c.UI[n] = true
  if (auto) {
    x.c.setMode('AUTO')
    x.c.setTp(false)
    x.c.setDeadman('released')
  }
  x.c.tick(20)
  x.c.reset()
}

export const world8: World = {
  id: 'w8',
  lessons: [
    {
      id: 'w8-l1',
      title: 'Automatik: кто запускает',
      cell: 'linie',
      setup: x => { ready(x); goHome(x, 1) },
      steps: [
        {
          text: 'В работе на линии робота запускает не человек с пультом, а **SPS**: она знает, когда Band готов, когда Palette на месте.\n\nДля этого робот переводят в **Automatik**:\n\n**1.** Все вышли из ячейки, **Schutztür закрыта**.\n**2.** Ключ на шкафу в **AUTO**.\n**3.** Пульт **TP OFF**. Иначе `TPIF-106`: пульт включён, а запуск ждут извне.\n**4.** **RESET**, чтобы убрать сообщения.\n\nВ AUTO робот ездит с полной скоростью программы, без ограничения 250 мм/с. Поэтому в ячейку в AUTO не входят никогда: открытая Schutztür сразу остановит робота с Alarm.',
          task: 'Переведи робота в AUTO: ключ AUTO, пульт выключен, без Alarm.',
          hint: 'Ключ режима и переключатель TP есть на панели пульта.',
          check: x => {
            if (x.c.mode !== 'AUTO') return `Режим ${x.c.mode}`
            if (x.c.tpEnabled) return 'Пульт ещё TP ON'
            return !x.c.fault || 'Висит Alarm: RESET'
          },
          solution: toAuto
        }
      ]
    },
    {
      id: 'w8-l2',
      title: 'UOP: сигналы от SPS',
      cell: 'linie',
      setup: x => spsCell(x, true),
      steps: [
        {
          text: '**UOP** (User Operator Panel) это набор сигналов между роботом и SPS. От SPS приходят **UI**, роботу уходят **UO**.\n\nЧетыре UI должны всё время быть **ON**, иначе робот не пойдёт:\n\n`UI[1] *IMSTP` мгновенный стоп. Звёздочка значит: сигнал работает наоборот, OFF это стоп. Так при обрыве провода робот встанет.\n`UI[2] *HOLD` пауза, тоже наоборот.\n`UI[3] *SFSPD` безопасная скорость, тоже наоборот.\n`UI[8] ENBL` разрешение.\n\nКогда всё готово, робот зажигает `UO[1] CMDENBL`: команды от SPS принимаются.\n\nСейчас `UI[1]` OFF, поэтому висит `SRVO-037`. Ты сейчас в роли SPS: входы UI можно нажимать на панели сигналов.',
          task: 'Включи UI[1], UI[2], UI[3], UI[8], сбрось Alarm и добейся UO[1] CMDENBL.',
          hint: ['Кружки UI на панели сигналов: 1, 2, 3, 8.', 'После них RESET.'],
          check: x => x.c.UO[UO_.CMDENBL] || 'UO[1] CMDENBL не горит',
          solution: [...uopReady, { a: 'tap', keys: ['RESET'] }]
        }
      ]
    },
    {
      id: 'w8-l3',
      title: 'PNS: SPS выбирает программу',
      cell: 'linie',
      setup: x => {
        spsCell(x, true, true)
        x.c.programs.PNS0003 = marker('PNS0003', 3)
        x.c.programs.PNS0005 = marker('PNS0005', 5)
      },
      steps: [
        {
          text: 'Как SPS говорит, какую программу запустить? Способ **PNS** (Program Number Select):\n\n**1.** Программы называют `PNS0001`, `PNS0002` и так далее.\n**2.** SPS ставит номер двоичным кодом на `UI[9]..UI[16]`: UI[9] это 1, UI[10] это 2, UI[11] это 4, UI[12] это 8. Номер это сумма включённых.\n**3.** SPS даёт импульс `UI[17] PNSTROBE`. Робот выбирает программу и отвечает номером на `UO[11..18]` и `UO[19] SNACK`.\n**4.** SPS даёт `UI[18] PROD_START`. Программа поехала.\n\nПример на других данных: номер 6 это 4 + 2, значит UI[11] и UI[10] ON.\n\nЕсть ещё способ **RSR**: у каждой программы свой вход, `UI[9]` запускает `RSR0001` и так далее. Проще, но программ мало.',
          quiz: {
            q: 'Какие входы включить для PNS0005?',
            options: ['UI[9] и UI[10]', 'UI[9] и UI[11]', 'UI[13]', 'UI[10] и UI[11]'],
            correct: 1,
            explain: '5 = 1 + 4: UI[9] (1) и UI[11] (4).'
          }
        },
        {
          text: 'Робот в AUTO, CMDENBL горит. В контроллере есть PNS0003 и PNS0005. Каждая проезжает круг и пишет свой номер в `R[]`.',
          task: 'Запусти от SPS программу PNS0003: номер, PNSTROBE, PROD_START.',
          hint: ['3 = 1 + 2: UI[9] и UI[10].', 'Потом UI[17], потом UI[18].'],
          check: x => {
            if (x.c.selected !== 'PNS0003') return `Выбрана ${x.c.selected || 'никакая'}`
            return x.c.R[3] === 3 || 'PNS0003 ещё не прошла'
          },
          solution: [ui(9), ui(10), ui(UI_.PNSTROBE), ui(UI_.PROD_START), { a: 'wait', ms: 6000 }]
        }
      ]
    },
    {
      id: 'w8-l4',
      title: 'Handshake: Teil bereit, Teil genommen',
      cell: 'linie',
      setup: x => { ready(x); goHome(x, 1); x.c.override = 100; for (let i = 0; i < 400; i++) x.cell.tick(20) },
      steps: [
        {
          text: '**Handshake** (рукопожатие) это обмен сигналами, где каждый подтверждает другого. Никто не действует, пока не увидит ответ.\n\nВ нашей ячейке:\n\n**1.** SPS: Karton стоит в конце Band, `DI[3] Teil bereit` = ON.\n**2.** Робот ждёт `WAIT DI[3]=ON`, берёт Karton.\n**3.** Робот: `DO[3] Teil genommen` = ON.\n**4.** SPS видит это, снимает `DI[3]`. Робот ждёт `WAIT DI[3]=OFF`.\n**5.** Робот снимает `DO[3]`. Можно везти следующий.\n\nЕсли робот не снимет DO[3], SPS не даст следующий Karton. Если не дождётся DI[3] OFF, может схватить старый сигнал и опуститься на пустое место.',
          quiz: {
            q: 'Робот поставил DO[3]=ON и сразу DO[3]=OFF, не дождавшись DI[3]=OFF. Что плохо?',
            options: ['Ничего', 'SPS может не успеть увидеть импульс, и Handshake зависнет', 'Робот поедет быстрее', 'Будет SRVO-050'],
            correct: 1,
            explain: 'SPS опрашивает входы по циклу. Короткий импульс она может пропустить, поэтому ждут её ответ.'
          }
        },
        {
          text: 'Программа HAND берёт Karton по `DI[3]` и кладёт на Palette. Но `DO[3]` она не трогает, Handshake не закончен.',
          task: 'Добавь в HAND после подъёма с Karton: DO[3]=ON, WAIT DI[3]=OFF, DO[3]=OFF. Прогони HAND.',
          setup: x => {
            const lines: Instr[] = [J(1), waitDI(3, true), L(2, 300), DO(1, true), waitDI(1, true), L(1, 300),
              J(3), L(4, 300), DO(1, false), waitDI(1, false), L(3, 300)]
            x.c.programs.HAND = prog('HAND', lines, { 1: cart(down(...PICK_UP)), 2: cart(down(...PICK)), 3: cart(down(...above(SLOT(0)))), 4: cart(down(...SLOT(0))) })
            x.c.select('HAND')
            x.tp.go('EDIT')
            x.tp.cursor.EDIT = 0
          },
          hint: ['Курсор на строку 7 (J P[3]): новые строки встанут над ней.', 'NEXT, F1, I/O, DO[ ]=ON, номер 3. WAIT, WAIT DI[ ]=OFF, номер 3. I/O, DO[ ]=OFF, номер 3.'],
          check: x => {
            const p = x.c.programs.HAND
            const on = p.lines.findIndex(l => l.t === 'IO' && l.n === 3 && l.v === 'ON')
            const offI = p.lines.findIndex(l => l.t === 'IO' && l.n === 3 && l.v === 'OFF')
            const w = p.lines.findIndex(l => l.t === 'WAIT_C' && l.cond.items[0].l.k === 'io' && l.cond.items[0].l.n === 3 && l.cond.items[0].r.k === 'OFF')
            if (on < 0 || offI < 0 || w < 0) return 'Нужны три строки: DO[3]=ON, WAIT DI[3]=OFF, DO[3]=OFF'
            if (!(on < w && w < offI)) return 'Порядок: DO[3]=ON, потом WAIT, потом DO[3]=OFF'
            if (x.c.stats.runsFinished < 1) return 'Прогони HAND'
            return !x.c.DO[3] || 'DO[3] остался ON'
          },
          solution: [{
            a: 'program', prog: prog('HAND', [J(1), waitDI(3, true), L(2, 300), DO(1, true), waitDI(1, true), L(1, 300),
              DO(3, true), waitDI(3, false), DO(3, false),
              J(3), L(4, 300), DO(1, false), waitDI(1, false), L(3, 300)], { 1: cart(down(...PICK_UP)), 2: cart(down(...PICK)), 3: cart(down(...above(SLOT(0)))), 4: cart(down(...SLOT(0))) })
          }, { a: 'fwd' }]
        }
      ]
    },
    {
      id: 'w8-l5',
      title: 'Störung и *HOLD от SPS',
      cell: 'linie',
      setup: x => {
        spsCell(x, true, true)
        x.c.programs.PNS0001 = prog('PNS0001', [lbl(1), J(1), J(2), { t: 'R', n: 1, e: expr(R(1), ['+', num(1)]) }, { t: 'IF', cond: cond(R(1), '<', num(3)), act: { k: 'JMP', lbl: 1 } }, J(1)], { 1: HOME_P, 2: SIDE_P })
        x.c.select('PNS0001')
        x.c.run(false, 0)
      },
      steps: [
        {
          text: 'SPS может остановить робота сама:\n\n`UI[2] *HOLD` OFF: **пауза**. Робот плавно тормозит и стоит, программа на паузе. Горит `UO[5] HELD`.\n`UI[1] *IMSTP` OFF: **мгновенный стоп**, Servo выключаются, `SRVO-037`. Это для аварий.\n\nПродолжить после *HOLD: SPS снова даёт `UI[2]` ON и импульс `UI[6] START`. Программа едет дальше с того же места.\n\nТак SPS держит робота, когда например на Band Störung: Karton застрял, и класть некуда.\n\nСейчас робот в AUTO крутит PNS0001 три круга.',
          task: 'Как SPS: поставь робота на паузу через *HOLD, потом продолжи через START. Программа должна дойти до конца.',
          hint: ['UI[2] OFF на панели сигналов. Робот встанет.', 'UI[2] снова ON, потом UI[6] START.'],
          check: x => {
            if (x.c.stats.holds < 1) return 'Робот ещё не был на паузе от *HOLD'
            return x.c.stats.runsFinished > 0 || 'Программа ещё не дошла до конца'
          },
          solution: [ui(UI_.HOLD, false, 'SPS: UI[2] *HOLD = OFF'), { a: 'wait', ms: 800 }, ui(UI_.HOLD, true, 'SPS: UI[2] *HOLD = ON'), ui(UI_.START, true, 'SPS: импульс UI[6] START'), { a: 'wait', ms: 20000 }]
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'w8-c1',
      title: 'Пуск с нуля',
      cell: 'linie',
      text: 'Робот в T1 с пультом. Подготовь всё для SPS и запусти от неё PNS0006: AUTO, пульт OFF, сигналы готовности, номер, PNSTROBE, PROD_START. В конце R[6] = 6.',
      setup: x => { spsCell(x); x.c.programs.PNS0006 = marker('PNS0006', 6) },
      hint: ['6 = 2 + 4: UI[10] и UI[11].', 'CMDENBL загорится только в AUTO, с TP OFF и без Alarm.'],
      check: x => {
        if (x.c.mode !== 'AUTO') return 'Робот не в AUTO'
        return x.c.R[6] === 6 || 'PNS0006 ещё не прошла'
      },
      solution: [...uopReady, ...toAuto, ui(10), ui(11), ui(UI_.PNSTROBE), ui(UI_.PROD_START), { a: 'wait', ms: 6000 }]
    },
    {
      id: 'w8-c2',
      title: 'RSR',
      cell: 'linie',
      text: 'Эта линия работает через RSR: вход UI[9] запускает RSR0001, UI[10] запускает RSR0002 и так далее. Робот в AUTO, всё готово. Запусти RSR0002. В конце R[2] = 2.',
      setup: x => {
        spsCell(x, true, true)
        x.c.progSelect = 'RSR'
        x.c.programs.RSR0001 = marker('RSR0001', 1)
        x.c.programs.RSR0002 = marker('RSR0002', 2)
      },
      hint: 'Одного входа хватит. Робот ответит импульсом на UO[12] ACK2.',
      check: x => {
        if (x.c.R[1] === 1) return 'Запустилась RSR0001'
        return x.c.R[2] === 2 || 'RSR0002 ещё не прошла'
      },
      solution: [ui(10), { a: 'wait', ms: 6000 }]
    },
    {
      id: 'w8-c3',
      title: 'Störung Band',
      cell: 'linie',
      text: 'Напиши программу STOER: в цикле проверять DI[8] Störung Band. Пока Störung нет, считать круги в R[1] и ждать 0.2 с. При Störung включить лампу DO[8] и закончить программу. Запусти её и включи DI[8], как будто на Band Störung.',
      setup: x => { ready(x); goHome(x, 1) },
      hint: ['LBL[1], IF DI[8]=ON,JMP LBL[90], R[1]=R[1]+1, WAIT 0.20(sec), JMP LBL[1], LBL[90], DO[8]=ON.', 'DI[8] на панели сигналов можно включить, пока программа крутится.'],
      check: x => {
        const p = x.c.programs.STOER
        if (!p) return 'Нет программы STOER'
        if (!p.lines.some(l => l.t === 'IF' && l.cond.items.some(i => i.l.k === 'io' && i.l.n === 8))) return 'Нет проверки DI[8]'
        if (!x.c.DO[8]) return 'Лампа DO[8] не горит'
        return x.c.stats.runsFinished > 0 || 'Программа не закончилась'
      },
      solution: [
        {
          a: 'program', prog: prog('STOER', [
            lbl(1), { t: 'IF', cond: cond(DI(8), '=', ON), act: { k: 'JMP', lbl: 90 } },
            { t: 'R', n: 1, e: expr(R(1), ['+', num(1)]) }, { t: 'WAIT_T', v: num(0.2) }, { t: 'JMP', n: 1 },
            lbl(90), DO(8, true)
          ])
        },
        { a: 'input', io: 'DI', n: 8, on: true, say: 'Включи DI[8] Störung Band на панели сигналов' },
        { a: 'fwd' }
      ]
    }
  ]
}
