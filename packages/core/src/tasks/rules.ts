// The rules for tasks that every storage adapter shares: GitHub names, task file limits, hashing.
import { createHash } from "node:crypto"
import { isTaskFilePath, MAX_FILE_BYTES, MAX_IMAGES } from "./domain.ts"

const GITHUB_NAME = /^(?!\.)[\w.-]+\/(?!\.)[\w.-]+$/

/** The problem with a GitHub repo name and an issue URL of it, or null when both are fine. */
export const githubIssueProblem = (repo: string, url: string): string | null => {
  if (!GITHUB_NAME.test(repo)) return `${repo} is not a GitHub name (owner/name)`
  const prefix = `https://github.com/${repo}/issues/`
  return url.startsWith(prefix) && /^\d+$/.test(url.slice(prefix.length)) ? null : `${url} is not an issue of ${repo}`
}

/** The SHA-256 of a file's content, in hex. */
export const sha256 = (content: Uint8Array): string => createHash("sha256").update(content).digest("hex")

/** The problem with a `putFiles` request, or null when it is fine: paths, size and image count. */
export const putFilesProblem = (
  put: ReadonlyArray<{ readonly path: string; readonly content: Uint8Array }>,
  keep: ReadonlyArray<string>,
): string | null => {
  const bad = [...put.map((f) => f.path), ...keep].find((p) => !isTaskFilePath(p))
  if (bad !== undefined) return `not a task file or evidence image: ${bad}`
  const big = put.find((f) => f.content.byteLength > MAX_FILE_BYTES)
  if (big) return `${big.path} is over ${MAX_FILE_BYTES / 1024 / 1024} MB`
  const all = new Set([...keep, ...put.map((f) => f.path)])
  if ([...all].filter((p) => p.startsWith("evidence/")).length > MAX_IMAGES) return `more than ${MAX_IMAGES} evidence images`
  return null
}
