// Trust entries in Claude Code's config file.
// Claude Code asks "do you trust this folder?" the first time it runs in one, and a task session
// started by orq would wait on that dialog. The answer is kept in Claude's config file,
// `projects[<folder>].hasTrustDialogAccepted`: orq sets it for a task's worktree, and removes the
// entry when the worktree is cleaned. Nothing else in the file is touched.
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { Console, Effect } from "effect"

/** Claude's config file: in `configDir` (CLAUDE_CONFIG_DIR), or the home directory when that is empty. */
const configFile = (configDir: string) => join(configDir || homedir(), ".claude.json")

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v)

/** The config at `file`: `{}` when there is none and `create` is set, a warning when it is not a JSON object
 * (overwriting it would destroy the user's Claude config), undefined when there is nothing to edit. */
const load = (file: string, create: boolean): { config: Json } | { warning: string } | undefined => {
  if (!existsSync(file)) return create ? { config: {} } : undefined
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"))
    if (!isObject(parsed)) throw new Error("not a JSON object")
    return { config: parsed }
  } catch {
    return { warning: `orq: ${file} is not valid JSON, left as it is; Claude will ask to trust the folder` }
  }
}

/** Writes the config through a temp file and a rename. Returns a warning when it cannot. */
const store = (file: string, config: Json): string | undefined => {
  const tmp = join(dirname(file), `.claude.json.orq-${process.pid}`)
  try {
    mkdirSync(dirname(file), { recursive: true })
    // the file keeps its mode; a new one is private, it holds account data
    const mode = existsSync(file) ? statSync(file).mode & 0o777 : 0o600
    writeFileSync(tmp, `${JSON.stringify(config, null, 2)}\n`, { mode })
    chmodSync(tmp, mode)
    renameSync(tmp, file)
    return undefined
  } catch (e) {
    return `orq: cannot write ${file}: ${e instanceof Error ? e.message : e}`
  }
}

/** Reads the file, lets `change` edit it, and writes it back. A file that is not a JSON object is left alone with a warning. */
const edit = (configDir: string, change: (config: Json) => boolean, create: boolean) =>
  Effect.gen(function* () {
    const link = configFile(configDir)
    // a symlinked config is edited at its real target, so the link stays
    const file = existsSync(link) ? realpathSync(link) : link
    const loaded = load(file, create)
    if (loaded === undefined) return
    if ("warning" in loaded) return yield* Console.error(loaded.warning)
    if (!change(loaded.config)) return
    const failure = store(file, loaded.config)
    if (failure !== undefined) yield* Console.error(failure)
  })

/** Marks the worktree as trusted in Claude's config; the entry's other fields stay. */
export const trust = (configDir: string, worktree: string) =>
  edit(
    configDir,
    (config) => {
      const projects = isObject(config.projects) ? config.projects : {}
      const entry = isObject(projects[worktree]) ? projects[worktree] : {}
      projects[worktree] = { ...entry, hasTrustDialogAccepted: true }
      config.projects = projects
      return true
    },
    true,
  )

/** Removes the worktree's entry from Claude's config. */
export const untrust = (configDir: string, worktree: string) =>
  edit(
    configDir,
    (config) => {
      if (!isObject(config.projects) || !(worktree in config.projects)) return false
      delete config.projects[worktree]
      return true
    },
    false,
  )
