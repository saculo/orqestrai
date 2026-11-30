// Splits a shell command line into simple commands, so each one can be checked by itself.
// Plain TypeScript: no Effect, no bun:* imports.
import { parse } from "shell-quote"

const SHELLS = new Set(["bash", "sh", "zsh", "dash"])
const PREFIXES = new Set(["sudo", "command", "exec", "env", "nohup", "time"])
const SEPARATORS = new Set(["&&", "||", ";", ";;", "|", "|&", "&", "(", ")"])
const isPrefix = (word: string) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(word) || PREFIXES.has(word)

/** Adds one simple command to `out`; the text of a shell `-c` or `eval` is split again. */
const addCommand = (out: string[][], words: string[]) => {
  let w = words
  while (w[0] !== undefined && isPrefix(w[0])) w = w.slice(1)
  const [cmd, ...args] = w
  if (!cmd) return
  if (SHELLS.has(cmd)) {
    const inner = args[args.indexOf("-c") + 1]
    if (args.includes("-c") && inner) out.push(...simpleCommands(inner))
    return
  }
  if (cmd === "eval") return void out.push(...simpleCommands(args.join(" ")))
  out.push(w)
}

/** Adds the simple commands of one line to `out`; a comment ends the line. */
const addLine = (out: string[][], line: string) => {
  let words: string[] = []
  for (const t of parse(line, (key) => `$${key}`)) {
    if (typeof t === "string") words.push(t)
    else if ("comment" in t) break
    else if (t.op === "glob") words.push(t.pattern)
    else if (SEPARATORS.has(t.op)) {
      addCommand(out, words)
      words = []
    }
  }
  addCommand(out, words)
}

/**
 * Every simple command in `text`, as its words: split on lines, `&&`, `||`, `;`, pipes and
 * subshells, without `VAR=x`, `sudo`, `env` and similar prefixes. The text inside
 * `bash -c "…"` and `eval …` is split the same way. `$VAR` stays as written, so a rule can
 * refuse a path it cannot check instead of guessing it.
 */
export const simpleCommands = (text: string): string[][] => {
  const out: string[][] = []
  for (const line of text.split("\n")) addLine(out, line)
  return out
}
