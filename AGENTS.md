# orqestrai

The orq CLI and server (`src/`, TypeScript on Bun with Effect), its tests (`test/`), and the
Claude Code plugin (`plugin/`). The design is in DESIGN.md.

## Coding standards

The rules for code, and who checks each one, are in CODING_STANDARDS.md.

## Checks

Run from the repository's root, in this order; each must pass:

```bash
bun run check      # types
bunx biome ci .    # lint and format
bun test           # tests
```
