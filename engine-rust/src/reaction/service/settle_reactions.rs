use std::collections::{BTreeMap, HashMap, HashSet};

use serde::Deserialize;
use serde_json::Value;

use crate::condition::evaluate_condition;
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::game_runtime::RuntimeDraft;
use crate::identity_order::{admit_order, compare};
use crate::outcome_attempt::{AttemptStatus, attempt};
use crate::reaction_state::{ReactionState, ReactionStatus};
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;

const CASCADE_ATTEMPT_LIMIT: u64 = 128;
const MAX_SEQUENCE: u64 = 9_007_199_254_740_991;

/// Work diagnostics belong to this completed phase, never to persisted Runtime truth.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ReactionWork {
    pub evaluations: u64,
    pub attempts: u64,
    pub waves: u64,
    pub limited: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
struct Activation {
    owner_id: String,
    item_uid: String,
    reaction_uid: String,
    sequence: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReactionHeader {
    uid: String,
    condition_uid: String,
    available: Option<String>,
}

struct Observation {
    activations: Vec<Activation>,
    evaluations: u64,
}

fn invalid_reaction(error: impl std::fmt::Display) -> EngineError {
    EngineError::new(
        ErrorKind::InvalidRuntime,
        format!("TS-admitted Reaction data is invalid: {error}."),
    )
}

fn definitions<'a>(
    config: &'a GameConfig,
    owner: &RuntimeItem,
) -> Result<&'a [Value], EngineError> {
    let definition = config.items.get(&owner.item_uid).ok_or_else(|| {
        EngineError::domain(
            DomainError::ItemNotFound {
                item_id: Some(owner.id.clone()),
                item_uid: Some(owner.item_uid.clone()),
            },
            "Reaction owner definition is missing.",
        )
    })?;
    match definition.source.get("reactions") {
        None => Ok(&[]),
        Some(Value::Array(reactions)) => Ok(reactions),
        _ => Err(invalid_reaction("Reactions must be an array")),
    }
}

fn observe(
    draft: &mut RuntimeDraft,
    attempted: &HashSet<Activation>,
    spaces: &HashSet<String>,
    config: &GameConfig,
    identity: &RuntimeIdentity,
) -> Result<Observation, EngineError> {
    let mut owners = Vec::new();
    for (index, owner) in draft.state.items.iter().enumerate() {
        if spaces.contains(&owner.location.space) && !definitions(config, owner)?.is_empty() {
            owners.push(index);
        }
    }
    owners.sort_by(|first, second| {
        compare(
            &draft.state.items[*first].id,
            &draft.state.items[*second].id,
        )
    });
    admit_order(
        &owners
            .iter()
            .map(|index| draft.state.items[*index].id.as_str())
            .collect::<Vec<_>>(),
        identity,
    )?;
    let mut activations = Vec::new();
    let mut replacements: Vec<(usize, BTreeMap<String, ReactionState>, u64)> = Vec::new();
    let mut evaluations = 0;
    for index in owners {
        let owner = &draft.state.items[index];
        let mut sequence = owner.reaction_sequence.unwrap_or(0);
        let mut states = None;
        let mut answers = HashMap::new();
        for reaction in definitions(config, owner)? {
            let header: ReactionHeader =
                serde_json::from_value(reaction.clone()).map_err(invalid_reaction)?;
            let previous = owner
                .reactions
                .as_ref()
                .and_then(|states| states.get(&header.uid))
                .ok_or_else(|| {
                    EngineError::domain(
                        DomainError::ReactionStateMissing {
                            item_id: owner.id.clone(),
                            item_uid: owner.item_uid.clone(),
                            reaction_uid: header.uid.clone(),
                        },
                        format!(
                            "Item {} Reaction {} has missing-state.",
                            owner.id, header.uid
                        ),
                    )
                })?;
            let active = match answers.get(&header.condition_uid) {
                Some(active) => *active,
                None => {
                    let active =
                        evaluate_condition(config, &draft.state, owner, &header.condition_uid)?;
                    answers.insert(header.condition_uid.clone(), active);
                    evaluations += 1;
                    active
                }
            };
            let mut state = previous.clone();
            if !active && previous.status != ReactionStatus::Armed {
                state.status = ReactionStatus::Armed;
            } else if active && previous.status == ReactionStatus::Armed {
                sequence = sequence
                    .checked_add(1)
                    .filter(|value| *value <= MAX_SEQUENCE)
                    .ok_or_else(|| invalid_reaction("Reaction sequence exhausted"))?;
                state = ReactionState {
                    status: ReactionStatus::Waiting,
                    sequence,
                };
            }
            if state != *previous {
                states
                    .get_or_insert_with(|| {
                        owner.reactions.clone().expect("Reaction state was checked")
                    })
                    .insert(header.uid.clone(), state.clone());
            }
            if state.status == ReactionStatus::Waiting {
                let activation = Activation {
                    owner_id: owner.id.clone(),
                    item_uid: owner.item_uid.clone(),
                    reaction_uid: header.uid,
                    sequence: state.sequence,
                };
                if !attempted.contains(&activation) {
                    activations.push(activation);
                }
            }
        }
        if let Some(states) = states {
            replacements.push((index, states, sequence));
        }
    }
    // Apply observation receipts only after every Condition has read the same pinned world.
    for (index, states, sequence) in replacements {
        let owner = &mut draft.state.items[index];
        owner.reactions = Some(states);
        owner.reaction_sequence = Some(sequence);
    }
    Ok(Observation {
        activations,
        evaluations,
    })
}

fn mark_activation(state: &mut CheckpointState, activation: &Activation, status: ReactionStatus) {
    let Some(owner) = state
        .items
        .iter_mut()
        .find(|owner| owner.id == activation.owner_id && owner.item_uid == activation.item_uid)
    else {
        return;
    };
    let Some(receipt) = owner
        .reactions
        .as_mut()
        .and_then(|states| states.get_mut(&activation.reaction_uid))
        .filter(|receipt| {
            receipt.status == ReactionStatus::Waiting && receipt.sequence == activation.sequence
        })
    else {
        return;
    };
    receipt.status = status;
    owner.reaction_sequence = Some(owner.reaction_sequence.unwrap_or(0));
}

fn live_owner(
    state: &CheckpointState,
    activation: &Activation,
    spaces: &HashSet<String>,
) -> Option<RuntimeItem> {
    state
        .items
        .iter()
        .find(|owner| {
            owner.id == activation.owner_id
                && owner.item_uid == activation.item_uid
                && spaces.contains(&owner.location.space)
                && owner
                    .reactions
                    .as_ref()
                    .and_then(|states| states.get(&activation.reaction_uid))
                    .is_some_and(|state| {
                        state.status == ReactionStatus::Waiting
                            && state.sequence == activation.sequence
                    })
        })
        .cloned()
}

/// Observe pinned waves, then attempt their exact activations against the evolving caller draft.
/// Overflow restores only this phase's observed baseline; typed errors reject the whole parent.
pub fn settle(
    draft: &mut RuntimeDraft,
    spaces: &HashSet<String>,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<ReactionWork, EngineError> {
    let facts_start = draft.facts.len();
    let mut attempted = HashSet::new();
    let mut observed = observe(draft, &attempted, spaces, config, identity)?;
    let baseline = draft.state.clone();
    let entry = observed.activations.clone();
    let entry_keys: HashSet<_> = entry.iter().cloned().collect();
    let mut work = ReactionWork {
        evaluations: observed.evaluations,
        attempts: 0,
        waves: 1,
        limited: false,
    };
    let mut cascade_attempts = 0;
    while !observed.activations.is_empty() {
        let mut changed = false;
        for activation in observed.activations {
            let Some(owner) = live_owner(&draft.state, &activation, spaces) else {
                continue;
            };
            let cascading = !entry_keys.contains(&activation);
            if cascading && cascade_attempts >= CASCADE_ATTEMPT_LIMIT {
                draft.state = baseline;
                draft.facts.truncate(facts_start);
                for activation in &entry {
                    mark_activation(&mut draft.state, activation, ReactionStatus::Faulted);
                }
                work.limited = true;
                return Ok(work);
            }
            attempted.insert(activation.clone());
            cascade_attempts += u64::from(cascading);
            work.attempts += 1;
            let reaction = definitions(config, &owner)?.iter().find(|reaction| {
                reaction["uid"].as_str() == Some(activation.reaction_uid.as_str())
            });
            let Some(reaction) = reaction else {
                continue;
            };
            let header: ReactionHeader =
                serde_json::from_value(reaction.clone()).map_err(invalid_reaction)?;
            let seed = serde_json::to_string(&(
                "reaction-outcome",
                &owner.id,
                &owner.item_uid,
                &activation.reaction_uid,
                activation.sequence,
            ))
            .expect("Reaction activation identity serializes");
            let status = attempt(
                draft,
                &owner,
                reaction,
                header.available.as_deref(),
                &seed,
                config,
                identity,
            )?;
            match status {
                AttemptStatus::Applied => {
                    changed = true;
                    mark_activation(&mut draft.state, &activation, ReactionStatus::Fired);
                }
                AttemptStatus::Noop(_) => {
                    mark_activation(&mut draft.state, &activation, ReactionStatus::Fired)
                }
                AttemptStatus::Unavailable { .. } | AttemptStatus::Blocked(_) => (),
            }
        }
        if !changed {
            break;
        }
        observed = observe(draft, &attempted, spaces, config, identity)?;
        work.evaluations += observed.evaluations;
        work.waves += 1;
    }
    Ok(work)
}
