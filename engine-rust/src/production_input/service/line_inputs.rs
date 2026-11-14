use crate::input_plan_failure::InputPlanFailure;
use crate::outcome_result::OutcomeBlockReason;
use std::collections::HashSet;

use crate::allocate_materials::{MaterialSlot, allocate_materials};
use crate::engine_error::{EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::game_persistence::CheckpointState;
use crate::game_runtime::RuntimeDraft;
use crate::identity_order::compare;
use crate::item_query::Selector;
use crate::production::{Input, ProductionLine};
use crate::runtime_item::RuntimeItem;

pub struct InputPlan {
    pub owner_item_id: String,
    pub production_uid: String,
    pub input_index: usize,
    pub item_ids: Vec<String>,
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
                production_uid: self.production_uid.clone(),
                input_index: self.input_index,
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
    let mut material_slots = Vec::new();
    for input in &line.input {
        let Input::Materials { query, quantity } = input;
        if *quantity == 0 {
            return Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "Material quantity must be positive.",
            ));
        }
        let mut candidates = Vec::new();
        for candidate in state.items.iter() {
            if candidate.id == owner.id
                || !candidate.is_available()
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
                Selector::Group { group_uid } => definition.groups.contains(group_uid),
            };
            if matches {
                candidates.push(candidate);
            }
        }
        candidates.sort_by(|left, right| {
            let position_rank = |item: &RuntimeItem| {
                (
                    owner
                        .location
                        .position
                        .x
                        .abs_diff(item.location.position.x)
                        .max(owner.location.position.y.abs_diff(item.location.position.y)),
                    item.location.position.y,
                    item.location.position.x,
                )
            };
            position_rank(left)
                .cmp(&position_rank(right))
                .then_with(|| compare(&left.id, &right.id))
        });
        material_slots.push(MaterialSlot {
            candidates: candidates.iter().map(|item| item.id.clone()).collect(),
            quantity: *quantity,
        });
    }
    let allocations = allocate_materials(&material_slots);
    let plans = line
        .input
        .iter()
        .zip(allocations)
        .enumerate()
        .map(|(input_index, (input, item_ids))| {
            let Input::Materials { quantity, .. } = input;
            if u64::try_from(item_ids.len()).expect("Allocated identity counts fit u64")
                == *quantity
            {
                InputResolution::Payable(InputPlan {
                    owner_item_id: owner.id.clone(),
                    production_uid: line.uid.clone(),
                    input_index,
                    item_ids,
                })
            } else {
                InputResolution::Unavailable { input_index }
            }
        })
        .collect();
    Ok(plans)
}

/// Validate the complete disjoint cohort, then destroy identities in authored order.
pub fn apply_inputs(
    draft: &mut RuntimeDraft,
    plans: &[InputPlan],
    config: &GameConfig,
) -> Result<(), EngineError> {
    let mut claimed = HashSet::new();
    for plan in plans {
        for id in &plan.item_ids {
            if !claimed.insert(id)
                || !draft
                    .state
                    .items
                    .iter()
                    .find(|item| item.id == *id)
                    .is_some_and(RuntimeItem::is_available)
            {
                return Err(plan.invalid(
                    id,
                    InputPlanFailure::MaterialStaleOrDuplicated,
                    "Material cohort is stale or duplicated.",
                ));
            }
        }
    }
    for plan in plans {
        for id in &plan.item_ids {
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
            crate::force_remove::remove(draft, id, None, config)?;
            draft.facts.push(EngineFact::Event(GameEvent::ItemConsumed {
                space: item.location.space.clone(),
                source_item_id: item.id.clone(),
                owner_item_id: plan.owner_item_id.clone(),
                item_uid: item.item_uid.clone(),
                source_location: item.location.clone(),
            }));
        }
    }
    Ok(())
}
