#[path = "game_runtime/error/engine_error.rs"]
pub mod engine_error;
#[path = "game_cheat/schema/cheat_state.rs"]
pub mod game_cheat;
#[path = "game_persistence/schema/checkpoint.rs"]
pub mod game_persistence;
#[path = "game_random/service/seeded_random.rs"]
pub mod game_random;
#[path = "game_runtime/service/runtime.rs"]
pub mod game_runtime;
#[path = "game_time/schema/game_time.rs"]
pub mod game_time;
#[path = "game_worker/service/engine.rs"]
pub mod game_worker;

#[cfg(target_arch = "wasm32")]
#[path = "game_worker/worker/wasm_engine.rs"]
mod wasm_engine;
