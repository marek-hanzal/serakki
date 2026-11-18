# Gameplay values and core navigation

The canonical live World and its writers live in [engine](../../../@engine/README.md).
This TypeScript domain retains the shared saved [CheatStateSchema](schema/CheatStateSchema.ts).
Portable Item receipts belong to State. These values expose no mutation, execution scope or runtime store.
[GAME.MD](../../../wiki/_internal/engine/game.md) owns gameplay meaning.

| Concern | Public owner |
| --- | --- |
| C++ World, indexes and rollback | [World](../../../@engine/src/world/service/world.hpp) |
| Complete new/restore admission | [WorldAdmission](../../../@engine/src/world_admission/service/world_admission.hpp) |
| Core commands, projections and inspection | [Engine](../../../@engine/src/session/service/engine.hpp) |
| Native/WASM host, pacing and saves | [engine-worker](../engine-worker/README.md) |
| Process admission, credit and retirement | [game-worker](../game-worker/README.md) |
| Portable State and complete Checkpoint | [StateSchema](../game-persistence/schema/StateSchema.ts), [CheckpointSchema](../game-persistence/schema/CheckpointSchema.ts) |
| Cold labelled diagnostics | [readEngineDiagnosticRuntimeFn](../game-incident/fn/readEngineDiagnosticRuntimeFn.ts) |
| Semantic Board/Detail values | [GameViewSchema](../game-view/schema/GameViewSchema.ts) |

C++ alone resolves live gameplay facts and commits World, RNG and ordered receipts.
JavaScript receives bounded projections during play and complete checkpoints only
at explicit persistence or diagnostic boundaries. Immutable authored definitions
remain host data for labels, resources, Studio and Graph. Save values never become
a second live world.
