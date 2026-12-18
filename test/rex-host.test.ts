import { afterEach, describe, expect, test } from "bun:test"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ORQ } from "./orq"

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

const git = (cwd: string, ...a: string[]) => Bun.spawnSync(["git", "-C", cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...a])

const setup = (lsJson?: string) => {
  const T = mkdtempSync(join(tmpdir(), "orq-v-"))
  dirs.push(T)
  Bun.spawnSync(["git", "init", "-q", "--bare", "-b", "main", `${T}/origin.git`])
  Bun.spawnSync(["git", "init", "-q", "-b", "main", `${T}/p`])
  git(`${T}/p`, "commit", "-q", "--allow-empty", "-m", "init")
  git(`${T}/p`, "remote", "add", "origin", `${T}/origin.git`)
  git(`${T}/p`, "push", "-q", "origin", "main")
  mkdirSync(`${T}/userhome`)
  writeFileSync(`${T}/config.toml`, `host = "rex"\n[projects]\np = "${T}/p"\n`)
  writeFileSync(
    `${T}/rex`,
    `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_REX_DIR/log"
case "$1" in
  ls) cat "$FAKE_REX_DIR/ls.json" 2>/dev/null || echo '{"sessions":[]}' ;;
esac
`,
  )
  chmodSync(`${T}/rex`, 0o755)
  mkdirSync(`${T}/run`) // the folder orq runs in
  if (lsJson) writeFileSync(`${T}/ls.json`, lsJson)
  const run = (...args: string[]) => {
    const r = Bun.spawnSync([...ORQ, ...args], {
      cwd: `${T}/run`,
      env: {
        ...process.env,
        ORQ_CONFIG: `${T}/config.toml`,
        HOME: `${T}/userhome`,
        CLAUDE_CONFIG_DIR: `${T}/claude`,
        ORQ_REX: `${T}/rex`,
        FAKE_REX_DIR: T,
      },
    })
    return { out: r.stdout.toString() + r.stderr.toString(), code: r.exitCode }
  }
  const log = () => (existsSync(`${T}/log`) ? readFileSync(`${T}/log`, "utf8") : "")
  return { T, run, log }
}

describe("rex host", () => {
  test("AC1: orq new opens a window labelled with the task id in the project's Rex session", async () => {
    const { T, run, log } = setup('{"sessions":[{"label":"p","windows":[]}]}')
    const r = run("new", "--project", "p", "--playbook", "feature", "add a thing")
    expect(r.code).toBe(0)
    expect(r.out).toContain("T-0100")
    const lines = log().trim().split("\n")
    const win = lines.find((l) => l.startsWith("window new"))
    expect(win).toBeDefined()
    expect(win).toMatch(/^window new -s p T-0100 --cwd \S+ --focus=false -- /)
    expect(win).toContain("ORQ_TASK=")
    expect(win).toContain("ORQ_STATE=")
    expect(win).toContain("claude")
    expect(lines.some((l) => l.startsWith("new "))).toBe(false)
    expect(r.out.toLowerCase()).toContain("started")
    expect(existsSync(`${T}/run/.orq/tasks/T-0100/STATE`)).toBe(true)
  }, 60000)

  test("AC3: a task whose window is already in the session gets no second window", async () => {
    const { run, log } = setup('{"sessions":[{"label":"p","windows":[{"label":"T-0100"}]}]}')
    const r = run("new", "--project", "p", "--playbook", "feature", "add a thing")
    expect(r.code).toBe(0)
    expect(log()).not.toContain("window new")
    expect(r.out.toLowerCase()).toContain("already running")
  }, 60000)
})
