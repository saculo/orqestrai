// The dashboard, as a browser gets it from `orq serve`: the page and its bundle, the board, a
// task's files and evidence.
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Subprocess } from "bun"
import { startServer } from "./server.ts"

let dir: string, repo: string, socket: string, server: Subprocess, url: string

const get = (path: string) => fetch(`${url}${path}`)

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "orq-dashboard-"))
  repo = join(dir, "proj")
  socket = join(dir, "orq.sock")
  mkdirSync(repo)
  for (const args of [
    ["init", "-q", "-b", "main"],
    ["commit", "-q", "--allow-empty", "-m", "init"],
  ])
    Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: repo })
  const port = 20_000 + Math.floor(Math.random() * 20_000)
  // one server, on the socket (the sessions) and a TCP port (the browser) at once
  server = await startServer(socket, { ORQ_DATA: join(dir, "server") }, port)
  url = `http://127.0.0.1:${port}`
})

afterAll(() => {
  server.kill()
  rmSync(dir, { recursive: true, force: true })
})

describe("the dashboard", () => {
  test("/ is the page, and its bundled script and styles load (from any working directory)", async () => {
    const page = await (await get("/")).text()
    expect(page).toContain('<div id="root"></div>')
    // "/chunk-….js" from the source, "./chunk-….js" from the compiled binary
    const assets = [...page.matchAll(/(?:src|href)="\.?(\/[^"]+\.(?:js|css))"/g)].map((m) => m[1] ?? "")
    expect(assets.length).toBe(2)
    for (const asset of assets) {
      const r = await get(asset)
      expect(r.status).toBe(200)
      expect((await r.text()).length).toBeGreaterThan(1000)
    }
  })

  test("a relative ORQ_DATA is the server's own working directory's, though it serves the page from elsewhere", async () => {
    const other = await startServer(join(dir, "other.sock"), { ORQ_DATA: "relative-data" }, undefined, dir)
    other.kill()
    expect(existsSync(join(dir, "relative-data", "state.db"))).toBe(true)
  })
})
