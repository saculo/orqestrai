// The two forms of the status rows: a text table for the terminal and a static HTML page. Pure functions.
import type { Row } from "./status.ts"

const HEAD = ["PROJECT", "TASK", "PLAYBOOK", "STEP", "STATUS", "NOTE"] as const
const cells = (r: Row) => [r.project, r.id, r.playbook, r.step, r.status, r.note]

/** The table as text, one line per row; a line saying so when there are no rows. */
export const statusText = (rows: ReadonlyArray<Row>): string => {
  if (rows.length === 0) return "no tasks"
  const lines = [HEAD.map(String), ...rows.map(cells)]
  const width = HEAD.map((_, i) => Math.max(...lines.map((l) => (l[i] ?? "").length)))
  return lines
    .map((l) =>
      l
        .map((c, i) => (i === l.length - 1 ? c : c.padEnd(width[i] ?? 0)))
        .join("  ")
        .trimEnd(),
    )
    .join("\n")
}

const CSS =
  "body{font:14px system-ui,sans-serif;margin:2rem}table{border-collapse:collapse}" +
  "th,td{text-align:left;padding:.3rem .8rem;border-bottom:1px solid #ddd}" +
  "tr.BLOCKED td{background:#fde2e2}tr.WAITING td{background:#fff3cd}tr.UNREADABLE td{color:#a00}"

// The row class comes from a closed set, never from the text of STATE.
const ROW_CLASS: Readonly<Record<string, string>> = { BLOCKED: "BLOCKED", "WAITING FOR ME": "WAITING", UNREADABLE: "UNREADABLE" }
const rowClass = (r: Row) => ROW_CLASS[r.status] ?? ""

const element = (tag: string, inner: string, cls = "") =>
  ["<", tag, ...(cls ? [' class="', cls, '"'] : []), ">", inner, "</", tag, ">"].join("")
const text = (tag: string, s: string) => element(tag, Bun.escapeHTML(s))

/** One self-contained HTML page (inline CSS, no scripts) with the same rows in the same order. */
export const statusHtml = (rows: ReadonlyArray<Row>): string => {
  const table = element(
    "table",
    element("thead", element("tr", HEAD.map((h) => element("th", h)).join(""))) +
      element(
        "tbody",
        rows
          .map((r) =>
            element(
              "tr",
              cells(r)
                .map((c) => text("td", c))
                .join(""),
              rowClass(r),
            ),
          )
          .join("\n"),
      ),
  )
  const body = rows.length === 0 ? "<p>no tasks</p>" : table
  return [
    '<!doctype html>\n<html><head><meta charset="utf-8"><title>orq status</title><style>',
    CSS,
    "</style></head><body>\n<h1>orq status</h1>\n",
    body,
    "\n</body></html>\n",
  ].join("")
}
