# Native C++ boundary and parity values

This owner holds the exact SKB2 codec, native capability and numeric error contract
shared by the C++ standalone parity harness and native integration. It owns no
second Runtime or production replay lifecycle.

| Concern | Owner |
| --- | --- |
| Strict SKB2 value and compact receipt bytes | [encodeCppMessageFn](fn/encodeCppMessageFn.ts), [decodeCppMessageFn](fn/decodeCppMessageFn.ts) |
| Stable numeric errors and flat deciding references | [CppErrorCode](constant/CppErrorCode.ts), [CppErrorSchema](schema/CppErrorSchema.ts) |
| Exact byte capability and strict module admission | [NativeGameEngine](type/NativeGameEngine.ts), [loadNativeGameEngineFx](fx/loadNativeGameEngineFx.ts) |
| Finite native mutation payloads | [NativeGameCommand](type/NativeGameCommand.ts) |
| Receipt envelope and independent TS projections | [NativeCommandReplySchema](schema/NativeCommandReplySchema.ts), [projectNativeGameEventsFn](fn/projectNativeGameEventsFn.ts), [readNativeMutationResultFn](fn/readNativeMutationResultFn.ts) |

A native module must declare `wireFormat: "serakki-binary-2"`. Constructor input,
commands, receipts, checkpoints, diagnostics and inspection use the same codec;
malformed values fail without another decoder attempt. Every returned byte view
owns independent JavaScript data. Expected errors carry numeric codes and
references; human gameplay messages belong to their consumer.

The [standalone harness](../../engine-cpp/shadow-runner.ts) compares direct native
results, ordered events, exact error fields and independently captured complete
checkpoints against TypeScript. This is parity evidence, not publication authority
or proof of an installed desktop gameplay lifecycle.
