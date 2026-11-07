use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CheatState {
    pub enabled: bool,
    pub ever_enabled: bool,
    pub speed_up_gameplay: bool,
}
