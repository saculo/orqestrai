// orq's settings file (~/.config/orqestrai/config.toml, or ORQ_CONFIG): each key fills in
// its ORQ_<KEY> variable, and a variable that is set wins.

import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import type { Subprocess } from "bun"
import { settingsEnv } from "../packages/core/src/config/settings.ts"
import { ORQ } from "./orq.ts"
import { startServerOn } from "./server.ts"

let dir: string, repo: string, folder: string, config: string, server: Subprocess

const sh = (cmd: string[], cwd: string) => {
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" })
  if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr.toString()}`)
}

const orq = (args: string[], toml: string, extra: Record<string, string> = {}) => {
  writeFileSync(config, toml)
  const env = { ...process.env, ORQ_CONFIG: config, ORQ_HC: "orq-test-no-hc", ...extra } as Record<string, string | undefined>
  for (const k of ["ORQ_DATA", "ORQ_SANDBOX", "ORQ_ADD_DIRS", "ORQ_MODEL"]) if (!(k in extra)) delete env[k]
  const p = Bun.spawnSync([...ORQ, ...args], { cwd: folder, env, stdout: "pipe", stderr: "pipe" })
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() }
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "orq-config-"))
  repo = join(dir, "proj")
  folder = join(dir, "folder")
  mkdirSync(folder)
  config = join(dir, "config.toml")
  mkdirSync(repo)
  sh(["git", "init", "-q", "-b", "main"], repo)
  sh(["git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "init"], repo)
  server = await startServerOn(join(dir, "data"))
})
afterEach(() => {
  server.kill()
  rmSync(dir, { recursive: true, force: true })
})

describe("the settings file", () => {
  test("the session gets its sandbox, add_dirs and model from the settings file", () => {
    const r = orq(
      ["new", "--project", "proj", "--playbook", "feature", "x"],
      `sandbox = "fence --"\nadd_dirs = ["/srv/home", "~/shared"]\nmodel = "sonnet"\n[projects]\nproj = "${repo}"\n`,
    )
    expect(r.code).toBe(0)
    expect(r.out).toContain(`cd ${folder} && fence -- env ORQ_TASK=T-`)
    expect(r.out).toMatch(/claude --model sonnet \S+ --add-dir=\/srv\/home --add-dir=\S+\/shared /)
    expect(r.out).toContain(`--add-dir=${homedir()}/shared`)
  })

  test("a variable that is set wins over the file", () => {
    const r = orq(["new", "--project", "proj", "--playbook", "feature", "x"], `model = "sonnet"\n[projects]\nproj = "${repo}"\n`, {
      ORQ_MODEL: "haiku",
    })
    expect(r.out).toContain("claude --model haiku")
  })

  test("without the file, orq uses its defaults", () => {
    rmSync(config, { force: true })
    const env: Record<string, string | undefined> = {
      ...process.env,
      ORQ_HC: "orq-test-no-hc",
      ORQ_CONFIG: join(dir, "missing.toml"),
      ORQ_PROJECTS: `proj=${repo}`,
    }
    for (const k of ["ORQ_MODEL", "ORQ_SANDBOX", "ORQ_ADD_DIRS"]) delete env[k]
    const p = Bun.spawnSync([...ORQ, "new", "--project", "proj", "--playbook", "feature", "x"], {
      cwd: folder,
      env,
      stdout: "pipe",
      stderr: "pipe",
    })
    expect(p.exitCode).toBe(0)
    expect(p.stdout.toString()).toContain(`cd ${folder} && env ORQ_TASK=T-`)
    expect(p.stdout.toString()).toContain("claude --model opus")
  })

  test("B5: a `home` key is an unknown key now: orq fails and names it", () => {
    const r = orq(["ls"], `home = "/x"\n`)
    expect(r.code).not.toBe(0)
    expect(r.err).toContain("unknown key home")
  })

  test("rejects a key it does not know, so a typo is not silently ignored", () => {
    const r = orq(["ls"], `sandboxx = "fence --"\n`)
    expect(r.code).not.toBe(0)
    expect(r.err).toContain("sandboxx")
  })

  test("`orq issues` is an unknown command, and [github] user fails as an unknown key", () => {
    expect(orq(["issues"], "").code).not.toBe(0)
    const r = orq(["ls"], `[github]\nuser = "me"\n`)
    expect(r.code).not.toBe(0)
    expect(r.err).toContain("unknown key github.user")
  })

  test("an unknown host is a settings error that names the allowed values", () => {
    const r = orq(["ls"], `host = "tmux"\n`)
    expect(r.code).toBe(2)
    expect(r.err).toContain("herdr")
    expect(r.err).toContain("rex")
  })

  test("rejects a file that is not TOML", () => {
    const r = orq(["ls"], `sandbox = \n`)
    expect(r.code).not.toBe(0)
    expect(r.err).toContain(config)
  })
})

describe("settingsEnv", () => {
  test("maps host and rex, expanding ~/ in the rex path", () => {
    expect(settingsEnv({ host: "rex", rex: "~/bin/rex" })).toEqual({ ORQ_SESSION_HOST: "rex", ORQ_REX: join(homedir(), "bin/rex") })
  })

  test("[slack] is not a setting any more", () => {
    expect(() => settingsEnv({ slack: { user: "U1" } })).toThrow("unknown key slack")
  })

  test("maps [github] repos to the project name their tasks belong to", () => {
    const env = settingsEnv({ github: { repos: { "me/app": "app", "me/lib": "lib" } } })
    expect(env).toEqual({ ORQ_GITHUB_REPOS: "me/app=app,me/lib=lib" })
  })

  test("maps the App id and key of [github] and the task command of [watch], expanding ~/ in the key path", () => {
    const env = settingsEnv({ github: { app_id: 42, app_key: "~/keys/app.pem" }, watch: { orq: "sudo -u orq orq" } })
    expect(env).toEqual({ ORQ_GITHUB_APP_ID: "42", ORQ_GITHUB_APP_KEY: join(homedir(), "keys/app.pem"), ORQ_WATCH_ORQ: "sudo -u orq orq" })
  })

  test("[github] app_id must be a whole number, [watch] knows only orq", () => {
    expect(() => settingsEnv({ github: { app_id: "x" } })).toThrow("github.app_id must be a number")
    expect(() => settingsEnv({ watch: { interval: 5 } })).toThrow("unknown key watch.interval")
  })

  test("[github] user is an unknown key", () => {
    expect(() => settingsEnv({ github: { user: "me" } })).toThrow("unknown key github.user")
  })

  test("rejects a key [github] does not know", () => {
    expect(() => settingsEnv({ github: { label: "orq" } })).toThrow("unknown key github.label")
  })
})

const READ_CONFIG = `
  import { Effect, Option } from "effect"
  import { OrqConfig } from "./src/config/config.ts"
  import { loadSettings } from "./src/config/settings.ts"
  const bad = loadSettings()
  if (bad) { console.log(JSON.stringify({ bad })); process.exit(0) }
  const c = await Effect.runPromise(Effect.provide(OrqConfig.use((c) => Effect.succeed(c)), OrqConfig.layer))
  console.log(JSON.stringify({ host: Option.getOrNull(c.sessionHost), agent: Option.getOrNull(c.agent), inHerdr: c.inHerdr, inRex: c.inRex }))`

/** Loads `toml` as the settings file with `env` set by hand, in a process of the core package, and reads config. */
const configWith = (toml: string | null, env: Record<string, string> = {}) => {
  if (toml === null) rmSync(config, { force: true })
  else writeFileSync(config, toml)
  const clean: Record<string, string | undefined> = { ...process.env }
  for (const k of ["ORQ_SESSION_HOST", "ORQ_AGENT", "HC_TERMINAL_ID", "REX_BLOCK", "REX_SESSION"]) delete clean[k]
  const p = Bun.spawnSync([process.execPath, "-e", READ_CONFIG], {
    cwd: join(import.meta.dir, "..", "packages", "core"),
    env: { ...clean, ORQ_CONFIG: config, ...env },
    stdout: "pipe",
    stderr: "pipe",
  })
  if (p.exitCode !== 0) throw new Error(p.stderr.toString())
  return JSON.parse(p.stdout.toString()) as { bad?: string; host: string | null; agent: string | null; inHerdr: boolean; inRex: boolean }
}

describe("host and agent in config", () => {
  test("the settings file's host and agent reach config", () => {
    const c = configWith(`host = "rex"\nagent = "agy"\n`)
    expect([c.host, c.agent]).toEqual(["rex", "agy"])
  })

  test("ORQ_SESSION_HOST and ORQ_AGENT set by hand do not override the file", () => {
    const c = configWith(`host = "herdr"\nagent = "claude"\n`, { ORQ_SESSION_HOST: "rex", ORQ_AGENT: "agy" })
    expect([c.host, c.agent]).toEqual(["herdr", "claude"])
  })

  test("without host and agent in the file, the variables set by hand do not reach config", () => {
    const c = configWith("", { ORQ_SESSION_HOST: "rex", ORQ_AGENT: "agy" })
    expect([c.host, c.agent]).toEqual([null, null])
  })

  test("without a settings file, the variables set by hand do not reach config", () => {
    const c = configWith(null, { ORQ_SESSION_HOST: "rex", ORQ_AGENT: "agy" })
    expect([c.host, c.agent]).toEqual([null, null])
  })

  test("a bad host in the file is still an error", () => {
    expect(configWith(`host = "tmux"\n`).bad).toContain("host must be one of herdr, rex")
  })
})

describe("terminal markers in config", () => {
  test("HC_TERMINAL_ID marks a Herdr terminal", () => {
    const c = configWith("", { HC_TERMINAL_ID: "t1" })
    expect([c.inHerdr, c.inRex]).toEqual([true, false])
  })

  test("REX_BLOCK or REX_SESSION marks a Rex terminal", () => {
    expect(configWith("", { REX_BLOCK: "b1" }).inRex).toBe(true)
    expect(configWith("", { REX_SESSION: "s1" }).inRex).toBe(true)
  })

  test("empty markers and no markers mean no terminal", () => {
    const c = configWith("", { HC_TERMINAL_ID: "", REX_BLOCK: "" })
    expect([c.inHerdr, c.inRex]).toEqual([false, false])
  })
})
