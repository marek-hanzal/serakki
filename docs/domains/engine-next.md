# C++ engine (next)

[`@engine-next`](../../@engine-next/README.md) is a green-field rewrite of the [C++ engine](engine.md) and lives beside it. [`tool/parity`](../../tool/parity/README.md) runs both engines in lockstep and compares gameplay results only. Concrete identity values, sequences, publication mechanics and the wire format are engine internals. The new engine speaks SKB3; its C++ protocol structures are the single source of the generated TypeScript codec.

## Kernel model

- Untrusted input is validated only at the boundary: SKB3 decoding, catalog compilation, checkpoint admission and request admission. Everything past it is trusted kernel code.
- Gameplay refusals are contract values with exact reasons. They are never exceptions or safety checks.
- Internal invariants use `SK_ASSERT` ([`fatal.hpp`](../../@engine-next/src/invariant/fn/fatal.hpp)). The `checked` build verifies them. Release lets the optimizer assume them, so parity, sanitizer and fuzz runs also exercise release.
- Every owner that trades checks for speed carries a reference-model property test in [`@engine-next/test/`](../../@engine-next/test); the closing gate is `test`, `test-checked` and `test-sanitize`.
- The engine builds without exceptions or RTTI and never contracts floating point. Boost precondition hooks and exhausted resources end the process through `fatal`.
- Code lives in `namespace serakki::inline next` so both engines can share one process during the rewrite.

## Owners

| Owner | Responsibility |
| --- | --- |
| [`invariant`](../../@engine-next/src/invariant/fn/fatal.hpp) | `fatal`, `SK_ASSERT` and the Boost no-exception hooks. |
| [`wire`](../../@engine-next/src/wire/fn/codec.hpp) | Canonical SKB3 primitives ([`Writer`](../../@engine-next/src/wire/service/writer.hpp), [`Reader`](../../@engine-next/src/wire/service/reader.hpp)), the layout of every Boost.Describe type and its [TypeScript mirror](../../@engine-next/src/wire/fn/typescript.hpp). Knows no gameplay. |
| [`config`](../../@engine-next/src/config/schema/core_config.hpp) | The authored core configuration, member by member as `readCoreGameConfigFn` produces it, and its [compilation](../../@engine-next/src/config/service/config.hpp) into immutable definitions: the faults that refuse a world, dangling references as absent slots, default Counters and Board proofs. |
| [`numeric`](../../@engine-next/src/numeric/schema/counter_value.hpp) | Fixed-point Counter values and [game time](../../@engine-next/src/numeric/schema/game_time.hpp) with their authored rounding. |
| [`journal`](../../@engine-next/src/journal/service/journal.hpp) | The World's undo log: journaled columns, a deduplicated command tier and a savepoint tier; proven against a deep-copy model. |
| [`session`](../../@engine-next/src/session/service/session.hpp) | One world session: compiled configuration, random stream and session preferences. |
| [`protocol`](../../@engine-next/src/protocol/schema/request.hpp) | SKB3 requests and [replies](../../@engine-next/src/protocol/schema/reply.hpp) of the product operations, and the [generated TypeScript codec](../../@engine-next/src/protocol/fn/typescript_protocol.cpp) with its layout hash (`mise run protocol`). |
| [`Engine`](../../@engine-next/src/protocol/service/engine.hpp) | The SKB3 byte boundary hosts call; it admits requests before the kernel and reports `serakki-binary-3:<layout hash>`. The [Node-API host](../../@napi/src/napi_next.cpp) is `serakki-engine-next.node`. |
| [`checkpoint`](../../@engine-next/src/checkpoint/schema/checkpoint.hpp), [`failure`](../../@engine-next/src/failure/schema/failure.hpp), [`receipt`](../../@engine-next/src/receipt/schema/event.hpp) | The persisted world in the save format's shape, refusals as `{ code, fields }` and the committed gameplay events. |
