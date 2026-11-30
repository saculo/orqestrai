# Testing

- Run: `bun test` from the repository root. Every CLI test runs the real `orq` command as a
  process (`test/orq.ts`: from source, or `ORQ_BIN`). The whole suite takes 8 to 18 minutes
  on the 1-CPU machine (T-0016: 464 s, then 1052 s): run it in the background.
- **`orq show` output:** it prints the task's fields (title, branch) above its events, so a
  test that matches a word anywhere in it can pass on the title. Match the whole event line
  (`/^.*\brequest +<detail>$/m`, `test/set-request.test.ts`).
- **Timeouts are not failures.** On a loaded 1-CPU machine, a varying set of CLI tests (most
  often those that run several `orq` processes, such as `orq new` then `orq start`) hit bun's
  5000 ms default, on main too.
  Before calling a test red, run `bun test --timeout 60000`; only what fails then is real.
- **hc:** `ORQ_HC` points orq at a fake `hc` script (see `test/herdr.test.ts`); it logs its
  calls and env and can fail `ls` / `get` per test. `ORQ_HC=orq-test-no-hc` (`test/orq.test.ts`) means hc is
  not installed.
- **Claude's config:** `test/orq.ts` sets `CLAUDE_CONFIG_DIR` to a fresh temp dir, so no test
  touches the real `~/.claude.json`; `test/herdr.test.ts` gives each test its own
  `CLAUDE_CONFIG_DIR` and asserts the trust entries there.
- **orq's settings:** `test/orq.ts` sets `ORQ_CONFIG` to `test/no-config.toml`.
- **orq-server:** `orq` has no state without it (ADR 0003). A CLI test that touches state starts
  one with `startServerOn(<its ORQ_DATA>)` (`test/server.ts`) in its setup and kills it after;
  `orq` finds it at `<data>/orq.sock` with no `server` setting. Keep the temp path short: a
  Unix socket path must stay below ~104 bytes.
- **Long-running commands** (`orq watch`, `test/watch.test.ts`): spawn the process, poll the
  observable state (`orq show`, the fake hc's log) until a deadline, kill it in `afterEach`.
  `ORQ_WATCH_RETRY` (seconds) shortens the reconnect wait. `startServer`'s `triggerPort` and
  `ORQ_TRIGGER_TOKEN` in its env open the trigger endpoint (`test/server.ts`).
