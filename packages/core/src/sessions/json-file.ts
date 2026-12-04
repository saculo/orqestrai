// Edits a harness's JSON config file (Claude's .claude.json, agy's settings.json) with care: the user's
// file is never clobbered. A file that is not a JSON object is left alone with a warning, a write goes
// through a temp file and a rename, the file keeps its mode (a new one is owner-only, it may hold account
// data), and a symlink is edited at its target so the link stays.
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import { Console, Effect } from "effect"

export type Json = Record<string, unknown>
export const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v)

/** The config at `file`: `{}` when there is none and `create` is set, a warning when it is not a JSON object,
 * undefined when there is nothing to edit. `consequence` ends the warning: what the user will see. */
const load = (file: string, create: boolean, consequence: string): { config: Json } | { warning: string } | undefined => {
  if (!existsSync(file)) return create ? { config: {} } : undefined
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"))
    if (!isObject(parsed)) throw new Error("not a JSON object")
    return { config: parsed }
  } catch {
    return { warning: `orq: ${file} is not valid JSON, left as it is; ${consequence}` }
  }
}

/** Writes the config through a temp file and a rename. Returns a warning when it cannot. */
const store = (file: string, config: Json): string | undefined => {
  const tmp = join(dirname(file), `.${basename(file)}.orq-${process.pid}`)
  try {
    mkdirSync(dirname(file), { recursive: true })
    const mode = existsSync(file) ? statSync(file).mode & 0o777 : 0o600
    writeFileSync(tmp, `${JSON.stringify(config, null, 2)}\n`, { mode })
    chmodSync(tmp, mode)
    renameSync(tmp, file)
    return undefined
  } catch (e) {
    return `orq: cannot write ${file}: ${e instanceof Error ? e.message : e}`
  }
}

/** Reads the file, lets `change` edit it (returns false for no change), and writes it back. */
export const editJson = (link: string, change: (config: Json) => boolean, create: boolean, consequence: string) =>
  Effect.gen(function* () {
    const file = existsSync(link) ? realpathSync(link) : link
    const loaded = load(file, create, consequence)
    if (loaded === undefined) return
    if ("warning" in loaded) return yield* Console.error(loaded.warning)
    if (!change(loaded.config)) return
    const failure = store(file, loaded.config)
    if (failure !== undefined) yield* Console.error(failure)
  })
