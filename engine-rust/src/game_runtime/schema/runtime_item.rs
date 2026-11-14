use std::ops::{Deref, DerefMut};
use std::rc::Rc;

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;

use crate::counter::CounterState;
use crate::engine_error::{EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::item_location::BoardLocation;
use crate::runtime_record::RuntimeRecord;
use crate::schedule_state::ScheduleState;

/// Only omission selects None; explicit null must not erase an authored receipt.
fn deserialize_optional<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

/// Snapshot clones pin one Item; the first write detaches its fields from older snapshots.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(transparent)]
pub struct RuntimeItem(Rc<RuntimeItemFields>);

/// Canonical live fields with a portable codec; the session revision is never saved.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RuntimeItemFields {
    pub id: String,
    pub item_uid: String,
    pub location: BoardLocation,
    #[serde(
        default,
        deserialize_with = "deserialize_optional",
        skip_serializing_if = "Option::is_none"
    )]
    pub counters: Option<RuntimeRecord<CounterState>>,
    #[serde(
        default,
        deserialize_with = "deserialize_optional",
        skip_serializing_if = "Option::is_none"
    )]
    pub inventories: Option<RuntimeRecord<String>>,
    #[serde(
        default,
        deserialize_with = "deserialize_optional",
        skip_serializing_if = "Option::is_none"
    )]
    pub schedule: Option<ScheduleState>,
    #[serde(
        default,
        deserialize_with = "deserialize_optional",
        skip_serializing_if = "Option::is_none"
    )]
    pub interaction_sequence: Option<u64>,
    #[serde(
        default,
        deserialize_with = "deserialize_optional",
        skip_serializing_if = "Option::is_none"
    )]
    pub item_hold_id: Option<String>,
    #[serde(skip)]
    pub revision: String,
}

impl Deref for RuntimeItem {
    type Target = RuntimeItemFields;

    fn deref(&self) -> &Self::Target {
        self.0.as_ref()
    }
}

impl DerefMut for RuntimeItem {
    fn deref_mut(&mut self) -> &mut Self::Target {
        Rc::make_mut(&mut self.0)
    }
}

impl RuntimeItem {
    /// Both handles pin the same immutable fields; every mutation first detaches them.
    pub(crate) fn shares_fields(&self, other: &Self) -> bool {
        Rc::ptr_eq(&self.0, &other.0)
    }

    /// Action eligibility only. Physical observations and owned room lifetimes are independent.
    pub fn is_available(&self) -> bool {
        self.item_hold_id.is_none()
    }

    pub fn assert_available(&self) -> Result<(), EngineError> {
        if self.is_available() {
            return Ok(());
        }
        Err(EngineError::blocked(
            crate::outcome_result::OutcomeBlockReason::ItemHeld {
                item_id: self.id.clone(),
            },
            "The Item is held by an interaction.",
        ))
    }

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
