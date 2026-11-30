// `orq set-request`: a backlog task's request replaces its title, branch and REQUEST.md; a started task keeps it.
// The CLI always goes through orq-server: the default socket for most tests, a TCP address for the last.
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Subprocess } from "bun"
import { ORQ } from "./orq.ts"
import { startServer, startServerOn } from "./server.ts"

let dir: string, repo: string, server: Subprocess | undefined

const orq = (args: string[], extra: Record<string, string> = {}) => {
  const env: Record<string, string | undefined> = { ...process.env, ORQ_DATA: join(dir, "home"), ORQ_HC: "orq-test-no-hc", ...extra }
  const p = Bun.spawnSync([...ORQ, ...args], { cwd: repo, env, stdout: "pipe", stderr: "pipe" })
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() }
}

/** The task as `orq show` prints it: a field's value, and the event lines (after the blank line). */
const shown = (id: string, extra: Record<string, string> = {}) => {
  const out = orq(["show", id], extra).out
  const field = (name: string) => new RegExp(`^\\s*${name} = (.*)$`, "m").exec(out)?.[1]
  return { field, events: out.split("\n\n").slice(1).join("\n\n"), all: out }
}
/** What the server holds as the task's REQUEST.md (the copy the dashboard shows). */
const storedRequest = async (id: string, unix = join(dir, "home", "orq.sock")) => {
  const res = await fetch(`http://orq/tasks/${id}/copy?path=REQUEST.md`, { unix } as RequestInit)
  return Buffer.from((await res.json()) as string, "base64").toString("utf8")
}
const worktreeRequest = (id: string, extra: Record<string, string> = {}) =>
  join(shown(id, extra).field("worktree") ?? "", ".orqestrai", "tasks", id, "REQUEST.md")

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "orq-set-request-"))
  repo = join(dir, "proj")
  mkdirSync(repo)
  for (const args of [
    ["init", "-q", "-b", "main"],
    ["commit", "-q", "--allow-empty", "-m", "init"],
  ])
    Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: repo })
  server = await startServerOn(join(dir, "home"))
})
afterEach(() => {
  server?.kill()
  rmSync(dir, { recursive: true, force: true })
})

describe("orq set-request", () => {
  test("B1: a backlog task gets a new request: title, branch, request event, REQUEST.md", async () => {
    expect(orq(["new", "Old request"]).code).toBe(0)
    const before = await storedRequest("T-0001")
    const created = /\ncreated: (.*)\n/.exec(before)?.[1]

    const r = orq(["set-request", "T-0001", "New request"])
    expect(r.code).toBe(0)
    const task = shown("T-0001")
    expect(task.field("title")).toBe("New request")
    expect(task.field("branch")).toBe("orq/T-0001-new-request")
    expect(task.events).toMatch(/^.*\brequest +orq\/T-0001-new-request: New request$/m)

    expect(orq(["start", "T-0001"]).code).toBe(0)
    const body = readFileSync(worktreeRequest("T-0001"), "utf8")
    expect(body.split("\n")[0]).toBe("---")
    expect(body).toContain(`\nid: T-0001\ncreated: ${created}\n---\n`)
    expect(body.endsWith("\n\nNew request\n")).toBe(true)
    expect(body).not.toContain("Old request")
  })

  test("B2: a started task keeps its request and the error names the worktree REQUEST.md", async () => {
    orq(["new", "Old request"])
    orq(["start", "T-0001"])
    const before = shown("T-0001")
    const stored = await storedRequest("T-0001")

    const r = orq(["set-request", "T-0001", "x"])
    expect(r.code).not.toBe(0)
    expect(r.err).toContain(worktreeRequest("T-0001"))
    const after = shown("T-0001")
    expect(after.field("title")).toBe("Old request")
    expect(after.field("branch")).toBe("orq/T-0001-old-request")
    expect(after.events).toBe(before.events)
    expect(await storedRequest("T-0001")).toBe(stored)
  })

  test("B3: an unknown task fails with no task", () => {
    const r = orq(["set-request", "T-0099", "x"])
    expect(r.code).not.toBe(0)
    expect(r.err).toContain("no task T-0099")
  })

  test("B4: the same over a TCP address: replaced when backlog, refused when started or unknown", async () => {
    const port = 20_000 + Math.floor(Math.random() * 20_000)
    const tcp = await startServer(port, { ORQ_DATA: join(dir, "server-tcp") })
    const via = { ORQ_SERVER: `http://127.0.0.1:${port}` }
    try {
      expect(orq(["new", "Old"], via).code).toBe(0)
      expect(orq(["set-request", "T-0001", "New"], via).code).toBe(0)
      expect(shown("T-0001", via).field("branch")).toBe("orq/T-0001-new")

      expect(orq(["start", "T-0001"], via).code).toBe(0)
      const before = shown("T-0001", via)
      const r = orq(["set-request", "T-0001", "x"], via)
      expect(r.code).not.toBe(0)
      expect(r.err).toContain(worktreeRequest("T-0001", via))
      const after = shown("T-0001", via)
      expect(after.field("title")).toBe("New")
      expect(after.events).toBe(before.events)

      expect(orq(["set-request", "T-0099", "x"], via).err).toContain("no task T-0099")
    } finally {
      tcp.kill()
    }
  })
})
