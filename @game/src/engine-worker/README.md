# C++ execution and binary boundary

This owner hosts the canonical [C++ core](../../../@engine/README.md) through an explicit
native or WASM binding. One private World owns simulation, queries, interaction,
Detail following and semantic projections. JavaScript binds immutable authored text
and resources and retains bounded host state.

| Concern | Owner |
| --- | --- |
| SKB2 operation codes, value tags and compact receipts | [C++ tags](../../../@engine/src/wire/schema/skb2.hpp), [Worker tags](constant/Skb2.ts), [encodeEngineMessageFn](fn/encodeEngineMessageFn.ts), [decodeEngineMessageFn](fn/decodeEngineMessageFn.ts) |
| Numeric errors and deciding references | [EngineErrorCode](constant/EngineErrorCode.ts), [SKB2 field IDs](constant/Skb2.ts), [exact wire shape](schema/EngineErrorSchema.ts), [public error projection](fn/readEngineRequestErrorFn.ts) |
| Drop kind and rejection reason codes | [C++ assignments](../../../@engine/src/movement/schema/interaction.hpp), [shared preview and result lookup](fn/readNativeDropKindFn.ts), [result reader](schema/NativeDropItemResultSchema.ts) |
| Item activation result codes and public names | [C++ assignments](../../../@engine/src/session/schema/command_result.hpp), [Worker result binding](fx/createEngineWorkerExecutionFx.ts), [Game and Studio protocol](../game-worker/schema/GameWorkerProtocolSchema.ts) |
| Owned byte calls and explicit binding | [GameEngine](type/GameEngine.ts), [EngineBinding](type/EngineBinding.ts) |
| Desktop Node-API admission | [loadNativeGameEngineFx](fx/loadNativeGameEngineFx.ts) |
| WASM ABI, imports, memory and terminal instance lifecycle | [createWasmGameEngineFx](../../../@web/src/engine-worker/fx/createWasmGameEngineFx.ts) |
| Web browser and standalone WASM test image loading | [loadWasmGameEngineFx](../../../@web/src/engine-worker/fx/loadWasmGameEngineFx.ts), [test image loader](../../../@web/test/engine-worker/support/loadNodeWasmGameEngineFx.ts) |
| Mandatory lazy image capability for Game and CLI cold validation | [EngineImage](service/EngineImage.ts), [native layer](layer/createNativeEngineImageLayer.ts) |
| Shared pacing, save settlement and first-failure lifecycle | [createEngineWorkerExecutionFx](fx/createEngineWorkerExecutionFx.ts) |
| Cheap scalar facts and semantic view values | [EngineWorkerContextSchema](schema/EngineWorkerContextSchema.ts), [EngineWorkerViewSchema](schema/EngineWorkerViewSchema.ts) |
| Static label binding | [bindEngineWorkerViewFn](fn/bindEngineWorkerViewFn.ts), [readEngineConditionHintFn](fn/readEngineConditionHintFn.ts), [readEngineWorkerQueryFn](fn/readEngineWorkerQueryFn.ts) |

Every input/output uses `serakki-binary-2`. Malformed bytes fail their single codec.
Deciding error references carry numeric field IDs until the public error projection
adds the names required by Game Worker errors and incident diagnostics. Expected
command refusal leaves its owner usable. A WASM trap makes that Instance terminal.
Each returned byte view owns its data. C++ output is borrowed until the next call.
The WASM bridge refreshes memory views after reservation/growth and copies output once.

A compiled WASM Module may be cached by its exact host scope. Each execution owns
an independent Instance, C++ World and buffers. The admitted WASI imports expose
only clocks, empty environment and bounded stdout/stderr; no filesystem, network,
randomness or threads. Close is idempotent and releases the instance's core data.
Native addon and WASM load failures fail the selected host.

Queries and ephemeral controls use separate byte methods. They do not execute
commands or clear receipts. Ordinary host work reads cheap scalar context and
current C++ projections; complete checkpoints cross explicit save, restore,
inspection or cold diagnostic boundaries. No live JavaScript world is maintained.

Board reads and publications carry each actor as an ordered SKB2 row. The Worker binds
each published row once to named fields, preserving absent and zero progress. The array
comes from the native Board writer through the SKB2 decoder. Explicit `board.read` checks
each tuple against the full schema and uses the same field mapping.
When C++ has pending Board presentation facts, the Worker supplies the acknowledged
Board's epoch, space and actor identity/definition/material triples. Other reads
need no previous actors. Publication uses session facts from the same commit's context.

C++ also writes the selected Detail, including the watch ID, terminal subject, Counter
hundredths and paid Job state. The Worker accepts its nested values directly and resolves
each blocking Condition witness against the authored catalog before publication.

C++ writes a gesture preview as a numeric drop kind or null. The Worker binds a
present preview to the same public name as a completed drop. Assistance candidates,
invalidation reasons and ordered cosmetic hints arrive in their final UI shape.
The Worker checks routing fields and the 128-hint budget independently of list sizes.

Automatic pacing performs one 100 ms step per due wake, compensates command cost
and yields a host timer turn. Late wakes discard debt; pause/resume rebases cadence.
Manual advancement executes one bounded atomic command. One save mutex orders
autosave, explicit save, final flush and discard. A failed final flush retains the
frozen core for retry. Cold diagnostics clone bounded history and capture a complete
checkpoint after quiescence. Their `semanticTransitions` scalar counts successful
commit-producing command-history rows, excluding idle steps and error-only rows.

[C++ tests](../../../@engine/test) own gameplay, admission and SKB2 invariants.
Native host scenarios exercise the actual Node addon through
[byte ownership and admission](../../test/engine-worker/fx/loadNativeGameEngineFx.test.ts)
and the [Worker lifecycle](../../test/engine-worker/fx/createEngineWorkerExecutionFx.test.ts).
Both run in Game's ordinary `platform` test suite. The module's mise test task
builds `@napi` and selects its current output through `SERAKKI_ENGINE`; the native
test loader requires that explicit selection.
The [WASM host test](../../../@web/test/engine-worker/fx/createWasmGameEngineFx.test.ts)
checks byte ownership across linear memory growth and instance close.
