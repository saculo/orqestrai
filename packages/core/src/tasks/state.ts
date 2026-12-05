// The STATE file of a task (docs/state.md): format, parse, and the next task number. Pure functions.
// orq writes STATE once, `orq new`; the playbooks write every change after.
import { STATUSES, type Status, taskId } from "./domain.ts"

export interface State {
  readonly project: string
  readonly task: string
  readonly playbook: string
  readonly step: string
  readonly status: Status
  /** one line */
  readonly note: string
  readonly worktree: string
  readonly branch: string
  /** what the user asked for: the text after the first blank line */
  readonly request: string
}

const KEYS = ["project", "task", "playbook", "step", "status", "note", "worktree", "branch"] as const

/** The text of a STATE file. A note is kept to its first line. */
export const formatState = (s: State): string => {
  const note = s.note.split("\n")[0] ?? ""
  const fields = { ...s, note }
  const head = KEYS.map((k) => `${k}: ${fields[k]}`.trimEnd())
  return `${head.join("\n")}\n\n${s.request}\n`
}

export type ParsedState = { readonly ok: true; readonly state: State } | { readonly ok: false; readonly reason: string }

const isStatus = (v: string): v is Status => STATUSES.some((s) => s === v)

/** The fields of a STATE text, or the reason it is unreadable. Unknown keys are ignored; note may be empty. */
export const parseState = (text: string): ParsedState => {
  const [head = "", ...rest] = text.replace(/\r\n/g, "\n").split("\n\n")
  const fields = new Map<string, string>()
  for (const line of head.split("\n")) {
    const colon = line.indexOf(":")
    if (colon > 0) fields.set(line.slice(0, colon).trim(), line.slice(colon + 1).trim())
  }
  const missing = KEYS.filter((k) => k !== "note" && !fields.get(k))
  if (missing.length > 0) return { ok: false, reason: `missing ${missing.join(", ")}` }
  const status = fields.get("status") ?? ""
  if (!isStatus(status)) return { ok: false, reason: `status "${status}" is not one of ${STATUSES.join(", ")}` }
  const get = (k: (typeof KEYS)[number]) => fields.get(k) ?? ""
  const request = rest.join("\n\n").replace(/\n$/, "")
  return {
    ok: true,
    state: {
      project: get("project"),
      task: get("task"),
      playbook: get("playbook"),
      step: get("step"),
      status,
      note: get("note"),
      worktree: get("worktree"),
      branch: get("branch"),
      request,
    },
  }
}

/** The first task number is T-0100; the old backlog went up to T-0021. */
const FIRST = 100

/** The id after the highest task folder name in `names`; names that are not task ids are ignored. */
export const nextTaskId = (names: ReadonlyArray<string>, skip = 0): string => {
  const numbers = names.flatMap((n) => (/^T-(\d+)$/.test(n) ? [Number(n.slice(2))] : []))
  return taskId(Math.max(FIRST - 1, ...numbers) + 1 + skip)
}

/** What `orq new` chose for a task's session; `orq resume` reopens it there. */
export type SessionRecord = { readonly host: "herdr" | "rex"; readonly agent: "claude" | "agy" }

/** The text of a SESSION file (not STATE: the playbooks own STATE). */
export const formatSession = (r: SessionRecord): string => `host: ${r.host}\nagent: ${r.agent}\n`

/** The record of a SESSION text; unreadable or incomplete: none. */
export const parseSession = (text: string): SessionRecord | undefined => {
  const fields = new Map<string, string>()
  for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
    const colon = line.indexOf(":")
    if (colon > 0) fields.set(line.slice(0, colon).trim(), line.slice(colon + 1).trim())
  }
  const host = fields.get("host")
  const agent = fields.get("agent")
  if ((host !== "herdr" && host !== "rex") || (agent !== "claude" && agent !== "agy")) return undefined
  return { host, agent }
}
