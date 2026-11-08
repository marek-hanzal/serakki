use crate::engine_error::{EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::game_random::SeededRandom;
use crate::game_runtime::RuntimeDraft;
use crate::interaction_failure::{InteractionBranch, InteractionFailure};
use crate::interaction_schema::InteractionOn;
use crate::outcome::{execute_table, prepare_table};
use crate::outcome_execution::OutcomeExecution;
use crate::outcome_result::OutcomeStatus;
use crate::outcome_result::{OutcomeBlock, OutcomeBlockReason, OutcomeNoop};
use crate::prepared_outcome::{PreparedTable, TableContext};
use crate::read_interaction::SelectedInteraction;
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;

const MAX_SEQUENCE: u64 = 9_007_199_254_740_991;

pub struct InteractionApply<'a> {
    pub condition_snapshot: &'a CheckpointState,
    pub source: &'a RuntimeItem,
    pub target: &'a RuntimeItem,
    pub selected: &'a SelectedInteraction,
}

struct PreparedBranch {
    branch: InteractionBranch,
    subject: RuntimeItem,
    table: PreparedTable,
}

fn available(
    condition_uid: Option<&str>,
    snapshot: &CheckpointState,
    definition_uid: &str,
    subject: &RuntimeItem,
    config: &GameConfig,
    context_runtime: &CheckpointState,
) -> Result<bool, EngineError> {
    match condition_uid {
        None => Ok(true),
        Some(uid) => crate::condition::evaluate_condition_context(
            config,
            snapshot,
            definition_uid,
            subject,
            uid,
            context_runtime,
            &subject.location,
        ),
    }
}

/// Both participant plans resolve before mutation. A rejected selected interaction exposes
/// neither branch, cursor nor facts; its caller decides only whether that whole attempt blocks.
pub fn apply(
    draft: &mut RuntimeDraft,
    props: InteractionApply<'_>,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
    execution: &OutcomeExecution,
) -> Result<OutcomeStatus, EngineError> {
    let InteractionApply {
        condition_snapshot,
        source,
        target,
        selected,
    } = props;
    let rule = &selected.rule;
    if rule.on == InteractionOn::Apply
        && draft
            .state
            .jobs
            .iter()
            .any(|job| job.owner_item_id == source.id)
    {
        return Ok(OutcomeStatus::Blocked(OutcomeBlock::new(
            OutcomeBlockReason::JobOwnerBusy {
                owner_item_id: source.id.clone(),
                job_ids: draft
                    .state
                    .jobs
                    .iter()
                    .filter(|job| job.owner_item_id == source.id)
                    .map(|job| job.id.clone())
                    .collect(),
            },
            "Interaction source owns active work.",
        )));
    }
    let reject = |reason| {
        OutcomeStatus::Blocked(OutcomeBlock::new(
            OutcomeBlockReason::InteractionUnavailable {
                interaction_uid: rule.uid.clone(),
                source_item_id: source.id.clone(),
                target_item_id: target.id.clone(),
                rule_index: selected.index,
                reason,
            },
            "Selected interaction is unavailable.",
        ))
    };
    let (owner, branches) = match rule.on {
        InteractionOn::Apply => (
            source,
            [
                (&rule.dragged, source, InteractionBranch::Dragged),
                (&rule.receiver, target, InteractionBranch::Target),
            ],
        ),
        InteractionOn::Receive => (
            target,
            [
                (&rule.receiver, target, InteractionBranch::Target),
                (&rule.dragged, source, InteractionBranch::Dragged),
            ],
        ),
    };
    let interaction_snapshot = draft.state.clone();
    if !available(
        rule.available.as_deref(),
        condition_snapshot,
        &owner.item_uid,
        owner,
        config,
        &interaction_snapshot,
    )? {
        return Ok(reject(InteractionFailure::AvailabilityUnmet {
            branch: None,
            condition_uid: rule
                .available
                .clone()
                .expect("Only an authored Condition can reject availability"),
        }));
    }
    let seed = match &execution.interaction_seed {
        Some(seed) => format!("serakki:placement-apply-receive:v1:{seed}"),
        None => format!(
            "serakki:apply-receive:v9:{}:{}:{}:{}:{}:{}:{}:{}",
            source.id,
            owner.interaction_sequence.unwrap_or(0),
            source.item_uid,
            target.id,
            target.item_uid,
            selected.index,
            rule.uid,
            rule.on.as_str()
        ),
    };
    let mut random = SeededRandom::new(&seed);
    let mut prepared = Vec::new();
    for (branch, subject, branch_id) in branches {
        let Some(plan) = branch else {
            continue;
        };
        let condition_uid = match plan.get("available") {
            None => None,
            Some(serde_json::Value::String(uid)) => Some(uid.as_str()),
            _ => {
                return Err(EngineError::new(
                    ErrorKind::InvalidRuntime,
                    "Interaction branch Available is invalid.",
                ));
            }
        };
        if !available(
            condition_uid,
            condition_snapshot,
            &owner.item_uid,
            subject,
            config,
            &interaction_snapshot,
        )? {
            return Ok(reject(InteractionFailure::AvailabilityUnmet {
                branch: Some(branch_id),
                condition_uid: condition_uid
                    .expect("Only an authored Condition can reject availability")
                    .to_owned(),
            }));
        }
        let context = TableContext {
            definition_uid: &owner.item_uid,
            subject,
            origin: &subject.location,
            placement_origin: &target.location,
            context_runtime: &interaction_snapshot,
            interaction_target_id: Some(&target.id),
        };
        prepared.push(PreparedBranch {
            branch: branch_id,
            subject: subject.clone(),
            table: prepare_table(condition_snapshot, &context, plan, config, &mut random)?,
        });
    }
    let mut candidate = RuntimeDraft {
        state: draft.state.clone(),
        facts: Vec::new(),
    };
    let mut changed = false;
    if let Some(live) = candidate
        .state
        .items
        .iter_mut()
        .find(|item| item.id == owner.id)
    {
        live.interaction_sequence = Some(
            live.interaction_sequence
                .unwrap_or(0)
                .checked_add(1)
                .filter(|value| *value <= MAX_SEQUENCE)
                .ok_or_else(|| {
                    EngineError::new(
                        ErrorKind::InvalidRuntime,
                        "Interaction sequence exceeds the client number range.",
                    )
                })?,
        );
        // The binding owner's acknowledgement precedes nested effects and their terminal snapshots.
        live.revision = format!("revision:{}", identity.issue()?);
        changed = true;
    }
    for branch in prepared {
        if !candidate
            .state
            .items
            .iter()
            .any(|item| item.id == branch.subject.id && item.item_uid == branch.subject.item_uid)
        {
            return Ok(reject(InteractionFailure::SubjectChanged {
                branch: branch.branch,
                item_id: branch.subject.id,
            }));
        }
        match execute_table(
            &mut candidate,
            &branch.table,
            config,
            identity,
            &mut random,
            execution,
        )? {
            OutcomeStatus::Blocked(cause) => return Ok(OutcomeStatus::Blocked(cause)),
            OutcomeStatus::Applied => changed = true,
            OutcomeStatus::Noop(_) => (),
        }
    }
    draft.state = candidate.state;
    draft.facts.extend(candidate.facts);
    Ok(if changed {
        OutcomeStatus::Applied
    } else {
        OutcomeStatus::Noop(OutcomeNoop::SubjectRetired {
            item_id: owner.id.clone(),
        })
    })
}
