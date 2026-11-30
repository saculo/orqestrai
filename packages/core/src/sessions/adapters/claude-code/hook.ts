// Claude Code's hook input: the JSON a PreToolUse hook gets on stdin. A plain function, no Effect,
// because `orq guard` runs before every tool call and must start fast.

/** The part of the hook JSON the guard reads (the same shape as the guard's HookInput). */
export interface HookInput {
  readonly tool_name: string
  readonly cwd?: string
  readonly tool_input: Record<string, unknown>
}

/** Reads the hook JSON into a HookInput. Throws when it is not a tool call. */
export const parseHookInput = (raw: string): HookInput => {
  const input = JSON.parse(raw) as HookInput
  if (typeof input.tool_name !== "string" || typeof input.tool_input !== "object") throw new Error("not a tool call")
  return input
}
