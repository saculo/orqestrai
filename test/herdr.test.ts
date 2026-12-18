// `orq new` opens the task session in herdr-core, against a fake `hc` that logs its calls and lists the
// terminals in terminals.json. The session runs in the folder orq runs in; the harness trusts the folder orq runs in.

import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ORQ } from "./orq.ts"

const FAKE_HC = `#!/usr/bin/env bash
printf '%s|%s\\n' "\${HC_TERMINAL_ID:-}" "$*" >> "$FAKE_HC_DIR/log"
printf '%s\\n' "\${HC_SOCKET:-}" >> "$FAKE_HC_DIR/sockets"
case "$1" in
  ls)
    if [ -f "$FAKE_HC_DIR/ls-fail" ]; then cat "$FAKE_HC_DIR/ls-fail" >&2; exit 1; fi
    cat "$FAKE_HC_DIR/terminals.json" 2>/dev/null || echo '{"terminals":[]}' ;;
  get)
    if [ -f "$FAKE_HC_DIR/get-fail" ]; then cat "$FAKE_HC_DIR/get-fail" >&2; exit 1; fi
    cat "$FAKE_HC_DIR/get-$2.json" 2>/dev/null || exit 1 ;;
esac
`

let dir: string, checkout: string, runDir: string, orqHome: string, config: string, agyHome: string

const sh = (cmd: string[], cwd: string) => {
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" })
  if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr.toString()}`)
}
const git = (cwd: string, ...args: string[]) => sh(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], cwd)

/** `settings` is the TOML before [projects]; the project `proj` is always there. */
const orqNew = (settings = "", extra: Record<string, string | undefined> = {}, request = "Add search") => {
  writeFileSync(config, `${settings}\n[projects]\nproj = "${checkout}"\n`)
  const env = {
    ...process.env,
    ORQ_CONFIG: config,
    ORQ_HC: join(dir, "hc"),
    FAKE_HC_DIR: dir,
    CLAUDE_CONFIG_DIR: join(dir, "claude"),
    HOME: agyHome,
    HC_TERMINAL_ID: "t9", // orq runs inside a herdr-core terminal, as in a session started by hand
    ...extra,
  } as Record<string, string | undefined>
  for (const k of ["ORQ_SANDBOX", "ORQ_ADD_DIRS", "ORQ_MODEL"]) if (!(k in extra)) delete env[k]
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete env[k]
  const p = Bun.spawnSync([...ORQ, "new", "--project", "proj", "--playbook", "feature", request], {
    cwd: runDir,
    env,
    stdout: "pipe",
    stderr: "pipe",
  })
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() }
}

const hcCalls = () => (existsSync(join(dir, "log")) ? readFileSync(join(dir, "log"), "utf8").trim().split("\n") : [])
const hcRuns = () => hcCalls().filter((c) => c.startsWith("|run "))
const sockets = () => readFileSync(join(dir, "sockets"), "utf8").trim().split("\n")

type Terminal = { address: string; name?: string; where?: string }
const terminals: Terminal[] = []
/** A live terminal; `labels` is what `hc get` shows for it. */
const aTerminal = (t: Terminal, labels: Record<string, string> = {}) => {
  terminals.push(t)
  writeFileSync(join(dir, "terminals.json"), JSON.stringify({ terminals }))
  writeFileSync(join(dir, `get-${t.address}.json`), JSON.stringify({ labels }))
}
/** A live terminal in the Herdr space `space`, whose label is `label`. */
const spaceOpen = (space: string, label: string, address = `t-${space}`) =>
  aTerminal({ address, where: `${space} / 1` }, { "herdr.space": label })

const idOf = (out: string) => /^(T-\d+)/.exec(out)?.[1] ?? ""
const stateOf = (id: string) => join(orqHome, "tasks", id, "STATE")

const claudeFile = () => join(dir, "claude", ".claude.json")
const claudeConfig = () => JSON.parse(readFileSync(claudeFile(), "utf8"))
const agyFile = () => join(agyHome, ".gemini", "antigravity-cli", "settings.json")

beforeEach(() => {
  terminals.length = 0
  dir = mkdtempSync(join(tmpdir(), "orq-herdr-"))
  checkout = join(dir, "proj")
  runDir = join(dir, "run")
  orqHome = join(runDir, ".orq")
  config = join(dir, "config.toml")
  agyHome = join(dir, "agyhome")
  mkdirSync(runDir)
  mkdirSync(agyHome)
  const origin = join(dir, "origin.git")
  sh(["git", "init", "-q", "--bare", "-b", "main", origin], dir)
  sh(["git", "clone", "-q", origin, checkout], dir)
  git(checkout, "commit", "-q", "--allow-empty", "-m", "init")
  git(checkout, "push", "-q", "origin", "main")
  writeFileSync(join(dir, "hc"), FAKE_HC)
  chmodSync(join(dir, "hc"), 0o755)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe("the task session of orq new", () => {
  test("B4: the claude session runs from the folder orq runs in with the worktree added", () => {
    spaceOpen("proj", "sp-proj")
    const r = orqNew(`model = "sonnet"\nadd_dirs = ["/srv/shared"]\n`)
    expect(r.code).toBe(0)
    const id = idOf(r.out)
    const worktree = join(orqHome, "worktrees", "proj", `${id}-add-search`)
    expect(hcRuns()).toEqual([
      `|run --bg --outlive-parent --name orq-${id.toLowerCase()} --label herdr.space=sp-proj --cwd ${runDir} -- ` +
        `env ORQ_TASK=${id} ORQ_STATE=${stateOf(id)} claude --model sonnet --add-dir=${worktree} --add-dir=/srv/shared /orq:feature ${id}`,
    ])
    expect(claudeConfig().projects[runDir].hasTrustDialogAccepted).toBe(true)
    expect(claudeConfig().projects[worktree]).toBeUndefined()
  })

  test("B5: with agy, the session runs agy and trusts the folder orq runs in for agy", () => {
    mkdirSync(join(agyHome, ".gemini", "antigravity-cli"), { recursive: true })
    writeFileSync(agyFile(), JSON.stringify({ theme: "dark", trustedWorkspaces: ["/other"] }))
    spaceOpen("proj", "sp-proj")
    const r = orqNew(`agent = "agy"\nadd_dirs = ["/srv/shared"]\n`)
    expect(r.code).toBe(0)
    const id = idOf(r.out)
    const worktree = join(orqHome, "worktrees", "proj", `${id}-add-search`)
    expect(hcRuns()).toEqual([
      `|run --bg --outlive-parent --name orq-${id.toLowerCase()} --label herdr.space=sp-proj --cwd ${runDir} -- ` +
        `env ORQ_TASK=${id} ORQ_STATE=${stateOf(id)} agy --add-dir ${worktree} --add-dir /srv/shared -i /orq:feature ${id}`,
    ])
    expect(JSON.parse(readFileSync(agyFile(), "utf8"))).toEqual({ theme: "dark", trustedWorkspaces: ["/other", runDir] })
  })

  test("agy settings are created when there are none, and the folder orq runs in is listed once", () => {
    spaceOpen("proj", "sp-proj")
    orqNew(`agent = "agy"\n`)
    orqNew(`agent = "agy"\n`, {}, "Second")
    expect(JSON.parse(readFileSync(agyFile(), "utf8"))).toEqual({ trustedWorkspaces: [runDir] })
  })

  test("agy settings that are not JSON are left as they are, with a warning, and the session starts", () => {
    mkdirSync(join(agyHome, ".gemini", "antigravity-cli"), { recursive: true })
    writeFileSync(agyFile(), "{not json")
    spaceOpen("proj", "sp-proj")
    const r = orqNew(`agent = "agy"\n`)
    expect(r.code).toBe(0)
    expect(r.err).toContain("not valid JSON")
    expect(readFileSync(agyFile(), "utf8")).toBe("{not json")
    expect(hcRuns()).toHaveLength(1)
  })

  test("B7: a space that is not open keeps the task and tells how to start it", () => {
    spaceOpen("home", "sp-home", "t9")
    const r = orqNew()
    expect(r.code).not.toBe(0)
    const id = idOf(r.out)
    expect(id).not.toBe("")
    expect(readFileSync(stateOf(id), "utf8")).toContain("step: new\nstatus: TODO")
    expect(existsSync(join(orqHome, "worktrees", "proj", `${id}-add-search`))).toBe(true)
    expect(r.out + r.err).toContain("Herdr space proj is not open")
    expect(r.out + r.err).toContain(`cd ${runDir} && env ORQ_TASK=${id} ORQ_STATE=${stateOf(id)} claude --model opus`)
    expect(hcRuns()).toEqual([])
  })

  test("the session sandbox wraps the command", () => {
    spaceOpen("proj", "sp-proj")
    orqNew(`sandbox = "fence --"\n`)
    expect(hcRuns()).toEqual([expect.stringMatching(/ -- fence -- env ORQ_TASK=/)])
  })

  test("the session runs in a terminal named after the task, with no parent", () => {
    spaceOpen("proj", "sp-proj")
    const r = orqNew()
    expect(r.out).toMatch(/started orq-t-\d+ in herdr-core \(hc attach orq-t-\d+\)/)
    // no HC_TERMINAL_ID: the session would end with the terminal orq ran in
    expect(hcRuns()).toEqual([expect.stringMatching(/^\|run --bg --outlive-parent --name orq-t-\d+ /)])
  })

  test("the session opens in the space named by herdr_session, not the one orq runs in", () => {
    mkdirSync(join(checkout, ".orqestrai"))
    writeFileSync(join(checkout, ".orqestrai", "config.toml"), 'herdr_session = "meal-prep"\n')
    git(checkout, "add", "-A")
    git(checkout, "commit", "-q", "-m", "config")
    spaceOpen("home", "sp-home", "t9")
    spaceOpen("meal-prep", "sp-meal")
    orqNew()
    expect(hcRuns()).toEqual([expect.stringContaining("--label herdr.space=sp-meal ")])
  })

  test.each([
    ["session", 'session = "meals"\n'],
    ["session wins over herdr_session", 'herdr_session = "old"\nsession = "meals"\n'],
  ])("B6: the project key %s names the space", (_name, config) => {
    mkdirSync(join(checkout, ".orqestrai"))
    writeFileSync(join(checkout, ".orqestrai", "config.toml"), config)
    git(checkout, "add", "-A")
    git(checkout, "commit", "-q", "-m", "config")
    spaceOpen("meals", "sp-meals")
    spaceOpen("old", "sp-old")
    orqNew()
    expect(hcRuns()).toEqual([expect.stringContaining("--label herdr.space=sp-meals ")])
  })

  test("without herdr_session the space is the repo's directory name", () => {
    spaceOpen("home", "sp-home", "t9")
    spaceOpen("proj", "sp-proj")
    orqNew()
    expect(hcRuns()).toEqual([expect.stringContaining("--label herdr.space=sp-proj ")])
  })

  test.each([
    ["hc ls fails", () => writeFileSync(join(dir, "ls-fail"), '{"message":"core unavailable"}'), "core unavailable"],
    [
      "hc get fails",
      () => {
        spaceOpen("proj", "sp-proj")
        writeFileSync(join(dir, "get-fail"), '{"message":"core unavailable"}')
      },
      "core unavailable",
    ],
    ["hc ls prints what orq cannot read", () => writeFileSync(join(dir, "terminals.json"), "not json"), "cannot be read"],
    [
      "a terminal in the space has no label",
      () => aTerminal({ address: "t5", where: "proj / 1" }),
      "terminal t5 in space proj has no herdr.space label",
    ],
  ])("when %s, orq stops with the reason, starts no session and keeps the task", (_name, given, message) => {
    given()
    const r = orqNew()
    expect(r.code).not.toBe(0)
    expect(r.out + r.err).toContain(message)
    expect(hcRuns()).toEqual([])
    expect(readFileSync(stateOf(idOf(r.out)), "utf8")).toContain("status: TODO")
  })

  test("orq inside a Fence task session passes its terminal's socket to hc", () => {
    spaceOpen("proj", "sp-proj")
    orqNew("", { HC_TERMINAL_SOCKET: "/run/x.sock", HC_SOCKET: undefined })
    expect(new Set(sockets())).toEqual(new Set(["/run/x.sock"]))
  })

  test("an HC_SOCKET that is set wins over the terminal's socket", () => {
    spaceOpen("proj", "sp-proj")
    orqNew("", { HC_TERMINAL_SOCKET: "/run/x.sock", HC_SOCKET: "/run/y.sock" })
    expect(new Set(sockets())).toEqual(new Set(["/run/y.sock"]))
  })
})

describe("the trust of the folder orq runs in in Claude's config", () => {
  test("keeps the rest of Claude's config", () => {
    mkdirSync(join(dir, "claude"))
    writeFileSync(claudeFile(), '{"numStartups":3,"projects":{"/a":{"hasTrustDialogAccepted":true,"x":1}}}')
    spaceOpen("proj", "sp-proj")
    orqNew()
    const c = claudeConfig()
    expect(c.projects[runDir].hasTrustDialogAccepted).toBe(true)
    expect(c.numStartups).toBe(3)
    expect(c.projects["/a"]).toEqual({ hasTrustDialogAccepted: true, x: 1 })
  })

  test("creates Claude's config when there is none, readable by its owner only", () => {
    spaceOpen("proj", "sp-proj")
    const old = process.umask(0o002)
    try {
      orqNew()
    } finally {
      process.umask(old)
    }
    expect(claudeConfig().projects[runDir].hasTrustDialogAccepted).toBe(true)
    expect(statSync(claudeFile()).mode & 0o777).toBe(0o600)
  })

  test("keeps the mode of an existing Claude config", () => {
    mkdirSync(join(dir, "claude"))
    writeFileSync(claudeFile(), "{}", { mode: 0o640 })
    chmodSync(claudeFile(), 0o640)
    spaceOpen("proj", "sp-proj")
    orqNew()
    expect(statSync(claudeFile()).mode & 0o777).toBe(0o640)
  })

  test("leaves a Claude config that is not JSON as it is, warns, and starts the session", () => {
    mkdirSync(join(dir, "claude"))
    writeFileSync(claudeFile(), "{not json")
    spaceOpen("proj", "sp-proj")
    const r = orqNew()
    expect(r.code).toBe(0)
    expect(r.err).toContain("not valid JSON")
    expect(readFileSync(claudeFile(), "utf8")).toBe("{not json")
    expect(hcRuns()).toHaveLength(1)
  })

  test("writes a symlinked Claude config at its target and keeps the link", () => {
    mkdirSync(join(dir, "claude"))
    const target = join(dir, "dotfiles.json")
    writeFileSync(target, "{}", { mode: 0o600 })
    symlinkSync(target, claudeFile())
    spaceOpen("proj", "sp-proj")
    orqNew()
    expect(lstatSync(claudeFile()).isSymbolicLink()).toBe(true)
    expect(JSON.parse(readFileSync(target, "utf8")).projects[runDir].hasTrustDialogAccepted).toBe(true)
  })
})
