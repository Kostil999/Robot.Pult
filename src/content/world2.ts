// World 2: moving the robot by hand (Jog).
import { type Controller, type Joints, type Vec3, dist, ikTcp, poseToXform, pose } from '../engine'
import type { Ctx, World } from './types'

const HOME: Joints = [0, 0, 0, 0, -90, 0]

/** Pendant ready for jogging: T1, TP ON, Deadman held, no Alarm */
function ready(x: Ctx) {
  x.c.setMode('T1')
  x.c.setTp(true)
  x.c.setDeadman('enabled')
  x.c.tick(20)
  x.c.reset()
}

function goHome(x: Ctx, ut = 0, uf = 0) {
  x.c.setJoints(HOME)
  x.c.ut = ut
  x.c.uf = uf
  x.c.coord = 'JOINT'
  x.c.override = 10
}

const tcpP = (c: Controller): Vec3 => c.tcpWorld().p
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol

/** Put the robot at a TCP pose (world, current tool) and jog in a direction until it hits something */
function crashInto(x: Ctx, start: Vec3, axis: number, dir: 1 | -1) {
  const r = ikTcp(x.c.model, poseToXform(pose(start[0], start[1], start[2], 180, 0, 0)), x.c.utXform(), HOME)
  if (r.ok) x.c.setJoints(r.j)
  x.c.coord = 'WORLD'
  x.c.override = 10
  x.c.setShift(true)
  x.c.jogStart(axis, dir)
  for (let i = 0; i < 500 && !x.c.alarms.some(a => a.code === 'SRVO-050'); i++) x.c.tick(20)
  x.c.jogStop()
  x.c.setShift(false)
}

const newCollision = (x: Ctx) => x.c.stats.raised.slice(x.start.raised).includes('SRVO-050')

export const world2: World = {
  id: 'w2',
  lessons: [
    {
      id: 'w2-l1',
      title: 'SHIFT и клавиши осей',
      cell: 'training',
      setup: ready,
      steps: [
        {
          text: '**Jog** значит двигать робота руками, кнопками на пульте.\n\nЧто нужно:\n\n**1.** Режим T1, пульт включён (TP ON).\n**2.** Deadman в середине.\n**3.** Держать **SHIFT** и нажимать клавишу движения.\n\nОтпустил SHIFT или клавишу, робот встал. Отпустил Deadman, будет `SRVO-003`: снова возьми Deadman в середину и нажми RESET.\n\nКлавиши движения стоят парами: `-J1` и `+J1`, `-J2` и `+J2` и так до J6. Пока в синей строке написано **JOINT**, каждая пара крутит одну ось. Например, SHIFT и `+J4` поворачивают запястье.\n\nJ1 поворачивает весь робот вокруг основания. На телефоне держи одним пальцем Deadman с SHIFT, другим жми клавишу. На ПК: пробел это Deadman, Shift это SHIFT, цифры 1..6 это `+J`, буквы Q..Y это `-J`.',
          task: 'Поверни робот осью J1 примерно на +30 градусов (от 25 до 35). Остальные оси не трогай.',
          hint: 'Смотри на J1 на экране POSN или под сценой.',
          check: x => {
            const j = x.c.joints
            if (!near(j[0], 30, 5)) return `J1 сейчас ${j[0].toFixed(1)}`
            return j.slice(1).every((v, i) => near(v, x.start.joints[i + 1], 1)) || 'Другие оси сдвинулись'
          },
          solution: [{ a: 'jog', key: 'J1+', until: c => c.joints[0] >= 30, say: 'Держи SHIFT и +J1, пока J1 не станет около 30' }]
        },
        {
          text: 'Скорость ручного движения задаёт **Override** в процентах, он виден в синей строке справа.\n\n**+%** прибавляет, **-%** убавляет. От 5 % и выше шаг 5 %, ниже по 1 %.\n\nС **SHIFT** кнопки прыгают крупно: 5 %, 50 %, 100 %.\n\nПомни: в T1 рука всё равно не быстрее 250 мм/с, даже на 100 %.',
          task: 'Поставь Override 50 %.',
          hint: 'Можно много раз +%, а можно с SHIFT.',
          check: x => x.c.override === 50 || `Сейчас ${x.c.override}`,
          solution: [{ a: 'hold', key: 'SHIFT' }, { a: 'tap', keys: ['OVR+'] }, { a: 'release', key: 'SHIFT' }]
        },
        {
          text: '**J2** наклоняет всю руку вперёд и назад, как будто робот кланяется. **J3** поднимает и опускает предплечье.\n\nНа 50 % рука едет заметно быстрее. Отпускай клавишу чуть раньше цели.',
          task: 'Наклони руку вперёд осью J2 до 25 градусов (от 22 до 28).',
          check: x => near(x.c.joints[1], 25, 3) || `J2 сейчас ${x.c.joints[1].toFixed(1)}`,
          solution: [{ a: 'jog', key: 'J2+', until: c => c.joints[1] >= 24, say: 'Держи SHIFT и +J2, пока J2 не станет около 25' }]
        }
      ]
    },
    {
      id: 'w2-l2',
      title: 'COORD и World',
      cell: 'training',
      setup: ready,
      steps: [
        {
          text: 'Кнопка **COORD** меняет, как понимаются клавиши движения. По кругу: JOINT, WORLD, TOOL, USER. Что выбрано, видно в синей строке.\n\nВ **WORLD** клавиши двигают кончик инструмента прямо, по осям ячейки:\n\n**X** от робота вперёд, **Y** влево, **Z** вверх.\n\nА **W, P, R** поворачивают инструмент вокруг X, Y, Z, и кончик при этом стоит на месте.\n\nКончик инструмента называют **TCP** (Tool Center Point). Робот сам считает, как повернуть все шесть осей, чтобы TCP шёл прямо.',
          task: 'Переключи систему координат на WORLD.',
          setup: x => goHome(x),
          check: x => x.c.coord === 'WORLD' || `Сейчас ${x.c.coord}`,
          solution: [{ a: 'tap', keys: ['COORD'] }]
        },
        {
          text: 'В WORLD клавиша `-Z` опускает TCP строго вниз. X и Y при этом не меняются.\n\nПроверить можно на экране POSN в виде World: меняется только Z.',
          task: 'Опусти TCP прямо вниз на 300 мм (от 280 до 320). X и Y не должны уйти больше чем на 5 мм.',
          setup: x => { x.c.setJoints(HOME) },
          check: x => {
            const p = x.c.tcpWorldPose()
            if (!near(p.x, x.start.tcp.x, 5) || !near(p.y, x.start.tcp.y, 5)) return 'X или Y ушли в сторону'
            const dz = x.start.tcp.z - p.z
            return near(dz, 300, 20) || `Опущено на ${dz.toFixed(0)} мм`
          },
          solution: [{ a: 'jog', key: 'J3-', until: c => c.tcpWorldPose().z <= 1065, say: 'Держи SHIFT и -Z, пока TCP не опустится на 300 мм' }]
        }
      ]
    },
    {
      id: 'w2-l3',
      title: 'TOOL и USER',
      cell: 'training',
      setup: ready,
      steps: [
        {
          text: 'Робот не знает, какой у него инструмент, пока ему не сказать. Для этого есть **Tool Frame** (UTOOL): где кончик инструмента относительно фланца, места крепления на руке.\n\nВ нашей ячейке UTOOL 1 это Greifer длиной 220 мм.\n\nВыбрать номер: держи **SHIFT** и нажми **COORD**. Появится окошко: строка Tool и строка User. Стрелками выбери строку, цифрой поставь номер, ENTER закрывает.\n\nНомер 0 значит без инструмента: TCP это центр фланца.',
          task: 'Выбери UTOOL 1.',
          setup: x => goHome(x),
          check: x => x.c.ut === 1 || `Сейчас UTOOL ${x.c.ut}`,
          solution: [{ a: 'hold', key: 'SHIFT' }, { a: 'tap', keys: ['COORD'] }, { a: 'release', key: 'SHIFT' }, { a: 'tap', keys: ['1', 'ENTER'] }]
        },
        {
          text: 'В **TOOL** оси привязаны к самому инструменту. **+Z** в TOOL значит вперёд, туда, куда смотрит Greifer. Если Greifer повёрнут вбок, +Z тоже идёт вбок.\n\nЭто удобно, чтобы подъехать к детали ровно по оси захвата.',
          task: 'В TOOL продвинь Greifer вперёд по его оси Z на 100..140 мм. В стороны не больше 5 мм.',
          setup: x => { x.c.setJoints(HOME); x.c.coord = 'JOINT' },
          check: x => {
            const R = x.c.tcpWorld().R
            const z: Vec3 = [R[2], R[5], R[8]]
            const s = x.start.tcp
            const d: Vec3 = [x.c.tcpWorld().p[0] - s.x, x.c.tcpWorld().p[1] - s.y, x.c.tcpWorld().p[2] - s.z]
            const along = d[0] * z[0] + d[1] * z[1] + d[2] * z[2]
            const side = Math.hypot(d[0] - along * z[0], d[1] - along * z[1], d[2] - along * z[2])
            if (side > 5) return 'Greifer ушёл в сторону'
            return (along >= 100 && along <= 140) || `По оси Z инструмента ${along.toFixed(0)} мм`
          },
          solution: [{ a: 'tap', keys: ['COORD', 'COORD'] }, { a: 'jog', key: 'J3+', until: c => c.tcpWorldPose().z <= 1025, say: 'Держи SHIFT и +Z (в TOOL), пока Greifer не продвинется на 120 мм' }]
        },
        {
          text: '**User Frame** (UFRAME) это система координат, привязанная к детали или столу. Начало в углу стола, X и Y вдоль его краёв, Z вверх от столешницы.\n\nВ нашей ячейке UFRAME 1 это стол: начало в его углу, высота 0 на столешнице.\n\nНомер выбирают так же: SHIFT + COORD, строка User. Потом COORD до **USER**, и клавиши двигают TCP вдоль краёв стола.\n\nНа экране POSN кнопка F3 USER показывает, где TCP относительно стола.',
          task: 'Выбери UFRAME 1 и поставь TCP над столом: в USER X от 200 до 400, Z от 90 до 110.',
          setup: x => { x.c.setJoints(HOME); x.c.coord = 'WORLD'; x.c.uf = 0 },
          hint: ['Сейчас TCP чуть перед краем стола, X в USER около нуля.', 'Сначала вдоль X над стол, потом вниз по Z.'],
          check: x => {
            if (x.c.uf !== 1) return `Активен UFRAME ${x.c.uf}`
            const p = x.c.tcpUser()
            if (p.x < 200 || p.x > 400) return `X в USER ${p.x.toFixed(0)}`
            return (p.z >= 90 && p.z <= 110) || `Z в USER ${p.z.toFixed(0)}`
          },
          solution: [
            { a: 'hold', key: 'SHIFT' }, { a: 'tap', keys: ['COORD'] }, { a: 'release', key: 'SHIFT' },
            { a: 'tap', keys: ['DOWN', '1', 'ENTER', 'COORD', 'COORD'] },
            { a: 'jog', key: 'J1+', until: c => c.tcpUser().x >= 300, say: 'Держи SHIFT и +X, пока X в USER не станет около 300' },
            { a: 'jog', key: 'J3-', until: c => c.tcpUser().z <= 100, say: 'Держи SHIFT и -Z, пока Z в USER не станет около 100' }
          ]
        }
      ]
    },
    {
      id: 'w2-l4',
      title: 'Медленно и точно',
      cell: 'training',
      setup: ready,
      steps: [
        {
          text: 'Чтобы подъехать точно, скорость убавляют. Ниже 1 % у Override есть ещё два положения:\n\n**FINE**: каждое нажатие SHIFT + клавиша двигает на один крошечный шаг, около 0,02 мм.\n**VFINE**: ещё меньше, около 0,001 мм.\n\nВ FINE и VFINE робот не едет, пока держишь клавишу. Он делает один шаг на одно нажатие.\n\nВниз к ним ведёт кнопка **-%**, с SHIFT быстрее.',
          task: 'Поставь Override на FINE.',
          setup: x => goHome(x),
          check: x => x.c.override === 'FINE' || `Сейчас ${x.c.override}`,
          solution: [{ a: 'hold', key: 'SHIFT' }, { a: 'tap', keys: ['OVR-', 'OVR-'] }, { a: 'release', key: 'SHIFT' }]
        },
        {
          text: 'Как подъезжают к точке на работе:\n\n**1.** Быстро подъехать близко (10-50 %).\n**2.** Последние сантиметры на 1-5 %.\n**3.** Если нужна точность до десятой миллиметра, FINE.\n\nВ сцене висит **жёлтый шарик**. Это цель.',
          task: 'Подведи TCP к жёлтому шарику ближе чем на 1 мм.',
          setup: x => { x.c.setJoints(HOME); x.c.coord = 'JOINT' },
          markers: [{ id: 'goal', at: [985, 0, 1315], label: 'Ziel', radius: 12 }],
          hint: ['Шарик прямо под TCP, на 50 мм ниже.', 'WORLD, -Z и скорость 1 %.'],
          check: x => {
            const d = dist(tcpP(x.c), [985, 0, 1315])
            return d < 1 || `До цели ${d.toFixed(1)} мм`
          },
          solution: [
            { a: 'tap', keys: ['OVR+', 'COORD'] },
            { a: 'jog', key: 'J3-', until: c => c.tcpWorldPose().z <= 1315.3, say: 'Держи SHIFT и -Z на 1 %, пока TCP не дойдёт до шарика' }
          ]
        }
      ]
    },
    {
      id: 'w2-l5',
      title: 'Как не врезаться',
      cell: 'training',
      setup: ready,
      steps: [
        {
          text: 'Если робот во что-то упёрся, моторам приходится тянуть сильнее обычного. Контроллер это чувствует и сразу останавливает руку: `SRVO-050 Collision Detection Alarm`.\n\nЧто делать после коллизии:\n\n**1.** Не жать дальше в ту же сторону.\n**2.** RESET.\n**3.** Медленно (5-10 %) отвести робота **назад**, туда, откуда он пришёл. Часто проще всего вверх по Z в WORLD.\n**4.** Осмотреть Greifer и то, во что врезались.\n\nСейчас робот стоит, уткнувшись Greifer в стол.',
          task: 'Убери Störung и подними TCP на 150 мм выше, без новой коллизии.',
          setup: x => { goHome(x); crashInto(x, [1300, 0, 1050], 3, -1) },
          hint: ['Координаты уже WORLD.', 'После RESET вверх по Z.'],
          check: x => {
            if (newCollision(x)) return 'Была новая коллизия'
            if (x.c.fault) return 'Alarm ещё висит'
            const up = x.c.tcpWorldPose().z - x.start.tcp.z
            return up >= 150 || `Поднято на ${up.toFixed(0)} мм`
          },
          solution: [{ a: 'tap', keys: ['RESET'] }, { a: 'jog', key: 'J3+', until: c => c.tcpWorldPose().z >= 1115, say: 'Держи SHIFT и +Z, пока TCP не поднимется на 150 мм' }]
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'w2-c1',
      title: 'Ось за осью',
      cell: 'training',
      text: 'Поставь робота по осям: J1 = -45, J2 = 20 (допуск 1 градус). Остальные оси как в Home: J3 = 0, J4 = 0, J5 = -90, J6 = 0.',
      setup: x => { ready(x); goHome(x) },
      check: x => {
        const j = x.c.joints
        const want = [-45, 20, 0, 0, -90, 0]
        const bad = want.findIndex((w, i) => !near(j[i], w, 1))
        return bad < 0 || `J${bad + 1} сейчас ${j[bad].toFixed(1)}`
      },
      solution: [
        { a: 'jog', key: 'J1-', until: c => c.joints[0] <= -45, say: 'Держи SHIFT и -J1 до -45' },
        { a: 'jog', key: 'J2+', until: c => c.joints[1] >= 20, say: 'Держи SHIFT и +J2 до 20' }
      ]
    },
    {
      id: 'w2-c2',
      title: 'Над меткой',
      cell: 'training',
      text: 'На столе лежит метка. Подведи Greifer (UTOOL 1) так, чтобы его кончик был в жёлтом шарике над меткой, ближе 5 мм.',
      setup: x => { ready(x); goHome(x) },
      markers: [{ id: 'goal', at: [1350, 200, 780], label: 'Ziel', radius: 8 }],
      hint: ['Сначала UTOOL 1, иначе робот считает кончиком фланец.', 'В WORLD по очереди X, Y, Z. Скорость 5 %.'],
      check: x => {
        if (x.c.ut !== 1) return `Активен UTOOL ${x.c.ut}`
        const d = dist(tcpP(x.c), [1350, 200, 780])
        return d < 5 || `До цели ${d.toFixed(0)} мм`
      },
      solution: [
        { a: 'hold', key: 'SHIFT' }, { a: 'tap', keys: ['COORD'] }, { a: 'release', key: 'SHIFT' },
        { a: 'tap', keys: ['1', 'ENTER', 'COORD', 'OVR-'] },
        { a: 'jog', key: 'J1+', until: c => c.tcpWorldPose().x >= 1349, say: 'Держи SHIFT и +X до X = 1350' },
        { a: 'jog', key: 'J2+', until: c => c.tcpWorldPose().y >= 199, say: 'Держи SHIFT и +Y до Y = 200' },
        { a: 'jog', key: 'J3-', until: c => c.tcpWorldPose().z <= 781, say: 'Держи SHIFT и -Z до Z = 780' }
      ]
    },
    {
      id: 'w2-c3',
      title: 'Выбраться',
      cell: 'training',
      text: 'Робот задел Säule сбоку и встал с Alarm. Убери Störung и верни TCP в Home-зону: ближе 100 мм к позиции Home, без новой коллизии.',
      setup: x => {
        ready(x)
        goHome(x)
        x.c.setJoints([-55, 35, 5, 0, -90, 0])
        x.c.setShift(true)
        x.c.jogStart(1, -1)
        for (let i = 0; i < 800 && !x.c.alarms.some(a => a.code === 'SRVO-050'); i++) x.c.tick(20)
        x.c.jogStop()
        x.c.setShift(false)
      },
      hint: ['Отводи назад тем же путём, по осям.', 'Сначала J1 обратно, потом J2.'],
      check: x => {
        if (newCollision(x)) return 'Была новая коллизия'
        if (x.c.fault) return 'Alarm ещё висит'
        const d = dist(tcpP(x.c), [985, 0, 1365])
        return d < 100 || `До Home ${d.toFixed(0)} мм`
      },
      solution: [
        { a: 'tap', keys: ['RESET'] },
        { a: 'jog', key: 'J1+', until: c => c.joints[0] >= 0, say: 'Держи SHIFT и +J1, пока J1 не станет 0' },
        { a: 'jog', key: 'J2-', until: c => c.joints[1] <= 0, say: 'Держи SHIFT и -J2, пока J2 не станет 0' },
        { a: 'jog', key: 'J3-', until: c => c.joints[2] <= 0, say: 'Держи SHIFT и -J3, пока J3 не станет 0' }
      ]
    }
  ]
}

export { HOME }
