// The choice of session host and agent: the order flag, task record, terminal, settings, default.
import { describe, expect, test } from "bun:test"
import { type Choice, choiceLine, chooseSession } from "../packages/core/src/sessions/choice.ts"

type H = "herdr" | "rex"
const none = { herdr: false, rex: false }
const inHerdr = { herdr: true, rex: false }
const inRex = { herdr: false, rex: true }
const both = { herdr: true, rex: true }

describe("the host is the first that applies", () => {
  const rows: [string, Parameters<typeof chooseSession>[0], H, string][] = [
    [
      "flag beats record, terminal and settings",
      { flag: { host: "rex" }, record: { host: "herdr" }, terminal: inHerdr, settings: { host: "herdr" } },
      "rex",
      "flag",
    ],
    ["flag herdr in a Rex terminal", { flag: { host: "herdr" }, terminal: inRex }, "herdr", "flag"],
    ["record beats terminal and settings", { record: { host: "rex" }, terminal: inHerdr, settings: { host: "herdr" } }, "rex", "task"],
    ["a Herdr terminal beats settings", { terminal: inHerdr, settings: { host: "rex" } }, "herdr", "terminal"],
    ["a Rex terminal beats settings", { terminal: inRex, settings: { host: "herdr" } }, "rex", "terminal"],
    ["both markers: settings rex", { terminal: both, settings: { host: "rex" } }, "rex", "settings"],
    ["no marker: settings rex", { terminal: none, settings: { host: "rex" } }, "rex", "settings"],
    ["both markers, no settings: herdr", { terminal: both }, "herdr", "default"],
    ["nothing: herdr", { terminal: none }, "herdr", "default"],
  ]
  for (const [name, input, value, reason] of rows)
    test(name, () => expect(chooseSession(input).host).toEqual({ value, reason } as Choice<H>))
})

describe("the agent is the first that applies; a marker never decides it", () => {
  const rows: [string, Parameters<typeof chooseSession>[0], string, string][] = [
    [
      "flag beats record and settings",
      { flag: { agent: "agy" }, record: { agent: "claude" }, settings: { agent: "claude" }, terminal: none },
      "agy",
      "flag",
    ],
    ["record beats settings", { record: { agent: "agy" }, settings: { agent: "claude" }, terminal: none }, "agy", "task"],
    ["settings", { settings: { agent: "agy" }, terminal: inRex }, "agy", "settings"],
    ["claude by default, in any terminal", { terminal: inHerdr }, "claude", "default"],
  ]
  for (const [name, input, value, reason] of rows) test(name, () => expect(chooseSession(input).agent).toEqual({ value, reason } as never))
})

describe("the line names each value and why", () => {
  test("a Rex terminal and the default agent", () =>
    expect(choiceLine(chooseSession({ terminal: inRex }))).toBe("host rex (Rex terminal), agent claude (default)"))
  test("flags, record and settings in plain words", () => {
    expect(choiceLine(chooseSession({ flag: { host: "herdr", agent: "agy" }, terminal: none }))).toBe(
      "host herdr (--host), agent agy (--agent)",
    )
    expect(choiceLine(chooseSession({ record: { host: "rex", agent: "agy" }, terminal: none }))).toBe(
      "host rex (the task), agent agy (the task)",
    )
    expect(choiceLine(chooseSession({ terminal: inHerdr, settings: { agent: "agy" } }))).toBe(
      "host herdr (Herdr terminal), agent agy (settings)",
    )
  })
})
