// World 6: logic. R[], counter, IF, JMP, LBL, SELECT, CALL, Home.
import { DI, type Instr, J, ON, R, cond, expr, num } from '../engine'
import { cart, down, goHome, prog, ready } from './helpers'
import type { Act, Ctx, World } from './types'

const setR = (n: number, e: ReturnType<typeof expr>): Instr => ({ t: 'R', n, e })
const inc = (n: number): Instr => setR(n, expr(R(n), ['+', num(1)]))
const lbl = (n: number): Instr => ({ t: 'LBL', n })
const jmp = (n: number): Instr => ({ t: 'JMP', n })

const HOME_P = cart(down(1000, 0, 1150))
const SIDE_P = cart(down(1200, -300, 1000))

function open(x: Ctx, name: string) {
  if (x.c.task.status !== 'ABORTED') x.c.abort()
  x.c.select(name)
  x.tp.go('EDIT')
  x.tp.cursor.EDIT = 0
  x.tp.field = -1
}

const fwd: Act = { a: 'fwd' }
const has = (lines: Instr[], f: (l: Instr) => boolean) => lines.some(f)

export const world6: World = {
  id: 'w6',
  lessons: [
    {
      id: 'w6-l1',
      title: 'Регистры R[]',
      cell: 'training',
      setup: x => { ready(x); goHome(x, 1) },
      steps: [
        {
          text: '**Регистр** это ячейка памяти с числом. У FANUC их 200: `R[1]` .. `R[200]`. В них считают Karton, хранят номер типа детали, номер слоя.\n\nЧисло в регистре остаётся, даже если выключить контроллер.\n\nПосмотреть и поменять: кнопка **DATA**. Курсор на регистр, цифры, **ENTER**.\n\nПример: чтобы записать 7 в `R[3]`, DATA, курсор на третью строку, 7, ENTER.',
          task: 'Запиши в R[5] число 12.',
          check: x => x.c.R[5] === 12 || `R[5] = ${x.c.R[5]}`,
          solution: [{ a: 'tap', keys: ['DATA', 'DOWN', 'DOWN', 'DOWN', 'DOWN', '1', '2', 'ENTER'] }]
        },
        {
          text: 'В программе регистр меняют строкой:\n\n`R[1]=0` записать число.\n`R[1]=R[1]+1` прибавить 1. Так считают: каждый проход программы плюс один.\n\nШаблоны в **NEXT, F1 [INST], 1 Registers**. Номер регистра и число меняют стрелками и цифрами, как в строке движения.\n\nОткрыта пустая программа ZAEHL.',
          task: 'Вставь в ZAEHL строку R[1]=R[1]+1 и прогони программу 3 раза, чтобы R[1] стало 3.',
          setup: x => { x.c.programs.ZAEHL = prog('ZAEHL', []); open(x, 'ZAEHL') },
          hint: ['NEXT, F1, 1 Registers, 2.', 'SHIFT + FWD три раза.'],
          check: x => {
            const p = x.c.programs.ZAEHL
            if (!has(p.lines, l => l.t === 'R' && l.n === 1 && l.e.first.k === 'R' && l.e.rest[0]?.[0] === '+')) return 'Нет строки R[1]=R[1]+1'
            return x.c.R[1] === 3 || `R[1] = ${x.c.R[1]}`
          },
          solution: [{ a: 'tap', keys: ['NEXT', 'F1', '1', '2'] }, fwd, fwd, fwd]
        }
      ]
    },
    {
      id: 'w6-l2',
      title: 'LBL, JMP и IF',
      cell: 'training',
      setup: x => { ready(x); goHome(x, 1) },
      steps: [
        {
          text: 'Программа идёт сверху вниз. Чтобы вернуться назад или перепрыгнуть, есть метки и прыжки.\n\n`LBL[1]` метка номер 1. Сама ничего не делает, это закладка.\n`JMP LBL[1]` прыгнуть к метке 1. Всегда.\n`IF R[1]<5,JMP LBL[1]` прыгнуть, **только если** условие верно. Иначе дальше по строкам.\n\nУсловия: `=` равно, `<>` не равно, `<`, `>`, `<=`, `>=`.\n\nПример цикла на 10 проходов:\n\n`R[7]=0`\n`LBL[2]`\n`R[7]=R[7]+1`\n`... работа ...`\n`IF R[7]<10,JMP LBL[2]`',
          quiz: {
            q: 'В конце программы стоит JMP LBL[1], а LBL[1] в начале. Что будет?',
            options: ['Программа пройдёт один раз', 'Программа будет крутиться по кругу без конца', 'Alarm', 'Робот поедет в Home'],
            correct: 1,
            explain: 'JMP без условия прыгает всегда. Так делают основной цикл в Automatik.'
          }
        },
        {
          text: 'Программа LOOP почти готова: обнуляет `R[1]`, ставит метку и прибавляет 1. Не хватает последней строки, которая вернёт к метке, пока счёт меньше 5.\n\nШаблон IF: **NEXT, F1, 3 IF/SELECT**. В строке IF части по порядку: что сравнивать, номер регистра, знак, число, JMP, номер метки. Знак меняют через **F4 [CHOICE]**.',
          task: 'Допиши в конец LOOP условный прыжок и прогони: R[1] должно стать 5.',
          setup: x => {
            x.c.programs.LOOP = prog('LOOP', [setR(1, expr(num(0))), lbl(1), inc(1)])
            open(x, 'LOOP')
            x.tp.cursor.EDIT = 3
          },
          hint: ['Курсор на [End], NEXT, F1, 3, 1: появится IF R[1]=1,JMP LBL[1].', 'Вправо до знака =, F4, выбери <. Вправо на число, 5, ENTER.'],
          check: x => {
            const p = x.c.programs.LOOP
            if (!has(p.lines, l => l.t === 'IF')) return 'Нет строки IF'
            return x.c.R[1] === 5 || `R[1] = ${x.c.R[1]}`
          },
          solution: [{ a: 'tap', keys: ['NEXT', 'F1', '3', '1', 'RIGHT', 'RIGHT', 'F4', '3', 'RIGHT', '5', 'ENTER', 'UP', 'UP', 'UP'] }, fwd]
        }
      ]
    },
    {
      id: 'w6-l3',
      title: 'SELECT: выбор по номеру',
      cell: 'training',
      setup: x => {
        ready(x); goHome(x, 1)
        x.c.programs.TYP = prog('TYP', [
          { t: 'SELECT', reg: 2, v: 1, act: { k: 'JMP', lbl: 10 } },
          { t: 'CASE', v: 2, act: { k: 'JMP', lbl: 20 } },
          { t: 'ELSE', act: { k: 'JMP', lbl: 90 } },
          lbl(10), setR(9, expr(num(10))), jmp(99),
          lbl(20), setR(9, expr(num(20))), jmp(99),
          lbl(90), setR(9, expr(num(90))),
          lbl(99)
        ])
        open(x, 'TYP')
      },
      steps: [
        {
          text: 'Когда вариантов много, вместо цепочки IF пишут **SELECT**:\n\n`SELECT R[2]=1,JMP LBL[10]`\n`       =2,JMP LBL[20]`\n`       ELSE,JMP LBL[90]`\n\nРобот смотрит в `R[2]`: если 1, прыгает к LBL[10], если 2, к LBL[20], иначе к LBL[90]. Так выбирают тип детали или место на Palette по номеру, который прислала SPS.\n\nПрограмма TYP так и устроена: каждая ветка пишет в `R[9]` свой номер.',
          task: 'Сделай так, чтобы TYP прошла по ветке LBL[20]: в конце R[9] должно быть 20.',
          hint: ['Ветку выбирает R[2]. Поменяй его на экране DATA.', 'Потом EDIT и SHIFT + FWD.'],
          check: x => (x.c.R[9] === 20 && x.c.R[2] === 2) || `R[9] = ${x.c.R[9]}`,
          solution: [{ a: 'tap', keys: ['DATA', 'DOWN', '2', 'ENTER', 'EDIT'] }, fwd]
        }
      ]
    },
    {
      id: 'w6-l4',
      title: 'CALL и Home',
      cell: 'training',
      setup: x => {
        ready(x); goHome(x, 1)
        x.c.programs.ADD3 = prog('ADD3', [setR(3, expr(R(3), ['+', num(1)]))], {}, 'R[3] плюс 1')
        x.c.programs.HAUPT = prog('HAUPT', [J(1), J(2), J(1)], { 1: HOME_P, 2: SIDE_P })
        open(x, 'HAUPT')
      },
      steps: [
        {
          text: '**CALL** вызывает другую программу. Она выполняется целиком, потом робот возвращается на следующую строку после CALL.\n\nТак большие задачи режут на куски: `CALL GREIFEN`, `CALL ABLEGEN`, `CALL HOME`. Кусок пишут один раз и зовут, где нужно.\n\n**Home** это безопасная позиция робота, откуда начинают работу: рука вверху, ничего не задевает. Программы обычно начинают и заканчивают в Home. В Home горит сигнал `UO[7] ATPERCH`, его видит SPS.',
          quiz: {
            q: 'Зачем программе начинаться с движения в Home?',
            options: ['Это украшение', 'Чтобы робот начал из известного безопасного места и путь к первой точке был предсказуем', 'Чтобы сбросить Alarm', 'Чтобы включить Vakuum'],
            correct: 1,
            explain: 'Из Home путь к первой точке проверен. Из случайного места рука может пойти через препятствие.'
          }
        },
        {
          text: 'Программа HAUPT: Home, точка сбоку, Home. Программа ADD3 прибавляет 1 к `R[3]`.\n\nШаблон: **NEXT, F1, 6 CALL**. Имя программы меняют через F4 [CHOICE].',
          task: 'Вставь в HAUPT вызов ADD3 перед возвратом в Home (между строками 2 и 3) и прогони HAUPT.',
          hint: 'Курсор на строку 3, NEXT, F1, 6, 1.',
          check: x => {
            const p = x.c.programs.HAUPT
            const i = p.lines.findIndex(l => l.t === 'CALL' && l.prog === 'ADD3')
            if (i < 0) return 'Нет строки CALL ADD3'
            if (i !== 2) return 'CALL ADD3 должна стоять между строками движения 2 и 3'
            return x.c.R[3] >= 1 || 'Прогони HAUPT'
          },
          solution: [{ a: 'tap', keys: ['DOWN', 'DOWN', 'NEXT', 'F1', '6', '1', 'UP', 'UP'] }, fwd]
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'w6-c1',
      title: 'Пять кругов',
      cell: 'training',
      text: 'Напиши программу FUENF: робот 5 раз ездит из Home в точку сбоку и обратно. Считай круги в R[4]: в конце там 5. Не копируй строки 5 раз, сделай цикл.',
      setup: x => { ready(x); goHome(x, 1); x.c.override = 100 },
      hint: ['R[4]=0, LBL, движения, R[4]=R[4]+1, IF R[4]<5,JMP LBL.', 'Точки записывай SHIFT + POINT.'],
      check: x => {
        const p = x.c.programs.FUENF
        if (!p) return 'Нет программы FUENF'
        if (!has(p.lines, l => l.t === 'IF' || l.t === 'FOR')) return 'Нужен цикл (IF и JMP)'
        if (p.lines.filter(l => l.t === 'MOVE').length > 4) return 'Слишком много строк движения: сделай цикл'
        return x.c.R[4] === 5 || `R[4] = ${x.c.R[4]}`
      },
      solution: [{
        a: 'program', prog: prog('FUENF', [
          setR(4, expr(num(0))), lbl(1), J(1), J(2), J(1), inc(4),
          { t: 'IF', cond: cond(R(4), '<', num(5)), act: { k: 'JMP', lbl: 1 } }
        ], { 1: HOME_P, 2: SIDE_P })
      }, fwd]
    },
    {
      id: 'w6-c2',
      title: 'Кнопка Start',
      cell: 'training',
      text: 'Напиши программу TASTE: если кнопка DI[7] нажата (ON), записать 1 в R[6], иначе записать 2. Нажми DI[7] на панели сигналов и прогони TASTE.',
      setup: x => { ready(x); goHome(x, 1) },
      hint: ['IF DI[7]=ON,JMP LBL[1]. Дальше ветка иначе: R[6]=2, JMP LBL[2]. LBL[1]: R[6]=1. LBL[2].', 'Вход меняют на панели сигналов: кружок DI 7.'],
      check: x => {
        const p = x.c.programs.TASTE
        if (!p) return 'Нет программы TASTE'
        if (!has(p.lines, l => l.t === 'IF' && l.cond.items.some(i => i.l.k === 'io' && i.l.io === 'DI' && i.l.n === 7))) return 'Нет условия по DI[7]'
        if (!x.c.DI[7]) return 'DI[7] не нажат'
        return x.c.R[6] === 1 || `R[6] = ${x.c.R[6]}`
      },
      solution: [
        {
          a: 'program', prog: prog('TASTE', [
            { t: 'IF', cond: cond(DI(7), '=', ON), act: { k: 'JMP', lbl: 1 } },
            setR(6, expr(num(2))), jmp(2),
            lbl(1), setR(6, expr(num(1))),
            lbl(2)
          ])
        },
        { a: 'input', io: 'DI', n: 7, on: true },
        fwd
      ]
    },
    {
      id: 'w6-c3',
      title: 'Дважды',
      cell: 'training',
      text: 'Программа ADD8 прибавляет 1 к R[8]. Напиши MAIN2, которая вызывает ADD8 два раза, и прогони её. В конце R[8] = 2.',
      setup: x => {
        ready(x); goHome(x, 1)
        x.c.programs.ADD8 = prog('ADD8', [inc(8)])
      },
      hint: 'SELECT, F2 CREATE, MAIN2. NEXT, F1, 6 CALL два раза.',
      check: x => {
        const p = x.c.programs.MAIN2
        if (!p) return 'Нет программы MAIN2'
        if (!has(p.lines, l => l.t === 'CALL' && l.prog === 'ADD8')) return 'Нет CALL ADD8'
        return x.c.R[8] === 2 || `R[8] = ${x.c.R[8]}`
      },
      solution: [
        { a: 'tap', keys: ['SELECT', 'F2'] }, { a: 'type', text: 'MAIN2' }, { a: 'tap', keys: ['ENTER'] },
        { a: 'tap', keys: ['NEXT', 'F1', '6', '1', 'DOWN', 'F1', '6', '1', 'UP', 'UP'] },
        fwd
      ]
    }
  ]
}
