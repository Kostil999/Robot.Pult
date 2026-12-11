// The sandbox keeps what the player made: programs, registers, position registers, frames. Pure TS (JSON in, JSON out).
import type { Controller, Pose, Position, Program } from '../engine'

export interface SandboxSave {
  v: 1
  cell: string
  programs: Record<string, Program>
  selected: string
  R: number[]
  rComment: string[]
  PR: (Position | null)[]
  prComment: string[]
  uframes: Pose[]
  utools: Pose[]
}

export function saveOf(c: Controller, cell: string): SandboxSave {
  return {
    v: 1, cell,
    programs: JSON.parse(JSON.stringify(c.programs)),
    selected: c.selected,
    R: [...c.R], rComment: [...c.rComment],
    PR: JSON.parse(JSON.stringify(c.PR)), prComment: [...c.prComment],
    uframes: c.uframes.map(f => ({ ...f })), utools: c.utools.map(f => ({ ...f }))
  }
}

/** Put a save into a controller; anything broken is skipped */
export function applySave(c: Controller, s: unknown) {
  if (!s || typeof s !== 'object') return
  const d = s as Partial<SandboxSave>
  if (d.programs && typeof d.programs === 'object') {
    for (const [k, p] of Object.entries(d.programs)) if (p && Array.isArray(p.lines)) c.programs[k] = { ...p, points: p.points ?? {} }
  }
  const nums = (a: unknown, n: number) => Array.isArray(a) && a.length === n && a.every(v => typeof v === 'number')
  if (nums(d.R, c.R.length)) c.R = [...d.R!]
  if (Array.isArray(d.rComment) && d.rComment.length === c.rComment.length) c.rComment = d.rComment.map(String)
  if (Array.isArray(d.PR) && d.PR.length === c.PR.length) c.PR = d.PR
  if (Array.isArray(d.prComment) && d.prComment.length === c.prComment.length) c.prComment = d.prComment.map(String)
  const poses = (a: unknown, n: number) => Array.isArray(a) && a.length === n && a.every(p => p && typeof p.x === 'number')
  if (poses(d.uframes, c.uframes.length)) c.uframes = d.uframes!
  if (poses(d.utools, c.utools.length)) c.utools = d.utools!
  if (d.selected && c.programs[d.selected]) c.select(d.selected)
}
