// The state service of orq-server: TaskStore on the open, migrated SQLite file. Only orq-server
// uses it; the CLI reaches the state through the server (client.ts).
import { Layer } from "effect"
import { Database } from "./adapters/sqlite/sqlite.ts"
import { SqliteTaskStore } from "./adapters/sqlite/store.ts"

export const Direct = SqliteTaskStore.pipe(Layer.provideMerge(Database))
