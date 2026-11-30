#!/usr/bin/env bun
// orq's entry point: the `orq` of the npm package, `bun src/main.ts`, and the compiled binary (`bun run build`).
// `orq guard` runs before every tool call, so it skips the Effect CLI and starts fast.
if (process.argv[2] === "guard") void import("./guard/main.ts").then((guard) => guard.main())
// the settings file fills in the ORQ_* variables first (the guard needs none of it)
else
  void import("@orqestrai/core/config/settings.ts").then(({ loadSettings }) => {
    const bad = loadSettings()
    if (bad !== undefined) {
      console.error(bad)
      process.exit(2)
    }
    return import("./cli.ts")
  })
