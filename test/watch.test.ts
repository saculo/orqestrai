// `orq watch`: open GitHub issues with an automation's label become tasks as `orq new` makes them
// (STATE, worktree, session), against a fake `gh` (issue lists and comments from files) and a fake `rex`.
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Subprocess } from "bun"
import { FAKE_REX, rexSessions } from "./fake-rex.ts"
import { ORQ } from "./orq.ts"

// issue list -R <repo> --label <label>: issues-<owner>_<name>-<label>.json; issue view <url>: comments-<number>.json
const FAKE_GH = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_REX_DIR/gh-log"
case "$1 $2" in
  "issue list") f="$FAKE_REX_DIR/issues-\${4//\\//_}-$6.json"; if [ -f "$f" ]; then cat "$f"; else echo '[]'; fi ;;
  "issue view") f="$FAKE_REX_DIR/comments-\${3##*/}.json"; if [ -f "$f" ]; then cat "$f"; else echo '{"comments":[]}'; fi ;;
esac
`
const AUTOMATION = `---
provider: github
event: issue_labeled
labels: [orq]
---
Fix {{repo}}#{{number}}: {{title}}

{{body}}
`
let dir: string, app: string
const watchers: Subprocess[] = []

const sh = (cmd: string[], cwd: string) => {
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" })
  if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr.toString()}`)
}

/** A project checkout with an origin and the `orq` automation. */
const aProject = (name: string) => {
  const checkout = join(dir, name)
  const origin = join(dir, `${name}.git`)
  sh(["git", "init", "-q", "--bare", "-b", "main", origin], dir)
  sh(["git", "clone", "-q", origin, checkout], dir)
  sh(["git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "init"], checkout)
  sh(["git", "push", "-q", "origin", "main"], checkout)
  mkdirSync(join(checkout, ".orqestrai", "automations"), { recursive: true })
  writeFileSync(join(checkout, ".orqestrai", "automations", "orq.md"), AUTOMATION)
  return checkout
}

const watch = () => {
  const p = Bun.spawn([...ORQ, "watch"], {
    cwd: join(dir, "homerepo"), // the folder orq watch runs in: tasks in its .orq, sessions start there
    env: {
      ...process.env,
      ORQ_CONFIG: join(dir, "config.toml"),
      ORQ_REX: join(dir, "rex"),
      ORQ_WATCH_INTERVAL: "0.3",
      FAKE_REX_DIR: dir,
      PATH: `${join(dir, "bin")}:${process.env.PATH}`,
    },
    stdout: "pipe",
    stderr: "pipe",
  })
  watchers.push(p)
  return p
}

/** The open issues with the label `orq` that the fake gh lists for `repo`. */
const issues = (repo: string, ...numbers: number[]) =>
  writeFileSync(
    join(dir, `issues-${repo.replace("/", "_")}-orq.json`),
    JSON.stringify(
      numbers.map((n) => ({ number: n, title: `Fix thing ${n}`, body: `details ${n}`, url: `https://github.com/${repo}/issues/${n}` })),
    ),
  )

const lines = (file: string) => (existsSync(join(dir, file)) ? readFileSync(join(dir, file), "utf8").trim().split("\n") : [])
const windows = () => lines("log").filter((l) => l.startsWith("window new"))

/** Polls `read` until it gives something, or fails after `ms`. */
const eventually = async <T>(read: () => T | undefined | false, ms = 30000): Promise<T> => {
  const deadline = Date.now() + ms
  for (;;) {
    const v = read()
    if (v) return v
    if (Date.now() > deadline) throw new Error("did not happen in time")
    await Bun.sleep(200)
  }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "orq-watch-"))
  app = aProject("app")
  mkdirSync(join(dir, "homerepo"))
  mkdirSync(join(dir, "bin"))
  writeFileSync(join(dir, "rex"), FAKE_REX)
  writeFileSync(join(dir, "bin", "gh"), FAKE_GH)
  for (const f of [join(dir, "rex"), join(dir, "bin", "gh")]) chmodSync(f, 0o755)
  rexSessions(dir, { app: [] })
  writeFileSync(join(dir, "config.toml"), `host = "rex"\n\n[projects]\napp = "${app}"\n\n[github]\nrepos = { "acme/app" = "${app}" }\n`)
})

afterEach(() => {
  for (const w of watchers.splice(0)) w.kill()
  rmSync(dir, { recursive: true, force: true })
})

describe("orq watch", () => {
  test("W1: a labelled issue becomes a task with the automation's request, a Rex window and a comment with its id", async () => {
    issues("acme/app", 7)
    watch()
    const window = await eventually(() => windows()[0])
    const id = /^window new -s session:app (T-\d+) /.exec(window)?.[1] ?? ""
    expect(id).toMatch(/^T-\d+$/)
    const state = readFileSync(join(dir, "homerepo", ".orq", "tasks", id, "STATE"), "utf8")
    expect(state).toContain("project: app")
    expect(state).toContain("Fix acme/app#7: Fix thing 7")
    const comment = await eventually(() => lines("gh-log").find((l) => l.startsWith("issue comment")))
    expect(comment).toBe(`issue comment https://github.com/acme/app/issues/7 --body orqestrai started the task ${id}.`)
  }, 60000)

  test("W2: an issue is started once, however often watch looks", async () => {
    issues("acme/app", 8)
    watch()
    await eventually(() => windows().length > 0)
    await eventually(() => lines("gh-log").filter((l) => l.startsWith("issue list")).length >= 4)
    expect(windows()).toHaveLength(1)
  }, 60000)

  test("W3: an issue that already says it has a task gets no second one (a lost ledger, another machine)", async () => {
    issues("acme/app", 9)
    writeFileSync(join(dir, "comments-9.json"), JSON.stringify({ comments: [{ body: "orqestrai started the task T-0042." }] }))
    watch()
    await eventually(() => lines("gh-log").filter((l) => l.startsWith("issue list")).length >= 2)
    expect(windows()).toHaveLength(0)
  }, 60000)

  test("W4: a repo with no project is reported, and the other repos are still watched", async () => {
    const other = aProject("other")
    writeFileSync(
      join(dir, "config.toml"),
      `host = "rex"\n\n[projects]\napp = "${app}"\n\n[github]\nrepos = { "acme/zzz" = "${other}", "acme/app" = "${app}" }\n`,
    )
    issues("acme/zzz", 1)
    issues("acme/app", 2)
    const w = watch()
    await eventually(() => windows().length > 0)
    w.kill()
    expect(await new Response(w.stderr as ReadableStream).text()).toContain("no project for acme/zzz")
  }, 60000)
})
