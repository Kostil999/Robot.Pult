// The ten worlds of the game. Pure data: the lessons arrive with each world.
export interface WorldMeta {
  n: number
  id: string
  title: string
  tagline: string
  /** CSS theme, .theme-<theme> in styles.css */
  theme: string
  /** ready to play */
  ready?: boolean
}

export const WORLDS: WorldMeta[] = [
  { n: 1, id: 'w1', title: 'Пульт: что где', tagline: 'Экран, кнопки, MENU, Not-Halt, Deadman, T1/T2/AUTO, Alarm и RESET', theme: 'pult', ready: true },
  { n: 2, id: 'w2', title: 'Ручное перемещение', tagline: 'SHIFT и клавиши Jog, COORD, скорость, как не врезаться', theme: 'jog', ready: true },
  { n: 3, id: 'w3', title: 'Системы координат', tagline: 'TCP, Tool Frame, User Frame, три точки, Payload', theme: 'frames', ready: true },
  { n: 4, id: 'w4', title: 'Первая программа', tagline: 'Точки, J и L, FINE и CNT, TOUCHUP, STEP, FWD и BWD', theme: 'prog', ready: true },
  { n: 5, id: 'w5', title: 'Greifer и сигналы', tagline: 'Vakuumgreifer, DO и RO, WAIT DI, Pick and Place с Band', theme: 'greifer', ready: true },
  { n: 6, id: 'w6', title: 'Логика', tagline: 'R[], счётчик, IF, JMP, LBL, SELECT, CALL, Home', theme: 'logik', ready: true },
  { n: 7, id: 'w7', title: 'Palette', tagline: 'PR[], OFFSET, Lagenbild, Zwischenlage, полная Palette', theme: 'palette', ready: true },
  { n: 8, id: 'w8', title: 'Robot и SPS', tagline: 'UOP, AUTO, RSR и PNS, Handshake, Störung от SPS', theme: 'sps', ready: true },
  { n: 9, id: 'w9', title: 'Störungen', tagline: 'Журнал Alarm, Recovery, коллизия, батарея, Mastering, Backup', theme: 'stoerung', ready: true },
  { n: 10, id: 'w10', title: 'Ячейка LINEx', tagline: 'Как на работе: Pickpoint, Endpunkt, Transferwagen, Wiederanlauf', theme: 'linex' }
]
