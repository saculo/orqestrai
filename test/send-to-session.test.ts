// orq send to a task's session through the fake hc and the fake rex; orq status <id> --json.
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { FAKE_REX } from "./fake-rex"
import { ORQ } from "./orq"

const FAKE_HC = `#!/usr/bin/env bash
printf '%s|%s\\n' "\${HC_TERMINAL_ID:-}" "$*" >> "$FAKE_HC_DIR/log"
case "$1" in
  ls)  cat "$FAKE_HC_DIR/terminals.json" 2>/dev/null || echo '{"terminals":[]}' ;;
  get) cat "$FAKE_HC_DIR/get-$2.json" 2>/dev/null || exit 1 ;;
  send) if [ -f "$FAKE_HC_DIR/send-fail" ]; then cat "$FAKE_HC_DIR/send-fail" >&2; exit 1; fi ;;
esac
`
describe("orq send and orq status <id>", () => {
  let T: string
  const env = () => ({
    ...process.env,
    ORQ_CONFIG: join(T, "config.toml"),
    HOME: join(T, "userhome"),
    CLAUDE_CONFIG_DIR: join(T, "claude"),
    ORQ_HC: join(T, "hc"),
    FAKE_HC_DIR: T,
    ORQ_REX: join(T, "rex"),
    FAKE_REX_DIR: T,
  })
  const orq = (...a: string[]) => {
    const r = Bun.spawnSync(ORQ.concat(a), { cwd: T, env: env() })
    return { code: r.exitCode, out: r.stdout.toString() + r.stderr.toString() }
  }
  const log = (f: string) => (existsSync(join(T, f)) ? readFileSync(join(T, f), "utf8").split("\n") : [])
  const git = (...a: string[]) => Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...a])

  beforeEach(() => {
    T = mkdtempSync(join(tmpdir(), "orq-s-"))
    Bun.spawnSync(["mkdir", "-p", join(T, "userhome")])
    git("init", "-q", "--bare", "-b", "main", join(T, "origin.git"))
    git("init", "-q", "-b", "main", join(T, "proj"))
    git("-C", join(T, "proj"), "commit", "-q", "--allow-empty", "-m", "init")
    git("-C", join(T, "proj"), "remote", "add", "origin", join(T, "origin.git"))
    git("-C", join(T, "proj"), "push", "-q", "origin", "main")
    writeFileSync(join(T, "hc"), FAKE_HC, { mode: 0o755 })
    writeFileSync(join(T, "rex"), FAKE_REX, { mode: 0o755 })
    writeFileSync(join(T, "terminals.json"), JSON.stringify({ terminals: [{ address: "t1", where: "proj / 1" }] }))
    writeFileSync(join(T, "get-t1.json"), JSON.stringify({ labels: { "herdr.space": "sp-proj" } }))
    writeFileSync(join(T, "config.toml"), `[projects]\nproj = "${T}/proj"\n`)
  })
  afterEach(() => rmSync(T, { recursive: true, force: true }))

  test("AC5: send to a stopped task resumes its session, then sends the text", () => {
    expect(orq("new", "--project", "proj", "--playbook", "feature", "do a thing").code).toBe(0)
    const r = orq("send", "T-0100", "hello there")
    expect(r.code).toBe(0)
    const l = log("log")
    const runs = l.filter((x) => x.includes("|run --bg"))
    expect(runs.length).toBe(2)
    expect(l.at(-2)).toBe("|send orq-t-0100 hello there")
    expect(l.findIndex((x) => x.includes("|send "))).toBeGreaterThan(l.findLastIndex((x) => x.includes("|run --bg")))
  })

  test("AC5 AC7: send to a merged task sends nothing and says why; a failed send says the reason", () => {
    orq("new", "--project", "proj", "--playbook", "feature", "do a thing")
    writeFileSync(join(T, "send-fail"), "terminal exploded")
    const failed = orq("send", "T-0100", "x")
    expect(failed.code).not.toBe(0)
    expect(failed.out).toContain("terminal exploded")
    rmSync(join(T, "send-fail"))
    const f = join(T, ".orq/tasks/T-0100/STATE")
    writeFileSync(f, readFileSync(f, "utf8").replace("status: TODO", "status: MERGED"))
    const before = log("log").length
    const r = orq("send", "T-0100", "late")
    expect(r.code).not.toBe(0)
    expect(r.out).toMatch(/MERGED/)
    expect(log("log").length).toBe(before)
    expect(log("log").some((x) => x.includes("late"))).toBe(false)
  })

  test("AC5: send through rex to a stopped task resumes it in rex, then sends", () => {
    writeFileSync(join(T, "config.toml"), `host = "rex"\n[projects]\nproj = "${T}/proj"\n`)
    const n = orq("new", "--project", "proj", "--playbook", "feature", "do a thing")
    expect(n.code).toBe(0)
    // running: sent at once, no second window
    expect(orq("send", "T-0100", "hello running").code).toBe(0)
    expect(log("log").filter((x) => x.startsWith("window new")).length).toBe(1)
    expect(log("log").some((x) => x.includes("hello running"))).toBe(true)
    // stopped: the window is gone
    writeFileSync(join(T, "windows-session_proj.json"), JSON.stringify({ session_id: "session:proj", label: "proj", windows: [] }))
    const r = orq("send", "T-0100", "hello rex")
    expect(r.code).toBe(0)
    const l = log("log")
    expect(l.some((x) => x.includes("hello rex"))).toBe(true)
    expect(l.filter((x) => x.startsWith("window new")).length).toBe(2)
    expect(l.findIndex((x) => x.includes("hello rex"))).toBeGreaterThan(l.findLastIndex((x) => x.startsWith("window new")))
  })

  test("AC6: status <id> --json shows one task", () => {
    orq("new", "--project", "proj", "--playbook", "feature", "do a thing")
    const r = Bun.spawnSync(ORQ.concat(["status", "T-0100", "--json"]), { cwd: T, env: env() })
    expect(r.exitCode).toBe(0)
    const j = JSON.parse(r.stdout.toString())
    const one = Array.isArray(j) ? j : [j]
    expect(one.length).toBe(1)
    expect(JSON.stringify(one[0])).toContain("T-0100")
    expect(JSON.stringify(one[0])).toContain("TODO")
  })
})
