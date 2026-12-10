// Safety rules of the cell: Deadman, Not-Halt, Schutztür, T1 speed limit. Pure TS.
// The controller asks these functions every tick; the UI never decides about safety on its own.

export type Mode = 'T1' | 'T2' | 'AUTO'
/** Three position enabling switch on the back of the pendant */
export type Deadman = 'released' | 'enabled' | 'panic'

/** T1: max speed of the TCP and the flange, like ISO 10218 and the real R-30iB */
export const T1_MAX_MM_S = 250

export interface SafetyInputs {
  mode: Mode
  tpEnabled: boolean
  deadman: Deadman
  estopTP: boolean
  estopCabinet: boolean
  /** Schutztür open */
  fenceOpen: boolean
  /** external emergency stop (line, SPS) */
  externalStop: boolean
  /** UOP *IMSTP is OFF while UOP is enabled */
  imstp: boolean
  /** encoder battery state */
  battery: 'ok' | 'low' | 'zero'
}

export const manualMode = (m: Mode) => m === 'T1' || m === 'T2'

/**
 * Alarm codes whose cause is present right now. An alarm whose cause is present
 * stays even after RESET; it can only be cleared once the cause is gone.
 */
export function presentCauses(s: SafetyInputs): string[] {
  const out: string[] = []
  if (s.estopCabinet) out.push('SRVO-001')
  if (s.estopTP) out.push('SRVO-002')
  if (manualMode(s.mode) && s.tpEnabled && s.deadman !== 'enabled') out.push('SRVO-003')
  if (s.mode === 'AUTO' && s.fenceOpen) out.push('SRVO-004')
  if (s.externalStop) out.push('SRVO-007')
  if (s.imstp) out.push('SRVO-037')
  if (s.battery === 'low') out.push('SRVO-065')
  return out
}

/** May the robot move from the pendant (jog, run in T1/T2)? Returns the alarm code that forbids it, or null. */
export function manualMoveBlock(s: SafetyInputs): string | null {
  if (!manualMode(s.mode)) return 'TPIF-060'
  if (!s.tpEnabled) return 'TPIF-104'
  if (s.deadman !== 'enabled') return 'SRVO-003'
  return null
}

/** Speed limit of the TCP in mm/s for a mode (Infinity = only the robot's own limit) */
export const speedLimit = (m: Mode) => (m === 'T1' ? T1_MAX_MM_S : Infinity)
