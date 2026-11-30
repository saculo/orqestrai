// The Claude Code adapter of the Harness port: the `claude` session command, and the trust
// entries in Claude's config.
import { Effect, Layer } from "effect"
import { OrqConfig } from "../../../config/config.ts"
import { Harness } from "../../harness.ts"
import { trust, untrust } from "./trust.ts"

/** The Claude Code adapter. ORQ_* switch on the guard hook (orq guard); ORQ_DATA is for the skills
 * (the archive). Each of `addDirs` (ORQ_ADD_DIRS) is added with --add-dir. */
export const ClaudeCodeHarness = Layer.effect(
  Harness,
  Effect.gen(function* () {
    const { model, addDirs, home, claudeConfigDir } = yield* OrqConfig
    return {
      command: ({ id, worktree, base }) => [
        "env",
        `ORQ_TASK=${id}`,
        `ORQ_WORKTREE=${worktree}`,
        `ORQ_BASE=${base}`,
        `ORQ_DATA=${home}`,
        "claude",
        "--model",
        model,
        ...addDirs
          .split(":")
          .filter(Boolean)
          .map((dir) => `--add-dir=${dir}`), // one value each: a bare --add-dir would take the prompt as a directory too
        `/orq:task ${id}`,
      ],
      trust: (worktree) => trust(claudeConfigDir, worktree),
      untrust: (worktree) => untrust(claudeConfigDir, worktree),
    }
  }),
)
