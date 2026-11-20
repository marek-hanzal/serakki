# C++ engine (next)

[`@engine-next`](../../@engine-next/README.md) is a green-field rewrite of the [C++ engine](engine.md) and lives beside it. [`tool/parity`](../../tool/parity/README.md) runs both engines in lockstep and compares gameplay results only. Concrete identity values, sequences, publication mechanics and the wire format are engine internals. The new engine speaks SKB3; its C++ protocol structures are the single source of the generated TypeScript codec.

## Kernel model

- Untrusted input is validated only at the boundary: SKB3 decoding, catalog compilation, checkpoint admission and request admission. Everything past it is trusted kernel code.
- Gameplay refusals are contract values with exact reasons. They are never exceptions or safety checks.
- Internal invariants use `SK_ASSERT` and `SK_ASSUME` ([`fatal.hpp`](../../@engine-next/src/invariant/fn/fatal.hpp)). The `checked` build verifies both. Release skips an `SK_ASSERT` and lets the optimizer assume an `SK_ASSUME`, so parity, sanitizer and fuzz runs also exercise release.
- Every owner that trades checks for speed carries a reference-model property test in [`@engine-next/test/`](../../@engine-next/test); the closing gate is `test`, `test-checked` and `test-sanitize`.
- The engine builds without exceptions or RTTI and never contracts floating point. Boost precondition hooks and exhausted resources end the process through `fatal`.
- Code lives in `namespace serakki::inline next` so both engines can share one process during the rewrite.

## Domain order

Domains form one include order; a domain includes only domains before it:

`invariant → numeric → identity → random → wire → failure → config → journal → world → checkpoint → receipt → condition → material → route → plan → apply → simulation → tool → view → presentation → session → protocol`

Changing the order is an architecture decision.

Planning and parts of application read the World as of the moment their plan began, while effects already write it live: a read as of a savepoint mark is a [`Snapshot`](../../@engine-next/src/journal/service/journal.hpp) of the journal, and every gameplay read goes through [`WorldRead`](../../@engine-next/src/world/service/world_read.hpp), live or as of a mark. A command's presentation reads the World as the command found it through a snapshot of the command tier. Timers and unconditional Jobs keep absolute deadlines on an internal timeline; the state exports remaining times.

## Owners

| Owner | Responsibility |
| --- | --- |
| [`invariant`](../../@engine-next/src/invariant/fn/fatal.hpp) | `fatal`, `SK_ASSERT`, `SK_ASSUME` and the Boost no-exception hooks. |
| [`wire`](../../@engine-next/src/wire/fn/codec.hpp) | Canonical SKB3 primitives ([`Writer`](../../@engine-next/src/wire/service/writer.hpp), [`Reader`](../../@engine-next/src/wire/service/reader.hpp)), the layout of every Boost.Describe type and its [TypeScript mirror](../../@engine-next/src/wire/fn/typescript.hpp). Knows no gameplay. |
| [`config`](../../@engine-next/src/config/schema/core_config.hpp) | The authored core configuration, member by member as `readCoreGameConfigFn` produces it, and its [compilation](../../@engine-next/src/config/service/config.hpp) into immutable definitions: the faults that refuse a world, dangling references as absent slots and deferred faults left to their first use, default Counters and interval periods. |
| [`numeric`](../../@engine-next/src/numeric/schema/counter_value.hpp) | Fixed-point Counter values, [game time](../../@engine-next/src/numeric/schema/game_time.hpp) with their authored rounding and the [JS-exact integer range](../../@engine-next/src/numeric/constant/safe_integer.hpp). |
| [`identity`](../../@engine-next/src/identity/schema/identity.hpp) | Runtime identities, definition UIDs and [Board locations](../../@engine-next/src/identity/schema/location.hpp), and the session's [identity cursor](../../@engine-next/src/identity/service/identity_issuer.hpp), outside the journal: refused commands never reissue identities. |
| [`random`](../../@engine-next/src/random/service/random.hpp) | The xoshiro128** gameplay stream and its skips; proven against the published sequence. |
| [`journal`](../../@engine-next/src/journal/service/journal.hpp) | The World's undo log: journaled columns, a deduplicated command tier, a savepoint tier and snapshots of the columns as of a savepoint or as the command found them; proven against a deep-copy model. |
| [`world`](../../@engine-next/src/world/service/world.hpp) | The canonical World: journaled columns of Items, Spaces, Jobs and atmospheres, the [identity index](../../@engine-next/src/world/service/identity_index.hpp) (proven against `std::map`), Boards as member lists in Board order indexed by grids with occupancy rows (an unadmitted initial Board reads its members until admission rebuilds its grid), populations by definition and Group in the World and on each Board, owned Spaces, free row lists, closed writers that keep the tables consistent and the [reads](../../@engine-next/src/world/service/world_read.hpp) gameplay owners share. It decides no gameplay and refuses nothing. |
| [`condition`](../../@engine-next/src/condition/fn/evaluate_condition.hpp) | Condition evaluation over [compiled programs](../../@engine-next/src/config/schema/condition_program.hpp): probes, Counter prerequisites, the normalized tree and the witness a failing result reports. Pure. |
| [`material`](../../@engine-next/src/material/fn/match_materials.hpp), [`route`](../../@engine-next/src/route/fn/route_step.hpp) | A Line's material allocation by augmenting paths, and a Move's next step: breadth first toward a target or a wander pick. Pure. |
| [`plan`](../../@engine-next/src/plan/fn/select_plan.hpp) | Outcome selection: gates, roll and weighted draws, and every reference resolved before anything is written. |
| [`apply`](../../@engine-next/src/apply/fn/apply_plan.hpp) | Gameplay mutations and their refusals: effects, placement, tree retirement, Space initialization and reset, Moves and contacts, production starts, payment and cancels, player drops with the [classifier](../../@engine-next/src/apply/fn/drop.hpp) the interaction preview shares, and the start of a game. Refusals roll an attempt back; faults fail the command. |
| [`simulation`](../../@engine-next/src/simulation/fn/advance.hpp) | The phases of a step: the clock, Job barrier, credit and completion, timer turns, atmosphere transitions and the previous Space. |
| [`tool`](../../@engine-next/src/tool/fn/cheat.hpp) | Cheat and [studio](../../@engine-next/src/tool/fn/studio.hpp) commands: spawning and removing Items, showing, relocating and resetting. |
| [`view`](../../@engine-next/src/view/schema/view.hpp) | Read-only projections of the World the Game and Studio show: [Boards](../../@engine-next/src/view/fn/project_board.hpp), [Details with their Lines](../../@engine-next/src/view/fn/project_detail.hpp), [production status](../../@engine-next/src/view/fn/project_status.hpp) and the [Studio reads](../../@engine-next/src/view/fn/studio_read.hpp). Gates, artwork and material readiness evaluate on one read with the projected Item as Self; a fault fails the read. |
| [`presentation`](../../@engine-next/src/presentation/service/presentation.hpp) | What the player observes and what a publication still owes them: Board epochs and their retirement, the Detail watch and the subject it follows, navigation notices, up to 128 pending hint facts with audio cues, and the publication read that renders them with the Board, Detail and [interaction](../../@engine-next/src/presentation/fn/project_interaction.hpp) views. Session-local, never saved or undone. |
| [`session`](../../@engine-next/src/session/service/session.hpp) | One world session and its command transaction: a command commits whole or aborts, a constructed world passes world admission before its first commit, preferences and the random stream are staged until commit and only a changing command advances the sequence; a committed command then contributes to the presentation. It keeps the player's [interaction lease](../../@engine-next/src/presentation/schema/lease.hpp), outside any save. |
| [`protocol`](../../@engine-next/src/protocol/schema/request.hpp) | SKB3 requests and [replies](../../@engine-next/src/protocol/schema/reply.hpp) of the product operations, and the [generated TypeScript codec](../../@engine-next/src/protocol/fn/typescript_protocol.cpp) with its layout hash (`mise run protocol`). |
| [`Engine`](../../@engine-next/src/protocol/service/engine.hpp) | The SKB3 byte boundary hosts call; it admits requests before the kernel and reports `serakki-binary-3:<layout hash>`. The [Node-API host](../../@napi/src/napi_next.cpp) is `serakki-engine-next.node`. |
| [`checkpoint`](../../@engine-next/src/checkpoint/schema/checkpoint.hpp) | The persisted world in the save format's shape, its [admission](../../@engine-next/src/checkpoint/fn/admit_checkpoint.hpp) and its [image](../../@engine-next/src/checkpoint/fn/world_image.hpp) into and out of the World. |
| [`failure`](../../@engine-next/src/failure/schema/failure.hpp), [`receipt`](../../@engine-next/src/receipt/schema/event.hpp) | Refusals as `{ code, fields }` with their [codes](../../@engine-next/src/failure/constant/failure_code.hpp), and a command's [raw receipts](../../@engine-next/src/receipt/service/receipt_log.hpp) with their [projection](../../@engine-next/src/receipt/fn/project_receipts.hpp) to the events its final World still witnesses. |
