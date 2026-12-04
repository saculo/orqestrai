// orq through its seam: the command line. Each test gets a fresh repo and ORQ_DATA.

import { Database } from "bun:sqlite"
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Subprocess } from "bun"
import { ORQ } from "./orq.ts"
import { startServerOn } from "./server.ts"

let dir: string, repo: string, home: string, server: Subprocess

const sh = (cmd: string[], cwd: string) => {
  const p = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" })
  if (p.exitCode !== 0) throw new Error(`${cmd.join(" ")}: ${p.stderr.toString()}`)
  return p.stdout.toString().trim()
}

const orq = (args: string[], cwd = repo, extra: Record<string, string> = {}) => {
  const env = { ...process.env, ORQ_DATA: home, ORQ_HC: "orq-test-no-hc", ...extra } as Record<string, string | undefined>
  if (!("ORQ_SANDBOX" in extra)) delete env.ORQ_SANDBOX
  const p = Bun.spawnSync([...ORQ, ...args], { cwd, env, stdout: "pipe", stderr: "pipe" })
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() }
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "orq-test-"))
  repo = join(dir, "proj")
  home = join(dir, "home")
  mkdirSync(repo)
  sh(["git", "init", "-q", "-b", "main"], repo)
  sh(["git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "init"], repo)
  server = await startServerOn(home)
})
afterEach(() => {
  server.kill()
  rmSync(dir, { recursive: true, force: true })
})

describe("orq --version", () => {
  test("prints the version of this release", () => {
    expect(orq(["--version"]).out.trim()).toBe("orq v0.10.0")
  })
})

describe("orq set-state", () => {
  test("B7: a state file from before the research step keeps its tasks, events and files", async () => {
    // Given a state file built by migrations 0001-0004 only (run by a script in the core package, where effect resolves).
    server.kill()
    await server.exited
    for (const f of ["state.db", "state.db-wal", "state.db-shm"]) rmSync(join(home, f), { force: true })
    const script = `
      import { SqliteClient } from "@effect/sql-sqlite-bun"
      import { Effect, Layer } from "effect"
      import * as Migrator from "effect/sql/Migrator"
      import { SqlClient } from "effect/sql/SqlClient"
      import * as Reactivity from "effect/reactivity/Reactivity"
      import m1 from "./src/tasks/adapters/sqlite/migrations/0001_init.ts"
      import m2 from "./src/tasks/adapters/sqlite/migrations/0002_files.ts"
      import m3 from "./src/tasks/adapters/sqlite/migrations/0003_source.ts"
      import m4 from "./src/tasks/adapters/sqlite/migrations/0004_backlog.ts"
      const earlier = { "0001_init": m1, "0002_files": m2, "0003_source": m3, "0004_backlog": m4 }
      await Effect.runPromise(
        Effect.gen(function* () {
          yield* Migrator.make({})({ loader: Migrator.fromRecord(earlier), table: "orq_migrations" })
          const sql = yield* SqlClient
          for (const [i, step] of ["triage", "plan", "impl", "verify", "learn", "ship"].entries()) {
            const id = "T-000" + (i + 1)
            yield* sql\`INSERT INTO tasks (id, repo, title, branch, worktree, step, status) VALUES (\${id}, '/r', \${"task " + step}, 'b', '/w', \${step}, 'IN PROGRESS')\`
            yield* sql\`INSERT INTO events (task_id, kind, detail) VALUES (\${id}, 'note', \${"event of " + id})\`
            yield* sql\`INSERT INTO task_files (task_id, path, sha256, content) VALUES (\${id}, 'SPEC.md', 'x', \${new TextEncoder().encode("spec")})\`
          }
        }).pipe(Effect.provide(Layer.provideMerge(SqliteClient.layer({ filename: process.argv[1] }), Reactivity.layer)), Effect.scoped),
      )`
    const built = Bun.spawnSync([process.execPath, "-e", script, join(home, "state.db")], {
      cwd: join(import.meta.dir, "..", "packages", "core"),
      stdout: "pipe",
      stderr: "pipe",
    })
    if (built.exitCode !== 0) throw new Error(built.stderr.toString())
    // When orq-server opens it and orq ls runs.
    server = await startServerOn(home)
    const listed = orq(["ls"])
    // Then every task, event and file is still there, and research is accepted.
    expect(listed.code).toBe(0)
    for (const step of ["triage", "plan", "impl", "verify", "learn", "ship"]) expect(listed.out).toContain(`task ${step}`)
    expect(orq(["show", "T-0003"]).out).toContain("event of T-0003")
    // No command prints the stored files: read them back from the migrated file.
    const db = new Database(join(home, "state.db"), { readonly: true })
    expect(db.query("SELECT task_id FROM task_files ORDER BY task_id").all()).toHaveLength(6)
    db.close()
    expect(orq(["set-state", "T-0001", "research", "TODO"]).code).toBe(0)
  })

  test("rejects an unknown task", () => {
    const r = orq(["set-state", "T-0099", "plan", "TODO"])
    expect(r.code).toBe(1)
    expect(r.err).toContain("orq: no task T-0099")
  })
})

test("B3: without an orq-server, a command that needs the state says how to start it and makes no state file; orq init works", () => {
  const empty = join(dir, "empty")
  const r = orq(["ls"], repo, { ORQ_DATA: empty })
  expect(r.code).not.toBe(0)
  expect(r.err).toContain(`no orq-server at ${join(empty, "orq.sock")}; start it: orq-server`)
  expect(existsSync(join(empty, "state.db"))).toBe(false)
  expect(orq(["init"], repo, { ORQ_DATA: empty }).code).toBe(0)
  expect(existsSync(join(empty, "state.db"))).toBe(false)
})
