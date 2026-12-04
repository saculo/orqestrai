// orq's settings file (~/.config/orqestrai/config.toml, or ORQ_CONFIG): each key fills in
// its ORQ_<KEY> variable, and a variable that is set wins.

import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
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
  const env = { ...process.env, ORQ_CONFIG: config, ORQ_HC: "orq-test-no-hc", ...extra } as Record<string, string | undefined>
  for (const k of ["ORQ_DATA", "ORQ_SANDBOX", "ORQ_ADD_DIRS", "ORQ_MODEL"]) if (!(k in extra)) delete env[k]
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

  test("rejects a file that is not TOML", () => {
    const r = orq(["ls"], `sandbox = \n`)
    expect(r.code).not.toBe(0)
    expect(r.err).toContain(config)
  })
})

describe("settingsEnv", () => {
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
