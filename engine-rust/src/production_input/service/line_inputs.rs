use std::collections::{HashMap, HashSet};

use crate::allocate_materials::{MaterialSlot, allocate_materials};
use crate::counter::{CounterNumber, CounterState};
use crate::engine_error::{EngineError, ErrorCode};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::game_persistence::CheckpointState;
use crate::game_runtime::RuntimeDraft;
use crate::item_query::Selector;
use crate::production::{Input, ProductionLine};
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;
use crate::space::remove_item;

pub enum InputPlan {
    Counter {
        item_id: String,
        item_uid: String,
        counter_uid: String,
        cost: CounterNumber,
    },
    Materials {
        item_ids: Vec<String>,
    },
}

pub fn resolve_inputs(
    state: &CheckpointState,
    owner: &RuntimeItem,
    line: &ProductionLine,
    config: &GameConfig,
) -> Result<Vec<Option<InputPlan>>, EngineError> {
    let busy: HashSet<_> = state
        .jobs
        .iter()
        .map(|job| job.owner_item_id.as_str())
        .collect();
    let mut material_slots = Vec::new();
    for input in &line.input {
        let Input::Materials { query, quantity } = input else {
            continue;
        };
        if *quantity == 0 {
            return Err(EngineError::new(
                ErrorCode::InvalidRuntime,
                "Material quantity must be positive.",
            ));
        }
        let mut candidates = Vec::new();
        for candidate in &state.items {
            if candidate.id == owner.id
                || busy.contains(candidate.id.as_str())
                || !query.distance.matches(&owner.location, &candidate.location)
            {
                continue;
            }
            let definition = config.items.get(&candidate.item_uid).ok_or_else(|| {
                EngineError::new(ErrorCode::InvalidRuntime, "Material definition is missing.")
            })?;
            let matches = match &query.selector {
                Selector::Any => true,
                Selector::Item { item_uid } => *item_uid == candidate.item_uid,
                Selector::Group { group } => definition.groups.contains(group),
            };
            if matches {
                candidates.push(candidate);
            }
        }
        candidates.sort_by_key(|item| {
            (
                u128::from(owner.location.position.x.abs_diff(item.location.position.x))
                    + u128::from(owner.location.position.y.abs_diff(item.location.position.y)),
                item.location.position.y,
                item.location.position.x,
                &item.id,
            )
        });
        material_slots.push(MaterialSlot {
            candidates: candidates.iter().map(|item| item.id.clone()).collect(),
            quantity: *quantity,
        });
    }
    let allocations = allocate_materials(&material_slots);
    let mut material_index = 0;
    let mut spent: HashMap<&str, i64> = HashMap::new();
    let mut plans = Vec::new();
    for input in &line.input {
        plans.push(match input {
            Input::Materials { quantity, .. } => {
                let ids = &allocations[material_index];
                material_index += 1;
                (ids.len() == *quantity).then(|| InputPlan::Materials {
                    item_ids: ids.clone(),
                })
            }
            Input::Counter { counter_uid, cost } => {
                if cost.hundredths() <= 0 {
                    return Err(EngineError::new(
                        ErrorCode::InvalidRuntime,
                        "Counter cost must be positive.",
                    ));
                }
                let definition = config.items.get(&owner.item_uid).and_then(|item| {
                    item.counters
                        .iter()
                        .find(|counter| counter.uid == *counter_uid)
                });
                let value = owner
                    .counters
                    .as_ref()
                    .and_then(|values| values.get(counter_uid));
                let (Some(definition), Some(value)) = (definition, value) else {
                    return Err(EngineError::domain(
                        "CounterEvaluationError",
                        "Self Counter is missing.",
                    ));
                };
                let remaining = value.value.hundredths()
                    - definition
                        .min
                        .map_or(-100_000_000, CounterNumber::hundredths)
                    - spent.get(counter_uid.as_str()).copied().unwrap_or(0);
                if remaining < cost.hundredths() {
                    None
                } else {
                    *spent.entry(counter_uid).or_default() += cost.hundredths();
                    Some(InputPlan::Counter {
                        item_id: owner.id.clone(),
                        item_uid: owner.item_uid.clone(),
                        counter_uid: counter_uid.clone(),
                        cost: *cost,
                    })
                }
            }
        });
    }
    Ok(plans)
}

/// Pay all Counters, validate the complete disjoint cohort, then destroy identities in authored order.
pub fn apply_inputs(
    draft: &mut RuntimeDraft,
    plans: &[InputPlan],
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<(), EngineError> {
    for plan in plans {
        let InputPlan::Counter {
            item_id,
            item_uid,
            counter_uid,
            cost,
        } = plan
        else {
            continue;
        };
        let item = draft
            .state
            .items
            .iter_mut()
            .find(|item| item.id == *item_id)
            .filter(|item| item.item_uid == *item_uid)
            .ok_or_else(|| {
                EngineError::domain("InputRunPlanInvalidError", "Counter payer changed.")
            })?;
        let definition = config.items.get(item_uid).and_then(|item| {
            item.counters
                .iter()
                .find(|counter| counter.uid == *counter_uid)
        });
        let previous = item
            .counters
            .as_ref()
            .and_then(|values| values.get(counter_uid));
        let (Some(definition), Some(previous)) = (definition, previous) else {
            return Err(EngineError::domain(
                "InputRunPlanInvalidError",
                "Counter payment is stale.",
            ));
        };
        let value = previous.value.hundredths() - cost.hundredths();
        if value
            < definition
                .min
                .map_or(-100_000_000, CounterNumber::hundredths)
        {
            return Err(EngineError::domain(
                "InputRunPlanInvalidError",
                "Counter payment crosses its minimum.",
            ));
        }
        let previous = previous.clone();
        let state = CounterState {
            value: CounterNumber::from_hundredths(value)?,
        };
        item.counters
            .as_mut()
            .expect("Payer Counter map was checked")
            .insert(counter_uid.clone(), state.clone());
        item.revision = format!("revision:{}", identity.issue()?);
        draft
            .facts
            .push(EngineFact::Event(GameEvent::CounterChanged {
                item_id: item_id.clone(),
                item_uid: item_uid.clone(),
                counter_uid: counter_uid.clone(),
                previous,
                state,
            }));
    }
    let mut claimed = HashSet::new();
    for plan in plans {
        let InputPlan::Materials { item_ids } = plan else {
            continue;
        };
        for id in item_ids {
            if !claimed.insert(id) || !draft.state.items.iter().any(|item| item.id == *id) {
                return Err(EngineError::domain(
                    "InputRunPlanInvalidError",
                    "Material cohort is stale or duplicated.",
                ));
            }
        }
    }
    for plan in plans {
        let InputPlan::Materials { item_ids } = plan else {
            continue;
        };
        for id in item_ids {
            let item = draft
                .state
                .items
                .iter()
                .find(|item| item.id == *id)
                .cloned()
                .ok_or_else(|| {
                    EngineError::domain(
                        "InputRunPlanInvalidError",
                        "Earlier destruction retired a selected material.",
                    )
                })?;
            draft
                .facts
                .extend(remove_item(&mut draft.state, id, config)?);
            draft.facts.push(EngineFact::Event(GameEvent::ItemConsumed {
                space: item.location.space.clone(),
                source_item_id: item.id,
                item_uid: item.item_uid,
                source_location: item.location,
            }));
        }
    }
    Ok(())
}
