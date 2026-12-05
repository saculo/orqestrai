# orq detects the agent (harness) from the environment

orq does not pick claude or agy from markers in the environment it runs in (`CLAUDECODE`,
`AI_AGENT`, an agy variable). The agent is `--agent`, else the `agent` setting, else claude.
Only the session host is detected (from the terminal).

## Why
The user asked why agent detection is needed at all; `--agent agy` is enough. agy's marker is
not documented either (T-0022 RESEARCH), and orq runs inside Claude Code in most terminals,
so a marker would mostly say "claude" regardless of what the user wants.

## Requests
- T-0022: "orq new picks the session host and the agent from where it runs" (triage, Q9/Q10: no)
