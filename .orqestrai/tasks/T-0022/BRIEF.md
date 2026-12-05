---
id: T-0022
status: approved
---

# orq new picks the session host from the terminal it runs in, and the agent from a flag; a task keeps both

**Category:** feature

**Triage check:** not found. Host and harness come only from the `host`/`agent` settings and
`ORQ_SESSION_HOST`/`ORQ_AGENT` (RESEARCH.md); no code reads a terminal marker; nothing per
task records the host or the agent. Out-of-scope match: none (`.orqestrai/out-of-scope/` has
only the orq init workflow; the archive has T-0001 only).

**Current behavior:** one machine has one session host and one harness, set in the settings
file (default herdr, claude) or by `ORQ_SESSION_HOST` / `ORQ_AGENT`. `orq new` from a Rex
terminal on a VPS whose settings say herdr opens the task in herdr-core, where the Rex app
does not show it. `orq resume` uses whatever the settings say now, so it can reopen a task in
another host or harness than the one it started in. Nothing tells the user why that host or
harness was used. README does not document `agent` or `[projects]`, nor how one VPS serves
several devices.

**Desired behavior:**
- **Session host** for `orq new`, first that applies:
  1. `--host herdr|rex`;
  2. the terminal orq runs in: a Herdr terminal (`HC_TERMINAL_ID` set) gives herdr; a Rex
     terminal (the variables Rex sets in its terminals, confirmed from the Rex docs in plan)
     gives rex. When both or neither are detected, this step gives nothing;
  3. `host` in the settings file;
  4. herdr.
- **Harness (agent)** for `orq new`: `--agent claude|agy`, else `agent` in the settings file,
  else claude. Not detected.
- `ORQ_SESSION_HOST` and `ORQ_AGENT` are no longer inputs: setting them changes nothing.
- `orq new` prints one line naming the host and the agent it chose and why (which of the
  steps above decided), besides what it prints today.
- The task records its host and agent. `orq resume` reopens the task in the recorded host
  with the recorded agent, unless `--host` / `--agent` is given; it prints the same kind of
  line. A task started before this change has none recorded: resume uses the order of
  `orq new`.
- An invalid `--host` / `--agent` value is an error that names the allowed values, before
  anything is made.
- README:
  - a section "One VPS, many devices": the VPS has both Herdr and the Rex server; the Mac
    (Rex app, Add Remote Host `ssh://`), the laptop (Herdr) and the iPhone (Rex iOS app) all
    reach it over Tailscale; `orq new` opens the task in the host of the terminal you type it
    in; a task stays in its host; `orq status` shows all tasks.
  - Configure documents `agent` and `[projects]`, and `--host` / `--agent`.

**Who sees it:** the user running `orq new` / `orq resume` on the VPS from the Mac (Rex app),
the laptop (Herdr) or the iPhone (Rex iOS app); readers of the README.

**Scope:**
- `--host` and `--agent` on `orq new` and `orq resume`.
- Host detection from the terminal's environment.
- Recording the host and agent per task; resume using them.
- The one-line "chose … because …" output on new and resume.
- Removing `ORQ_SESSION_HOST` / `ORQ_AGENT` as inputs.
- README: "One VPS, many devices", and `agent`, `[projects]`, the flags in Configure.

**Out of scope:**
- Detecting the agent (Claude Code, agy) from the environment.
- Changes to `orq status` (it already shows every task whatever its host).
- Moving a running task from one host to another.
- Installing or configuring Herdr, Rex or Tailscale.

**Open decisions:** none.

**Decisions:**
- Q1 Reading: feature, not built, not rejected; proceed with flags, detection, the one-line why and the README sections.
- Q2 resume: `orq new` records the task's host and agent; `orq resume` reopens there (flags still override) and prints the same line.
- Q3 ORQ_SESSION_HOST / ORQ_AGENT by hand: user asked why they are needed at all; re-asked as Q7.
- Q4 Rex markers: unclear to the user; re-asked as Q8.
- Q5 agy marker: unclear to the user; re-asked as Q9.
- Q6 README devices: every device reaches the VPS over Tailscale (Mac Rex app, laptop Herdr, iPhone Rex app).
- Q7 ORQ_SESSION_HOST / ORQ_AGENT: dropped as inputs; order is flag, detected, settings file, default.
- Q8 Rex markers: plan checks the Rex docs and uses the variables Rex really sets in its terminals.
- Q9 agy marker: user asked why agent detection is needed at all; re-asked as Q10.
- Q10 Agent detection: dropped; `--agent agy` is enough. Agent = flag, settings, claude.

**Assumptions:**
- "Both detected" means a Herdr and a Rex marker at once; then, like "neither", the settings
  file decides.
- A task started before this change (nothing recorded) resumes by the `orq new` order.
- The README describes the Mac's `ssh://` remote host as the request says; plan confirms the
  wording against the Rex docs if they can be read.
