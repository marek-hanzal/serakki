use crate::input_plan_failure::InputPlanFailure;
use crate::outcome_result::OutcomeBlockReason;
use std::collections::{HashMap, HashSet};

use crate::allocate_materials::{MaterialSlot, allocate_materials};
use crate::counter::{CounterNumber, CounterState};
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::game_persistence::CheckpointState;
use crate::game_runtime::RuntimeDraft;
use crate::item_query::Selector;
use crate::production::{Input, ProductionLine};
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;
use crate::space::remove_item;

pub struct InputPlan {
    pub owner_item_id: String,
    pub production_uid: String,
    pub input_index: usize,
    pub payment: InputPayment,
}

pub enum InputPayment {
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

pub enum InputResolution {
    Payable(InputPlan),
    Unavailable { input_index: usize },
}

impl InputPlan {
    fn invalid(&self, item_id: &str, reason: InputPlanFailure, message: &str) -> EngineError {
        EngineError::blocked(
            OutcomeBlockReason::InputRunPlanInvalid {
                owner_item_id: Some(self.owner_item_id.clone()),
                production_uid: Some(self.production_uid.clone()),
                input_index: Some(self.input_index),
                item_id: item_id.to_owned(),
                reason,
            },
            message,
        )
    }
}

pub fn resolve_inputs(
    state: &CheckpointState,
    owner: &RuntimeItem,
    line: &ProductionLine,
    config: &GameConfig,
) -> Result<Vec<InputResolution>, EngineError> {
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
                ErrorKind::InvalidRuntime,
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
                EngineError::new(ErrorKind::InvalidRuntime, "Material definition is missing.")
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
                owner
                    .location
                    .position
                    .x
                    .abs_diff(item.location.position.x)
                    .max(owner.location.position.y.abs_diff(item.location.position.y)),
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
    for (input_index, input) in line.input.iter().enumerate() {
        let payment = match input {
            Input::Materials { quantity, .. } => {
                let ids = &allocations[material_index];
                material_index += 1;
                (u64::try_from(ids.len()).expect("Allocated identity counts fit u64") == *quantity)
                    .then(|| InputPayment::Materials {
                        item_ids: ids.clone(),
                    })
            }
            Input::Counter { counter_uid, cost } => {
                if cost.hundredths() <= 0 {
                    return Err(EngineError::new(
                        ErrorKind::InvalidRuntime,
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
                        DomainError::CounterMissing {
                            item_id: owner.id.clone(),
                            counter_uid: counter_uid.clone(),
                        },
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
                    Some(InputPayment::Counter {
                        item_id: owner.id.clone(),
                        item_uid: owner.item_uid.clone(),
                        counter_uid: counter_uid.clone(),
                        cost: *cost,
                    })
                }
            }
        };
        plans.push(match payment {
            Some(payment) => InputResolution::Payable(InputPlan {
                owner_item_id: owner.id.clone(),
                production_uid: line.uid.clone(),
                input_index,
                payment,
            }),
            None => InputResolution::Unavailable { input_index },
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
        let InputPayment::Counter {
            item_id,
            item_uid,
            counter_uid,
            cost,
        } = &plan.payment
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
                plan.invalid(
                    item_id,
                    InputPlanFailure::PayerChanged,
                    "Counter payer changed.",
                )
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
            return Err(plan.invalid(
                item_id,
                InputPlanFailure::CounterMissing,
                "Counter payment is stale.",
            ));
        };
        let value = previous.value.hundredths() - cost.hundredths();
        if value
            < definition
                .min
                .map_or(-100_000_000, CounterNumber::hundredths)
        {
            return Err(plan.invalid(
                item_id,
                InputPlanFailure::CounterMinimum,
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
        let InputPayment::Materials { item_ids } = &plan.payment else {
            continue;
        };
        for id in item_ids {
            if !claimed.insert(id) || !draft.state.items.iter().any(|item| item.id == *id) {
                return Err(plan.invalid(
                    id,
                    InputPlanFailure::MaterialStaleOrDuplicated,
                    "Material cohort is stale or duplicated.",
                ));
            }
        }
    }
    for plan in plans {
        let InputPayment::Materials { item_ids } = &plan.payment else {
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
                    plan.invalid(
                        id,
                        InputPlanFailure::MaterialRetired,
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
