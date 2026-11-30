// The TaskStore port: what orq needs from the place tasks are kept. The SQLite adapter
// (adapters/sqlite/store.ts) and the remote client (client.ts) implement it.
import { Context, type Effect } from "effect"
import type { FileSum, LinkRole, NewTask, OrqError, Status, Step, Task, TaskEvent, TaskLink, TaskNow } from "./domain.ts"

export class TaskStore extends Context.Service<
  TaskStore,
  {
    /** Gives the next id and inserts the task in one transaction, so two runs never share an id.
     * The branch is `orq/<id>-<slug>`; the task has no worktree until `start`. */
    readonly create: (task: NewTask) => Effect.Effect<Task, OrqError>
    /** Records where the task's checkout is (`repo`, `worktree`), once: fails when it is started already. */
    readonly start: (id: string, repo: string, worktree: string) => Effect.Effect<void, OrqError>
    /** Undoes `start` when the setup after it failed: the worktree goes back to null, only where it is `worktree`. */
    readonly unstart: (id: string, worktree: string) => Effect.Effect<void, OrqError>
    /** Adds a backlog task for a GitHub issue, once per url: the same url gives the same id, added false.
     * The request is the task's REQUEST.md. */
    readonly addFromIssue: (issue: {
      readonly repo: string
      readonly url: string
      readonly title: string
      readonly request: string
    }) => Effect.Effect<{ readonly id: string; readonly added: boolean }, OrqError>
    /** Removes a task that could not be set up. */
    readonly remove: (id: string) => Effect.Effect<void, OrqError>
    readonly get: (id: string) => Effect.Effect<Task, OrqError>
    /** With `message`, the whole message the session sent the user (`orq ask`), as its own event. */
    readonly setState: (id: string, step: Step, status: Status, note: string, message?: string) => Effect.Effect<void, OrqError>
    readonly list: Effect.Effect<ReadonlyArray<Task>, OrqError>
    readonly events: (id: string, limit: number) => Effect.Effect<ReadonlyArray<TaskEvent>, OrqError>
    readonly link: (id: string, kind: string, ref: string, role: LinkRole) => Effect.Effect<void, OrqError>
    readonly links: (id: string) => Effect.Effect<ReadonlyArray<TaskLink>, OrqError>
    /** The task linked to this outside reference, if any (the newest, if several). */
    readonly findLink: (kind: string, ref: string) => Effect.Effect<string | null, OrqError>
    /** Records the task's type: the playbook it runs. */
    /** Replaces a not started task's request: its title, branch and stored REQUEST.md body (the front matter stays).
     * Fails when the task is started: the request is then the worktree's REQUEST.md. */
    readonly setRequest: (id: string, request: string) => Effect.Effect<void, OrqError>
    readonly setType: (id: string, type: string) => Effect.Effect<void, OrqError>
    /** The task's files the database has a copy of, with their SHA-256. */
    readonly fileSums: (id: string) => Effect.Effect<ReadonlyArray<FileSum>, OrqError>
    /** Stores `put` and forgets every other copy not in `keep`: the folder as it is now, when
     * `put` holds what changed and `keep` what did not. Only task files and evidence images. */
    readonly putFiles: (
      id: string,
      put: ReadonlyArray<{ readonly path: string; readonly content: Uint8Array }>,
      keep: ReadonlyArray<string>,
    ) => Effect.Effect<void, OrqError>
    /** The task's last state note, and the message it was asked with, if that is still current. */
    readonly now: (id: string) => Effect.Effect<TaskNow, OrqError>
    /** One file's copy. */
    readonly file: (id: string, path: string) => Effect.Effect<Uint8Array, OrqError>
  }
>()("orq/TaskStore") {}
