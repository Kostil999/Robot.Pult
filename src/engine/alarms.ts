// Alarm codes like on the R-30iB Plus, with a Russian explanation: what happened and what to do. Pure data.

/**
 * Severity like FANUC:
 * WARN - only a message, nothing stops.
 * PAUSE - the program pauses, the robot finishes nothing new.
 * STOP - the robot stops (decelerates), the program pauses.
 * SERVO - power to the motors is cut, the program pauses.
 * ABORT - the program is aborted.
 */
export type Severity = 'WARN' | 'PAUSE' | 'STOP' | 'SERVO' | 'ABORT'

export interface AlarmDef {
  code: string
  /** text as on the pendant, English like on a real FANUC */
  text: string
  severity: Severity
  /** what happened, in simple words */
  what: string
  /** what to do */
  todo: string
}

const A = (code: string, text: string, severity: Severity, what: string, todo: string): AlarmDef => ({ code, text, severity, what, todo })

export const ALARMS: Record<string, AlarmDef> = Object.fromEntries([
  A('SRVO-001', 'Operator panel E-stop', 'SERVO',
    'Нажат Not-Halt на шкафу управления. Моторы обесточены, тормоза держат робота.',
    'Убедиться, что в ячейке безопасно. Вытянуть Not-Halt на шкафу (повернуть), потом RESET.'),
  A('SRVO-002', 'Teach Pendant E-stop', 'SERVO',
    'Нажат Not-Halt на пульте. Моторы обесточены.',
    'Разобраться, почему нажали. Повернуть грибок Not-Halt на пульте, чтобы он вышел, потом RESET.'),
  A('SRVO-003', 'Deadman switch released', 'SERVO',
    'Пульт включён (TP ON), а кнопка разрешения (Deadman) отпущена или зажата до упора. В ручном режиме робот едет только при среднем положении.',
    'Держать Deadman в среднем положении (не отпускать и не давить до упора) и нажать RESET.'),
  A('SRVO-004', 'Fence open', 'SERVO',
    'В режиме AUTO открыта Schutztür ограждения. Робот остановлен, чтобы никого не задеть.',
    'Выйти из ячейки, закрыть Schutztür, потом RESET. Для работы внутри ячейки переключить ключ в T1.'),
  A('SRVO-005', 'Robot overtravel', 'SERVO',
    'Ось наехала на аппаратный концевик. Это последняя защита после программных пределов.',
    'Вызвать специалиста. На настоящем роботе выводят из концевика через MANUAL FCTNS OT release.'),
  A('SRVO-007', 'External emergency stops', 'SERVO',
    'Сработал внешний аварийный стоп: Not-Halt на линии или от SPS.',
    'Найти, где нажат Not-Halt на линии, вытянуть его, квитировать на SPS (Quittieren), потом RESET на пульте.'),
  A('SRVO-037', 'IMSTP input (Group:1)', 'SERVO',
    'SPS сняла сигнал UI[1] *IMSTP. Это мгновенный стоп от SPS.',
    'Проверить SPS и связь с ней. Когда UI[1] снова ON, нажать RESET.'),
  A('SRVO-050', 'Collision Detection Alarm', 'SERVO',
    'Робот во что-то врезался: моторам пришлось тянуть сильнее, чем ожидалось.',
    'Не ехать дальше в ту же сторону. RESET, затем вручную в T1 медленно отвести робота назад, осмотреть Greifer и ячейку.'),
  A('SRVO-062', 'BZAL alarm (Group:1 Axis:1)', 'SERVO',
    'Батарея энкодеров села полностью, пока шкаф был выключен. Робот забыл, где стоят оси.',
    'Заменить батареи при включённом шкафу. Затем SYSTEM Master/Cal: RES_PCA, перезапуск, и сделать Mastering.'),
  A('SRVO-065', 'BLAL alarm (Group:1 Axis:1)', 'WARN',
    'Батарея энкодеров почти пустая. Робот пока помнит позиции.',
    'Как можно скорее заменить батареи. Менять при включённом шкафу, иначе будет SRVO-062 и Mastering.'),
  A('SRVO-075', 'Pulse not established (Group:1 Axis:1)', 'WARN',
    'После сброса энкодера робот ещё не знает точное положение осей.',
    'Ехать только по осям (JOINT), медленно, до меток (Witness marks). Затем Mastering в SYSTEM Master/Cal.'),
  A('MOTN-017', 'Limit error (G:1^, A:1)', 'STOP',
    'Точка или движение выходит за предел оси. Робот туда не может.',
    'Отвести ось обратно в JOINT. Если это точка программы, поправить её (TOUCHUP) так, чтобы ось была в пределах.'),
  A('MOTN-018', 'Position not reachable', 'STOP',
    'Робот не дотягивается до этой точки: слишком далеко или слишком близко к основанию.',
    'Проверить точку и активный UFRAME и UTOOL. Поправить точку так, чтобы она была в зоне досягаемости.'),
  A('MOTN-023', 'In singularity', 'STOP',
    'Особое положение: оси J4 и J6 на одной линии (J5 около 0). Прямая L через это место невозможна.',
    'Отвести робота в JOINT, развернуть запястье (J5), или поставить J вместо L для этого движения.'),
  A('MOTN-063', 'Position not reached', 'WARN',
    'Робот не дошёл до точки, например его остановили.',
    'Нажать RESET и продолжить, или проверить, что мешает.'),
  A('INTP-105', 'Run request failed', 'WARN',
    'Программу не удалось запустить.',
    'Смотреть причину строкой ниже: режим, пульт, Deadman, Alarm или не выбрана программа.'),
  A('INTP-224', 'Jump label is fail', 'ABORT',
    'JMP или IF ведёт на LBL, которого нет в программе.',
    'Добавить нужный LBL[...] или исправить номер в JMP.'),
  A('INTP-252', 'Userframe number mismatch', 'PAUSE',
    'Точка записана в другом UFRAME, чем активный сейчас.',
    'Перед движением поставить правильный UFRAME_NUM или перезаписать точку в нужном UFRAME.'),
  A('INTP-253', 'Toolframe number mismatch', 'PAUSE',
    'Точка записана с другим UTOOL, чем активный сейчас.',
    'Перед движением поставить правильный UTOOL_NUM или перезаписать точку с нужным UTOOL.'),
  A('INTP-302', 'Stack overflow', 'ABORT',
    'Слишком много вложенных CALL: программа вызывает сама себя без конца.',
    'Найти CALL, который вызывает ту же программу, и убрать его.'),
  A('INTP-311', 'Uninitialized data', 'PAUSE',
    'В PR[] или R[] нет значения, а программа его использует.',
    'Записать значение в регистр (DATA) или исправить номер регистра.'),
  A('INTP-320', 'Undefined program', 'ABORT',
    'CALL вызывает программу, которой нет на контроллере.',
    'Проверить имя в CALL или создать программу.'),
  A('INTP-201', 'Unimplemented P-code', 'ABORT',
    'Строка программы не готова: например, не указан номер или значение.',
    'Дописать строку в EDIT.'),
  A('TPIF-104', 'Teach Pendant is disabled', 'WARN',
    'Пульт выключен (TP OFF). С выключенного пульта нельзя двигать робота и запускать программу.',
    'Включить пульт переключателем TP ON/OFF.'),
  A('TPIF-106', 'Teach Pendant is enabled', 'WARN',
    'Пульт включён в режиме AUTO. В AUTO программа запускается только от SPS или с панели, пульт должен быть OFF.',
    'Выключить пульт (TP OFF).'),
  A('TPIF-060', 'Can not change Mode', 'WARN',
    'Это действие недоступно в текущем режиме.',
    'Проверить режим на шкафу: T1, T2 или AUTO.'),
  A('SYST-011', 'Failed to run task', 'WARN',
    'Запуск не удался.',
    'Убрать Alarm (RESET) и проверить режим и сигналы.'),
  A('SYST-005', 'UOP is the master device', 'WARN',
    'Сейчас программой управляет SPS через UOP (Remote). Запуск с пульта в AUTO невозможен.',
    'Запускать из SPS или переключить ключ в T1.'),
  A('SYST-026', 'System normal power up', 'WARN',
    'Контроллер включился и готов.',
    'Ничего делать не надо.'),
  A('SRVO-038', 'Pulse mismatch (Group:1 Axis:1)', 'SERVO',
    'Положение осей не совпадает с тем, что робот запомнил при выключении.',
    'Сделать Mastering в SYSTEM Master/Cal.')
].map(a => [a.code, a]))

export function alarmDef(code: string): AlarmDef {
  return ALARMS[code] ?? A(code, code, 'WARN', 'Неизвестный Alarm.', 'Посмотреть руководство FANUC.')
}

/** Severity order: higher stops more */
export const SEVERITY_RANK: Record<Severity, number> = { WARN: 0, PAUSE: 1, STOP: 2, SERVO: 3, ABORT: 4 }
