// Automation files: `.orqestrai/automations/<name>.md`. Front matter (provider, event, labels) says
// when it fires; the body is the request template. A bad file fails with its name and the reason.

import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { OrqError } from "@orqestrai/core/tasks/domain.ts"
import { Effect, Schema } from "effect"
import type { GitHub } from "./github.ts"

export type Automation = { file: string; labels: ReadonlyArray<string>; template: string }
/** What a template can name. */
export type Placeholders = { title: string; body: string; url: string; number: string; repo: string }

const KEYS = ["provider", "event", "labels"]
const PLACEHOLDERS: ReadonlyArray<string> = ["title", "body", "url", "number", "repo"]

/** The `key: value` lines of the front matter; a line that is not one, or a key that is unknown, throws. */
const parseKeys = (head: string, bad: (reason: string) => OrqError): Map<string, string> => {
  const values = new Map<string, string>()
  for (const line of head.split(/\r?\n/)) {
    if (line.trim() === "" || line.trim().startsWith("#")) continue
    const kv = /^([A-Za-z_]+):\s*(.*)$/.exec(line)
    if (!kv) throw bad(`front matter line "${line}" is not "key: value"`)
    const key = kv[1] ?? ""
    if (!KEYS.includes(key)) throw bad(`unknown key "${key}"; the keys are ${KEYS.join(", ")}`)
    values.set(key, (kv[2] ?? "").trim())
  }
  return values
}

/** The labels of `labels: [a, b]`; anything else throws. */
const parseLabels = (value: string, bad: (reason: string) => OrqError): ReadonlyArray<string> => {
  const list = /^\[(.*)\]$/.exec(value)
  const labels = list ? (list[1] ?? "").split(",").map((l) => l.trim().replace(/^(["'])(.*)\1$/, "$2")) : []
  if (!list || labels.some((l) => l === "")) throw bad("labels must be a list like [orq, other]")
  return labels
}

/** One file's text → its automation, or the reason it is bad. */
export const parseAutomation = (file: string, text: string): Automation => {
  const bad = (reason: string) => new OrqError({ message: `${file}: ${reason}` })
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n([\s\S]*))?$/.exec(text)
  if (!m) throw bad("no front matter; the file starts with --- lines around provider, event and labels")
  const values = parseKeys(m[1] ?? "", bad)
  for (const key of KEYS) if (!values.has(key)) throw bad(`missing key "${key}"`)
  if (values.get("provider") !== "github") throw bad(`provider must be github, not "${values.get("provider")}"`)
  if (values.get("event") !== "issue_labeled") throw bad(`event must be issue_labeled, not "${values.get("event")}"`)
  const labels = parseLabels(values.get("labels") ?? "", bad)
  const template = (m[2] ?? "").trim()
  for (const [, name] of template.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g))
    if (!PLACEHOLDERS.includes(name ?? "")) throw bad(`unknown placeholder {{${name}}}; the placeholders are ${PLACEHOLDERS.join(", ")}`)
  return { file, labels, template }
}

/** The template with its placeholders filled; the values are not searched for placeholders again. */
export const render = (template: string, values: Placeholders): string =>
  template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name: keyof Placeholders) => values[name])

/** The automations of a checkout, by file name; none when it has no automations folder. Every file must be good. */
export const automationsOf = (project: string) =>
  Effect.try({
    try: (): ReadonlyArray<Automation> => {
      const dir = join(project, ".orqestrai", "automations")
      if (!existsSync(dir)) return []
      const files = readdirSync(dir)
        .filter((f) => f.endsWith(".md"))
        .sort()
      return files.map((f) => parseAutomation(join(".orqestrai", "automations", f), readFileSync(join(dir, f), "utf8")))
    },
    catch: (e) => (e instanceof OrqError ? e : new OrqError({ message: String(e) })),
  })

/** The automation for `label` in a checkout: the first file by name that names it. Every file must be good. */
export const findAutomation = (project: string, label: string) =>
  automationsOf(project).pipe(Effect.map((all) => all.find((a) => a.labels.includes(label))))

/** What a repo's automations folder gave at its last ETag, so a 304 can answer. */
export type AutomationsSeen = { etag: string | undefined; automations: ReadonlyArray<Automation> }

const Entries = Schema.Array(Schema.Struct({ name: Schema.String }))
const FileContent = Schema.Struct({ content: Schema.String })

/** The automations of a repo on GitHub: `.orqestrai/automations/*.md` on its default branch; none when it has no such folder.
 * `seen` keeps the last answer: the folder is asked with its ETag, and a 304 gives the same automations. */
export const automationsOnGitHub = (github: GitHub, repo: string, seen: Map<string, AutomationsSeen>) =>
  Effect.gen(function* () {
    const dir = `/repos/${repo}/contents/.orqestrai/automations`
    const before = seen.get(repo)
    const listed = yield* github.get(repo, dir, Entries, before?.etag)
    if (listed.unchanged) return before?.automations ?? []
    const names = (listed.json ?? [])
      .map((e) => e.name)
      .filter((n) => n.endsWith(".md"))
      .sort()
    const automations: Automation[] = []
    for (const name of names) {
      const file = yield* github.get(repo, `${dir}/${name}`, FileContent)
      const content = file.unchanged ? "" : (file.json?.content ?? "")
      const text = Buffer.from(content, "base64").toString("utf8")
      automations.push(
        yield* Effect.try({
          try: () => parseAutomation(`${repo}:${name}`, text),
          catch: (e) => (e instanceof OrqError ? e : new OrqError({ message: String(e) })),
        }),
      )
    }
    seen.set(repo, { etag: listed.etag, automations })
    return automations
  })
