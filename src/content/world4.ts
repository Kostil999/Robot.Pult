// World 4: the first program. Points, J and L, FINE and CNT, TOUCHUP, STEP, FWD and BWD.
import { J, L, type Controller, type Key } from '../engine'
import { cart, dist, down, goHome, motions, pointWorld, prog, putTcp, ready, tcpP } from './helpers'
import type { Act, Ctx, World } from './types'

const P1: [number, number, number] = [1000, 0, 1150]
const P2: [number, number, number] = [1200, -400, 1000]
const P3: [number, number, number] = [1200, 400, 1000]

/** the prepared program DEMO: three points over the table */
function demo(x: Ctx) {
  const p = prog('DEMO', [J(1), J(2), J(3)], { 1: cart(down(...P1)), 2: cart(down(...P2)), 3: cart(down(...P3)) }, 'Übung')
  if (x.c.task.status !== 'ABORTED') x.c.abort()
  x.c.programs.DEMO = p
  x.c.select('DEMO')
  x.tp.go('EDIT')
  x.tp.cursor.EDIT = 0
  x.tp.field = -1
}

const shift = (keys: Key[]): Act[] => [{ a: 'hold', key: 'SHIFT' }, { a: 'tap', keys }, { a: 'release', key: 'SHIFT' }]

const at = (c: Controller, p: [number, number, number], tol = 1) => dist(tcpP(c), p) <= tol

export const world4: World = {
  id: 'w4',
  lessons: [
    {
      id: 'w4-l1',
      title: 'Новая программа',
      cell: 'training',
      setup: x => { ready(x); goHome(x, 1) },
      steps: [
        {
          text: '**Программа** робота это список строк. Каждая строка одна команда: поехать в точку, включить выход, подождать сигнал.\n\nЯзык программ FANUC называется **TP** (Teach Pendant). Его пишут прямо на пульте.\n\nНовая программа:\n\n**1.** Кнопка **SELECT**: список программ.\n**2.** **F2 CREATE**. Внизу появится строка для имени.\n**3.** Набери имя и **ENTER**. Откроется пустая программа, в ней только `[End]`.\n\nИмя: латинские буквы и цифры, первая буква. Например, `PICK` или `TEST2`. На телефоне имя набирается в поле под экраном пульта, на ПК прямо с клавиатуры.',
          task: 'Создай программу с именем UEBUNG.',
          check: x => (x.c.programs.UEBUNG && x.c.selected === 'UEBUNG') || 'Программы UEBUNG ещё нет',
          solution: [{ a: 'tap', keys: ['SELECT', 'F2'] }, { a: 'type', text: 'UEBUNG' }, { a: 'tap', keys: ['ENTER'] }]
        },
        {
          text: 'Точка в программе записывается так: подвёл робота Jog-ом, держишь **SHIFT** и жмёшь **F1 POINT**. Появится строка:\n\n`J P[1] 100% FINE`\n\nЧто это значит по частям:\n\n**J**: как ехать (об этом дальше).\n**P[1]**: точка номер 1, её координаты записаны в программе.\n**100%**: скорость.\n**FINE**: доехать точно и остановиться.\n\nСледующая точка встаёт под курсором и получает следующий номер.',
          task: 'Запиши P[1] там, где робот стоит сейчас. Потом поверни J1 примерно на +30 градусов и запиши P[2].',
          hint: ['SHIFT + F1 записывает точку.', 'Между точками Jog: SHIFT и +J1.'],
          check: x => {
            const p = x.c.programs.UEBUNG
            if (!p) return 'Нет программы UEBUNG'
            const m = motions(p)
            if (m.length < 2) return `Строк движения: ${m.length}`
            const a = pointWorld(x.c, p, m[0].pos.n), b = pointWorld(x.c, p, m[1].pos.n)
            return (a && b && dist(a, b) > 200) || 'Точки P[1] и P[2] почти в одном месте'
          },
          solution: [
            ...shift(['F1']),
            { a: 'jog', key: 'J1+', until: c => c.joints[0] >= 30, say: 'Держи SHIFT и +J1 до 30 градусов' },
            ...shift(['F1'])
          ]
        },
        {
          text: 'Если нажать **F1 POINT без SHIFT**, пульт покажет список готовых строк (Default motion): J или L, FINE или CNT. Выбранная строка запишется с новой точкой.\n\nТак удобно, когда нужна не та строка, что обычно.',
          task: 'Наклони J2 вперёд примерно до 20 градусов и запиши третью точку строкой с L и FINE через F1 без SHIFT.',
          check: x => {
            const p = x.c.programs.UEBUNG
            const m = p ? motions(p) : []
            if (m.length < 3) return `Строк движения: ${m.length}`
            return (m[2].m === 'L' && m[2].term.k === 'FINE') || 'Третья строка должна быть L ... FINE'
          },
          solution: [
            { a: 'jog', key: 'J2+', until: c => c.joints[1] >= 20, say: 'Держи SHIFT и +J2 до 20 градусов' },
            { a: 'tap', keys: ['F1', '3'] }
          ]
        }
      ]
    },
    {
      id: 'w4-l2',
      title: 'По шагам: STEP, FWD, BWD',
      cell: 'training',
      setup: x => { ready(x); goHome(x, 1); demo(x) },
      steps: [
        {
          text: 'Новую программу сначала проходят **по одной строке**, медленно и с пультом в руках.\n\n**STEP**: включает пошаговый режим, горит лампа STEP.\n**SHIFT + FWD**: выполнить строку под курсором. В STEP робот едет одну строку и встаёт.\n**SHIFT + BWD**: назад, к точке предыдущей строки движения.\n\nSHIFT держат всё время, пока робот едет. Отпустил, робот встал (пауза). Нажал снова SHIFT + FWD, продолжил.\n\nСкорость задаёт Override, в T1 не больше 250 мм/с. Для первого прогона ставят 10-25 %.\n\nСейчас открыта программа DEMO, курсор на строке 1.',
          task: 'Включи STEP и пройди строки 1 и 2: робот должен стоять в P[2].',
          hint: 'STEP, потом два раза SHIFT + FWD.',
          check: x => {
            if (!x.c.stepMode) return 'STEP не включён'
            return at(x.c, P2) || 'Робот ещё не в P[2]'
          },
          solution: [{ a: 'tap', keys: ['STEP'] }, { a: 'fwd' }, { a: 'fwd' }]
        },
        {
          text: 'BWD едет к точке **предыдущей** строки движения. Это удобно, чтобы проверить участок ещё раз.\n\nBWD выполняет только движения. Сигналы и регистры он не трогает.',
          task: 'Вернись SHIFT + BWD в P[1].',
          check: x => at(x.c, P1) || 'Робот не в P[1]',
          solution: [{ a: 'fwd', bwd: true }]
        }
      ]
    },
    {
      id: 'w4-l3',
      title: 'J и L',
      cell: 'training',
      setup: x => { ready(x); goHome(x, 1); demo(x) },
      steps: [
        {
          text: 'Как робот едет в точку, задаёт первая буква строки.\n\n**J** (Joint): все оси крутятся одновременно и приходят вместе. Это самый быстрый путь для моторов, но TCP идёт **дугой**. Скорость в процентах от максимума.\n\n**L** (Linear): TCP идёт **по прямой**. Скорость в мм/сек. Нужна там, где важен путь: подъезд к детали, вставка, вдоль края.\n\nОбычно: длинные перегоны J, последние сантиметры к детали L.',
          quiz: {
            q: 'Greifer опускается в узкую коробку. Какая строка для последнего участка?',
            options: ['J, потому что быстрее', 'L, чтобы TCP шёл прямо вниз и не задел стенки', 'Без разницы', 'CNT вместо FINE'],
            correct: 1,
            explain: 'J ведёт дугой и может задеть стенку. L идёт по прямой.'
          }
        },
        {
          text: 'Строку меняют прямо в редакторе. Стрелки **влево** и **вправо** ходят по частям строки, текущая часть подсвечена.\n\n**F4 [CHOICE]** (или ENTER) открывает варианты для этой части: J или L, FINE или CNT, единицы скорости.\n**Цифры и ENTER** меняют число: номер точки, скорость.\n\nПример на другой строке: чтобы `J P[5] 100% FINE` ехала прямо со скоростью 300, курсор на J, F4, выбрать L, потом вправо до скорости, 300, ENTER.',
          task: 'В программе DEMO сделай строку 2 линейной со скоростью 250 mm/sec.',
          hint: ['Стрелка вниз на строку 2, вправо на J, F4.', 'После L вправо до числа скорости, 250, ENTER.'],
          check: x => {
            const l = x.c.programs.DEMO?.lines[1]
            if (l?.t !== 'MOVE') return 'Строка 2 не движение'
            if (l.m !== 'L') return 'Строка 2 ещё J'
            return (l.unit === 'mm/sec' && l.speed === 250) || `Скорость ${l.speed}${l.unit}`
          },
          solution: [{ a: 'tap', keys: ['DOWN', 'RIGHT', 'F4', '2', 'RIGHT', 'RIGHT', 'RIGHT', '2', '5', '0', 'ENTER'] }]
        }
      ]
    },
    {
      id: 'w4-l4',
      title: 'FINE и CNT',
      cell: 'training',
      setup: x => { ready(x); goHome(x, 1); demo(x) },
      steps: [
        {
          text: 'Конец строки говорит, как закончить движение.\n\n**FINE**: доехать точно и **остановиться**. Только потом следующая строка.\n**CNT** (Continuous) с числом 0..100: **не останавливаться**, срезать угол и сразу ехать дальше. CNT100 срезает сильнее всего, CNT0 почти как FINE.\n\nCNT экономит время на перегонах. FINE нужен там, где робот что-то делает: берёт деталь, кладёт, ждёт сигнал.',
          task: 'Сделай строку 2 программы DEMO такой: CNT50.',
          hint: ['Стрелка вниз на строку 2, вправо до FINE, F4, CNT.', 'После выбора CNT вправо на число, 50, ENTER.'],
          check: x => {
            const l = x.c.programs.DEMO?.lines[1]
            return (l?.t === 'MOVE' && l.term.k === 'CNT' && l.term.v === 50) || 'Строка 2 ещё не CNT50'
          },
          solution: [{ a: 'tap', keys: ['DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'F4', '2', 'RIGHT', '5', '0', 'ENTER'] }]
        },
        {
          text: 'Теперь прогон целиком. **STEP выключен** (лампа не горит), курсор на строке 1, **SHIFT + FWD** и держать SHIFT до конца.\n\nСмотри на сцену: в P[2] робот не встанет, а срежет угол.',
          task: 'Прогони DEMO целиком без STEP.',
          setup: x => { x.c.stepMode = false; x.tp.cursor.EDIT = 0; x.c.setLine(0) },
          check: x => (x.c.stats.runsFinished > 0 && !x.c.stepMode) || 'Программа ещё не прошла до конца',
          solution: [{ a: 'fwd' }]
        }
      ]
    },
    {
      id: 'w4-l5',
      title: 'TOUCHUP',
      cell: 'training',
      setup: x => { ready(x); goHome(x, 1); demo(x) },
      steps: [
        {
          text: '**TOUCHUP** переписывает точку строки на то место, где робот стоит сейчас.\n\n**1.** Подвёл робота в новое место.\n**2.** Курсор на строку с этой точкой.\n**3.** **SHIFT + F5 TOUCHUP**. Внизу появится `Position has been recorded to P[n]`.\n\nОсторожно: если эта точка стоит в нескольких строках, изменятся все, номер-то один.\n\nСейчас робот стоит в P[3] программы DEMO.',
          task: 'Опусти точку P[3] на 100 мм вниз (Z в WORLD), X и Y не меняй.',
          setup: x => { putTcp(x, P3); x.c.coord = 'WORLD'; x.tp.cursor.EDIT = 0 },
          hint: ['В WORLD SHIFT и -Z на 100 мм.', 'Курсор на строку 3, SHIFT + F5.'],
          check: x => {
            const w = pointWorld(x.c, x.c.programs.DEMO, 3)
            if (!w) return 'Нет P[3]'
            if (dist([w[0], w[1], 0], [P3[0], P3[1], 0]) > 3) return 'P[3] ушла в сторону'
            const dz = P3[2] - w[2]
            return Math.abs(dz - 100) <= 3 || `P[3] опущена на ${dz.toFixed(0)} мм`
          },
          solution: [
            { a: 'jogTo', to: [P3[0], P3[1], P3[2] - 100], say: 'В WORLD SHIFT и -Z, пока TCP не опустится на 100 мм' },
            { a: 'tap', keys: ['DOWN', 'DOWN'] },
            ...shift(['F5'])
          ]
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'w4-c1',
      title: 'Три метки',
      cell: 'training',
      text: 'Создай программу WEG. Запиши в ней три точки: в метку 1, в метку 2, в метку 3, по порядку (ближе 5 мм к меткам, UTOOL 1). Потом прогони её целиком.',
      setup: x => { ready(x); goHome(x, 1); x.c.override = 25 },
      markers: [
        { id: 'm1', at: [1200, -300, 1000], label: '1', radius: 8 },
        { id: 'm2', at: [1200, 300, 1000], label: '2', radius: 8 },
        { id: 'm3', at: [1000, 0, 1200], label: '3', radius: 8 }
      ],
      hint: ['SELECT, F2 CREATE, имя, ENTER.', 'После каждой метки SHIFT + F1. Потом курсор на строку 1 и SHIFT + FWD.'],
      check: x => {
        const p = x.c.programs.WEG
        if (!p) return 'Нет программы WEG'
        const m = motions(p)
        if (m.length !== 3) return `Строк движения ${m.length}, нужно 3`
        const goal: [number, number, number][] = [[1200, -300, 1000], [1200, 300, 1000], [1000, 0, 1200]]
        for (let i = 0; i < 3; i++) {
          const w = pointWorld(x.c, p, m[i].pos.n)
          if (!w || dist(w, goal[i]) > 5) return `Точка строки ${i + 1} не в метке ${i + 1}`
        }
        return (x.c.stats.runsFinished > 0) || 'Программа ещё не прогнана до конца'
      },
      solution: [
        { a: 'tap', keys: ['SELECT', 'F2'] }, { a: 'type', text: 'WEG' }, { a: 'tap', keys: ['ENTER'] },
        { a: 'jogTo', to: [1200, -300, 1000], say: 'Подведи TCP в метку 1' }, ...shift(['F1']),
        { a: 'jogTo', to: [1200, 300, 1000], say: 'Подведи TCP в метку 2' }, ...shift(['F1']),
        { a: 'jogTo', to: [1000, 0, 1200], say: 'Подведи TCP в метку 3' }, ...shift(['F1']),
        { a: 'tap', keys: ['UP', 'UP'] },
        { a: 'fwd' }
      ]
    },
    {
      id: 'w4-c2',
      title: 'Быстрее по прямой',
      cell: 'training',
      text: 'В программе SLOW робот ползёт. Сделай обе L-строки 200 mm/sec, а строку 2 CNT100, чтобы робот не останавливался в P[2]. Строку 1 не трогай.',
      setup: x => {
        ready(x); goHome(x, 1)
        const p = prog('SLOW', [J(1), L(2, 50), L(3, 50)], { 1: cart(down(...P1)), 2: cart(down(...P2)), 3: cart(down(...P3)) })
        x.c.programs.SLOW = p
        x.c.select('SLOW')
        x.tp.go('EDIT')
      },
      hint: ['Число скорости: стрелками до него, цифры, ENTER.', 'FINE на CNT: курсор на FINE, F4.'],
      check: x => {
        const [a, b, c] = x.c.programs.SLOW.lines
        if (a.t !== 'MOVE' || a.m !== 'J' || a.speed !== 100) return 'Строку 1 менять не надо'
        if (b.t !== 'MOVE' || c.t !== 'MOVE') return 'Строки 2 и 3 должны остаться движениями'
        if (b.speed !== 200 || c.speed !== 200) return `Скорости ${b.speed} и ${c.speed}`
        if (b.term.k !== 'CNT' || b.term.v !== 100) return 'Строка 2 ещё не CNT100'
        return c.term.k === 'FINE' || 'Строка 3 должна остаться FINE'
      },
      solution: [{ a: 'tap', keys: ['DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', '2', '0', '0', 'ENTER', 'RIGHT', 'RIGHT', 'F4', '2', 'DOWN', 'LEFT', 'LEFT', '2', '0', '0', 'ENTER'] }]
    },
    {
      id: 'w4-c3',
      title: 'Поправь точку',
      cell: 'training',
      text: 'Деталь на столе сдвинули. Точка P[2] программы DEMO должна теперь быть в жёлтой метке (ближе 3 мм). Поправь её, остальные точки не меняй.',
      setup: x => { ready(x); goHome(x, 1); demo(x); x.c.override = 25 },
      markers: [{ id: 'm', at: [1300, -250, 950], label: 'P[2]', radius: 6 }],
      hint: ['Подведи TCP в метку, курсор на строку 2, SHIFT + F5 TOUCHUP.'],
      check: x => {
        const p = x.c.programs.DEMO
        const w2 = pointWorld(x.c, p, 2), w1 = pointWorld(x.c, p, 1), w3 = pointWorld(x.c, p, 3)
        if (!w1 || !w3 || dist(w1, P1) > 0.5 || dist(w3, P3) > 0.5) return 'P[1] или P[3] изменились'
        return (w2 && dist(w2, [1300, -250, 950]) <= 3) || 'P[2] ещё не в метке'
      },
      solution: [
        { a: 'jogTo', to: [1300, -250, 950], say: 'Подведи TCP в метку' },
        { a: 'tap', keys: ['DOWN'] },
        ...shift(['F5'])
      ]
    }
  ]
}

