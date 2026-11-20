# Serakki WebAssembly reactor

[`src/wasm.cpp`](src/wasm.cpp) exposes the [C++ core](../@engine/README.md)
through the SKB2 C ABI for the public website's browser demos and Web tests.
The website's authored pack is compiled and validated by the native CLI.

Build on macOS arm64 with Xcode Command Line Tools and mise. Keep `@wasm/` next
to `@engine/`; no npm installation or other repository module is required.

```bash
mise trust
mise install github:xmake-io/xmake github:WebAssembly/wasi-sdk
mise run build
```

From the repository root, use `mise -C @wasm run build`.

`mise run clangd` exports this target's WASI compilation database through xmake
to `.out/clangd/compile_commands.json`. The local [`.clangd`](.clangd) selects it
for the reactor; the engine owns its native editor database. From the repository
root, run `mise -C @wasm run clangd`.
Start the editor's clangd with `--query-driver=**/wasi-sdk-*/bin/clang*` so it can
ask the selected SDK for its exception-enabled C++ include paths. Driver execution
is a clangd launch permission and cannot be granted by the workspace `.clangd`.
[`mise.toml`](mise.toml) pins xmake and WASI SDK 34.0.
[`xmake.lua`](xmake.lua) uses xmake's built-in `wasi` toolchain to compile the
canonical engine sources and the bridge into
`.out/release/wasm/wasm32/release/serakki-engine.wasm`. Generated configuration
also stays in `.out/`. Xmake handles dependencies and incremental compilation.

Boost is prepared by its standard host B2 package and consumed only as headers;
native archives and libraries do not enter the WASM link. The result needs no
generated JavaScript runtime or Embind. Web's Vite build consumes the reactor.

The wasm32 reactor uses C++23, `-ffp-contract=off` and standard WebAssembly
exception handling at compilation and linking. Its pinned libc++/libunwind use
that same exception model. LTO is deliberately disabled because
[WASI SDK documents an exception/LTO issue](https://github.com/WebAssembly/wasi-sdk/blob/wasi-sdk-34/CppExceptions.md).
The host must support standard WebAssembly exception handling and growing linear
memory; unsupported modules fail admission without a backend fallback. Initial
memory is 32 MiB, with an 8 MiB stack and a 2 GiB memory ceiling.

One `WebAssembly.Instance` owns one Engine. A compiled Module may be shared;
engine instances never share mutable memory. ABI version 1 exports only:

| Export | Meaning |
| --- | --- |
| `memory` | Private growing linear memory. |
| `_initialize()` | Initialize the reactor exactly once, before other calls. |
| `serakki_abi_version()` | Returns `1`. |
| `serakki_input_reserve(length)` | Reserve reusable input capacity and return its pointer; `0` means an error is available in output. Length zero reserves at least one byte and returns a nonzero pointer. |
| `serakki_create(length)` | Admit SKB2 constructor bytes previously written to the input buffer. Success returns status 0 and an empty output. |
| `serakki_request(operation, length)` | Run one finite operation using the reserved input. |
| `serakki_output_pointer()` / `serakki_output_length()` | Borrow the current complete response bytes. |
| `serakki_close()` | Release engine and byte capacity, status 0; repeated close succeeds. The instance is then terminal. |

All arguments and results are unsigned i32 values, never gameplay identities.
Request operations are `1` command, `2` query, `3` control, `4` snapshot,
`5` diagnostics and `6` inspectWorld. Operations 4–6 require a reserved input
length of zero; they do not read old input bytes. Each reserve replaces the
expected input length. A successful request returns status 0. An outer transport
or host failure returns status 1 and a complete SKB2 kind-0 numeric error. An
ordinary rejected gameplay command remains a status-0 compact command reply.
Every allocating ABI operation catches domain Failures, allocation failure and
unexpected C++ exceptions. Allocation failure has a fixed allocation-free SKB2
error buffer, so a partial reply cannot masquerade as success.

Input is copied once into reserved WASM memory; the existing SKB2 reader admits
it directly. Output capacity belongs to the C++ producer until the next reserve,
create, request or close. After each potentially allocating export the host must
read `memory.buffer` again, validate unsigned pointer/length bounds and copy the
completed response into its own `Uint8Array` before another call or asynchronous
handoff. No borrowed World or WASM memory view escapes as a public reply.

The reactor imports exactly seven functions from `wasi_snapshot_preview1`:
`environ_get`, `environ_sizes_get`, `clock_time_get`, `fd_close`, `fd_seek`,
`fd_write` and `proc_exit`. The host provides an empty environment, real-time and
monotonic clocks, and a bounded stderr/stdout/fatal boundary for libc. There are
no filesystem, network, randomness, thread or simulation imports. The clock
serves explicit measurement/profiling only; gameplay time and RNG stay inside
the same engine. Native and WASM admit profiling trace capacity at most 1,048,576
records before conversion to platform-sized storage; wider safe integers cannot
wrap into a smaller wasm32 allocation.
