# Repository utilities

The source-only Effect CLI is entered through `serakki-utils.ts`. Commands compose
existing domain operations; application code never imports these utilities.
Its TypeScript runner is pinned as `npm:tsx` in `tools/mise.toml`.
[Development](../../../wiki/_internal/engineering/development.md) owns commands and
[architecture](../../../wiki/_internal/engineering/architecture.md#validation-and-delivery)
owns the unshipped boundary.

- `command/RepositoryCommand.ts`: repository version maintenance commands.
- `fx/stampRepositoryProjectsFx.ts`: npm version consistency and authored project version stamping.

The native engine benchmark owns its sources, dependencies and mise tasks in
[`tool/benchmark`](../../../tool/benchmark/README.md).
