// The Harness port: the coding agent a task session runs. The Claude Code and agy adapters
// (adapters/) implement it.
import { Context, type Effect } from "effect"

/** A task as the harness sees it: what its session command needs. */
export interface SessionTask {
  readonly id: string
  /** the playbook the session runs: the prompt is `/orq:<playbook> <id>` */
  readonly playbook: string
  /** the path of the task's STATE file */
  readonly state: string
  readonly worktree: string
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
    /** Makes the harness skip its "trust this folder?" dialog for the home repo, where the session runs. */
    readonly trust: Effect.Effect<void>
    /** Undoes the trust of a worktree (the old `orq clean`; removed with it). */
    readonly untrust: (worktree: string) => Effect.Effect<void>
  }
>()("orq/Harness") {}
