// Trust in agy's settings: `trustedWorkspaces`, a list of folders agy does not ask about.
import { join } from "node:path"
import { editJson } from "../../json-file.ts"

/** agy's settings file under `home` (HOME). */
export const settingsFile = (home: string) => join(home, ".gemini", "antigravity-cli", "settings.json")

/** Adds `folder` to `trustedWorkspaces` once; the other keys stay. */
export const trust = (home: string, folder: string) =>
  editJson(
    settingsFile(home),
    (config) => {
      const listed = Array.isArray(config.trustedWorkspaces) ? config.trustedWorkspaces : []
      if (listed.includes(folder)) return false
      config.trustedWorkspaces = [...listed, folder]
      return true
    },
    true,
    "agy will ask to trust the folder",
  )
