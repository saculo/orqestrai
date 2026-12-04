// orq through `orq serve`: the CLI has ORQ_SERVER and never opens the state file; the server alone
// has it, in its own ORQ_DATA. The same commands work.
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Subprocess } from "bun"
import { ORQ } from "./orq.ts"
import { startServer } from "./server.ts"

let dir: string, repo: string, socket: string, server: Subprocess

const orq = (args: string[], extra: Record<string, string> = {}) => {
  const env: Record<string, string | undefined> = {
    ...process.env,
    ORQ_DATA: join(dir, "home"),
    ORQ_SERVER: socket,
    ORQ_HC: "orq-test-no-hc",
    ...extra,
  }
  const p = Bun.spawnSync([...ORQ, ...args], { cwd: repo, env, stdout: "pipe", stderr: "pipe" })
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() }
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "orq-remote-"))
  repo = join(dir, "proj")
  socket = join(dir, "orq.sock")
  mkdirSync(repo)
  for (const args of [
    ["init", "-q", "-b", "main"],
    ["commit", "-q", "--allow-empty", "-m", "init"],
  ])
    Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: repo })
  server = await startServer(socket, { ORQ_DATA: join(dir, "server") })
})
afterEach(() => {
  server.kill()
  rmSync(dir, { recursive: true, force: true })
})

describe("orq with ORQ_SERVER", () => {
  test("orq's own errors come back as they are", () => {
    const r = orq(["show", "T-0099"])
    expect(r.code).toBe(1)
    expect(r.err).toBe("orq: no task T-0099\n")
  })

  test("a server that is not running is a clear error", () => {
    server.kill()
    const nothing = join(dir, "nothing.sock")
    const r = orq(["ls"], { ORQ_SERVER: nothing })
    expect(r.code).toBe(1)
    expect(r.err).toContain(`orq: no orq-server at ${nothing}; start it: orq-server`)
  })
})
