use crate::outcome_result::{OutcomeBlock, OutcomeBlockReason};
use serde::Deserialize;

use crate::engine_error::{EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent, JobEvent};
use crate::game_runtime::RuntimeDraft;
use crate::item_location::Position;
use crate::outcome_result::{OutcomeNoop, OutcomeStatus};
use crate::prepared_outcome::Placement;
use crate::runtime_item::RuntimeItem;

#[derive(Deserialize)]
struct Geometry {
    width: u64,
    height: u64,
    #[serde(default)]
    mask: Vec<Position>,
}

/// Force removal owns root cancellation and exact identity cleanup. Interior Jobs are
/// discarded silently by Space lifetime; a replacement must claim only the released cell.
pub fn remove(
    draft: &mut RuntimeDraft,
    owner_id: &str,
    replacement: Option<RuntimeItem>,
    config: &GameConfig,
) -> Result<OutcomeStatus, EngineError> {
    let Some(owner) = draft
        .state
        .items
        .iter()
        .find(|item| item.id == owner_id)
        .cloned()
    else {
        return Ok(OutcomeStatus::Noop(OutcomeNoop::SubjectRetired {
            item_id: owner_id.to_owned(),
        }));
    };
    let mut candidate = RuntimeDraft {
        state: draft.state.clone(),
        facts: Vec::new(),
    };
    for job in &candidate.state.jobs {
        if job.owner_item_id == owner.id {
            candidate
                .facts
                .push(EngineFact::Event(GameEvent::JobAborted {
                    job: JobEvent {
                        space: owner.location.space.clone(),
                        job_id: job.id.clone(),
                        owner_item_id: owner.id.clone(),
                        item_uid: owner.item_uid.clone(),
                        production_uid: job.production_uid.clone(),
                    },
                    reason: "owner-removed".to_owned(),
                }));
        }
    }
    candidate
        .state
        .jobs
        .retain(|job| job.owner_item_id != owner.id);
    candidate.facts.extend(crate::space::remove_item(
        &mut candidate.state,
        &owner.id,
        config,
    )?);
    if let Some(replacement) = replacement {
        let definition_uid = candidate
            .state
            .space_uid_by_instance
            .get(&owner.location.space)
            .ok_or_else(|| {
                EngineError::blocked(
                    OutcomeBlockReason::SpaceNotFound {
                        space: Some(owner.location.space.clone()),
                        space_uid: None,
                    },
                    "Replacement origin Space is missing.",
                )
            })?;
        let source = config.spaces.get(definition_uid).ok_or_else(|| {
            EngineError::blocked(
                OutcomeBlockReason::SpaceNotFound {
                    space: Some(owner.location.space.clone()),
                    space_uid: Some(definition_uid.clone()),
                },
                "Replacement origin definition is missing.",
            )
        })?;
        let geometry: Geometry = serde_json::from_value(source.clone())
            .map_err(|error| EngineError::new(ErrorKind::InvalidRuntime, error.to_string()))?;
        let position = &owner.location.position;
        if replacement.location != owner.location
            || position.x >= geometry.width
            || position.y >= geometry.height
            || geometry.mask.iter().any(|cell| cell == position)
            || candidate
                .state
                .items
                .iter()
                .any(|item| item.location == owner.location)
        {
            return Ok(OutcomeStatus::Blocked(OutcomeBlock::new(
                OutcomeBlockReason::PlacementUnavailable {
                    item_uid: replacement.item_uid.clone(),
                    space: owner.location.space.clone(),
                    placement: Placement::Drop,
                    quantity: 1,
                    remaining_quantity: 1,
                },
                "board:full",
            )));
        }
        candidate
            .facts
            .push(EngineFact::Event(GameEvent::ItemSpawned {
                item_id: replacement.id.clone(),
                item_uid: replacement.item_uid.clone(),
                origin_item_id: owner.id.clone(),
                location: replacement.location.clone(),
            }));
        candidate.state.items.push(replacement);
    }
    draft.state = candidate.state;
    draft.facts.extend(candidate.facts);
    Ok(OutcomeStatus::Applied)
}
