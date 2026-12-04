// The agy (Antigravity CLI) adapter of the Harness port: the `agy` session command, and the home repo in
// agy's trustedWorkspaces. agy has no `--model` here: orq's `model` is a Claude name.
import { Effect, Layer } from "effect"
import { OrqConfig } from "../../../config/config.ts"
import { Harness } from "../../harness.ts"
import { trust } from "./trust.ts"

export const AgyHarness = Layer.effect(
  Harness,
  Effect.gen(function* () {
    const { addDirs, homeRepo, userHome } = yield* OrqConfig
    return {
      command: ({ id, playbook, state, worktree }) => [
        "env",
        `ORQ_TASK=${id}`,
        `ORQ_STATE=${state}`,
        "agy",
        ...[worktree, ...addDirs.split(":").filter(Boolean)].flatMap((dir) => ["--add-dir", dir]),
        "-i",
        `/orq:${playbook} ${id}`,
      ],
      trust: trust(userHome, homeRepo),
      untrust: () => Effect.void, // the home repo stays trusted; nothing is added per task
    }
  }),
)
