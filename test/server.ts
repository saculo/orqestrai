// orq-server for a test, with its own ORQ_DATA, so the orq runs under test reach the state only
// through the server. On its default socket <data>/orq.sock (`startServerOn`, one machine), on another
// Unix socket, or on a TCP address (the server on another machine).
import { join } from "node:path"
import type { Subprocess } from "bun"
import { ORQ_SERVER } from "./orq.ts"

/** orq-server started with no flags on `data` (ORQ_DATA): it listens on <data>/orq.sock, where `orq` looks with no `server` setting. */
export const startServerOn = (data: string, env: Record<string, string> = {}): Promise<Subprocess> =>
  startServer(undefined, { ORQ_DATA: data, ...env })

/** Where to listen: a socket path, or a port on 127.0.0.1; with `alsoPort`, a socket and that port; none: the default socket. */
export const startServer = async (
  at: string | number | undefined,
  env: Record<string, string>,
  alsoPort?: number,
  cwd?: string,
  triggerPort?: number,
): Promise<Subprocess> => {
  const flags = [
    ...(at === undefined ? [] : typeof at === "string" ? ["--socket", at] : ["--host", "127.0.0.1", "--port", String(at)]),
    ...(alsoPort === undefined ? [] : ["--host", "127.0.0.1", "--port", String(alsoPort)]),
    ...(triggerPort === undefined ? [] : ["--trigger-port", String(triggerPort)]),
  ]
  const unix = at === undefined ? join(env.ORQ_DATA ?? "", "orq.sock") : typeof at === "string" ? at : undefined
  const ping = unix !== undefined ? () => fetch("http://orq/tasks", { unix } as RequestInit) : () => fetch(`http://127.0.0.1:${at}/tasks`)
  const server = Bun.spawn([...ORQ_SERVER, ...flags], {
    ...(cwd === undefined ? {} : { cwd }),
    env: { ...process.env, ...env },
    stdout: "ignore",
    stderr: "pipe",
  })
  for (let i = 0; i < 100; i++) {
    const up = await ping().then(
      (r) => r.ok,
      () => false,
    )
    if (up) return server
    await Bun.sleep(100)
  }
  server.kill()
  throw new Error(`orq-server did not start: ${await new Response(server.stderr).text()}`)
}
