// Which session host and which agent a task session uses, and why. One place for the order,
// so `orq new`, `orq resume` and the line they print cannot disagree.
export type SessionHost = "herdr" | "rex"
export type SessionAgent = "claude" | "agy"
export type Reason = "flag" | "task" | "terminal" | "settings" | "default"
export type Choice<T> = { value: T; reason: Reason }

type Pick = { host?: SessionHost | undefined; agent?: SessionAgent | undefined }

export type ChoiceInput = {
  flag?: Pick
  /** what the task recorded (resume) */
  record?: Pick
  /** the terminal markers: HC_TERMINAL_ID (herdr), REX_BLOCK or REX_SESSION (rex) */
  terminal: { herdr: boolean; rex: boolean }
  settings?: Pick
}

export type SessionChoice = { host: Choice<SessionHost>; agent: Choice<SessionAgent> }

/** The first candidate that has a value, with its reason; else the default. */
const first = <T>(candidates: ReadonlyArray<readonly [T | undefined, Reason]>, fallback: T): Choice<T> => {
  for (const [value, reason] of candidates) if (value !== undefined) return { value, reason }
  return { value: fallback, reason: "default" }
}

export const chooseSession = (input: ChoiceInput): SessionChoice => {
  const { flag, record, terminal, settings } = input
  // exactly one marker decides; both or neither leave it to the settings
  const marked: SessionHost | undefined = terminal.herdr === terminal.rex ? undefined : terminal.herdr ? "herdr" : "rex"
  const host = first<SessionHost>(
    [
      [flag?.host, "flag"],
      [record?.host, "task"],
      [marked, "terminal"],
      [settings?.host, "settings"],
    ],
    "herdr",
  )
  const agent = first<SessionAgent>(
    [
      [flag?.agent, "flag"],
      [record?.agent, "task"],
      [settings?.agent, "settings"],
    ],
    "claude",
  )
  return { host, agent }
}

const why = (kind: "host" | "agent", c: Choice<string>, value: string): string =>
  `${value} (${
    c.reason === "flag"
      ? `--${kind}`
      : c.reason === "task"
        ? "the task"
        : c.reason === "terminal"
          ? `${value === "rex" ? "Rex" : "Herdr"} terminal`
          : c.reason
  })`

export const choiceLine = ({ host, agent }: SessionChoice): string =>
  `host ${why("host", host, host.value)}, agent ${why("agent", agent, agent.value)}`
