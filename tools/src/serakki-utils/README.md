# Repository utilities

The source-only Effect CLI is entered through `serakki-utils.ts`. Commands compose
existing domain operations; application code never imports these utilities.
[Development](../../../wiki/_internal/engineering/development.md) owns commands and
[architecture](../../../wiki/_internal/engineering/architecture.md#validation-and-delivery)
owns the unshipped boundary.

- `command/RepositoryCommand.ts`: version stamping and advisory dead code analysis.
- `fx/readRepositoryUsageProgramFx.ts`: TypeScript source admission and production entrypoint reachability.
- `fx/analyzeRepositoryUsageFx.ts`: symbol and property usage from production and test code.
- `fx/writeRepositoryUsageReportFx.ts`: agent-readable Markdown publication under `.out/dead-code/`.

The native engine benchmark owns its sources, dependencies and mise tasks in
[`tool/benchmark`](../../../tool/benchmark/README.md).
