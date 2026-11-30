// The CLI's orq-server client: the TaskStore operations over HTTP, and `orq watch`'s start stream
// (GET /starts). The server setting (ORQ_SERVER) is orq-server's Unix socket path (default
// <data>/orq.sock) or its URL (http://127.0.0.1:7420). `orq` never opens the state file; a server
// that is not there is "no orq-server at <path>; start it: orq-server".
import { Context, Effect, Layer } from "effect"
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http"
import { HttpApiClient } from "effect/http-api"
import { OrqConfig } from "../config/config.ts"
import { OrqApi } from "./api.ts"
import { OrqError } from "./domain.ts"
import { TaskStore } from "./store.ts"

class Client extends Context.Service<Client, HttpApiClient.ForApi<typeof OrqApi>>()("orq/Client") {}

/** Bun's fetch takes `unix`; Effect's `RequestInit` type does not know it. */
interface UnixRequestInit extends RequestInit {
  unix?: string
}

/** A socket path goes in Bun's `unix` fetch option; the URL is then only a placeholder. */
const client = Layer.unwrap(
  Effect.gen(function* () {
    const { server } = yield* OrqConfig
    const socket = server.startsWith("/")
    const init: UnixRequestInit = { unix: server }
    const http = socket
      ? FetchHttpClient.layer.pipe(Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, init)))
      : FetchHttpClient.layer
    return Layer.effect(
      Client,
      HttpApiClient.make(OrqApi, {
        transformClient: HttpClient.mapRequest(HttpClientRequest.prependUrl(socket ? "http://orq" : server)),
      }),
    ).pipe(Layer.provide(http))
  }),
)

/** Nothing answers at the socket or address: the socket file is missing, or the connection is refused. */
const cannotConnect = (e: unknown): boolean => {
  const seen = new Set<unknown>()
  for (let x = e; typeof x === "object" && x !== null && !seen.has(x); x = Reflect.get(x, "cause")) {
    seen.add(x)
    const code: unknown = Reflect.get(x, "code")
    const message: unknown = Reflect.get(x, "message")
    if (typeof code === "string" && /^(ENOENT|ECONNREFUSED|ConnectionRefused|FailedToOpenSocket)$/.test(code)) return true
    if (typeof message === "string" && /unable to connect|ConnectionRefused|ECONNREFUSED|ENOENT|FailedToOpenSocket/i.test(message))
      return true
  }
  return false
}

const failure = (server: string, e: { readonly message: string }) =>
  new OrqError({
    message: cannotConnect(e) ? `no orq-server at ${server}; start it: orq-server` : `orq server: ${e.message}`,
  })

/** orq's own errors pass through; a server that cannot be reached is an OrqError too. */
const caller =
  (server: string) =>
  <A, E extends { readonly message: string }, R>(self: Effect.Effect<A, E, R>) =>
    Effect.mapError(self, (e) => (e instanceof OrqError ? e : failure(server, e)))

const db = Layer.effect(
  TaskStore,
  Effect.gen(function* () {
    const { tasks } = yield* Client
    const call = caller((yield* OrqConfig).server)
    return TaskStore.of({
      create: (task) => call(tasks.create({ payload: task })),
      start: (id, repo, worktree) => call(tasks.start({ params: { id }, payload: { repo, worktree } })),
      unstart: (id, worktree) => call(tasks.unstart({ params: { id }, payload: { worktree } })),
      addFromIssue: (issue) => call(tasks.addFromIssue({ payload: issue })),
      remove: (id) => call(tasks.remove({ params: { id } })),
      get: (id) => call(tasks.get({ params: { id } })),
      list: call(tasks.list()),
      setState: (id, step, status, note, message) =>
        call(tasks.setState({ params: { id }, payload: { step, status, note, ...(message === undefined ? {} : { message }) } })),
      events: (id, limit) => call(tasks.events({ params: { id }, query: { limit } })),
      link: (id, kind, ref, role) => call(tasks.link({ params: { id }, payload: { kind, ref, role } })),
      links: (id) => call(tasks.links({ params: { id } })),
      findLink: (kind, ref) => call(tasks.findLink({ query: { kind, ref } })),
      setType: (id, playbook) => call(tasks.setPlaybook({ params: { id }, payload: { playbook } })),
      setRequest: (id, request) => call(tasks.setRequest({ params: { id }, payload: { request } })),
      now: (id) => call(tasks.now({ params: { id } })),
      fileSums: (id) => call(tasks.fileSums({ params: { id } })),
      putFiles: (id, put, keep) => call(tasks.putFiles({ params: { id }, payload: { put, keep } })),
      file: (id, path) => call(tasks.file({ params: { id }, query: { path } })),
    })
  }),
)

/** The TaskStore operations, served by orq-server. */
export const Remote = db.pipe(Layer.provide(client))

/** Opens `orq watch`'s start stream (GET /starts, Server-Sent Events) on orq-server. */
export const openStarts = Effect.gen(function* () {
  const { server } = yield* OrqConfig
  return yield* Effect.tryPromise({
    try: async () => {
      const socket = server.startsWith("/")
      const url = `${socket ? "http://orq" : server.replace(/\/+$/, "")}/starts`
      const res = await fetch(url, socket ? { unix: server } : {})
      if (!res.ok || !res.body) throw new Error(`the server answered ${res.status}`)
      return res.body.getReader()
    },
    catch: (e) => failure(server, { message: e instanceof Error ? e.message : String(e), ...(e instanceof Error ? { cause: e } : {}) }),
  })
})
