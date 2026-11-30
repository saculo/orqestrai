// The Harness port: the coding agent a task session runs. The Claude Code adapter
// (adapters/claude-code/) implements it.
import { Context, type Effect } from "effect"

/** A task as the harness sees it: what its session command and its trust entry need. */
export interface SessionTask {
  readonly id: string
  readonly worktree: string
  readonly base: string
}

/** A tool call of the agent, in the harness-neutral shape the guard reads (Claude Code's hook JSON has it). */
export interface HookInput {
  readonly tool_name: string
  readonly cwd?: string
  readonly tool_input: Record<string, unknown>
}

export class Harness extends Context.Service<
  Harness,
  {
    /** The argv that starts the task's session in the harness, without any sandbox words. */
    readonly command: (task: SessionTask) => ReadonlyArray<string>
    /** Makes the harness skip its "trust this folder?" dialog for the worktree. */
    readonly trust: (worktree: string) => Effect.Effect<void>
    /** Undoes `trust`, when the worktree is cleaned. */
    readonly untrust: (worktree: string) => Effect.Effect<void>
  }
>()("orq/Harness") {}
