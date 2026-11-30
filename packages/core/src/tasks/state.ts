// orq's state service (tasks). With ORQ_SERVER set the CLI goes through the server
// (client.ts) and never opens the file; without it, it opens $ORQ_DATA/state.db. The server
// always opens the file (Direct).
import { Config, Effect, Layer, Option } from "effect"
import type { OrqConfig } from "../config/config.ts"
import { Database } from "./adapters/sqlite/sqlite.ts"
import { SqliteTaskStore } from "./adapters/sqlite/store.ts"
import { Remote } from "./client.ts"
import type { OrqError } from "./domain.ts"
import type { TaskStore } from "./store.ts"

/** TaskStore on the open, migrated SQLite file. The server always uses this one. */
export const Direct = SqliteTaskStore.pipe(Layer.provideMerge(Database))

export const State = Layer.unwrap(
  Config.String("ORQ_SERVER").pipe(
    Config.option,
    Effect.map((server): Layer.Layer<TaskStore, OrqError | Config.ConfigError, OrqConfig> => (Option.isSome(server) ? Remote : Direct)),
  ),
)
