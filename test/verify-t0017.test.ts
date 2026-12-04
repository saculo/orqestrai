import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { ORQ } from "./orq.ts"

const HC = `#!/usr/bin/env bash
printf '%s|%s|ORQ_TASK=%s|ORQ_STATE=%s\\n' "\${HC_TERMINAL_ID:-}" "$*" "\${ORQ_TASK:-}" "\${ORQ_STATE:-}" >> "$FAKE_HC_DIR/log"
case "$1" in
  ls)  cat "$FAKE_HC_DIR/terminals.json" 2>/dev/null || echo '{"terminals":[]}' ;;
  get) cat "$FAKE_HC_DIR/get-$2.json" 2>/dev/null || exit 1 ;;
esac
`
const git = (cwd: string, ...a: string[]) => {
  const r = Bun.spawnSync(["git", "-C", cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...a])
  if (r.exitCode !== 0) throw new Error(r.stderr.toString())
  return r.stdout.toString().trim()
}

let T: string
let env: Record<string, string>
const run = (...args: string[]) => Bun.spawnSync([...ORQ, ...args], { env, cwd: T, stdout: "pipe", stderr: "pipe" })
const out = (r: ReturnType<typeof run>) => r.stdout.toString()

beforeEach(() => {
  T = mkdtempSync("/tmp/orq-v-")
  mkdirSync(join(T, "userhome"))
  git(T, "init", "-q", "--bare", "origin.git")
  Bun.spawnSync(["git", "init", "-q", "-b", "main", join(T, "proj")])
  git(join(T, "proj"), "commit", "-q", "--allow-empty", "-m", "init")
  git(join(T, "proj"), "remote", "add", "origin", join(T, "origin.git"))
  git(join(T, "proj"), "push", "-q", "origin", "main")
  writeFileSync(join(T, "config.toml"), `[projects]\nproj = "${join(T, "proj")}"\n`)
  writeFileSync(join(T, "hc"), HC, { mode: 0o755 })
  writeFileSync(join(T, "terminals.json"), '{"terminals":[{"address":"t1","where":"proj / 1"}]}')
  writeFileSync(join(T, "get-t1.json"), '{"labels":{"herdr.space":"sp-proj"}}')
  env = {
    ...(process.env as Record<string, string>),
    ORQ_HOME: join(T, "home"), ORQ_CONFIG: join(T, "config.toml"), HOME: join(T, "userhome"),
    CLAUDE_CONFIG_DIR: join(T, "claude"), ORQ_HC: join(T, "hc"), FAKE_HC_DIR: T,
  }
})
afterEach(() => rmSync(T, { recursive: true, force: true }))

const stateOf = (id: string) => readFileSync(join(T, "home", "tasks", id, "STATE"), "utf8")
const setStatus = (id: string, status: string, note = "") => {
  const p = join(T, "home", "tasks", id, "STATE")
  let s = readFileSync(p, "utf8").replace(/^status: .*$/m, `status: ${status}`).replace(/^note:.*$/m, `note: ${note}`)
  writeFileSync(p, s)
}

describe("T-0017", () => {
  test("AC1 AC3 AC4: orq new writes STATE, a worktree on its branch from origin's base, and opens the claude session", () => {
    // a commit pushed to origin after the checkout's last fetch
    const other = join(T, "other")
    Bun.spawnSync(["git", "clone", "-q", join(T, "origin.git"), other])
    git(other, "commit", "-q", "--allow-empty", "-m", "late")
    git(other, "push", "-q", "origin", "HEAD:main")
    const late = git(other, "rev-parse", "HEAD")

    const r = run("new", "--project", "proj", "--playbook", "feature", "Add X")
    expect(r.exitCode, r.stderr.toString()).toBe(0)
    expect(out(r)).toContain("T-")
    const id = readdirSync(join(T, "home", "tasks"))[0]!
    expect(out(r)).toContain(id)
    const state = stateOf(id)
    const wt = join(T, "home", "worktrees", "proj", `${id}-add-x`)
    const lines = state.split("\n")
    expect(lines.slice(0, 9)).toEqual([
      "project: proj", `task: ${id}`, "playbook: feature", "step: new", "status: TODO", "note:",
      `worktree: ${wt}`, `branch: orq/${id}-add-x`, "",
    ])
    expect(state.slice(state.indexOf("\n\n") + 2).trim()).toBe("Add X")
    expect(git(wt, "rev-parse", "--abbrev-ref", "HEAD")).toBe(`orq/${id}-add-x`)
    expect(git(wt, "rev-parse", "HEAD")).toBe(late)
    const log = readFileSync(join(T, "log"), "utf8")
    const runLine = log.split("\n").find((l) => l.includes("|run "))!
    const homeRepo = join(T, "userhome", "Projects", "home")
    expect(runLine).toContain(`--cwd ${homeRepo} --`)
    expect(runLine).toContain(`--add-dir=${wt}`)
    expect(runLine).toContain(`/orq:feature ${id}`)
    expect(runLine).toContain("claude --model")
    expect(runLine).toContain(`ORQ_TASK=${id}`)
    expect(runLine).toContain(`ORQ_STATE=${join(T, "home", "tasks", id, "STATE")}`)
    const trusted = readFileSync(join(T, "claude", ".claude.json"), "utf8")
    expect(JSON.parse(trusted).projects[homeRepo].hasTrustDialogAccepted).toBe(true)
    Bun.spawnSync(["cp", join(T, "log"), join(import.meta.dir, "..", ".orqestrai/tasks/T-0017/evidence/V1-hc-log.txt")])
  })

  test("AC9 AC11: orq status orders BLOCKED, WAITING FOR ME, rest; html has the same rows", () => {
    for (const q of ["One", "Two", "Three"]) expect(run("new", "--project", "proj", "--playbook", "feature", q).exitCode).toBe(0)
    const ids = readdirSync(join(T, "home", "tasks")).sort()
    expect(ids.length).toBe(3)
    setStatus(ids[0]!, "WAITING FOR ME", "need answer")
    setStatus(ids[1]!, "TODO")
    setStatus(ids[2]!, "BLOCKED", "stuck")
    // an unreadable STATE
    mkdirSync(join(T, "home", "tasks", "T-9999"))
    const r = run("status")
    const text = out(r)
    expect(r.exitCode).toBe(0)
    const pos = (s: string) => text.indexOf(s)
    expect(pos(ids[2]!)).toBeGreaterThan(-1)
    expect(pos(ids[2]!)).toBeLessThan(pos(ids[0]!))
    expect(pos(ids[0]!)).toBeLessThan(pos(ids[1]!))
    expect(text).toContain("T-9999")
    expect(text).toContain("need answer")
    const h = run("status", "--html")
    expect(h.exitCode, h.stderr.toString()).toBe(0)
    const file = join(T, "home", "status.html")
    expect(out(h)).toContain(file)
    const html = readFileSync(file, "utf8")
    const hp = (s: string) => html.indexOf(s)
    expect(hp(ids[2]!)).toBeGreaterThan(-1)
    expect(hp(ids[2]!)).toBeLessThan(hp(ids[0]!))
    expect(hp(ids[0]!)).toBeLessThan(hp(ids[1]!))
    for (const s of ["need answer", "stuck", "WAITING FOR ME", "BLOCKED", "T-9999"]) expect(html).toContain(s)
    Bun.spawnSync(["cp", file, join(import.meta.dir, "..", ".orqestrai/tasks/T-0017/evidence/V2-status.html")])
    Bun.write(join(import.meta.dir, "..", ".orqestrai/tasks/T-0017/evidence/V2-status.txt"), text)
  })

  test("AC9: no tasks says so", () => {
    const r = run("status")
    expect(r.exitCode).toBe(0)
    expect(out(r).toLowerCase()).toContain("no tasks")
  })

  test("AC12 AC13 AC14: start and watch are gone, help lists new and status, docs exist", () => {
    expect(run("start").exitCode).not.toBe(0)
    expect(run("start").stderr.toString() + out(run("start"))).toContain('Unknown subcommand "start"')
    expect(run("watch").exitCode).not.toBe(0)
    const help = out(run("--help"))
    expect(help).toMatch(/^\s+new\s/m)
    expect(help).toMatch(/^\s+status\s/m)
    expect(existsSync(join(import.meta.dir, "..", "docs/state.md"))).toBe(true)
    expect(existsSync(join(import.meta.dir, "..", ".claude/skills/verify-cli/SKILL.md"))).toBe(true)
  })
})
