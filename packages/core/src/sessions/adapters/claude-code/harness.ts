// The Claude Code adapter of the Harness port: the `claude` session command, and the trust
// entries in Claude's config.
import { Effect, Layer } from "effect"
import { OrqConfig } from "../../../config/config.ts"
import { Harness } from "../../harness.ts"
import { trust, untrust } from "./trust.ts"

/** The Claude Code adapter. ORQ_TASK and ORQ_STATE switch on the guard hook (orq guard) and tell the
 * skills where the task is. Each of `addDirs` (ORQ_ADD_DIRS) is added with --add-dir, after the worktree. */
export const ClaudeCodeHarness = Layer.effect(
  Harness,
  Effect.gen(function* () {
    const { model, addDirs, homeRepo, claudeConfigDir } = yield* OrqConfig
    return {
      command: ({ id, playbook, state, worktree }) => [
        "env",
        `ORQ_TASK=${id}`,
        `ORQ_STATE=${state}`,
        "claude",
        "--model",
        model,
        // one value each: a bare --add-dir would take the prompt as a directory too
        ...[worktree, ...addDirs.split(":").filter(Boolean)].map((dir) => `--add-dir=${dir}`),
        `/orq:${playbook} ${id}`,
      ],
      trust: trust(claudeConfigDir, homeRepo),
      untrust: (worktree) => untrust(claudeConfigDir, worktree),
    }
  }),
)
