use serde::{Deserialize, Serialize};

use crate::game_time::GameTime;

/// Authored startup data, read from the requested Config before runtime initialization.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StartSpec {
    pub time: GameTime,
    pub current_space_uid: String,
    pub initial_space_uids: Vec<String>,
}
