import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ORQ } from "./orq"

let T = ""
const log = (f: string) => (existsSync(join(T, f)) ? readFileSync(join(T, f), "utf8") : "")
const tasks = () => (existsSync(join(T, "run", ".orq", "tasks")) ? readdirSync(join(T, "run", ".orq", "tasks")) : [])

const run = (args: string[], marks: Record<string, string>) => {
  const env: Record<string, string | undefined> = { ...process.env }
  for (const k of ["HC_TERMINAL_ID", "REX_BLOCK", "REX_SESSION", "CLAUDECODE"]) delete env[k]
  const r = Bun.spawnSync([...ORQ, ...args], {
    cwd: join(T, "run"),
    env: {
      ...env,
      ...marks,
      ORQ_CONFIG: join(T, "config.toml"),
      HOME: join(T, "userhome"),
      CLAUDE_CONFIG_DIR: join(T, "claude"),
      ORQ_HC: join(T, "hc"),
      ORQ_REX: join(T, "rex"),
      FAKE_HC_DIR: T,
      FAKE_REX_DIR: T,
    },
  })
  return { out: r.stdout.toString() + r.stderr.toString(), code: r.exitCode }
}
const git = (...a: string[]) => Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...a])
const NEW = ["new", "--project", "p", "--playbook", "feature", "x"]

beforeEach(() => {
  T = mkdtempSync(join(tmpdir(), "orq-v-"))
  mkdirSync(join(T, "userhome"))
  mkdirSync(join(T, "run")) // the folder orq runs in
  git("init", "-q", "--bare", "-b", "main", join(T, "origin.git"))
  git("init", "-q", "-b", "main", join(T, "proj"))
  git("-C", join(T, "proj"), "commit", "-q", "--allow-empty", "-m", "init")
  git("-C", join(T, "proj"), "remote", "add", "origin", join(T, "origin.git"))
  git("-C", join(T, "proj"), "push", "-q", "origin", "main")
  writeFileSync(join(T, "config.toml"), `host = "herdr"\n[projects]\np = "${join(T, "proj")}"\n`)
  writeFileSync(
    join(T, "hc"),
    `#!/usr/bin/env bash
printf '%s|%s\\n' "\${HC_TERMINAL_ID:-}" "$*" >> "$FAKE_HC_DIR/hclog"
case "$1" in
  ls) echo '{"terminals":[{"address":"t1","where":"proj / 1"}]}' ;;
  get) echo '{"labels":{"herdr.space":"sp"}}' ;;
esac
`,
  )
  writeFileSync(
    join(T, "rex"),
    `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_REX_DIR/rexlog"
case "$1" in ls) echo '{"sessions":[{"session_id":"session:p","label":"p"}]}' ;; esac
`,
  )
  chmodSync(join(T, "hc"), 0o755)
  chmodSync(join(T, "rex"), 0o755)
})
afterEach(() => rmSync(T, { recursive: true, force: true }))

const shot = (name: string, text: string) => {
  const dir = process.env.EVIDENCE_DIR
  if (dir) {
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${name}.txt`), text)
  }
}

describe("session host choice", () => {
  test("AC2, AC7: the Rex terminal beats the host setting and the line names rex", () => {
    const r = run(NEW, { REX_BLOCK: "b1" })
    expect(r.code).toBe(0)
    expect(r.out).toContain("host rex (Rex terminal), agent claude (default)")
    expect(log("rexlog")).toContain("window new -s proj T-0100")
    expect(log("hclog")).toBe("")
    shot("V1-rex-terminal", r.out + log("rexlog"))
  }, 60000)

  test("AC8: resume reopens the task in its recorded host, whatever the terminal", () => {
    run(NEW, { REX_BLOCK: "b1" })
    const r = run(["resume", "T-0100"], { HC_TERMINAL_ID: "t1" })
    expect(r.code).toBe(0)
    expect(r.out).toContain("host rex (the task), agent claude (the task)")
    expect(log("rexlog").match(/window new -s proj T-0100/g)?.length).toBe(2)
    expect(log("hclog")).toBe("")
    shot("V2-resume-task", r.out + log("rexlog"))
  }, 60000)

  test("AC1, AC3, AC4, AC6: flags choose host and agent; an unknown host is an error without a task", () => {
    const r = run([...NEW, "--host", "herdr", "--agent", "agy"], { REX_BLOCK: "b1" })
    expect(r.code).toBe(0)
    expect(r.out).toContain("host herdr (--host), agent agy (--agent)")
    expect(log("hclog")).toContain("run --bg")
    expect(log("hclog")).toContain("agy")
    expect(log("rexlog")).toBe("")
    shot("V3-flags", r.out + log("hclog"))

    const before = tasks()
    const bad = run([...NEW, "--host", "tmux"], { REX_BLOCK: "b1" })
    expect(bad.code).not.toBe(0)
    expect(bad.out).toContain("herdr, rex")
    expect(tasks()).toEqual(before)
    shot("V3-bad-host", bad.out)
  }, 60000)
})
