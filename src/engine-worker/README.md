# Native C++ execution and binary boundary

This owner holds the exact SKB2 codec, native capability and numeric error contract
shared by the C++ standalone parity harness and desktop execution. It owns the
native backend's lifecycle behind the finite shared execution capability, with
no hydrated TypeScript Runtime or second simulation.

| Concern | Owner |
| --- | --- |
| Strict SKB2 value and compact receipt bytes | [encodeEngineMessageFn](fn/encodeEngineMessageFn.ts), [decodeEngineMessageFn](fn/decodeEngineMessageFn.ts) |
| Stable numeric errors and flat deciding references | [EngineErrorCode](constant/EngineErrorCode.ts), [EngineErrorSchema](schema/EngineErrorSchema.ts) |
| Exact byte capability and strict module admission | [NativeGameEngine](type/NativeGameEngine.ts), [loadNativeGameEngineFx](fx/loadNativeGameEngineFx.ts) |
| Desktop simulation, save capture and native lifecycle | [createEngineWorkerExecutionFx](fx/createEngineWorkerExecutionFx.ts) |
| Cheap native admission facts and semantic view values | [EngineWorkerContextSchema](schema/EngineWorkerContextSchema.ts), [EngineWorkerViewSchema](schema/EngineWorkerViewSchema.ts) |
| Immutable text binding, without gameplay evaluation | [bindEngineWorkerViewFn](fn/bindEngineWorkerViewFn.ts), [readEngineConditionHintFn](fn/readEngineConditionHintFn.ts), [readEngineWorkerQueryFn](fn/readEngineWorkerQueryFn.ts) |
| Finite native mutation payloads | [NativeGameCommand](type/NativeGameCommand.ts) |
| Receipt envelope and independent TS projections | [NativeCommandReplySchema](schema/NativeCommandReplySchema.ts), [projectNativeGameEventsFn](fn/projectNativeGameEventsFn.ts), [readNativeMutationResultFn](fn/readNativeMutationResultFn.ts) |

A native module must declare `wireFormat: "serakki-binary-2"`. Constructor input,
commands, receipts, checkpoints, diagnostics and inspection use the same codec;
malformed values fail without another decoder attempt. Every returned byte view
owns independent JavaScript data. Expected errors carry numeric codes and
references; human gameplay messages belong to their consumer.

Native queries and ephemeral presentation controls have separate byte methods;
neither executes a gameplay command or clears its receipts. C++ follows the selected
terminal Detail and classifies interaction preview without mutation probes. One cheap
context query publishes scalar sequence/cursor/session/population facts after commands.
Complete checkpoints cross only explicit save, restore validation or diagnostic boundaries.
The native backend retains no world snapshot for ordinary projection.

Automatic playback performs one 100 ms step per due wake, compensates command cost
and yields at least one host timer turn. Late wakes discard debt. Pause/resume rebases
cadence. Manual advancement remains one atomic bounded command. Saves capture a complete
native checkpoint before awaiting host I/O; one save mutex orders autosave, manual save,
final flush and discard. Failed final flush retains the native owner for retry.

The [standalone harness](../../engine/shadow-runner.ts) compares direct native
results, ordered events, exact error fields and independently captured complete
checkpoints against TypeScript. This is parity evidence, not publication authority
or proof of an installed desktop gameplay lifecycle.
