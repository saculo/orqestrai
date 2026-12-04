---
id: T-0019
status: approved
---

# Rex as a second session host, chosen by a setting, on macOS and Linux

**Category:** feature

**Triage check:** Not found: the SessionHost port has one adapter, hc (`sessions/adapters/hc`),
wired unconditionally in the CLI; no `rex` in code or docs. Out-of-scope match: none (read
`.orqestrai/out-of-scope/`, the archive has no dropped task about hosts).

**Current behavior:** `orq new`, `orq resume` and `orq clean` always use herdr-core (`hc`). A
session starts only in the project's Herdr space; a closed space fails, a missing `hc` prints
the command to run by hand. Task numbers start at T-0019.

**Desired behavior:** A user setting `host` chooses the session host: `herdr` (default,
unchanged) or `rex`. With `rex`:
- `orq new` and `orq resume` open the task session as a window labelled `T-NNNN` in the
  project's Rex session, running in the home repo, with `ORQ_TASK` and `ORQ_STATE` set, not
  focused, running the harness command (claude or agy, with the sandbox prefix) as today.
- The project's session name is the project key `session`, else `herdr_session`, else the
  repo's folder name. The same rule now names the Herdr space.
- The session is missing (not in `rex ls --json`): orq creates it with `rex new <session>`
  in the home repo, then opens the window.
- The task's window is already open: left alone, and orq says so.
- `orq clean` closes the task's window, if rex has a command for it. If it does not, clean
  leaves the window open and says so.
- rex exits 4 (server unreachable): a clear message that the Rex server is not running or
  not reachable, and the command to run by hand. The task and worktree stay, as with Herdr.
- rex not installed: the command to run by hand, as with a missing hc.
- other rex failures (exit 1, 2, 3 after creating the session): `orq: <what>: <rex's message>`,
  non-zero exit.
- Works the same on macOS (`/Users/...`) and on the Linux VPS: orq calls `rex` locally; on
  the VPS the Mac app connects to the Rex server over SSH. No Linux-only paths.
- New task numbers start at T-0100 (the old backlog went up to T-0021).

**Who sees it:** a user who sets `host = "rex"`, when they run `orq new`, `orq resume` or
`orq clean`. Herdr users see no change except that the `session` key also works for them.
Everyone sees new ids from T-0100.

**Scope:**
- The `host` user setting and the project key `session` (with `herdr_session` still read).
- A Rex session host for open (new, resume) and close (clean).
- Tests with a fake `rex` that logs its args, like the fake hc; the verify-cli skill learns it.
- README section "Rex (macOS and Linux)": install orq from a checkout, settings, run from a
  Claude session inside a Rex terminal.
- First task number T-0100.

**Out of scope:**
- orq running rex over SSH (rex is always called on the machine where orq runs).
- The dashboard's attach hint: it still shows `hc attach` (the Rex attach command is not
  known; a later task can add it).
- Making Herdr create spaces, or any change to Herdr behavior.
- Removing `herdr_session`.

**Open decisions:** none.

**Decisions:**
- Q1 Proceed: yes, a feature, including first task number T-0100.
- Q2 Rex session missing: create it with `rex new <session>` in the home repo, then open the window.
- Q3 Settings: `host = "herdr" | "rex"` in the user settings file (default herdr); project key `session` for both hosts, else `herdr_session`, else the repo's folder name.
- Q4 Commands: new and resume open the window (an open window is left alone); clean closes it if rex can, else leaves it and says so.
- Q5 Linux VPS: Rex server and CLI on the VPS, Mac app attaches over SSH; orq calls `rex` locally.
- Q6 README: one section "Rex (macOS and Linux)".
- Decided in triage (reversible): rex not installed prints the hand command like hc; exit 4 gets its own message; other exits become an `orq:` error; dashboard hint out of scope.

**Assumptions:**
- Rex facts come from REQUEST.md; the Rex docs could not be fetched here. Whether rex can
  close a window by label, and the exact `rex ls --json` shape, are checked in plan (or on a
  machine with Rex) before code relies on them.
- The window label is `T-NNNN`, as in the request (Herdr's terminal stays `orq-t-nnnn`).
