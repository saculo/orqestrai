# Testing

- Run: `bun test` from the repository root. Every CLI test runs the real `orq` command as a
  process (`test/orq.ts`: from source, or `ORQ_BIN`). The whole suite takes 8 to 18 minutes
  on the 1-CPU machine (T-0016: 464 s, then 1052 s): run it in the background. Run one full
  suite at a time: two at once (verifier and reviewer) push many tests past 5000 ms (T-0100:
  24 timeouts, then green with `--timeout 60000`).
- **`orq show` output:** it prints the task's fields (title, branch) above its events, so a
  test that matches a word anywhere in it can pass on the title. Match the whole event line
  (`/^.*\brequest +<detail>$/m`, `test/set-request.test.ts`).
- **Timeouts are not failures.** On a loaded 1-CPU machine, a varying set of CLI tests (most
  often those that run several `orq` processes, such as several `orq` runs in one test) hit bun's
  5000 ms default, on main too.
  Before calling a test red, run `bun test --timeout 60000`; only what fails then is real.
- **hc:** `ORQ_HC` points orq at a fake `hc` script (see `test/herdr.test.ts`); it logs its
  calls and env and can fail `ls` / `get` per test. `ORQ_HC=orq-test-no-hc` (`test/orq.test.ts`) means hc is
  not installed.
- **rex:** `ORQ_REX` points orq at a fake `rex` script (`.claude/skills/verify-cli`, section 4b)
  with `host = "rex"` in the settings. It logs args to `$FAKE_REX_DIR/log`, prints
  `ls.json` for `ls --json`, and exits with the number in `<subcommand>-exit`.
  `ORQ_REX=orq-test-no-rex` means rex is not installed.
- **GitHub (`orq watch`):** `ORQ_GITHUB_API` points orq at `startFakeGitHub` (`test/fake-github.ts`),
  with a test RSA key in `[github] app_key` and `[watch] orq` set to the test's `ORQ`
  (`test/watch-commands.test.ts`). Reuse it: T-0102's verifier did not know it and wrote a
  second fake in `test/watch-bot.test.ts`.
- **Claude's config:** `test/orq.ts` sets `CLAUDE_CONFIG_DIR` to a fresh temp dir, so no test
  touches the real `~/.claude.json`; `test/herdr.test.ts` gives each test its own
  `CLAUDE_CONFIG_DIR` and asserts the trust entries there.
- **orq's settings:** `test/orq.ts` sets `ORQ_CONFIG` to `test/no-config.toml`.
- **Session host and agent:** `test/orq.ts` removes `HC_TERMINAL_ID`, `REX_BLOCK`,
  `REX_SESSION`, `ORQ_SESSION_HOST`, `ORQ_AGENT` from the test process, so the runner's own
  terminal (Herdr sets `HC_TERMINAL_ID`) never picks the host (ADR 0006). A test that needs a
  host sets a marker, `--host`, or `host` in the settings in the child's env
  (`test/session-host-choice.test.ts`).
- **`orq new` / `orq resume` / `orq status`** need no orq-server (ADR 0005, 0006): run it in a temp folder as the
  current directory (`cwd`; tasks and worktrees go to its `.orq`), `ORQ_CONFIG` with `[projects]`, `HOME`, a bare git origin and the fake hc
  (`test/new.test.ts`, `.claude/skills/verify-cli`). Make a task with `orq new`, then edit its
  STATE as a playbook would.
- **orq-server:** the old commands (`show`, `set-state`, `clean`…) have no state without it
  (ADR 0003). A CLI test that touches that state starts
  one with `startServerOn(<its ORQ_DATA>)` (`test/server.ts`) in its setup and kills it after;
  `orq` finds it at `<data>/orq.sock` with no `server` setting. Keep the temp path short: a
  Unix socket path must stay below ~104 bytes.
- **Long-running commands**: spawn the process, poll the observable state until a deadline, kill it in `afterEach`. Never a fixed sleep.
  `startServer`'s `triggerPort` and `ORQ_TRIGGER_TOKEN` in its env open the trigger endpoint (`test/server.ts`).
