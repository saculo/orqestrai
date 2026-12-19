// The settings file, ~/.config/orqestrai/config.toml (ORQ_CONFIG names another). Each key fills
// in its ORQ_<KEY> variable before anything reads it; a variable that is already set wins
// (except `host` and `agent`, which only the file sets).
// So the rest of orq reads only variables, and tests and containers can still set them.
import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

type Settings = Record<string, unknown>

const KEYS: Record<string, string> = {
  server: "ORQ_SERVER",
  sandbox: "ORQ_SANDBOX",
  model: "ORQ_MODEL",
  data: "ORQ_DATA",
  hc: "ORQ_HC",
  rex: "ORQ_REX",
}
/** Keys that take one of a few values: the variable and the values. */
const CHOICES: Record<string, { name: string; values: string[] }> = {
  agent: { name: "ORQ_AGENT", values: ["claude", "agy"] },
  host: { name: "ORQ_SESSION_HOST", values: ["herdr", "rex"] },
}
const TABLES = ["add_dirs", "github", "projects", "watch"]

const path = (v: unknown, key: string) => {
  if (typeof v !== "string") throw new Error(`${key} must be a string`)
  return v.startsWith("~/") ? join(homedir(), v.slice(2)) : v
}

const choice = (v: unknown, key: string, values: string[]) => {
  if (typeof v !== "string" || !values.includes(v)) throw new Error(`${key} must be one of ${values.join(", ")}`)
  return v
}

const isTable = (v: unknown): v is Settings => typeof v === "object" && v !== null && !Array.isArray(v)

const table = (v: unknown, key: string) => {
  if (!isTable(v)) throw new Error(`[${key}] must be a table`)
  return v
}

const only = (t: Settings, allowed: string[], where: string) => {
  for (const k of Object.keys(t)) if (!allowed.includes(k)) throw new Error(`unknown key ${where}${k}`)
}

/** [github]: the repos with their projects, the App's id and the path of its key. */
const githubEnv = (github: Settings): Record<string, string> => {
  only(github, ["repos", "app_id", "app_key"], "github.")
  const env: Record<string, string> = {}
  // each repo and the project its tasks belong to
  if (github.repos !== undefined)
    env.ORQ_GITHUB_REPOS = Object.entries(table(github.repos, "github.repos"))
      .map(([repo, project]) => {
        if (typeof project !== "string") throw new Error(`github.repos.${repo} must be a project name`)
        return `${repo}=${project}`
      })
      .join(",")
  if (github.app_id !== undefined) {
    if (typeof github.app_id !== "number" || !Number.isInteger(github.app_id)) throw new Error("github.app_id must be a number")
    env.ORQ_GITHUB_APP_ID = String(github.app_id)
  }
  if (github.app_key !== undefined) env.ORQ_GITHUB_APP_KEY = path(github.app_key, "github.app_key")
  return env
}

/** [watch]: the command watch runs task actions through. */
const watchEnv = (watch: Settings): Record<string, string> => {
  only(watch, ["orq"], "watch.")
  if (watch.orq === undefined) return {}
  if (typeof watch.orq !== "string") throw new Error("watch.orq must be a string")
  return { ORQ_WATCH_ORQ: watch.orq }
}

/** The variables a parsed settings file gives, with `~/` expanded in paths. */
export const settingsEnv = (s: Settings): Record<string, string> => {
  only(s, [...Object.keys(KEYS), ...Object.keys(CHOICES), ...TABLES], "")
  const env: Record<string, string> = {}
  for (const [key, name] of Object.entries(KEYS)) if (s[key] !== undefined) env[name] = path(s[key], key)
  for (const [key, { name, values }] of Object.entries(CHOICES)) if (s[key] !== undefined) env[name] = choice(s[key], key, values)
  if (s.add_dirs !== undefined) {
    if (!Array.isArray(s.add_dirs)) throw new Error("add_dirs must be a list of paths")
    env.ORQ_ADD_DIRS = s.add_dirs.map((d) => path(d, "add_dirs")).join(":")
  }
  if (s.github !== undefined) Object.assign(env, githubEnv(table(s.github, "github")))
  if (s.watch !== undefined) Object.assign(env, watchEnv(table(s.watch, "watch")))
  // each project and its checkout
  if (s.projects !== undefined)
    env.ORQ_PROJECTS = Object.entries(table(s.projects, "projects"))
      .map(([name, dir]) => `${name}=${path(dir, `projects.${name}`)}`)
      .join(",")
  return env
}

/** Reads the settings file, if there is one, into process.env. Returns the message when the file is bad;
 * the program entry prints it and exits. */
export const loadSettings = (): string | undefined => {
  const file = process.env.ORQ_CONFIG ?? join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "orqestrai", "config.toml")
  // host and agent come only from the file: a variable set by hand never reaches config, with or without a file
  for (const { name } of Object.values(CHOICES)) delete process.env[name]
  if (!existsSync(file)) return undefined
  try {
    const parsed: unknown = Bun.TOML.parse(readFileSync(file, "utf8"))
    const env = settingsEnv(table(parsed, "file"))
    for (const [name, value] of Object.entries(env)) {
      if (Object.values(CHOICES).some((c) => c.name === name)) process.env[name] = value
      else process.env[name] ??= value
    }
    return undefined
  } catch (e) {
    return `orq: ${file}: ${e instanceof Error ? e.message : String(e)}`
  }
}
