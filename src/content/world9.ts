// World 9: Störungen. Alarm log, Recovery, collision in a program, battery, Mastering, Backup.
import { type Instr, J, L, R, UI_, UO_, cond, expr, num } from '../engine'
import { cart, down, goHome, newCollision, pointWorld, prog, ready, tcpP } from './helpers'
import { cycleLines } from './world5'
import type { Act, Ctx, World } from './types'

const HOME_P = cart(down(1000, 0, 1150))
const SIDE_P = cart(down(1000, -400, 1100))
const ui = (n: number, on = true, say?: string): Act => ({ a: 'input', io: 'UI', n, on, say })
const loop3 = (name: string) => prog(name, [
  { t: 'LBL', n: 1 }, J(1), J(2), { t: 'R', n: 1, e: expr(R(1), ['+', num(1)]) } as Instr,
  { t: 'IF', cond: cond(R(1), '<', num(3)), act: { k: 'JMP', lbl: 1 } }, J(1)
], { 1: HOME_P, 2: SIDE_P })

/** AUTO with UOP ready and a program started by the SPS */
function autoRunning(x: Ctx, name: string, p: ReturnType<typeof prog>, ms: number) {
  ready(x)
  goHome(x, 1)
  x.c.uopEnabled = true
  for (const n of [UI_.IMSTP, UI_.HOLD, UI_.SFSPD, UI_.ENBL]) x.c.UI[n] = true
  x.c.setMode('AUTO')
  x.c.setTp(false)
  x.c.setDeadman('released')
  x.c.override = 100
  x.c.tick(20)
  x.c.reset()
  x.c.programs[name] = p
  x.c.select(name)
  x.c.run(false, 0)
  for (let t = 0; t < ms; t += 20) x.cell.tick(20)
}

/** T1: a program drives the Greifer into the Tisch */
function crashProgram(x: Ctx) {
  ready(x)
  goHome(x, 1)
  x.c.programs.CRASH = prog('CRASH', [J(1), L(2, 200), J(1)], { 1: cart(down(1300, 0, 1000)), 2: cart(down(1300, 0, 650)) })
  x.c.select('CRASH')
  x.c.override = 100
  x.c.setShift(true)
  x.c.run(true, 0)
  for (let i = 0; i < 1500 && !x.c.alarms.some(a => a.code === 'SRVO-050'); i++) x.cell.tick(20)
  x.c.setShift(false)
  x.c.tick(20)
  x.c.coord = 'WORLD'
  x.c.override = 10
}

const shift = (k: 'F5' | 'F4' | 'F3'): Act[] => [{ a: 'hold', key: 'SHIFT' }, { a: 'tap', keys: [k] }, { a: 'release', key: 'SHIFT' }]

export const world9: World = {
  id: 'w9',
  lessons: [
    {
      id: 'w9-l1',
      title: 'Журнал Alarm',
      cell: 'training',
      setup: x => { ready(x); goHome(x, 1); x.c.raise('INTP-224'); x.c.raise('SRVO-050'); x.c.reset() },
      steps: [
        {
          text: 'Когда робот встал, первым делом смотрят **что случилось**, а не жмут RESET вслепую.\n\nЭкран ALARM: **MENU, 4 ALARM**.\n\n**Active**: Alarm, которые висят сейчас.\n**F3 HIST**: журнал, все Alarm по времени, самый новый сверху. После RESET Active пустеет, а журнал остаётся.\n**F5 HELP**: подробности по Alarm под курсором. В тренажёре там по-русски: что случилось и что делать.\n\nКод говорит, откуда беда: `SRVO` сервоприводы и безопасность, `MOTN` движение, `INTP` программа, `TPIF` пульт, `SYST` система.\n\nНедавно робот уже останавливался, и Alarm сбросили.',
          task: 'Открой журнал Alarm и HELP для SRVO-050.',
          hint: 'MENU, 4, F3 HIST. Курсор на SRVO-050, F5 HELP.',
          check: x => {
            if (x.tp.screen !== 'ALARM' || x.tp.alarmView !== 'HIST') return 'Открой журнал (HIST)'
            const v = x.tp.view()
            return v.help?.code === 'SRVO-050' || 'Открой HELP на строке SRVO-050'
          },
          solution: [{ a: 'tap', keys: ['MENU', '4', 'F3', 'F5'] }]
        },
        {
          text: 'У Alarm разная **тяжесть**:\n\n**WARN**: предупреждение, робот едет дальше.\n**PAUSE**: программа на паузе, Servo включены.\n**STOP**: робот остановлен, программа на паузе.\n**SERVO**: Servo выключены, тормоза зажаты. Так при Not-Halt, Deadman, коллизии.\n**ABORT**: программа прервана совсем.\n\nRESET (Quittieren) сбрасывает Alarm, только если причина ушла. Не отпущен Not-Halt, значит RESET не поможет.',
          quiz: {
            q: 'Нажал RESET, а SRVO-001 снова горит. Что это значит?',
            options: ['Пульт сломан', 'Причина не ушла: Not-Halt на пульте ещё нажат', 'Надо нажать RESET 10 раз', 'Нужен Mastering'],
            correct: 1,
            explain: 'Alarm остаётся, пока есть причина. Сначала убрать причину, потом RESET.'
          }
        }
      ]
    },
    {
      id: 'w9-l2',
      title: 'Wiederanlauf после Not-Halt',
      cell: 'linie',
      setup: x => { autoRunning(x, 'PNS0001', loop3('PNS0001'), 400); x.c.estopCabinet = true; x.cell.tick(20) },
      steps: [
        {
          text: 'Робот работал в AUTO, кто-то нажал **Not-Halt** на шкафу. Робот встал, Servo выключились.\n\n**Wiederanlauf** (повторный пуск) по порядку:\n\n**1.** Выяснить, почему нажали, и убрать причину. Людей в ячейке нет?\n**2.** Вытянуть Not-Halt.\n**3.** **RESET** (Quittieren).\n**4.** Продолжить программу с того же места: SPS даёт `UI[6] START`. Если программу после остановки не прерывали, робот доедет начатое движение и пойдёт дальше.\n\nЕсли робот стоит в опасном месте или программу прервали, его сначала отводят в Home в T1, а потом запускают сначала.',
          task: 'Сделай Wiederanlauf: программа должна дойти до конца.',
          hint: ['Not-Halt на панели шкафа, потом RESET.', 'Ты SPS: UI[6] START на панели сигналов.'],
          check: x => {
            if (x.c.estopCabinet) return 'Not-Halt ещё нажат'
            if (x.c.fault) return 'Висит Alarm'
            return x.c.stats.runsFinished > 0 || 'Программа ещё не закончилась'
          },
          solution: [{ a: 'estop', where: 'cabinet', on: false }, { a: 'tap', keys: ['RESET'] }, ui(UI_.START, true, 'SPS: импульс UI[6] START'), { a: 'wait', ms: 20000 }]
        }
      ]
    },
    {
      id: 'w9-l3',
      title: 'Коллизия в программе',
      cell: 'training',
      setup: crashProgram,
      steps: [
        {
          text: 'Программа CRASH в T1 опустила Greifer прямо в стол: `SRVO-050`. Точка P[2] записана слишком низко.\n\nПорядок:\n\n**1.** RESET.\n**2.** Медленно отвести робота **туда, откуда пришёл**. Здесь вверх: WORLD, +Z, 10 %.\n**3.** Осмотреть Greifer и стол (на работе по-настоящему).\n**4.** Прервать программу (FCTN, ABORT) и исправить точку.\n\nКоординаты уже WORLD.',
          task: 'Сбрось Alarm и отведи TCP вверх на 100 мм без новой коллизии.',
          check: x => {
            if (newCollision(x)) return 'Была новая коллизия'
            if (x.c.fault) return 'Висит Alarm'
            const up = tcpP(x.c)[2] - x.start.tcp.z
            return up >= 100 || `Поднято на ${up.toFixed(0)} мм`
          },
          solution: [{ a: 'tap', keys: ['RESET'] }, { a: 'jog', key: 'J3+', until: c => c.tcpWorld().p[2] >= 850, say: 'Держи SHIFT и +Z, пока TCP не поднимется на 100 мм' }]
        },
        {
          text: 'Теперь прерви программу: **FCTN, 1 ABORT (ALL)**. Потом поправь P[2]: подведи TCP на безопасную высоту над тем же местом и сделай **TOUCHUP** на строке 2 (EDIT, курсор на строку 2, SHIFT + F5).',
          task: 'ABORT и TOUCHUP P[2] на высоте Z 750 над тем же местом (X 1300, Y 0).',
          hint: ['FCTN, 1.', 'В WORLD до Z 750. EDIT, стрелка вниз, SHIFT + F5.'],
          check: x => {
            if (x.c.task.status !== 'ABORTED') return 'Программа не прервана'
            const w = pointWorld(x.c, x.c.programs.CRASH, 2)
            if (!w) return 'Нет P[2]'
            if (Math.hypot(w[0] - 1300, w[1]) > 3) return 'P[2] ушла в сторону'
            return Math.abs(w[2] - 750) <= 3 || `P[2] на Z ${w[2].toFixed(0)}`
          },
          solution: [
            { a: 'tap', keys: ['FCTN', '1'] },
            { a: 'jogTo', to: [1300, 0, 750], say: 'Подведи TCP на Z 750 над тем же местом' },
            { a: 'tap', keys: ['EDIT', 'DOWN'] },
            ...shift('F5')
          ]
        }
      ]
    },
    {
      id: 'w9-l4',
      title: 'Батарея и Mastering',
      cell: 'training',
      setup: x => { ready(x); goHome(x, 1); x.c.battery = 'low'; x.c.tick(20) },
      steps: [
        {
          text: 'В руке робота стоят **энкодеры** (Pulsecoder): они знают угол каждой оси. Когда шкаф выключен, их питают **батареи**.\n\n`SRVO-065 BLAL alarm`: батареи садятся. Робот работает, но батареи надо заменить в ближайшие дни, **при включённом шкафу**. Иначе при замене энкодеры потеряют память.\n\nЕсли батареи сели совсем, будет `SRVO-062 BZAL`: робот забыл, где его оси. Тогда нужен **Mastering**, заново научить нулевые положения.',
          task: 'Замени батареи и сбрось сообщение BLAL.',
          check: x => {
            if (x.c.battery !== 'ok') return 'Батареи ещё старые'
            return !x.c.alarms.some(a => a.code === 'SRVO-065') || 'SRVO-065 ещё висит'
          },
          solution: [{ a: 'battery' }, { a: 'tap', keys: ['RESET'] }]
        },
        {
          text: 'Хуже: батареи сели, пока шкаф был выключен. Висит `SRVO-062 BZAL`, робот не знает своих осей.\n\nRecovery:\n\n**1.** Заменить батареи.\n**2.** MENU, 0 (вторая страница), **6 SYSTEM**: экран Master/Cal. **F3 RES_PCA**, F4 YES. Это сброс ошибки энкодера.\n**3.** RESET. Появится `SRVO-075`: позиция не точная. Двигать можно только в **JOINT**.\n**4.** Поставить все оси на нулевые метки (Witness marks): на каждой оси две риски, они должны совпасть. В тренажёре это все оси на 0.\n**5.** В Master/Cal строка **2 ZERO POSITION MASTER**, ENTER, F4 YES.\n\nНа настоящем роботе Mastering делает обученный человек. Неверный Mastering значит, что все точки всех программ съедут.',
          task: 'Восстанови робота после BZAL: батареи, RES_PCA, RESET, все оси на 0, Zero Position Master.',
          setup: x => { x.c.battery = 'zero'; x.c.tick(20) },
          hint: ['Сейчас у робота J5 = -90, остальные 0.', 'SHIFT и +J5 в JOINT до 0. Потом Master/Cal, строка 2, ENTER, F4.'],
          check: x => {
            if (!x.c.mastered) return 'Mastering ещё не сделан'
            return !x.c.fault || 'Висит Alarm'
          },
          solution: [
            { a: 'battery' },
            { a: 'tap', keys: ['MENU', '0', '6', 'F3', 'F4', 'RESET'] },
            { a: 'jog', key: 'J5+', until: c => c.joints[4] >= -0.3, say: 'В JOINT держи SHIFT и +J5, пока J5 не станет 0' },
            { a: 'tap', keys: ['DOWN', 'ENTER', 'F4', 'RESET'] }
          ]
        }
      ]
    },
    {
      id: 'w9-l5',
      title: 'Backup',
      cell: 'training',
      setup: x => { ready(x); goHome(x, 1); x.c.programs.MAIN = loop3('MAIN') },
      steps: [
        {
          text: '**Backup** это копия всего, что в контроллере: программы, регистры, Frames, настройки. Если контроллер сломается или кто-то сотрёт программу, Backup спасёт смену.\n\nДелают его перед любыми изменениями и регулярно. На пульте:\n\n**1.** Флешка в USB пульта (диск `UD1:`).\n**2.** MENU, **7 FILE**.\n**3.** **F4 [BACKUP]**, пункт **All of above** (всё сразу).\n**4.** F4 YES. Внизу `Backup completed`.\n\nВосстановить программы: на экране FILE курсор на Backup, **F3 RESTORE**, YES.',
          task: 'Сделай полный Backup на флешку (All of above).',
          check: x => x.tp.usb.some(b => b.what === 'All of above') || 'Полного Backup на UD1: нет',
          solution: [{ a: 'tap', keys: ['MENU', '7', 'F4', '2', 'F4'] }]
        }
      ]
    }
  ],
  challenges: [
    {
      id: 'w9-c1',
      title: 'Программы пропали',
      cell: 'training',
      text: 'Кто-то стёр программы MAIN и PICK. На флешке есть Backup. Верни их.',
      setup: x => {
        ready(x); goHome(x, 1)
        const keep = { MAIN: loop3('MAIN'), PICK: prog('PICK', [J(1)], { 1: HOME_P }) }
        x.tp.usb = [{ what: 'All of above', time: 0, programs: keep }]
      },
      hint: 'MENU, 7 FILE, курсор на Backup, F3 RESTORE.',
      check: x => (x.c.programs.MAIN && x.c.programs.PICK) ? true : 'Программ MAIN и PICK нет',
      solution: [{ a: 'tap', keys: ['MENU', '7', 'F3', 'F4'] }]
    },
    {
      id: 'w9-c2',
      title: '*IMSTP посреди цикла',
      cell: 'linie',
      text: 'Робот в AUTO кладёт Karton (PNS0002). SPS сняла UI[1] *IMSTP: Servo выключились, SRVO-037. Причину на SPS уже убрали. Запусти робота дальше, чтобы Karton лёг на Palette.',
      setup: x => {
        for (let i = 0; i < 400; i++) x.cell.tick(20)
        const c = cycleLines(0)
        autoRunning(x, 'PNS0002', prog('PNS0002', c.lines, c.points), 2500)
        x.c.UI[UI_.IMSTP] = false
        x.cell.tick(20)
      },
      hint: ['Сначала сигнал, потом RESET.', 'Продолжить: UI[6] START.'],
      check: x => {
        if (x.c.fault) return 'Висит Alarm'
        if (x.c.stats.runsFinished < 1) return 'Программа ещё не закончилась'
        return x.cell.dev.slotsFilled('pal') >= 1 || 'Karton не на Palette'
      },
      solution: [ui(UI_.IMSTP, true, 'SPS: UI[1] *IMSTP = ON'), { a: 'tap', keys: ['RESET'] }, ui(UI_.START, true, 'SPS: импульс UI[6] START'), { a: 'wait', ms: 25000 }]
    },
    {
      id: 'w9-c3',
      title: 'Почему не стартует',
      cell: 'linie',
      text: 'Утро, линия должна ехать в AUTO, но CMDENBL не горит. Найди все причины и сделай так, чтобы UO[1] CMDENBL загорелся. Сигналы SPS в порядке.',
      setup: x => {
        ready(x); goHome(x, 1)
        x.c.uopEnabled = true
        for (const n of [UI_.IMSTP, UI_.HOLD, UI_.SFSPD, UI_.ENBL]) x.c.UI[n] = true
        x.c.setMode('AUTO')
        x.c.setDeadman('released')
        x.c.estopTP = true
        x.cell.setDoor(true)
        x.c.tick(20)
      },
      hint: ['Посмотри на журнал Alarm: там всё написано.', 'Not-Halt на пульте, Schutztür, TP ON/OFF, потом RESET.'],
      check: x => x.c.UO[UO_.CMDENBL] || 'CMDENBL не горит',
      solution: [{ a: 'estop', where: 'tp', on: false }, { a: 'door', open: false }, { a: 'tp', on: false }, { a: 'tap', keys: ['RESET'] }]
    }
  ]
}
