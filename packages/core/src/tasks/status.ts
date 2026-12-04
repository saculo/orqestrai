// What `orq status` shows: one row per task folder, hidden or kept, in order. Pure functions; the time is passed in.
import type { ParsedState } from "./state.ts"

/** A task folder as read from disk: its name, when STATE last changed (ms), and what parsing STATE gave. */
export interface TaskEntry {
  readonly id: string
  readonly since: number
  readonly state: ParsedState
}

export interface Row {
  readonly id: string
  readonly project: string
  readonly playbook: string
  readonly step: string
  /** a task status, or UNREADABLE for a STATE that cannot be read */
  readonly status: string
  readonly note: string
  readonly since: number
}

const HIDE_AFTER = 3 * 86_400_000

const toRow = ({ id, since, state }: TaskEntry): Row =>
  state.ok
    ? {
        id,
        project: state.state.project,
        playbook: state.state.playbook,
        step: state.state.step,
        status: state.state.status,
        note: state.state.note,
        since,
      }
    : { id, project: "-", playbook: "-", step: "-", status: "UNREADABLE", note: `STATE: ${state.reason}`, since }

const finished = (r: Row) => r.status === "MERGED" || r.status === "DROPPED"

/** Rank: BLOCKED, then WAITING FOR ME, then the rest. */
const rank = (r: Row) => (r.status === "BLOCKED" ? 0 : r.status === "WAITING FOR ME" ? 1 : 2)

/** The rows to show at `now` (ms): MERGED and DROPPED tasks unchanged for 3 days are left out; BLOCKED first, WAITING FOR ME longest first, the rest by id. */
export const statusRows = (entries: ReadonlyArray<TaskEntry>, now: number): ReadonlyArray<Row> =>
  entries
    .map(toRow)
    .filter((r) => !(finished(r) && now - r.since > HIDE_AFTER))
    .sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? a.since - b.since : 0) || a.id.localeCompare(b.id))
