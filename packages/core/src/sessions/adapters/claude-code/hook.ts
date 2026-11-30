// Claude Code's hook input: the JSON a PreToolUse hook gets on stdin. A plain function, no Effect,
// because `orq guard` runs before every tool call and must start fast.
import type { HookInput } from "../../harness.ts"

/** Reads the hook JSON into a HookInput. Throws when it is not a tool call. */
export const parseHookInput = (raw: string): HookInput => {
  const input: HookInput = JSON.parse(raw) // JSON.parse is `any`; the checks below make it a tool call
  if (typeof input.tool_name !== "string" || typeof input.tool_input !== "object") throw new Error("not a tool call")
  return input
}
