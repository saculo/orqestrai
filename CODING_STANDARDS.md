# Coding standards

This file lists the rules for code in orqestrai. Contributors read it. So do the agents that change and review orq's code. Each rule says who checks it: lint or review. The lint configuration is in `biome.json`. The ~150-line module budget is a CI warning (`.github/workflows/ci.yml`), not a failure.

## Effect

### 1. Run every Effect

Yield or return every Effect. Inside `Effect.gen`, write `return yield*` for an Effect or a failure. Do not write `return eff`: the generator then returns the Effect as a value and never runs it. Never call `Effect.run*` inside an Effect. Never `await` an Effect.

Checked by: review

### 2. Keep failures in Effect

Inside `Effect.gen`, a failure is a value in the error channel. It is not a thrown exception. Do not use `try/catch` in a generator. Use `Effect.try` or `Effect.tryPromise`. Every error is a tagged error: `OrqError` (a `Schema.TaggedError`) or a specific tagged error such as `SpaceNotOpen`. A global `Error` never goes in the error channel. Never drop a failure silently. Catch the tag you expect, or say in a comment what you drop.

Outside Effect, throw only `Error` objects.

Checked by: review. Outside Effect: lint (`useThrowOnlyError`).

### 3. Run an Effect only at a boundary

The entry of a program runs its Effect: `cli.ts` or `main.ts` of `orq`, and `main.ts` of `orq-server`. All other code returns an Effect. This keeps the code easy to test and to compose.

Checked by: review

## Control flow

### 4. Read configuration at the edge

Read settings and environment variables in `packages/core/src/config/`. The entry of `orq guard` is the one other place. It runs without Effect to start fast. All other code gets its settings from config. A missing or bad setting stops the program before any work starts.

Checked by: lint (`noProcessEnv`; the owners are set with `overrides`)

### 5. Name every member in a `switch`

A `switch` over a union names each member. Do not add a `default` that takes in members that someone adds later. The compiler and lint then show every place to change.

Checked by: lint (`useExhaustiveSwitchCases`)

### 6. Keep functions simple

Cognitive complexity is 15 at most. When a function is over the limit, extract named helpers.

Checked by: lint (`noExcessiveCognitiveComplexity`)

### 7. Handle every promise

Await each promise, handle it, or mark it `void`. Do not pass an async function where a callback must return void.

Checked by: lint (`noFloatingPromises`, `noMisusedPromises`)

### 8. Look hard at optional parameters

An omitted argument is a common bug. Prefer a required parameter. Keep an optional parameter only when a caller truly does not care.

Checked by: review

## Types

### 9. Do not leak `any`

Every `any` is a leak. Do not use `any`. Do not use a type assertion (`as`, `x!`). Narrow the type, or decode the value with Effect `Schema` at the boundary. `as const` and `satisfies` are fine.

Checked by: lint (`noExplicitAny`, `noUnsafeTypeAssertion`, `noNonNullAssertion`)

## Design

### 10. Build deep modules

A module has a small interface over a deep implementation. For each method and each parameter, ask if it can go.

Checked by: review

### 11. Give each global API one owner

- `process.env`: `packages/core/src/config/`.
- `console`: the entries of the programs.
- `fetch`: the orq-server client (`tasks/client.ts`), `orq trigger github`, and the dashboard's `serverApi.ts`.
- `Date` for "now": use Effect `Clock` or `DateTime` instead.

Checked by: lint (`noProcessEnv`, `noConsole`, `noRestrictedGlobals` for `fetch`). Review for `Date`: a lint rule on `Date` also flags the type.

### 12. Accept dependencies, do not create them

A function gets what it needs as a parameter or as an Effect service. Where it can, it returns a result instead of a side effect.

Checked by: review

## Ports and adapters

### 13. Reach outside programs through a port

The core uses an outside program only through a port:

- Harness: Claude Code.
- Sandbox: a command prefix, for example Fence.
- SessionHost: `hc` or Herdr.
- TaskStore: the storage of orq-server (SQLite).

A port is a small Effect service in its domain area (`packages/core/src/tasks/` or `packages/core/src/sessions/`). An adapter lives in `adapters/<name>/` of that area. Only an adapter or the entry of a program imports an adapter. The entry picks the adapters. A port has only the operations that today's code needs. git and GitHub (`gh`) are plain code, not ports.

The `orq` CLI always reaches task state through orq-server (its client, `tasks/client.ts`). It never reaches the storage.

Checked by: lint (`noRestrictedImports`) for the adapter boundary. Review for the rest.

## Comments

### 14. Say what a module does, and why

Start every file with a short header comment that says what the module does. Give each export a JSDoc comment. Other comments say why, not what. Put a decision that is hard to reverse in an ADR (`docs/adr/`).

Checked by: review

## Tests

### 15. Test behavior at the public interface

Test through the public interfaces. Here these are the `orq` and `orq-server` programs, run as processes. Fake only at the boundary of the system: a fake `hc`, a fake `gh`, a temp Claude config. Never fake our own modules. Each test must be able to fail for a real bug that a user would see. For the tools, see `.orqestrai/testing.md`.

Checked by: review
