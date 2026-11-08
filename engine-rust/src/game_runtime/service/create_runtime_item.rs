use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::json;

use crate::counter::CounterState;
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::item_location::BoardLocation;
use crate::reaction_state::{ReactionState, ReactionStatus};
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;
use crate::schedule_state::IntervalState;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct InitialInterval {
    uid: String,
    interval_ms: u64,
}

#[derive(Deserialize)]
struct InitialReaction {
    uid: String,
}

#[derive(Deserialize)]
struct InitialDefinitions {
    #[serde(default)]
    interval: Vec<InitialInterval>,
    #[serde(default)]
    reactions: Vec<InitialReaction>,
}

fn invalid_initial(error: impl std::fmt::Display) -> EngineError {
    EngineError::new(
        ErrorKind::InvalidRuntime,
        format!("Item initial state is invalid: {error}."),
    )
}

/// Every fresh identity starts from authored values; creation does not initialize Inventory
/// rooms or dispatch clocks/Reactions. Identity allocation remains outside draft rollback.
pub fn create(
    item_uid: &str,
    location: BoardLocation,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<RuntimeItem, EngineError> {
    let id = format!("runtime:item:{}", identity.issue()?);
    let definition = config.items.get(item_uid).ok_or_else(|| {
        EngineError::domain(
            DomainError::ItemNotFound {
                item_id: None,
                item_uid: Some(item_uid.to_owned()),
            },
            format!("Item {item_uid} is missing."),
        )
    })?;
    let revision = format!("revision:{}", identity.issue()?);
    let mut item: RuntimeItem = serde_json::from_value(json!({
        "id": id, "itemUid": item_uid, "location": location,
    }))
    .map_err(invalid_initial)?;
    let mut counters = BTreeMap::new();
    for counter in &definition.counters {
        let value = definition.source["counters"]
            .as_array()
            .and_then(|entries| {
                entries
                    .iter()
                    .find(|entry| entry["uid"].as_str() == Some(&counter.uid))
            })
            .ok_or_else(|| invalid_initial("Counter initial is missing"))?;
        counters.insert(
            counter.uid.clone(),
            CounterState {
                value: serde_json::from_value(value["initial"].clone()).map_err(invalid_initial)?,
            },
        );
    }
    item.counters = (!counters.is_empty()).then_some(counters);
    let initial: InitialDefinitions =
        serde_json::from_value(definition.source.clone()).map_err(invalid_initial)?;
    item.schedule = (!initial.interval.is_empty()).then(|| {
        initial
            .interval
            .into_iter()
            .map(|timer| {
                (
                    timer.uid,
                    IntervalState {
                        remaining_ms: timer.interval_ms,
                        pulse_sequence: 0,
                    },
                )
            })
            .collect()
    });
    item.reactions = (!initial.reactions.is_empty()).then(|| {
        initial
            .reactions
            .into_iter()
            .map(|reaction| {
                (
                    reaction.uid,
                    ReactionState {
                        status: ReactionStatus::Armed,
                        sequence: 0,
                    },
                )
            })
            .collect()
    });
    item.revision = revision;
    Ok(item)
}
