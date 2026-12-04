// `orq new` chooses the session host and the agent: --host, --agent, the terminal, the settings, the default.
// It runs as a process against a fake hc and a fake rex that log their calls.

import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ORQ } from "./orq.ts"

const FAKE_REX = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_DIR/rex-log"
if [ "$1" = ls ]; then echo '{"sessions":[]}'; fi
`
const FAKE_HC = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_DIR/hc-log"
case "$1" in
  ls) echo '{"terminals":[{"address":"t1","where":"p / 1"}]}' ;;
  get) echo '{"labels":{"herdr.space":"sp-proj"}}' ;;
esac
`

let dir: string, checkout: string, home: string, orqHome: string, config: string

const sh = (cmd: string[], cwd: string) => {
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" })
  if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr.toString()}`)
}
const git = (cwd: string, ...args: string[]) => sh(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], cwd)

/** The settings: the home repo, the project `p`, and `lines` (host, agent) before [projects]. */
const settings = (lines = "") => writeFileSync(config, `home = "${home}"\n${lines}\n[projects]\np = "${checkout}"\n`)

/** `orq new` for project p; `env` sets terminal markers or variables in the child's environment. */
const orqNew = (flags: string[] = [], env: Record<string, string> = {}) => {
  const base = {
    ...process.env,
    ORQ_CONFIG: config,
    ORQ_HOME: orqHome,
    ORQ_REX: join(dir, "rex"),
    ORQ_HC: join(dir, "hc"),
    FAKE_DIR: dir,
    CLAUDE_CONFIG_DIR: join(dir, "claude"),
    ...env,
  } as Record<string, string | undefined>
  for (const k of ["ORQ_SANDBOX", "ORQ_ADD_DIRS", "ORQ_MODEL", "ORQ_HOME_REPO"]) delete base[k]
  const p = Bun.spawnSync([...ORQ, "new", "--project", "p", "--playbook", "feature", ...flags, "Add search"], {
    env: base as Record<string, string>,
    stdout: "pipe",
    stderr: "pipe",
  })
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() }
}

const log = (name: "hc-log" | "rex-log") => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8").trim().split("\n") : [])
const hcRuns = () => log("hc-log").filter((l) => l.startsWith("run "))
const rexWindows = () => log("rex-log").filter((l) => l.startsWith("window new"))
/** The agent the session command starts: the word after the `env` assignments. */
const agentOf = (command: string) => /ORQ_STATE=\S+ (claude|agy)\b/.exec(command)?.[1]

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "orq-newhost-"))
  checkout = join(dir, "p")
  home = join(dir, "homerepo")
  orqHome = join(dir, "orq")
  config = join(dir, "config.toml")
  mkdirSync(home)
  const origin = join(dir, "origin.git")
  sh(["git", "init", "-q", "--bare", "-b", "main", origin], dir)
  sh(["git", "clone", "-q", origin, checkout], dir)
  git(checkout, "commit", "-q", "--allow-empty", "-m", "init")
  git(checkout, "push", "-q", "origin", "main")
  for (const [name, body] of [
    ["rex", FAKE_REX],
    ["hc", FAKE_HC],
  ] as const) {
    writeFileSync(join(dir, name), body)
    chmodSync(join(dir, name), 0o755)
  }
  settings()
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe("the session host orq new chooses", () => {
  test("B3: --host rex opens a Rex window from a Herdr terminal, and the line says the flag", () => {
    settings(`host = "herdr"\n`)
    const r = orqNew(["--host", "rex"], { HC_TERMINAL_ID: "t9" })
    expect(r.code).toBe(0)
    expect(rexWindows()).toHaveLength(1)
    expect(hcRuns()).toEqual([])
    expect(r.out).toContain("host rex (--host), agent claude (default)")
  })

  test("B4: both markers and host = rex open in Rex, and the line says settings", () => {
    settings(`host = "rex"\n`)
    const r = orqNew([], { HC_TERMINAL_ID: "t9", REX_BLOCK: "b1" })
    expect(r.code).toBe(0)
    expect(rexWindows()).toHaveLength(1)
    expect(hcRuns()).toEqual([])
    expect(r.out).toContain("host rex (settings)")
  })

  test("B4: neither marker and no setting open in hc, and the line says default", () => {
    const r = orqNew()
    expect(r.code).toBe(0)
    expect(hcRuns()).toHaveLength(1)
    expect(log("rex-log")).toEqual([])
    expect(r.out).toContain("host herdr (default)")
  })

  test("a Rex terminal decides over the host setting, and the line says the terminal", () => {
    settings(`host = "herdr"\n`)
    const r = orqNew([], { REX_SESSION: "s1" })
    expect(r.code).toBe(0)
    expect(rexWindows()).toHaveLength(1)
    expect(r.out).toContain("host rex (Rex terminal)")
  })

  test("the choice line comes after the task line and before the host's message", () => {
    const lines = orqNew().out.trim().split("\n")
    expect(lines[0]).toMatch(/^T-\d+ {2}/)
    expect(lines[1]).toBe("host herdr (default), agent claude (default)")
  })

  test("B6: ORQ_SESSION_HOST and ORQ_AGENT in the environment change neither host nor agent", () => {
    const r = orqNew([], { ORQ_SESSION_HOST: "rex", ORQ_AGENT: "agy" })
    expect(r.code).toBe(0)
    expect(log("rex-log")).toEqual([])
    const [run] = hcRuns()
    expect(agentOf(run ?? "")).toBe("claude")
    expect(r.out).toContain("host herdr (default), agent claude (default)")
  })
})

describe("the agent orq new chooses", () => {
  test("B5: --agent agy runs agy", () => {
    const r = orqNew(["--agent", "agy"])
    expect(agentOf(hcRuns()[0] ?? "")).toBe("agy")
    expect(r.out).toContain("agent agy (--agent)")
  })

  test("B5: the agent setting agy runs agy", () => {
    settings(`agent = "agy"\n`)
    const r = orqNew()
    expect(agentOf(hcRuns()[0] ?? "")).toBe("agy")
    expect(r.out).toContain("agent agy (settings)")
  })

  test("B5: with neither, claude runs, whatever CLAUDECODE says", () => {
    orqNew([], { CLAUDECODE: "1" })
    expect(agentOf(hcRuns()[0] ?? "")).toBe("claude")
  })
})

describe("a value that is not allowed", () => {
  const nothingMade = () => {
    expect(existsSync(join(orqHome, "tasks")) ? readdirSync(join(orqHome, "tasks")) : []).toEqual([])
    expect(existsSync(join(orqHome, "worktrees")) ? readdirSync(join(orqHome, "worktrees")) : []).toEqual([])
  }

  test("B7: --host tmux names the allowed hosts and makes nothing", () => {
    const r = orqNew(["--host", "tmux"])
    expect(r.code).not.toBe(0)
    expect(r.err).toContain("herdr, rex")
    nothingMade()
  })

  test("B7: --agent gemini names the allowed agents and makes nothing", () => {
    const r = orqNew(["--agent", "gemini"])
    expect(r.code).not.toBe(0)
    expect(r.err).toContain("claude, agy")
    nothingMade()
  })
})

describe("the record of the choice", () => {
  test("the task folder keeps the host and the agent in SESSION", () => {
    const r = orqNew(["--host", "rex", "--agent", "agy"])
    const id = /^(T-\d+)/.exec(r.out)?.[1] ?? ""
    expect(readFileSync(join(orqHome, "tasks", id, "SESSION"), "utf8")).toBe("host: rex\nagent: agy\n")
  })
})
