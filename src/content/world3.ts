// World 3: coordinate systems. TCP, Tool Frame (direct entry and three points), User Frame by three points, Payload.
import { type Pose, rotAngle, wprToMat } from '../engine'
import { goHome, near, putTcp, ready, dist } from './helpers'
import type { Act, World } from './types'

const poseNear = (p: Pose, want: Pose, mm: number, deg: number) =>
  dist([p.x, p.y, p.z], [want.x, want.y, want.z]) <= mm && rotAngle(wprToMat(p.w, p.p, p.r), wprToMat(want.w, want.p, want.r)) <= deg

const record: Act[] = [{ a: 'hold', key: 'SHIFT' }, { a: 'tap', keys: ['F5'] }, { a: 'release', key: 'SHIFT' }]

const SPITZE: [number, number, number] = [1250, 0, 1000]

export const world3: World = {
  id: 'w3',
  lessons: [
    {
      id: 'w3-l1',
      title: 'Tool Frame: где кончик',
      cell: 'training',
      setup: x => { ready(x); goHome(x) },
      steps: [
        {
          text: 'Робот знает только свой **фланец**: круглую площадку на конце руки, куда крепят инструмент. Где кончик Greifer, он не знает, пока ему не сказать.\n\n**TCP** (Tool Center Point) это рабочая точка инструмента: кончик пальцев, центр присоски, кончик сварочной горелки. Именно TCP идёт по прямой в L-движении и стоит на месте, когда поворачиваешь W, P, R.\n\n**Tool Frame** (UTOOL) это запись: на сколько миллиметров TCP сдвинут от центра фланца по X, Y, Z, и как он повёрнут (W, P, R).\n\nВ контроллере 10 таких записей. Активна одна, её номер виден на экране POSN.',
          quiz: {
            q: 'Что будет, если UTOOL записан неправильно?',
            options: ['Ничего, робот сам найдёт кончик', 'TCP окажется не там, где кончик: L-движения и повороты пойдут мимо', 'Робот поедет быстрее', 'Пропадёт Mastering'],
            correct: 1,
            explain: 'Робот считает движения для TCP из UTOOL. Неверный UTOOL значит неверная точка, хотя рука движется честно.'
          }
        },
        {
          text: 'Если размеры инструмента известны из чертежа, их вводят прямо: **Direct Entry**.\n\n**1.** MENU, пункт **6 SETUP**. Откроется список Tool Frame с номерами 1..10.\n**2.** Стрелками на нужный номер, **ENTER**. Откроются строки X, Y, Z, W, P, R.\n**3.** Стрелкой на строку, цифры, **ENTER**.\n\nПример на других данных: горелка длиной 400 мм, смещённая на 30 мм в сторону. Тогда в её номер пишут X = 30, Z = 400, остальное 0.\n\nZ у фланца FANUC смотрит от фланца наружу, туда, куда смотрит инструмент.',
          task: 'Запиши в Tool Frame 2 щуп длиной 260 мм ровно по оси фланца: Z = 260, остальное 0.',
          hint: ['MENU, 6 SETUP, курсор на строку 2, ENTER.', 'В деталях строка Z третья.'],
          check: x => {
            const f = x.c.utools[2]
            if (!near(f.z, 260, 0.01)) return `Z в Tool Frame 2 сейчас ${f.z}`
            return (near(f.x, 0, 0.01) && near(f.y, 0, 0.01)) || 'X и Y должны быть 0'
          },
          solution: [{ a: 'tap', keys: ['MENU', '6', 'DOWN', 'ENTER', 'DOWN', 'DOWN', '2', '6', '0', 'ENTER'] }]
        },
        {
          text: 'Записать мало, номер надо сделать **активным**.\n\nСпособ 1: на списке Frames кнопка **F5 SETIND**, потом номер и ENTER.\nСпособ 2: SHIFT + COORD, строка Tool, цифра.\n\nИз деталей обратно в список ведёт **PREV**.',
          task: 'Сделай активным UTOOL 2.',
          check: x => x.c.ut === 2 || `Активен UTOOL ${x.c.ut}`,
          solution: [{ a: 'tap', keys: ['PREV', 'F5', '2', 'ENTER'] }]
        }
      ]
    },
    {
      id: 'w3-l2',
      title: 'TCP тремя точками',
      cell: 'training',
      setup: x => { ready(x); goHome(x, 1); x.c.coord = 'WORLD' },
      steps: [
        {
          text: 'Часто размеров нет или инструмент погнулся. Тогда TCP находят **методом трёх точек** (Three Point).\n\nВ ячейке стоит острая **Spitze**, неподвижный штырь. Кончик инструмента подводят к ней **три раза**, каждый раз с другим наклоном запястья. Робот записывает фланец во всех трёх положениях и сам считает, где кончик.\n\nНа пульте:\n\n**1.** MENU, 6 SETUP, номер Tool Frame, ENTER.\n**2.** **F2 [METHOD]**, пункт **Three Point**. Появятся строки Approach point 1, 2, 3.\n**3.** Подвёл кончик к Spitze, курсор на строку точки, **SHIFT + F5 RECORD**. В строке появится RECORDED.\n**4.** После третьей точки Tool Frame готов, X Y Z видны внизу.\n\nНаклоны должны сильно отличаться, хотя бы 20-30 градусов. Иначе расчёт неточный.\n\nВ тренажёре удобный приём: сейчас активен UTOOL 1, он почти верный. В WORLD повороты **W** и **P** крутят инструмент вокруг кончика, и кончик остаётся на Spitze.',
          task: 'Кончик Greifer стоит на Spitze. Научи Tool Frame 3 тремя точками: точка 1 как есть, точка 2 после поворота W на 30 градусов или больше, точка 3 после поворота P на 30 градусов или больше.',
          setup: x => { putTcp(x, SPITZE) },
          markers: [{ id: 'spitze', at: SPITZE, label: 'Spitze', radius: 6 }],
          hint: ['MENU, 6, строка 3, ENTER, F2 [METHOD], 1.', 'SHIFT + F5 на строке 1. Потом SHIFT + W, стрелка вниз, SHIFT + F5. Потом SHIFT + P, вниз, SHIFT + F5.'],
          check: x => {
            const f = x.c.utools[3]
            const d = dist([f.x, f.y, f.z], [0, 0, 220])
            return d < 2 || (f.z === 0 && f.x === 0 ? 'Tool Frame 3 ещё пустой' : `TCP посчитан с ошибкой ${d.toFixed(1)} мм`)
          },
          solution: [
            { a: 'tap', keys: ['MENU', '6', 'DOWN', 'DOWN', 'ENTER', 'F2', '1'] },
            ...record,
            { a: 'jog', key: 'J4+', ms: 2800, say: 'Держи SHIFT и +W около 3 секунд (поворот больше 30 градусов)' },
            { a: 'tap', keys: ['DOWN'] },
            ...record,
            { a: 'jog', key: 'J5+', ms: 2800, say: 'Держи SHIFT и +P около 3 секунд' },
            { a: 'tap', keys: ['DOWN'] },
            ...record
          ]
        },
        {
          text: 'Посмотри внизу экрана: Z около 220. Это длина нашего Greifer.',
          quiz: {
            q: 'Почему три наклона должны сильно отличаться?',
            options: ['Иначе робот не включит Servo', 'Из почти одинаковых положений кончик посчитать точно нельзя', 'Чтобы проверить Deadman', 'Так требует SPS'],
            correct: 1,
            explain: 'Расчёт ищет точку, общую для всех трёх положений. Если положения почти одинаковые, таких точек много, и ошибка большая.'
          }
        }
      ]
    },
    {
      id: 'w3-l3',
      title: 'User Frame тремя точками',
      cell: 'training',
      setup: x => { ready(x); goHome(x, 1); x.c.coord = 'WORLD'; x.c.override = 25 },
      steps: [
        {
          text: '**User Frame** (UFRAME) это координаты детали или стола. Если стол сдвинули, достаточно заново научить UFRAME, а точки программы, записанные в нём, переедут вместе со столом.\n\nUFRAME тоже учат тремя точками, но смысл другой:\n\n**1. Orient Origin Point**: начало, обычно угол стола.\n**2. X Direction Point**: точка дальше по краю, куда смотрит X.\n**3. Y Direction Point**: точка в сторону, куда смотрит Y.\n\nZ робот достроит сам, вверх.\n\nНа пульте: MENU, 6 SETUP, на списке **F1 [TYPE]** переключает Tool на **User**. Дальше как с Tool: номер, ENTER, F2 [METHOD], Three Point, подвести, **SHIFT + F5 RECORD**.\n\nЗдесь робот записывает **TCP**, поэтому сначала должен быть активен правильный UTOOL. У нас это UTOOL 1.\n\nНа столе три штифта с метками 1, 2, 3. Подводи кончик точно в метку: на 1 % последние миллиметры.',
          task: 'Научи User Frame 2 по меткам: 1 начало, 2 направление X, 3 направление Y.',
          markers: [
            { id: 'u1', at: [1100, -400, 750], label: '1', radius: 6 },
            { id: 'u2', at: [1500, -400, 750], label: '2', radius: 6 },
            { id: 'u3', at: [1100, 200, 750], label: '3', radius: 6 }
          ],
          hint: ['MENU, 6, F1 [TYPE] на User, строка 2, ENTER, F2 [METHOD], 1.', 'Подвёл в метку 1, SHIFT + F5. Стрелка вниз, метка 2, SHIFT + F5. Вниз, метка 3, SHIFT + F5.'],
          check: x => {
            const f = x.c.uframes[2]
            if (f.x === 0 && f.y === 0 && f.z === 0) return 'User Frame 2 ещё пустой'
            return poseNear(f, { x: 1100, y: -400, z: 750, w: 0, p: 0, r: 0 }, 3, 1.5) || `Получилось X ${f.x.toFixed(0)} Y ${f.y.toFixed(0)} Z ${f.z.toFixed(0)} R ${f.r.toFixed(1)}: точки неточные`
          },
          solution: [
            { a: 'tap', keys: ['MENU', '6', 'F1', 'DOWN', 'ENTER', 'F2', '1'] },
            { a: 'jogTo', to: [1100, -400, 750], say: 'В WORLD подведи кончик в метку 1' },
            ...record,
            { a: 'tap', keys: ['DOWN'] },
            { a: 'jogTo', to: [1500, -400, 750], say: 'Подведи кончик в метку 2' },
            ...record,
            { a: 'tap', keys: ['DOWN'] },
            { a: 'jogTo', to: [1100, 200, 750], say: 'Подведи кончик в метку 3' },
            ...record
          ]
        },
        {
          text: 'Теперь проверим новый UFRAME. Включи его (SHIFT + COORD, строка User) и посмотри на POSN, кнопка F3 USER: числа показывают, где TCP относительно метки 1.\n\nЕсли в USER написано X 50, Y 0, Z 30, значит TCP на 50 мм дальше метки 1 вдоль края X и на 30 мм выше её.',
          task: 'Включи UFRAME 2 и поставь TCP в USER: X = 150, Y = 100, Z = 60 (допуск 3 мм).',
          markers: [{ id: 'goal', at: [1250, -300, 810], label: 'Ziel', radius: 5 }],
          hint: ['Номер: SHIFT + COORD, стрелка вниз на User, 2, ENTER.', 'Стол не повёрнут, так что X и Y в USER идут туда же, куда в WORLD.'],
          check: x => {
            if (x.c.uf !== 2) return `Активен UFRAME ${x.c.uf}`
            const u = x.c.tcpUser()
            const d = dist([u.x, u.y, u.z], [150, 100, 60])
            return d <= 3 || `До точки ${d.toFixed(1)} мм`
          },
          solution: [
            { a: 'hold', key: 'SHIFT' }, { a: 'tap', keys: ['COORD'] }, { a: 'release', key: 'SHIFT' },
            { a: 'tap', keys: ['DOWN', '2', 'ENTER'] },
            { a: 'jogTo', to: [1250, -300, 810], say: 'Подведи TCP так, чтобы в USER было 150, 100, 60' }
          ]
        }
      ]
    },
    {
      id: 'w3-l4',
      title: 'Payload: что в руке',
      cell: 'training',
      steps: [
        {
          text: '**Payload** это вес и центр тяжести того, что висит на фланце: Greifer плюс деталь.\n\nЗачем роботу это знать:\n\n**1.** Он рассчитывает силу моторов. С неверным Payload рука дёргается, перелетает точки, быстрее изнашивается.\n**2.** Контроль столкновений (Collision Detection) сравнивает силу с ожидаемой. Если Payload меньше настоящего, робот может решить, что врезался, и выдать `SRVO-050` на ровном месте. Если больше, настоящий удар он заметит позже.\n\nPayload записывают в настройках (MENU, SYSTEM, Motion) под номерами. В программе инструкция `PAYLOAD[2]` переключает на второй номер, например когда Greifer взял тяжёлый Karton.',
          quiz: {
            q: 'Greifer взял Karton 15 кг, а Payload остался от пустого Greifer. Что вероятно?',
            options: ['Ничего не изменится', 'Ложные SRVO-050 и неточные движения', 'Робот откажется ехать в T1', 'Пропадёт UFRAME'],
            correct: 1,
            explain: 'Робот ждёт меньшую силу, а получает большую. Это похоже на столкновение, и движения неточные.'
          }
        },
        {
          text: 'Подведём итог мира.\n\n**UTOOL**: где TCP относительно фланца. Учится Direct Entry или тремя точками на Spitze.\n**UFRAME**: где деталь или стол. Учится тремя точками: начало, X, Y.\n**Payload**: сколько весит то, что в руке.\n\nТочки программы запоминают номера UFRAME и UTOOL, с которыми их записали. Если потом ехать с другими номерами, будет Alarm `INTP-252` или `INTP-253`.',
          quiz: {
            q: 'Стол с деталями сдвинули на 20 мм. Что быстрее всего исправит все точки на нём?',
            options: ['Переписать каждую точку TOUCHUP', 'Заново научить UFRAME стола тремя точками', 'Поменять Payload', 'Сделать Mastering'],
            correct: 1,
            explain: 'Точки записаны в UFRAME стола. Новый UFRAME сдвигает их все сразу.'
          }
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'w3-c1',
      title: 'Новый Greifer',
      cell: 'training',
      text: 'Поставили новый Greifer. По чертежу его TCP на 300 мм от фланца по Z и на 20 мм в сторону по X. Запиши его в Tool Frame 4 и сделай Tool Frame 4 активным.',
      setup: x => { ready(x); goHome(x) },
      hint: ['Direct Entry: MENU, 6 SETUP, строка 4, ENTER.', 'После записи PREV и F5 SETIND.'],
      check: x => {
        const f = x.c.utools[4]
        if (!near(f.z, 300, 0.01) || !near(f.x, 20, 0.01) || !near(f.y, 0, 0.01)) return `Tool Frame 4: X ${f.x} Y ${f.y} Z ${f.z}`
        return x.c.ut === 4 || `Активен UTOOL ${x.c.ut}`
      },
      solution: [{ a: 'tap', keys: ['MENU', '6', 'DOWN', 'DOWN', 'DOWN', 'ENTER', '2', '0', 'ENTER', 'DOWN', 'DOWN', '3', '0', '0', 'ENTER', 'PREV', 'F5', '4', 'ENTER'] }]
    },
    {
      id: 'w3-c2',
      title: 'Повёрнутая подставка',
      cell: 'training',
      text: 'Подставку поставили боком. Научи User Frame 3 тремя точками по меткам: 1 начало, 2 направление X, 3 направление Y. UTOOL 1 уже активен.',
      setup: x => { ready(x); goHome(x, 1); x.c.coord = 'WORLD'; x.c.override = 25 },
      markers: [
        { id: 'u1', at: [1200, 300, 760], label: '1', radius: 6 },
        { id: 'u2', at: [1200, 600, 760], label: '2', radius: 6 },
        { id: 'u3', at: [900, 300, 760], label: '3', radius: 6 }
      ],
      hint: ['MENU, 6, F1 на User, строка 3, ENTER, F2 [METHOD], Three Point.', 'X смотрит от метки 1 к метке 2, это вдоль Y ячейки. Значит, R получится около 90.'],
      check: x => {
        const f = x.c.uframes[3]
        if (f.x === 0 && f.y === 0 && f.z === 0) return 'User Frame 3 ещё пустой'
        return poseNear(f, { x: 1200, y: 300, z: 760, w: 0, p: 0, r: 90 }, 3, 1.5) || `Получилось X ${f.x.toFixed(0)} Y ${f.y.toFixed(0)} R ${f.r.toFixed(1)}`
      },
      solution: [
        { a: 'tap', keys: ['MENU', '6', 'F1', 'DOWN', 'DOWN', 'ENTER', 'F2', '1'] },
        { a: 'jogTo', to: [1200, 300, 760], say: 'Подведи кончик в метку 1' },
        ...record,
        { a: 'tap', keys: ['DOWN'] },
        { a: 'jogTo', to: [1200, 600, 760], say: 'Подведи кончик в метку 2' },
        ...record,
        { a: 'tap', keys: ['DOWN'] },
        { a: 'jogTo', to: [900, 300, 760], say: 'Подведи кончик в метку 3' },
        ...record
      ]
    },
    {
      id: 'w3-c3',
      title: 'Точка на столе',
      cell: 'training',
      text: 'UFRAME 1 это стол, начало в его углу. Поставь кончик Greifer (UTOOL 1) в точку стола USER X = 400, Y = 300, Z = 150. Допуск 3 мм. Перед этим включи нужные номера.',
      setup: x => { ready(x); goHome(x); x.c.override = 25 },
      hint: ['SHIFT + COORD: Tool 1 и User 1.', 'POSN, F3 USER показывает, сколько осталось.'],
      check: x => {
        if (x.c.ut !== 1) return `Активен UTOOL ${x.c.ut}`
        if (x.c.uf !== 1) return `Активен UFRAME ${x.c.uf}`
        const u = x.c.tcpUser()
        const d = dist([u.x, u.y, u.z], [400, 300, 150])
        return d <= 3 || `До точки ${d.toFixed(1)} мм`
      },
      solution: [
        { a: 'hold', key: 'SHIFT' }, { a: 'tap', keys: ['COORD'] }, { a: 'release', key: 'SHIFT' },
        { a: 'tap', keys: ['1', 'DOWN', '1', 'ENTER'] },
        { a: 'jogTo', to: [1400, -200, 850], say: 'Подведи TCP так, чтобы в USER было 400, 300, 150' }
      ]
    }
  ]
}

