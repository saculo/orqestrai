// Trust entries in Claude Code's config file.
// Claude Code asks "do you trust this folder?" the first time it runs in one, and a task session
// started by orq would wait on that dialog. The answer is kept in Claude's config file,
// `projects[<folder>].hasTrustDialogAccepted`: orq sets it for the home repo the session runs in.
// Nothing else in the file is touched.
import { homedir } from "node:os"
import { join } from "node:path"
import { editJson, isObject, type Json } from "../../json-file.ts"

/** Claude's config file: in `configDir` (CLAUDE_CONFIG_DIR), or the home directory when that is empty. */
const configFile = (configDir: string) => join(configDir || homedir(), ".claude.json")

const edit = (configDir: string, change: (config: Json) => boolean, create: boolean) =>
  editJson(configFile(configDir), change, create, "Claude will ask to trust the folder")

/** Marks the folder as trusted in Claude's config; the entry's other fields stay. */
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
