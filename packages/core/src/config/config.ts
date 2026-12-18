// Settings from the environment, read once at the boundary.
import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { Config, Context, Layer } from "effect"

const settings = Config.all({
  /** Worktrees, the archive and the state file: $ORQ_DATA (the settings file's `data`). */
  // absolute: `orq serve` changes its working directory (src/dashboard.ts)
  home: Config.String("ORQ_DATA").pipe(
    Config.withDefault(join(homedir(), ".orqestrai")),
    Config.map((p) => resolve(p)),
  ),
  /** herdr-core's `hc`, which keeps the task sessions (the settings file's `hc`) */
  hc: Config.String("ORQ_HC").pipe(Config.withDefault("hc")),
  /** the `rex` binary, the second session host (the settings file's `rex`) */
  rex: Config.String("ORQ_REX").pipe(Config.withDefault("rex")),
  /** which program keeps the task sessions (the settings file's `host`, only there); none: not set */
  sessionHost: Config.Literals(["herdr", "rex"], "ORQ_SESSION_HOST").pipe(Config.option),
  /** command the task session runs inside, e.g. "fence --" for the Fence sandbox; empty: none */
  sandbox: Config.String("ORQ_SANDBOX").pipe(Config.withDefault("")),
  /** directories every task session also gets, with --add-dir, separated by ":" (e.g. a home repo's shared skills) */
  addDirs: Config.String("ORQ_ADD_DIRS").pipe(Config.withDefault("")),
  /** model for the interactive task session */
  model: Config.String("ORQ_MODEL").pipe(Config.withDefault("opus")),
  /** orq-server's Unix socket path or URL (the settings file's `server`); default <data>/orq.sock */
  server: Config.String("ORQ_SERVER").pipe(Config.option),
  /** orq's root: tasks/T-NNNN/STATE and worktrees/<project>/T-NNNN-<slug> (ORQ_HOME, default ~/.orq) */
  orqHome: Config.String("ORQ_HOME").pipe(
    Config.withDefault(join(homedir(), ".orq")),
    Config.map((p) => resolve(p)),
  ),
  /** the home repo the task session runs in (the settings file's `home`); used by the session */
  homeRepo: Config.String("ORQ_HOME_REPO").pipe(Config.withDefault(join(homedir(), "Projects", "home"))),
  /** the coding agent of the task session (the settings file's `agent`, only there); none: not set */
  agent: Config.Literals(["claude", "agy"], "ORQ_AGENT").pipe(Config.option),
  /** project name -> checkout path (the settings file's [projects]) */
  projects: Config.String("ORQ_PROJECTS").pipe(
    Config.withDefault(""),
    Config.map((spec) =>
      Object.fromEntries(
        spec
          .split(",")
          .map((pair): [string, string] => [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)])
          .filter(([name, dir]) => name && dir),
      ),
    ),
  ),
  /** GitHub repo -> its checkout (the settings file's [github] repos); `orq watch` starts a triggered issue's task in it */
  githubRepos: Config.String("ORQ_GITHUB_REPOS").pipe(
    Config.withDefault(""),
    Config.map((spec) =>
      Object.fromEntries(
        spec
          .split(",")
          .map((pair): [string, string] => [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)])
          .filter(([repo, dir]) => repo && dir),
      ),
    ),
  ),
  /** hc's own socket, when set it wins over the one handed over from the terminal orq runs in */
  hcSocket: Config.String("HC_SOCKET").pipe(Config.withDefault("")),
  /** the socket of the herdr-core terminal orq runs in; a session in a sandbox gets it as HC_SOCKET */
  hcTerminalSocket: Config.String("HC_TERMINAL_SOCKET").pipe(Config.withDefault("")),
  /** the home directory: agy's settings are under it (.gemini/antigravity-cli/settings.json) */
  userHome: Config.String("HOME").pipe(Config.withDefault(homedir())),
  /** where Claude Code keeps its config (.claude.json); empty: the home directory */
  claudeConfigDir: Config.String("CLAUDE_CONFIG_DIR").pipe(Config.withDefault("")),
  /** the bearer token of orq-server's trigger endpoint; empty: the endpoint cannot be served */
  triggerToken: Config.String("ORQ_TRIGGER_TOKEN").pipe(Config.withDefault("")),
  /** orq runs in a Herdr terminal */
  inHerdr: Config.String("HC_TERMINAL_ID").pipe(
    Config.withDefault(""),
    Config.map((v) => v !== ""),
  ),
  /** orq runs in a Rex terminal */
  inRex: Config.all([
    Config.String("REX_BLOCK").pipe(Config.withDefault("")),
    Config.String("REX_SESSION").pipe(Config.withDefault("")),
  ]).pipe(Config.map(([block, session]) => block !== "" || session !== "")),
}).pipe(Config.map(({ server, ...rest }) => ({ ...rest, server: server._tag === "Some" ? server.value : join(rest.home, "orq.sock") })))

export class OrqConfig extends Context.Service<OrqConfig, Config.Success<typeof settings>>()("orq/Config") {
  static readonly layer = Layer.effect(OrqConfig, settings)
}
