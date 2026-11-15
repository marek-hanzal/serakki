use serde::{Deserialize, Serialize};

use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::game_persistence::CheckpointState;
use crate::game_random::WorldRandom;
use crate::game_runtime::RuntimeDraft;
use crate::interaction::{InteractionApply, apply};
use crate::outcome_result::OutcomeStatus;
use crate::read_interaction::{InteractionSelection, select};
use crate::runtime_identity::RuntimeIdAllocator;
use crate::runtime_item::RuntimeItem;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ApplyReceiveCommand {
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    source_item_id: u64,
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    source_revision: u64,
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    target_item_id: u64,
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    target_revision: u64,
}

/// The operation's own before/after participants precede outer navigation settlement.
/// Absent after participants mean exact identity retirement, never a lookup fallback.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApplyReceiveResult {
    pub event: GameEvent,
    pub source_before: RuntimeItem,
    pub target_before: RuntimeItem,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_after: Option<RuntimeItem>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub target_after: Option<RuntimeItem>,
}

/// Exact direct interaction admission, causal invocation, fact ordering and participant
/// receipt have one owner. The caller owns the enclosing canonical transaction.
pub fn apply_receive(
    draft: &mut RuntimeDraft,
    condition_snapshot: &CheckpointState,
    command: &ApplyReceiveCommand,
    config: &GameConfig,
    identity: &mut RuntimeIdAllocator,
    random: &mut WorldRandom,
) -> Result<ApplyReceiveResult, EngineError> {
    if command.source_item_id == command.target_item_id {
        return Err(EngineError::domain(
            DomainError::InteractionSameItem,
            "An interaction requires distinct Items.",
        ));
    }
    let participant = |id: &u64| {
        draft
            .find_item_slot(id, None)
            .map(|index| draft.state.items[index].clone())
            .ok_or_else(|| {
                EngineError::domain(
                    DomainError::ItemNotFound {
                        item_id: Some(id.to_owned()),
                        item_uid: None,
                    },
                    "Interaction participant is missing.",
                )
            })
    };
    let source = participant(&command.source_item_id)?;
    let target = participant(&command.target_item_id)?;
    for (item, expected) in [
        (&source, &command.source_revision),
        (&target, &command.target_revision),
    ] {
        if item.revision != *expected {
            return Err(EngineError::domain(
                DomainError::RevisionConflict {
                    item_id: item.id,
                    expected_revision: *expected,
                    actual_revision: item.revision,
                },
                "Interaction participant revision is stale.",
            ));
        }
    }
    source.assert_available()?;
    target.assert_available()?;
    let InteractionSelection::Selected(selected) = select(&source, &target, config)? else {
        return Err(EngineError::domain(
            DomainError::InteractionRuleNotFound,
            "No Apply or Receive rule matches the participants.",
        ));
    };
    let fact_start = draft.facts.len();
    match apply(
        draft,
        InteractionApply {
            condition_snapshot,
            source: &source,
            target: &target,
            selected: &selected,
        },
        config,
        identity,
        random,
    )? {
        OutcomeStatus::Blocked(block) => return Err(block.into()),
        OutcomeStatus::Accepted => (),
    }
    let event = GameEvent::ItemInteracted {
        space: source.location.space,
        source_item_id: source.id,
        source_item_uid: source.item_uid,
        target_item_id: target.id,
        target_item_uid: target.item_uid,
        interaction_uid: selected.rule.uid,
        on: selected.rule.on.as_str().to_owned(),
        via: None,
        target_location: None,
    };
    draft
        .facts
        .insert(fact_start, EngineFact::Event(event.clone()));
    Ok(ApplyReceiveResult {
        event,
        source_after: draft
            .find_item_slot(&source.id, None)
            .map(|index| draft.state.items[index].clone()),
        target_after: draft
            .find_item_slot(&target.id, None)
            .map(|index| draft.state.items[index].clone()),
        source_before: source,
        target_before: target,
    })
}
