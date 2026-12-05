// orq new through the command line, up to the STATE file and the worktree: number claim, worktree, cleanup on failure.
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ORQ } from "./orq.ts"

let dir: string, folder: string, orqHome: string, config: string

/** `folder` is where orq runs; its root is `folder/.orq`. */
const sh = (cmd: string[], cwd: string) => {
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" })
  if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr.toString()}`)
  return p.stdout.toString().trim()
}
const git = (cwd: string, ...args: string[]) => sh(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], cwd)

/** A project: a bare origin and a clone of it, the checkout. */
const aProject = (name: string) => {
  const origin = join(dir, `${name}-origin.git`)
  const checkout = join(dir, name)
  sh(["git", "init", "-q", "--bare", "-b", "main", origin], dir)
  sh(["git", "clone", "-q", origin, checkout], dir)
  git(checkout, "commit", "-q", "--allow-empty", "-m", "init")
  git(checkout, "push", "-q", "origin", "main")
  return { origin, checkout }
}

const settings = (projects: Record<string, string>) =>
  writeFileSync(
    config,
    `[projects]\n${Object.entries(projects)
      .map(([k, v]) => `${k} = "${v}"\n`)
      .join("")}`,
  )

// hc is not installed here: the session is only a command to start by hand (test/herdr.test.ts has the fake hc)
const env = () => ({ ...process.env, ORQ_CONFIG: config, ORQ_HC: "orq-test-no-hc" })

const spawnNew = (args: string[]) => Bun.spawn([...ORQ, "new", ...args], { cwd: folder, env: env(), stdout: "pipe", stderr: "pipe" })

const orqNew = (...args: string[]) => {
  const p = Bun.spawnSync([...ORQ, "new", ...args], { cwd: folder, env: env(), stdout: "pipe", stderr: "pipe" })
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() }
}
const tasks = () => (existsSync(join(orqHome, "tasks")) ? readdirSync(join(orqHome, "tasks")).sort() : [])
const state = (id: string) => readFileSync(join(orqHome, "tasks", id, "STATE"), "utf8")

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "orq-new-"))
  folder = join(dir, "folder")
  mkdirSync(folder)
  orqHome = join(folder, ".orq")
  config = join(dir, "config.toml")
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe("orq new", () => {
  test("B4: ORQ_HOME and ORQ_HOME_REPO have no effect: the task is under the folder orq runs in", () => {
    const p = aProject("p")
    settings({ p: p.checkout })
    const x = join(dir, "x")
    const r = Bun.spawnSync([...ORQ, "new", "--project", "p", "--playbook", "feature", "Add it"], {
      cwd: folder,
      env: { ...env(), ORQ_HOME: x, ORQ_HOME_REPO: join(dir, "y") },
      stdout: "pipe",
      stderr: "pipe",
    })
    expect(r.exitCode).toBe(0)
    expect(tasks()).toEqual(["T-0100"])
    expect(r.stdout.toString()).toContain(`cd ${folder} && env ORQ_TASK=T-0100`)
    expect(existsSync(join(x, "tasks"))).toBe(false)
  })

  test("creates the task's STATE, its worktree on the task branch, and prints the id", () => {
    const p = aProject("p")
    settings({ p: p.checkout })
    const r = orqNew("--project", "p", "--playbook", "feature", "Add dark mode")
    expect(r.err).toBe("")
    expect(r.code).toBe(0)
    expect(r.out).toContain("T-0100")
    const worktree = join(orqHome, "worktrees", "p", "T-0100-add-dark-mode")
    expect(state("T-0100")).toBe(
      [
        "project: p",
        "task: T-0100",
        "playbook: feature",
        "step: new",
        "status: TODO",
        "note:",
        `worktree: ${worktree}`,
        "branch: orq/T-0100-add-dark-mode",
        "",
        "Add dark mode",
        "",
      ].join("\n"),
    )
    expect(git(worktree, "rev-parse", "--abbrev-ref", "HEAD")).toBe("orq/T-0100-add-dark-mode")
  })

  test("numbering starts at T-0100 and continues from the highest task folder", () => {
    const p = aProject("p")
    settings({ p: p.checkout })
    expect(orqNew("--project", "p", "--playbook", "feature", "First").out).toContain("T-0100")
    expect(orqNew("--project", "p", "--playbook", "feature", "Second").out).toContain("T-0101")
    mkdirSync(join(orqHome, "tasks", "T-0142"))
    const r = orqNew("--project", "p", "--playbook", "feature", "Third")
    expect(r.out).toContain("T-0143")
    expect(tasks()).toEqual(["T-0100", "T-0101", "T-0142", "T-0143"])
  })

  test("two launches at the same moment get different task numbers", async () => {
    const p = aProject("p")
    settings({ p: p.checkout })
    const a = spawnNew(["--project", "p", "--playbook", "feature", "Alpha"])
    const b = spawnNew(["--project", "p", "--playbook", "feature", "Beta"])
    expect(await Promise.all([a.exited, b.exited])).toEqual([0, 0])
    const ids = tasks()
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
    for (const id of ids) expect(state(id)).toContain(`task: ${id}\n`)
  })

  test("the worktree has the base as it is on origin now, not as the checkout last fetched it", () => {
    const p = aProject("p")
    settings({ p: p.checkout })
    const other = join(dir, "other")
    sh(["git", "clone", "-q", p.origin, other], dir)
    git(other, "commit", "-q", "--allow-empty", "-m", "pushed later")
    git(other, "push", "-q", "origin", "main")
    const pushed = git(other, "rev-parse", "HEAD")
    expect(orqNew("--project", "p", "--playbook", "feature", "Later").code).toBe(0)
    expect(git(join(orqHome, "worktrees", "p", "T-0100-later"), "rev-parse", "HEAD")).toBe(pushed)
  })

  test("an unknown project fails, names the known ones and creates no task", () => {
    const a = aProject("a")
    const b = aProject("b")
    settings({ a: a.checkout, b: b.checkout })
    const r = orqNew("--project", "c", "--playbook", "feature", "X")
    expect(r.code).not.toBe(0)
    expect(r.err).toContain("a")
    expect(r.err).toContain("b")
    expect(tasks()).toEqual([])
    expect(orqNew("--project", "a", "--playbook", "feature", "X").code).toBe(0) // the same call with a known project works
    expect(tasks()).toEqual(["T-0100"])
  })

  test("a missing --project or --playbook is a usage error", () => {
    const p = aProject("p")
    settings({ p: p.checkout })
    expect(orqNew("--playbook", "feature", "X").code).not.toBe(0)
    expect(orqNew("--project", "p", "X").code).not.toBe(0)
    expect(tasks()).toEqual([])
  })

  test("a worktree that cannot be made fails with git's reason and leaves no task", () => {
    const p = aProject("p")
    settings({ p: p.checkout })
    git(p.checkout, "branch", "orq/T-0100-clash")
    const r = orqNew("--project", "p", "--playbook", "feature", "Clash")
    expect(r.code).not.toBe(0)
    expect(r.err).toContain("already exists")
    expect(tasks()).toEqual([])
  })

  test("a settings file with an unknown agent is refused before anything is made", () => {
    const p = aProject("p")
    writeFileSync(config, `agent = "gemini"\n[projects]\np = "${p.checkout}"\n`)
    const r = orqNew("--project", "p", "--playbook", "feature", "X")
    expect(r.code).not.toBe(0)
    expect(r.err).toContain("agent")
    expect(tasks()).toEqual([])
  })
})
