# Serakki Engine Neon (`@engine-neon`)

Clean-room low-level C++23 kernel implementation of the Serakki gameplay engine, speaking SKB2 (`serakki-binary-2`) directly for lockstep parity and head-to-head benchmarking against `@engine`.

## Architecture

- Zero external dependencies (`engine-neon` static lib uses pure C++23 standard library + custom low-level primitives; `serakki-engine-neon` uses `node-api-headers`).
- Flat contiguous SoA world storage with direct array indexing (no paged COW indirection).
- Lightweight typed undo journal with nested savepoints and O(delta) temporary rewind/replay for pinned operation snapshots.
- O(1) spatial count indexes (per-space and world-global item/group counts), 64-bit row bitboards, generation-stamped zero-alloc BFS routing, static O(1) interaction dispatch table, and hierarchical 100ms timing wheels for jobs and intervals.

## Tasks

```text
mise -C @engine-neon run build
mise -C @engine-neon run test
mise -C @engine-neon run test-sanitize
mise -C @engine-neon run parity -- --only benchmark/scale-008
```
