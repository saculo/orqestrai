// orq keeps its tasks, worktrees and status page in the `.orq` of the folder it runs in.
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ORQ } from "./orq.ts"

const FAKE_HC = `#!/usr/bin/env bash
printf '%s|%s\\n' "\${HC_TERMINAL_ID:-}" "$*" >> "$FAKE_HC_DIR/log"
case "$1" in
  ls) cat "$FAKE_HC_DIR/terminals.json" 2>/dev/null || echo '{"terminals":[]}' ;;
  get) cat "$FAKE_HC_DIR/get-$2.json" 2>/dev/null || exit 1 ;;
esac
`

let dir: string, checkout: string, d: string, e: string, config: string

const sh = (cmd: string[], cwd: string) => {
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" })
  if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr.toString()}`)
}
const orq = (args: string[], cwd: string, extra: Record<string, string> = {}) => {
  const env = {
    ...process.env,
    ORQ_CONFIG: config,
    ORQ_HC: join(dir, "hc"),
    FAKE_HC_DIR: dir,
    CLAUDE_CONFIG_DIR: join(dir, "claude"),
    HOME: join(dir, "uh"),
    ...extra,
  }
  const p = Bun.spawnSync([...ORQ, ...args], { cwd, env, stdout: "pipe", stderr: "pipe" })
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() }
}
const newTask = (extra: Record<string, string> = {}) => orq(["new", "--project", "proj", "--playbook", "feature", "x"], d, extra)
const hcLog = () => readFileSync(join(dir, "log"), "utf8")

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "orq-r-"))
  checkout = join(dir, "proj")
  d = join(dir, "d")
  e = join(dir, "e")
  config = join(dir, "config.toml")
  for (const p of [d, e, join(dir, "uh")]) mkdirSync(p)
  const origin = join(dir, "origin.git")
  sh(["git", "init", "-q", "--bare", "-b", "main", origin], dir)
  sh(["git", "clone", "-q", origin, checkout], dir)
  sh(["git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "init"], checkout)
  sh(["git", "push", "-q", "origin", "main"], checkout)
  writeFileSync(config, `[projects]\nproj = "${checkout}"\n`)
  writeFileSync(join(dir, "hc"), FAKE_HC)
  chmodSync(join(dir, "hc"), 0o755)
  writeFileSync(join(dir, "terminals.json"), JSON.stringify({ terminals: [{ address: "t1", where: "proj / 1" }] }))
  writeFileSync(join(dir, "get-t1.json"), JSON.stringify({ labels: { "herdr.space": "sp-proj" } }))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe("the root folder of orq", () => {
  test("AC1, AC2: orq new keeps the task state and worktree in the folder it runs in and starts the session there", () => {
    const r = newTask()
    expect(r.code).toBe(0)
    expect(existsSync(join(d, ".orq", "tasks", "T-0100", "STATE"))).toBe(true)
    const trees = readdirSync(join(d, ".orq", "worktrees", "proj"))
    expect(trees).toHaveLength(1)
    expect(trees[0]).toMatch(/^T-0100-/)
    const run = hcLog()
      .split("\n")
      .find((l) => l.startsWith("|run "))
    expect(run).toContain(`--cwd ${d}`)
  })

  test("AC3: orq status lists the tasks of its folder only, and --html writes the page there", () => {
    expect(newTask().code).toBe(0)
    const inD = orq(["status"], d)
    expect(inD.code).toBe(0)
    expect(inD.out).toContain("T-0100")
    const inE = orq(["status"], e)
    expect(inE.out).not.toContain("T-0100")
    const html = orq(["status", "--html"], d)
    expect(html.code).toBe(0)
    expect(html.out).toContain(join(d, ".orq", "status.html"))
    expect(readFileSync(join(d, ".orq", "status.html"), "utf8")).toContain("T-0100")
  })

  test("AC4: ORQ_HOME and ORQ_HOME_REPO have no effect; a home key in the settings fails", () => {
    const x = join(dir, "x-home")
    const y = join(dir, "y-repo")
    mkdirSync(x)
    mkdirSync(y)
    expect(newTask({ ORQ_HOME: x, ORQ_HOME_REPO: y }).code).toBe(0)
    expect(existsSync(join(d, ".orq", "tasks", "T-0100", "STATE"))).toBe(true)
    expect(readdirSync(x)).toEqual([])
    expect(readdirSync(y)).toEqual([])
    writeFileSync(config, `home = "/x"\n[projects]\nproj = "${checkout}"\n`)
    const r = orq(["status"], d)
    expect(r.code).not.toBe(0)
    expect(r.out + r.err).toContain("home")
  })
})
