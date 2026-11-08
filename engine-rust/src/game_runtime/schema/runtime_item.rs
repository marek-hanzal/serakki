use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::counter::CounterState;
use crate::engine_error::{EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::item_location::BoardLocation;
use crate::reaction_state::ReactionState;
use crate::schedule_state::ScheduleState;

/// Canonical live Item fields with a portable codec; the session revision is never saved.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeItem {
    pub id: String,
    pub item_uid: String,
    pub location: BoardLocation,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub counters: Option<BTreeMap<String, CounterState>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub inventories: Option<BTreeMap<String, String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub schedule: Option<ScheduleState>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reactions: Option<BTreeMap<String, ReactionState>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reaction_sequence: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub interaction_sequence: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub movement_hold_id: Option<String>,
    #[serde(skip)]
    pub revision: String,
    #[serde(flatten)]
    unported: Map<String, Value>,
}

impl RuntimeItem {
    pub fn terminal_snapshot(&self, config: &GameConfig) -> Result<Value, EngineError> {
        let definition = config.items.get(&self.item_uid).ok_or_else(|| {
            EngineError::new(
                ErrorKind::InvalidRuntime,
                "Removed Item definition is missing.",
            )
        })?;
        let mut snapshot = serde_json::to_value(self).expect("Admitted Item fields serialize");
        let object = snapshot
            .as_object_mut()
            .expect("RuntimeItem serializes as an object");
        object.remove("itemUid");
        object.insert("item".into(), definition.source.clone());
        object.insert("revision".into(), Value::String(self.revision.clone()));
        Ok(snapshot)
    }
}
