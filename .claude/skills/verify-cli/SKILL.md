---
name: verify-cli
description: How to drive the `orq` CLI for a check (`orq new`, `orq resume`, `orq status`, `orq status --html`, `orq send`, `orq watch` against a fake GitHub) in full isolation, with a temp current directory and a fake hc or rex. Use when writing e2e tests or checking the CLI by hand.
---

# Verify the orq CLI

You check `orq` from the outside. Do not read the app source. Write e2e tests, and drive the
CLI by hand where a test cannot (a live terminal).

## 1. Run orq

- From source: `bun packages/cli/src/main.ts <args>` (run it with the temp folder as the cwd; use the full path to `main.ts`).
  `test/orq.ts` exports `ORQ`, the argv prefix the tests use: from source, or the compiled
  binary named by `ORQ_BIN`. Import it in a test: `Bun.spawnSync([...ORQ, "status"], ...)`.
- A compiled binary: set `ORQ_BIN=/path/to/orq`; `test/orq.ts` then runs that.

## 2. Isolate every run

Never use the user's real `.orq` folder, settings, `HOME` or Claude config. Make one temp dir per
check (keep the path short, a Unix socket path must stay under ~104 bytes) and run orq with it as the current directory (orq keeps `.orq/` there) and point all of
these at it:

```bash
T=$(mktemp -d /tmp/orq-v-XXXX)
cd "$T"                           # .orq/tasks/T-NNNN/STATE, .orq/worktrees/<project>/, .orq/status.html
export ORQ_CONFIG=$T/config.toml   # the user settings file
export HOME=$T/userhome
export CLAUDE_CONFIG_DIR=$T/claude
export ORQ_HC=$T/hc                # the fake hc (section 4)
export FAKE_HC_DIR=$T
unset HC_TERMINAL_ID REX_BLOCK REX_SESSION   # your terminal's markers would pick the host
mkdir -p "$HOME"
```

Settings file keys: `agent`, `model`, `add_dirs`, and a `[projects]` table of
project name to checkout path:

```toml
[projects]
proj = "/tmp/orq-v-XXXX/proj"
```

In a test, give `Bun.spawnSync` a `cwd` (the temp folder) and an `env` built from `process.env` plus these values. Remove
the temp dir in `afterEach`. `test/orq.ts` already sets `ORQ_CONFIG` (to `test/no-config.toml`)
and `CLAUDE_CONFIG_DIR` (a fresh temp dir); override both per test.

## 3. A project checkout with a bare git origin

```bash
git init -q --bare -b main "$T/origin.git"   # -b main: CI's git defaults to master, and a clone would get no branch
git init -q -b main "$T/proj"
git -C "$T/proj" -c user.name=t -c user.email=t@t commit -q --allow-empty -m init
git -C "$T/proj" remote add origin "$T/origin.git"
git -C "$T/proj" push -q origin main
```

Put the checkout path in `[projects]`. `orq new --project proj --playbook <b> "<request>"` then
writes `$T/.orq/tasks/T-0100/STATE` (numbers start at T-0100), makes a worktree under `$T/.orq/worktrees/proj/`, and
opens a session through hc. Check the result by reading STATE, listing the worktree, and
reading the hc log. The state is plain files: read them.

## 4. The fake hc

`orq` calls `hc` (herdr-core). `ORQ_HC` names the program to call. Write a script that logs
every call and its env, and answers `ls` and `get` from files. This is the one `test/herdr.test.ts`
uses:

```bash
cat > "$T/hc" <<'EOF'
#!/usr/bin/env bash
printf '%s|%s\n' "${HC_TERMINAL_ID:-}" "$*" >> "$FAKE_HC_DIR/log"
printf '%s\n' "${HC_SOCKET:-}" >> "$FAKE_HC_DIR/sockets"
case "$1" in
  ls)  if [ -f "$FAKE_HC_DIR/ls-fail" ]; then cat "$FAKE_HC_DIR/ls-fail" >&2; exit 1; fi
       cat "$FAKE_HC_DIR/terminals.json" 2>/dev/null || echo '{"terminals":[]}' ;;
  get) if [ -f "$FAKE_HC_DIR/get-fail" ]; then cat "$FAKE_HC_DIR/get-fail" >&2; exit 1; fi
       cat "$FAKE_HC_DIR/get-$2.json" 2>/dev/null || exit 1 ;;
esac
EOF
chmod +x "$T/hc"
```

- **The log** is `$FAKE_HC_DIR/log`, one line per call: `<HC_TERMINAL_ID>|<args>`. A session
  start is a line `|run --bg --outlive-parent --name orq-t-0100 --label herdr.space=<label> --cwd $T -- env ORQ_TASK=… ORQ_STATE=… claude … --add-dir=<worktree> …`.
  If the file does not exist, hc was never called.
- **Space "open":** a live terminal whose `where` starts with the project's directory name,
  and a `get-<address>.json` with the space label:
  ```bash
  echo '{"terminals":[{"address":"t1","where":"proj / 1"}]}' > "$T/terminals.json"
  echo '{"labels":{"herdr.space":"sp-proj"}}' > "$T/get-t1.json"
  ```
- **Space "not open":** leave `terminals.json` missing (empty list), or list only other spaces.
  `orq` then exits non-zero, keeps the task and prints the space to open and a
  `cd $T && …` command to start the session by hand.
- **hc broken:** write a message to `ls-fail` or `get-fail`. **hc not installed:**
  `ORQ_HC=orq-test-no-hc`.

## 4b. The fake rex

`orq new` picks rex with `--host rex`, a Rex terminal marker (`REX_BLOCK` or `REX_SESSION`
set, and no `HC_TERMINAL_ID`), or `host = "rex"` in the settings file, in that order; `orq resume`
uses the host the task recorded in `$T/.orq/tasks/<id>/SESSION`. It prints the choice, e.g.
`host rex (Rex terminal), agent claude (default)`. `ORQ_REX` names the program. Write
a script like the fake hc: it logs every call's args, answers `ls --json` from a file, and
fails per subcommand.

```bash
echo 'host = "rex"' >> "$ORQ_CONFIG"
export ORQ_REX=$T/rex
export FAKE_REX_DIR=$T
cat > "$T/rex" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$FAKE_REX_DIR/log"
[ -f "$FAKE_REX_DIR/$1-stderr" ] && cat "$FAKE_REX_DIR/$1-stderr" >&2
if [ -f "$FAKE_REX_DIR/$1-exit" ]; then exit "$(cat "$FAKE_REX_DIR/$1-exit")"; fi
case "$1" in
  ls) cat "$FAKE_REX_DIR/ls.json" 2>/dev/null || echo '{"sessions":[]}' ;;
esac
EOF
chmod +x "$T/rex"
```

- **The log** is `$FAKE_REX_DIR/log`, one line of args per call. A session start is
  `window new -s <session> T-0100 --cwd $T --focus=false -- <agent command>`. If the
  Rex session is missing, `new <session> --cwd $T` comes first.
- **Rex session "open":**
  `echo '{"sessions":[{"label":"proj","windows":[{"label":"T-0100"}]}]}' > "$T/ls.json"`.
  Without `ls.json`, the list is empty.
- **Fail a subcommand:** write a number to `$FAKE_REX_DIR/<subcommand>-exit` (for example
  `echo 4 > "$T/ls-exit"`: the server is not reachable) and a message to
  `$FAKE_REX_DIR/<subcommand>-stderr`.
- **rex not installed:** `ORQ_REX=orq-test-no-rex`.

## 4c. `orq watch` against a fake GitHub

`orq watch` is a long-running process. It talks to GitHub as an App, and runs each task
action (`new`, `send`, `status`) as `<[watch] orq> <action> …`.

- **Fake GitHub:** use `startFakeGitHub(publicKey, appId)` from `test/fake-github.ts`. Do not
  write a new one. It is a local HTTP server: it checks the App's JWT, gives an installation
  token, answers `304` on a matching ETag, and logs every request (`calls`). Set up a repo with
  `repo("own/repo")` (automations, issues, items, permissions) and add a user's comment with
  `say(...)`.
- **Env:** `ORQ_GITHUB_API=<fake url>`, `ORQ_WATCH_INTERVAL=1` (seconds; the default is 15).
- **Key:** make a test RSA key pair with `generateKeyPairSync("rsa", …)` (pkcs8 PEM), write
  the private key to a file, and give the public key to the fake.
- **Settings:**
  ```toml
  [projects]
  proj = "/tmp/orq-v-XXXX/proj"
  [github]
  app_id = 123
  app_key = "/tmp/orq-v-XXXX/app.pem"
  repos = { "own/repo" = "proj" }   # a repo maps to a project name, not a path
  [watch]
  orq = "<ORQ.join(" ")>"           # the test's orq, so task actions run from source
  ```
- **Run:** `Bun.spawn([...ORQ, "watch"], { cwd: T, env })`, poll the fake's `calls`, the
  fake hc / rex log and `$T/.orq/tasks` until a deadline, and kill it in `afterEach`. Watch
  keeps its own state in `$T/.orq/watch/`; keep it for a restart check.
- **Sends:** `orq send` calls `hc send …` or `rex send …` then `rex send-key enter`. A fake hc
  needs a `send)` case to fail a send.
- **A real paste** into a live Claude Code session cannot be checked here: the verifier's shell
  cannot reach the real hc core socket, and has no Claude login. That check is manual, for the
  user at the PR.

## 5. E2E tests

Put them in a file under `test/` named in domain words, like the behavior it covers (for
example `test/status.test.ts`), never after the task id; the same for `describe` blocks. Test
names carry the AC ids. Run them from the repo
root with `bun test <file>`. Every test runs the real `orq` as a process and asserts what a
user sees: stdout, stderr, exit code, files under `$T/.orq`, the fake hc's log.

Timeouts are not failures (`.orqestrai/testing.md`): on a loaded machine a test that runs
several `orq` processes can pass bun's 5000 ms. Before calling a test red, run
`bun test --timeout 60000 <file>`; only what fails then is real. Give a slow test its own
timeout as a third argument.

Your test file is part of the quality gate: run `bunx biome ci <file>` and `bun run check`
(types) before you call it done (no non-null assertions `!`; narrow a possibly-undefined value
with a check instead).

## 6. Checks by hand

- **Table:** `orq status > out.txt` (stdout is not a terminal) prints a table. Assert on the
  text.
- **HTML:** `orq status --html` writes `$T/.orq/status.html`. Read the file.
- **Live view:** in a terminal `orq status` redraws, and `q` quits. Run it under a pty and
  keep the transcript as evidence:
  ```bash
  (sleep 3; printf q) | script -qec "orq status" "$T/status.typescript"
  ```
  Use `bun packages/cli/src/main.ts status` for `orq` when running from source. Read
  `$T/status.typescript` (it holds the escape codes of each redraw) and check that the process
  exited after `q`. Change a task's STATE while it runs to see the redraw.

Say in your report which env values you used and where the evidence is (the test names, the
hc log, the typescript file).
