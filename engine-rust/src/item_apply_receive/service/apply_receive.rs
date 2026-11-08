use serde::Deserialize;
use serde_json::{Value, json};

use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::game_persistence::CheckpointState;
use crate::game_runtime::RuntimeDraft;
use crate::interaction::{InteractionApply, apply};
use crate::outcome_execution::{InteractionVisit, OutcomeExecution};
use crate::outcome_result::OutcomeStatus;
use crate::read_interaction::{InteractionSelection, select, visit_key};
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ApplyReceiveCommand {
    source_item_id: String,
    source_revision: String,
    target_item_id: String,
    target_revision: String,
}

/// The operation's own before/after participants precede outer navigation settlement.
/// Absent after participants mean exact identity retirement, never a lookup fallback.
pub struct ApplyReceiveResult {
    pub event: GameEvent,
    pub source_before: RuntimeItem,
    pub target_before: RuntimeItem,
    pub source_after: Option<RuntimeItem>,
    pub target_after: Option<RuntimeItem>,
}

impl ApplyReceiveResult {
    pub fn into_wire_value(self, config: &GameConfig) -> Result<Value, EngineError> {
        let mut result = json!({
            "event": self.event,
            "sourceBefore": self.source_before.terminal_snapshot(config)?,
            "targetBefore": self.target_before.terminal_snapshot(config)?,
        });
        for (key, item) in [
            ("sourceAfter", self.source_after),
            ("targetAfter", self.target_after),
        ] {
            if let Some(item) = item {
                result[key] = item.terminal_snapshot(config)?;
            }
        }
        Ok(result)
    }
}

/// Exact direct interaction admission, causal invocation, fact ordering and participant
/// receipt have one owner. The caller owns the enclosing canonical transaction.
pub fn apply_receive(
    draft: &mut RuntimeDraft,
    condition_snapshot: &CheckpointState,
    command: &ApplyReceiveCommand,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<ApplyReceiveResult, EngineError> {
    if command.source_item_id == command.target_item_id {
        return Err(EngineError::new(
            ErrorKind::UnsupportedOperation,
            "Direct same-Item interaction admission is not ported.",
        ));
    }
    let participant = |id: &str| {
        draft
            .state
            .items
            .iter()
            .find(|item| item.id == id)
            .cloned()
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
                    item_id: item.id.clone(),
                    expected_revision: expected.clone(),
                    actual_revision: item.revision.clone(),
                },
                "Interaction participant revision is stale.",
            ));
        }
    }
    if source.location.space != target.location.space {
        return Err(EngineError::new(
            ErrorKind::UnsupportedOperation,
            "Direct cross-Space interaction admission is not ported.",
        ));
    }
    let InteractionSelection::Selected(selected) = select(&source, &target, config)? else {
        return Err(EngineError::new(
            ErrorKind::UnsupportedOperation,
            "Direct missing-rule interaction admission is not ported.",
        ));
    };
    let execution = match OutcomeExecution::new().with_visit(visit_key(&source, &target, &selected))
    {
        InteractionVisit::Entered(execution) => execution,
        InteractionVisit::Reentry { .. } => {
            unreachable!("A fresh direct interaction has no prior causal visit")
        }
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
        &execution,
    )? {
        OutcomeStatus::Blocked(block) => return Err(block.into()),
        OutcomeStatus::Applied | OutcomeStatus::Noop(_) => (),
    }
    let event = GameEvent::ItemInteracted {
        space: source.location.space.clone(),
        source_item_id: source.id.clone(),
        source_item_uid: source.item_uid.clone(),
        target_item_id: target.id.clone(),
        target_item_uid: target.item_uid.clone(),
        interaction_uid: selected.rule.uid.clone(),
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
            .state
            .items
            .iter()
            .find(|item| item.id == source.id)
            .cloned(),
        target_after: draft
            .state
            .items
            .iter()
            .find(|item| item.id == target.id)
            .cloned(),
        source_before: source,
        target_before: target,
    })
}
