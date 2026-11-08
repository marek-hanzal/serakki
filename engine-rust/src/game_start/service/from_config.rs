use serde_json::json;

use crate::engine_error::{EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::resolve_space_instance::instance_id;
use crate::start_spec::StartSpec;

/// The initial sequence-zero world has no initialized rooms, Items or identity draws.
/// Its current instance becomes valid only when the separate start transaction succeeds.
pub fn from_config(start: &StartSpec, config: &GameConfig) -> Result<CheckpointState, EngineError> {
    serde_json::from_value(json!({
        "time": start.time,
        "entrySeen": false,
        "currentPlaylistUid": config.default_playlist_uid,
        "cheats": { "everEnabled": false, "speedUpGameplay": false },
        "currentSpace": instance_id(&start.current_space_uid, None),
        "spaceUidByInstance": {},
        "items": [],
        "jobs": [],
    }))
    .map_err(|error| EngineError::new(ErrorKind::InvalidRuntime, error.to_string()))
}
