# 6. A task keeps its session host and agent in its own SESSION file

**Status:** accepted (T-0022). Builds on ADR 0005; ends `orq resume` for orq-server tasks.

## Context
One VPS serves several devices: the Mac and the iPhone reach it through Rex, the laptop
through Herdr. A task started from a Rex terminal must open in Rex and stay there, but host
and harness were one per machine (settings file, or `ORQ_SESSION_HOST` / `ORQ_AGENT`), and
`orq resume` used whatever they said at that moment. STATE belongs to the playbooks after
`orq new` writes it (ADR 0005), so a key orq adds there can be lost.

## Decision
- `orq new` chooses the host per task: `--host`, else the terminal it runs in (exactly one of
  `HC_TERMINAL_ID` / `REX_BLOCK`, `REX_SESSION`), else the `host` setting, else herdr. The
  agent: `--agent`, else the `agent` setting, else claude; it is never detected. The order
  lives in one pure function (`packages/core/src/sessions/choice.ts`); new and resume print
  its line (`host rex (Rex terminal), agent claude (default)`).
- The choice is written to `~/.orq/tasks/<id>/SESSION` (`host: …`, `agent: …`), a file orq
  owns, not to STATE. `orq resume` reopens there; a `--host` / `--agent` flag overrides and
  becomes the new record. No SESSION (older task, unreadable file): the `orq new` order.
- `ORQ_SESSION_HOST` and `ORQ_AGENT` are no longer inputs: `loadSettings` sets them only from
  the settings file and removes a hand-set value.
- `orq resume` reads only the task folder (STATE and SESSION) and needs no orq-server; tasks
  kept by orq-server are no longer resumed (T-0022 Q15).

## Consequences
- A task folder has two files with two owners: STATE (playbooks) and SESSION (orq).
- A machine set up with `ORQ_SESSION_HOST` / `ORQ_AGENT` silently changes behavior; the
  settings file or the flags replace them.
- Every test of `orq new` / `orq resume` must control the terminal markers: the runner's own
  terminal (Herdr sets `HC_TERMINAL_ID`) would otherwise pick the host. `test/orq.ts` removes them.
- The Rex marker names come from a web search, not Rex's docs; if Rex renames them, detection
  falls back to the setting without an error.
