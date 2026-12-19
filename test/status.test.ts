// orq status through the command line: rows, order, the 3-day filter, a broken STATE, the HTML page.
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ORQ } from "./orq.ts"

let dir: string, folder: string, orqHome: string, config: string

const sh = (cmd: string[], cwd: string) => {
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" })
  if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr.toString()}`)
  return p.stdout.toString().trim()
}
const git = (cwd: string, ...args: string[]) => sh(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], cwd)

const env = () => ({ ...process.env, ORQ_CONFIG: config, ORQ_HC: "orq-test-no-hc" })
const orq = (...args: string[]) => {
  const p = Bun.spawnSync([...ORQ, ...args], { cwd: folder, env: env(), stdout: "pipe", stderr: "pipe" })
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() }
}

/** A project with a checkout, registered in the settings. */
const aProject = (name: string) => {
  const origin = join(dir, `${name}-origin.git`)
  const checkout = join(dir, name)
  sh(["git", "init", "-q", "--bare", "-b", "main", origin], dir)
  sh(["git", "clone", "-q", origin, checkout], dir)
  git(checkout, "commit", "-q", "--allow-empty", "-m", "init")
  git(checkout, "push", "-q", "origin", "main")
  writeFileSync(config, `[projects]\n${name} = "${checkout}"\n`)
}

/** A task made by `orq new`; its id is the one printed. */
const aTask = (request: string) => {
  const r = orq("new", "--project", "p", "--playbook", "feature", request)
  expect(r.code).toBe(0)
  return r.out.split(/\s/)[0] ?? ""
}
const stateFile = (id: string) => join(orqHome, "tasks", id, "STATE")
const DAY = 86_400_000

/** Edits STATE the way a playbook does: the status, step and note lines; `ageMs` is how long ago that was. */
const edited = (id: string, to: { status: string; step?: string; note?: string }, ageMs = 0) => {
  const text = readFileSync(stateFile(id), "utf8")
    .replace(/^status: .*$/m, `status: ${to.status}`)
    .replace(/^step: .*$/m, `step: ${to.step ?? "spec"}`)
    .replace(/^note:.*$/m, `note: ${to.note ?? ""}`)
  writeFileSync(stateFile(id), text)
  const t = new Date(Date.now() - ageMs)
  utimesSync(stateFile(id), t, t)
}

/** The task ids in the order the rows print them. */
const order = (out: string) => out.match(/T-\d{4}/g) ?? []

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "orq-status-"))
  folder = join(dir, "folder")
  mkdirSync(folder)
  orqHome = join(folder, ".orq")
  config = join(dir, "config.toml")
  aProject("p")
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** The tasks of B9: T-0100 todo, 101 waiting 1 h, 102 waiting 5 h, 103 blocked, 104 merged 4 days ago, 105 merged now, 106 no STATE. */
const theB9Tasks = () => {
  const ids = ["a todo", "b", "c", "d", "e", "f"].map(aTask)
  edited(ids[1] as string, { status: "WAITING FOR ME", note: "which colour?" }, 3_600_000)
  edited(ids[2] as string, { status: "WAITING FOR ME", note: "ok to merge?" }, 5 * 3_600_000)
  edited(ids[3] as string, { status: "BLOCKED", note: "CI is red" }, 1000)
  edited(ids[4] as string, { status: "MERGED", step: "ship" }, 4 * DAY)
  edited(ids[5] as string, { status: "MERGED", step: "ship" })
  mkdirSync(join(orqHome, "tasks", "T-0106"))
  return ids
}

describe("orq status", () => {
  test("blocked first, then the longest waiting, then the rest by id; old finished tasks are left out; a task with no STATE is a row", () => {
    theB9Tasks()
    const r = orq("status")
    expect(r.err).toBe("")
    expect(r.code).toBe(0)
    // T-0103 blocked; T-0102 waited longer than T-0101; T-0100 todo; T-0105 merged today; T-0106 broken; T-0104 is hidden
    expect(order(r.out)).toEqual(["T-0103", "T-0102", "T-0101", "T-0100", "T-0105", "T-0106"])
    expect(r.out).toContain("CI is red")
    expect(r.out).toContain("ok to merge?")
    expect(r.out).toMatch(/T-0106.*STATE/)
  })

  test("a task folder with an unreadable STATE is a row and the others still show", () => {
    const id = aTask("one")
    const bad = readFileSync(stateFile(id), "utf8").replace(/^status: .*$/m, "status: nonsense")
    mkdirSync(join(orqHome, "tasks", "T-0101"))
    writeFileSync(stateFile("T-0101"), bad)
    const r = orq("status")
    expect(r.code).toBe(0)
    expect(order(r.out)).toEqual(["T-0100", "T-0101"])
    expect(r.out).toMatch(/T-0101.*status "nonsense"/)
  })

  test("B3: run in another folder, it lists no task", () => {
    aTask("one")
    const other = join(dir, "other")
    mkdirSync(other)
    const p = Bun.spawnSync([...ORQ, "status"], { cwd: other, env: env(), stdout: "pipe", stderr: "pipe" })
    expect(p.exitCode).toBe(0)
    expect(order(p.stdout.toString())).toEqual([])
    expect(p.stdout.toString()).toContain("no tasks")
  })

  test("with no tasks it says so", () => {
    const r = orq("status")
    expect(r.code).toBe(0)
    expect(r.out).toContain("no tasks")
  })

  test("--html writes the same rows in the same order to status.html and prints its path", () => {
    theB9Tasks()
    const r = orq("status", "--html")
    expect(r.code).toBe(0)
    const path = join(orqHome, "status.html")
    expect(r.out.trim()).toBe(path)
    const html = readFileSync(path, "utf8")
    expect(order(html)).toEqual(["T-0103", "T-0102", "T-0101", "T-0100", "T-0105", "T-0106"])
    expect(html).toContain("CI is red")
  })

  test("--html escapes the text from STATE", () => {
    const id = aTask("x")
    edited(id, { status: "IN PROGRESS", note: "<script>alert(1)</script> & more" })
    orq("status", "--html")
    const html = readFileSync(join(orqHome, "status.html"), "utf8")
    expect(html).not.toContain("<script>alert")
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &amp; more")
  })
  test("B15: <id> --json gives one task's step, status and note, also a MERGED task older than 3 days", () => {
    const ids = theB9Tasks()
    const old = JSON.parse(orq("status", ids[4] as string, "--json").out)
    expect(old).toMatchObject({ id: "T-0104", project: "p", playbook: "feature", step: "ship", status: "MERGED", note: "" })
    const waiting = orq("status", ids[2] as string, "--json")
    expect(waiting.code).toBe(0)
    expect(JSON.parse(waiting.out)).toMatchObject({ id: "T-0102", step: "spec", status: "WAITING FOR ME", note: "ok to merge?" })
  })

  test("B15: an unknown id exits non-zero, with --json or without", () => {
    aTask("one")
    for (const args of [
      ["status", "T-0999", "--json"],
      ["status", "T-0999"],
    ]) {
      const r = orq(...args)
      expect(r.code).not.toBe(0)
      expect(r.err).toContain("T-0999")
    }
  })

  test("<id> without --json prints that task's row once, even an old MERGED one", () => {
    const ids = theB9Tasks()
    const r = orq("status", ids[4] as string)
    expect(r.code).toBe(0)
    expect(order(r.out)).toEqual(["T-0104"])
  })

  test("--json without an id is refused", () => {
    aTask("one")
    const r = orq("status", "--json")
    expect(r.code).not.toBe(0)
    expect(r.err).toContain("--json")
  })
})
