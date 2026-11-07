use std::collections::{BTreeMap, HashSet};

use serde::Deserialize;
use serde_json::json;

use crate::counter::{CounterNumber, CounterState};
use crate::engine_error::{EngineError, ErrorCode};
use crate::game_config::{GameConfig, ItemDefinition};
use crate::game_event::{EngineFact, GameEvent};
use crate::game_runtime::RuntimeDraft;
use crate::item_location::{BoardLocation, BoardScope, Position};
use crate::reaction_state::{ReactionState, ReactionStatus};
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;
use crate::schedule_state::{IntervalState, ScheduleState};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DropStatus {
    Placed,
    Blocked,
}

#[derive(Deserialize)]
struct Geometry {
    width: u64,
    height: u64,
    #[serde(default)]
    mask: Vec<Position>,
}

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
struct AutonomousDefinitions {
    #[serde(default)]
    interval: Vec<InitialInterval>,
    #[serde(default)]
    reactions: Vec<InitialReaction>,
}

fn invalid_drop(error: impl std::fmt::Display) -> EngineError {
    EngineError::new(
        ErrorCode::InvalidRuntime,
        format!("TS-admitted Drop data is invalid: {error}."),
    )
}

fn initial_counters(
    definition: &ItemDefinition,
) -> Result<Option<BTreeMap<String, CounterState>>, EngineError> {
    let mut counters = BTreeMap::new();
    for counter in &definition.counters {
        let source = definition.source["counters"]
            .as_array()
            .and_then(|definitions| {
                definitions
                    .iter()
                    .find(|value| value["uid"].as_str() == Some(&counter.uid))
            })
            .ok_or_else(|| invalid_drop("Counter initial definition is missing"))?;
        let value: CounterNumber =
            serde_json::from_value(source["initial"].clone()).map_err(invalid_drop)?;
        counters.insert(counter.uid.clone(), CounterState { value });
    }
    Ok((!counters.is_empty()).then_some(counters))
}

/// This Drop slice places fresh Items on one initialized Board. Capacity for the
/// complete quantity is checked before issuing any identity; nearest order is Manhattan/y/x.
pub fn apply_drop(
    draft: &mut RuntimeDraft,
    origin: &BoardLocation,
    origin_item_id: &str,
    item_uid: &str,
    quantity: u64,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<DropStatus, EngineError> {
    let definition = config.items.get(item_uid).ok_or_else(|| {
        EngineError::domain(
            "ItemNotFoundError",
            format!("Drop Item {item_uid} is missing."),
        )
    })?;
    let Some(source) = draft
        .state
        .space_uid_by_instance
        .get(&origin.space)
        .and_then(|space_uid| config.spaces.get(space_uid))
    else {
        // TS treats missing active destination geometry as an expected output block.
        return Ok(DropStatus::Blocked);
    };
    let geometry: Geometry = serde_json::from_value(source.clone()).map_err(invalid_drop)?;
    if !(1..=64).contains(&geometry.width) || !(1..=64).contains(&geometry.height) {
        return Err(invalid_drop(
            "Board dimensions are outside the canonical 1..64 range",
        ));
    }
    let mask: HashSet<_> = geometry.mask.iter().map(|cell| (cell.x, cell.y)).collect();
    let occupied: HashSet<_> = draft
        .state
        .items
        .iter()
        .filter(|item| item.location.space == origin.space)
        .map(|item| (item.location.position.x, item.location.position.y))
        .collect();
    let mut locations = Vec::new();
    for y in 0..geometry.height {
        for x in 0..geometry.width {
            if !mask.contains(&(x, y)) && !occupied.contains(&(x, y)) {
                locations.push(BoardLocation {
                    scope: BoardScope::Board,
                    space: origin.space.clone(),
                    position: Position { x, y },
                });
            }
        }
    }
    if (locations.len() as u64) < quantity {
        return Ok(DropStatus::Blocked);
    }
    locations.sort_by_key(|location| {
        (
            u128::from(location.position.x.abs_diff(origin.position.x))
                + u128::from(location.position.y.abs_diff(origin.position.y)),
            location.position.y,
            location.position.x,
        )
    });
    let counters = initial_counters(definition)?;
    let autonomous: AutonomousDefinitions =
        serde_json::from_value(definition.source.clone()).map_err(invalid_drop)?;
    let schedule: Option<ScheduleState> = (!autonomous.interval.is_empty()).then(|| {
        autonomous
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
    let reactions: Option<BTreeMap<String, ReactionState>> = (!autonomous.reactions.is_empty())
        .then(|| {
            autonomous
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
    // The complete capacity proof above bounds this conversion on native and WASM32 alike.
    let quantity = usize::try_from(quantity).expect("Admitted Drop quantity fits Board capacity");
    for location in locations.into_iter().take(quantity) {
        let id = format!("runtime:item:{}", identity.issue()?);
        let source = json!({ "id": id, "itemUid": item_uid, "location": location });
        let mut item: RuntimeItem = serde_json::from_value(source).map_err(invalid_drop)?;
        item.counters = counters.clone();
        item.schedule = schedule.clone();
        item.reactions = reactions.clone();
        item.revision = format!("revision:{}", identity.issue()?);
        draft.facts.push(EngineFact::Event(GameEvent::ItemSpawned {
            item_id: item.id.clone(),
            item_uid: item.item_uid.clone(),
            origin_item_id: origin_item_id.to_owned(),
            location: item.location.clone(),
        }));
        draft.state.items.push(item);
    }
    Ok(DropStatus::Placed)
}
