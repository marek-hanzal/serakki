# Serakki WebAssembly reactor

[`src/bridge.cpp`](src/bridge.cpp) exposes the [C++ core](../engine/README.md)
through the SKB2 C ABI. Run `argc setup` and `argc build` here, or use
`argc wasm setup` and `argc wasm build` from the repository root.

`argc wasm setup` prepares the checksum-pinned WASI SDK 34.0 for macOS
arm64 or Linux x64 and an independent wasm32 Boost header closure under
`.out/engine/dependencies/wasm-sdk34-<platform>_<arch>/`. Setup is explicit; builds
never download a compiler or use an unpinned host fallback. The Windows packaging
container selects Linux x64 and performs setup in its dependency image layer.
`argc wasm build` compiles the same
[engine implementation](../engine/src) and the reactor entrypoint into
`.out/engine/wasm/serakki-engine.wasm`, with an artifact receipt and before/after
input manifests. Repeated calls reuse output only after its original receipt,
actual module SHA/import/export table and complete current input fingerprint
match. Missing, stale or corrupt output is rebuilt. Website, CLI and source
game validation/build entrypoints require this gate; unrelated repository tools
do not. No native object, Node header, generated JavaScript runtime,
Embind or alternative gameplay implementation enters this build.

On Windows x64, the same command verifies an imported image with its original
artifact receipt and complete before/after input manifests. It checks the original
recipe digest, exact current project source closure, image SHA and actual module
imports/exports. It preserves the original compiler/SDK identity and does not
claim a Windows compilation. Transfer all four output files from a supported
build host before running the native Windows test gate; stale or corrupt imports
fail. Windows x64 can also prepare the pinned WASI headers for clangd through
`argc wasm setup`.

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

The build admits exactly seven function imports in `wasi_snapshot_preview1`:
`environ_get`, `environ_sizes_get`, `clock_time_get`, `fd_close`, `fd_seek`,
`fd_write` and `proc_exit`. The host provides an empty environment, real-time and
monotonic clocks, and a bounded stderr/stdout/fatal boundary for libc. There are
no filesystem, network, randomness, thread or simulation imports. The clock
serves explicit measurement/profiling only; gameplay time and RNG stay inside
the same engine. Native and WASM admit profiling trace capacity at most 1,048,576
records before conversion to platform-sized storage; wider safe integers cannot
wrap into a smaller wasm32 allocation.
