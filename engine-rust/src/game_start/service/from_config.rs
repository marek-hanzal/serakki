use crate::engine_error::EngineError;
use crate::game_cheat::CheatState;
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::start_spec::StartSpec;
use std::rc::Rc;

/// The fresh unstarted world owns no spaces or issued IDs. Startup is a separate
/// canonical write; only its successful result has a live current Space.
pub fn from_config(start: &StartSpec, config: &GameConfig) -> Result<CheckpointState, EngineError> {
    Ok(CheckpointState {
        time: start.time,
        entry_seen: false,
        current_playlist_uid: config.default_playlist_uid,
        cheats: CheatState {
            ever_enabled: false,
            speed_up_gameplay: false,
        },
        current_space: 0,
        previous_space: None,
        spaces: Rc::new(Vec::new()),
        items: Rc::new(Vec::new()),
        jobs: Rc::new(Vec::new()),
        atmosphere_by_space: None,
    })
}
