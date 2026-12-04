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

let dir: string, repo: string, config: string, server: Subprocess

const sh = (cmd: string[], cwd: string) => {
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" })
  if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr.toString()}`)
}

const orq = (args: string[], toml: string, extra: Record<string, string> = {}) => {
  writeFileSync(config, toml)
  const env = { ...process.env, ORQ_CONFIG: config, ORQ_HC: "orq-test-no-hc", ORQ_HOME: join(dir, "orq"), ...extra } as Record<
    string,
    string | undefined
  >
  for (const k of ["ORQ_DATA", "ORQ_SANDBOX", "ORQ_ADD_DIRS", "ORQ_MODEL", "ORQ_HOME_REPO"]) if (!(k in extra)) delete env[k]
  const p = Bun.spawnSync([...ORQ, ...args], { cwd: repo, env, stdout: "pipe", stderr: "pipe" })
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() }
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "orq-config-"))
  repo = join(dir, "proj")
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
      `sandbox = "fence --"\nadd_dirs = ["/srv/home", "~/shared"]\nmodel = "sonnet"\nhome = "${dir}/homerepo"\n[projects]\nproj = "${repo}"\n`,
    )
    expect(r.code).toBe(0)
    expect(r.out).toContain(`cd ${dir}/homerepo && fence -- env ORQ_TASK=T-`)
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
      ORQ_HOME: join(dir, "orq"),
      ORQ_PROJECTS: `proj=${repo}`,
    }
    for (const k of ["ORQ_MODEL", "ORQ_HOME_REPO", "ORQ_SANDBOX", "ORQ_ADD_DIRS"]) delete env[k]
    const p = Bun.spawnSync([...ORQ, "new", "--project", "proj", "--playbook", "feature", "x"], {
      cwd: repo,
      env,
      stdout: "pipe",
      stderr: "pipe",
    })
    expect(p.exitCode).toBe(0)
    expect(p.stdout.toString()).toContain(`cd ${join(homedir(), "Projects", "home")} && env ORQ_TASK=T-`)
    expect(p.stdout.toString()).toContain("claude --model opus")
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

  test("maps [github] repos to the checkout where their tasks start", () => {
    const env = settingsEnv({ github: { repos: { "me/app": "/p/app", "me/lib": "/p/lib" } } })
    expect(env).toEqual({ ORQ_GITHUB_REPOS: "me/app=/p/app,me/lib=/p/lib" })
  })

  test("[github] user is an unknown key", () => {
    expect(() => settingsEnv({ github: { user: "me" } })).toThrow("unknown key github.user")
  })

  test("rejects a key [github] does not know", () => {
    expect(() => settingsEnv({ github: { label: "orq" } })).toThrow("unknown key github.label")
  })
})
