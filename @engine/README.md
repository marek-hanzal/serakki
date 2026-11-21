# Serakki Engine

The C++23 gameplay core runs through the [Node-API addon](../@napi/README.md) and the [WASM reactor](../@wasm/README.md). See the [engine domain map](../docs/domains/engine.md).

## Setup

Use the [native build tools](../docs/engineering/development.md#install). Run these tasks from the repository root.

```text
mise -C @engine trust
mise -C @engine install
mise -C @engine run build
mise -C @engine run test
mise -C @engine run test-sanitize
```

## Includes

Install IWYU on macOS with `brew install include-what-you-use`. The task runs
`iwyu_tool.py` and `fix_includes.py` from `PATH`. Verified with IWYU 0.27.

```sh
mise -C @engine run iwyu
mise -C @engine run iwyu -- --fix
```

The check previews missing and unused includes and fails when the fix would
change a file. The fixer updates `src/` and `test/` using a fresh Xmake
compilation database for the core and native tests.
Both commands save the IWYU report under `.out/iwyu/`. Darwin libc uses map to
their public headers. [Mappings](iwyu.imp)

IWYU needs code it can parse. A fix can expose another direct include, so repeat
until the check passes.
