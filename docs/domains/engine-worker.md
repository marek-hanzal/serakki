# C++ execution and binary boundary

This owner hosts the canonical [C++ core](../../@engine/README.md) through an explicit native or WASM binding. One private World owns simulation, queries, interaction, Detail following and semantic projections. JavaScript binds immutable authored text and resources and retains bounded host state.

| Concern | Owner |
| --- | --- |
| Normative SKB3 wire specification | [`docs/skb3.md`](../skb3.md) |
| SKB3 operation codes, value tags and compact receipts | [C++ tags](../../@engine/src/protocol/skb3.hpp), [Worker tags](../../@game/src/engine-worker/constant/Skb3.ts), [encodeEngineMessageFn](../../@game/src/engine-worker/fn/encodeEngineMessageFn.ts), [decodeEngineMessageFn](../../@game/src/engine-worker/fn/decodeEngineMessageFn.ts) |
| Numeric errors and deciding references | [EngineErrorCode](../../@game/src/engine-worker/constant/EngineErrorCode.ts), [SKB3 field IDs](../../@game/src/engine-worker/constant/Skb3.ts), [exact wire shape](../../@game/src/engine-worker/schema/EngineErrorSchema.ts), [public error projection](../../@game/src/engine-worker/fn/readEngineRequestErrorFn.ts) |
| Drop kind and rejection reason codes | [C++ assignments](../../@engine/src/protocol/skb3.hpp), [shared preview and result lookup](../../@game/src/engine-worker/fn/readNativeDropKindFn.ts), [result reader](../../@game/src/engine-worker/schema/NativeDropItemResultSchema.ts) |
| Item activation result codes and public names | [C++ assignments](../../@engine/src/protocol/skb3.hpp), [Worker result binding](../../@game/src/engine-worker/fx/createEngineWorkerExecutionFx.ts), [Game and Studio protocol](../../@game/src/game-worker/schema/GameWorkerProtocolSchema.ts) |
| Owned byte calls and explicit binding | [GameEngine](../../@game/src/engine-worker/type/GameEngine.ts), [EngineBinding](../../@game/src/engine-worker/type/EngineBinding.ts) |
| Desktop Node-API admission | [loadNativeGameEngineFx](../../@game/src/engine-worker/fx/loadNativeGameEngineFx.ts) |
| WASM ABI, imports, memory and terminal instance lifecycle | [createWasmGameEngineFx](../../@web/src/engine-worker/fx/createWasmGameEngineFx.ts) |
| Web browser and standalone WASM test image loading | [loadWasmGameEngineFx](../../@web/src/engine-worker/fx/loadWasmGameEngineFx.ts), [test image loader](../../@web/test/engine-worker/support/loadNodeWasmGameEngineFx.ts) |
| Mandatory lazy image capability for Game and CLI cold validation | [EngineImage](../../@game/src/engine-worker/service/EngineImage.ts), [native layer](../../@game/src/engine-worker/layer/createNativeEngineImageLayer.ts) |
| Shared pacing, save settlement and first-failure lifecycle | [createEngineWorkerExecutionFx](../../@game/src/engine-worker/fx/createEngineWorkerExecutionFx.ts) |
| Cheap scalar facts and semantic view values | [EngineWorkerContextSchema](../../@game/src/engine-worker/schema/EngineWorkerContextSchema.ts), [EngineWorkerViewSchema](../../@game/src/engine-worker/schema/EngineWorkerViewSchema.ts) |
| Static label binding | [bindEngineWorkerViewFn](../../@game/src/engine-worker/fn/bindEngineWorkerViewFn.ts), [readEngineConditionHintFn](../../@game/src/engine-worker/fn/readEngineConditionHintFn.ts), [readEngineWorkerQueryFn](../../@game/src/engine-worker/fn/readEngineWorkerQueryFn.ts) |

## Cross-owner invariants

[`docs/skb3.md`](../skb3.md) is the single normative specification of SKB3 wire layouts; C++ and TypeScript each implement directly against it.

- Configuration, constructor input, commands, replies, queries, controls, snapshots, inspection and failures all use SKB3 (`serakki-binary-3`); there is no other format.
- Readers validate complete consumption, canonical varint and compact `f64` encodings, lengths, tags and UTF-8; malformed bytes fail their single codec and no partial reply escapes.
- Command, query and control use disjoint numeric `op` codes; a code from another channel is rejected. Query and control use one pinned read fence and never advance RNG or identity or clear command receipts.
- `snapshot()` keeps live holds; `checkpoint.save` omits transient holds. Both preserve the World.
- Errors are unsigned 32-bit codes (family in the upper word); deciding references use `[code, [fieldId, value], ...]` ([`failure.hpp`](../../@engine/src/error/failure.hpp)). Human error text belongs to the presenting consumer.
- Deciding error references carry numeric field IDs until the public error projection adds names for Game Worker errors and incident diagnostics.
- Expected command refusal leaves its owner usable. A WASM trap makes that Instance terminal.
- Each returned byte view owns its data; C++ output is borrowed only until the next call.
- Each execution owns an independent Instance, C++ World and buffers. Only a compiled WASM Module may be cached per host scope.
- WASI imports expose only clocks, an empty environment and bounded stdout/stderr: no filesystem, network, randomness or threads.
- Native addon and WASM load failures fail the selected host; there is no fallback binding.
- Queries and ephemeral controls use separate byte methods and never execute commands or clear receipts.
- Ordinary host work reads scalar context and current C++ projections. Complete checkpoints cross only explicit save, restore, inspection or cold diagnostic boundaries. No live JavaScript world exists.
- C++ writes Board rows, Detail, drop previews, assistance candidates and cosmetic hints in their final semantic shape. The Worker only binds static labels and resolves Condition witnesses against the authored catalog.
- Pacing, save ordering and session lifecycle belong to [Game Worker](game-worker.md#time-and-lifecycle); `createEngineWorkerExecutionFx` implements them for both bindings.

## Changing this island

- **New operation or receipt:** [`docs/skb3.md`](../skb3.md), C++ [SKB3 tags](../../@engine/src/protocol/skb3.hpp) and their mirror [Skb3.ts](../../@game/src/engine-worker/constant/Skb3.ts), both codecs, then the [Game Worker protocol](game-worker.md).
- **New error or refusal code:** the C++ assignment, `EngineErrorCode` or the drop/result lookup, and the public error projection.
- Not affected: gameplay rules (C++ only), scene rendering and save encoding.
