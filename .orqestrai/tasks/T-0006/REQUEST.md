---
id: T-0006
created: 2026-11-30T12:33:58.209Z
---

Ports and adapters, and coding standards. Restructure orq as a hexagonal architecture so that it is not tied to one harness or one machine. Ports: Agent (the harness that runs a task session: Claude Code now, Antigravity CLI next, pi later), Sandbox (Fence now), Session host (herdr now), State store (SQLite and the remote orq-server). GitHub stays plain code, not a port. Behavior must not change: this is a refactor. Also add CODING_STANDARDS.md for the TypeScript code (ideas from mattpocock/course-video-manager, written in our own words, plain ASD-STE100 English) and lint rules that check what can be checked. Keep each port as small as the current code needs (YAGNI).
