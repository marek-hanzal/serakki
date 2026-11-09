use std::collections::HashSet;

use serde::Serialize;
use serde_json::Value;

use crate::counter::CounterState;
use crate::game_persistence::CheckpointState;
use crate::item_location::BoardLocation;

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobEvent {
    pub space: String,
    pub job_id: String,
    pub owner_item_id: String,
    pub item_uid: String,
    pub production_uid: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "type", rename_all_fields = "camelCase")]
pub enum GameEvent {
    #[serde(rename = "job:started")]
    JobStarted(JobEvent),
    #[serde(rename = "job:completed")]
    JobCompleted(JobEvent),
    #[serde(rename = "job:aborted")]
    JobAborted {
        #[serde(flatten)]
        job: JobEvent,
        reason: String,
    },
    #[serde(rename = "space:reset")]
    SpaceReset { space: String, space_uid: String },
    #[serde(rename = "item:moved")]
    ItemMoved {
        item_id: String,
        item_uid: String,
        previous_location: BoardLocation,
        location: BoardLocation,
    },
    #[serde(rename = "item:placed")]
    ItemPlaced {
        item_id: String,
        item_uid: String,
        origin_item_id: String,
        previous_location: BoardLocation,
        location: BoardLocation,
    },
    #[serde(rename = "item:swapped")]
    ItemSwapped {
        source_item_id: String,
        source_item_uid: String,
        target_item_id: String,
        target_item_uid: String,
        source_location: BoardLocation,
        target_location: BoardLocation,
    },
    #[serde(rename = "item:interacted")]
    ItemInteracted {
        space: String,
        source_item_id: String,
        source_item_uid: String,
        target_item_id: String,
        target_item_uid: String,
        interaction_uid: String,
        on: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        via: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        target_location: Option<BoardLocation>,
    },
    #[serde(rename = "item:disappeared")]
    ItemDisappeared {
        space: String,
        item_id: String,
        item_uid: String,
        location: BoardLocation,
    },
    #[serde(rename = "counter:changed")]
    CounterChanged {
        item_id: String,
        item_uid: String,
        counter_uid: String,
        previous: CounterState,
        state: CounterState,
    },
    #[serde(rename = "item:removed")]
    ItemRemoved { snapshot: Value },
    #[serde(rename = "item:spawned")]
    ItemSpawned {
        item_id: String,
        item_uid: String,
        origin_item_id: String,
        location: BoardLocation,
    },
    #[serde(rename = "item:consumed")]
    ItemConsumed {
        space: String,
        source_item_id: String,
        owner_item_id: String,
        item_uid: String,
        source_location: BoardLocation,
    },
    #[serde(rename = "current-space:changed")]
    CurrentSpaceChanged {
        previous_space: String,
        current_space: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        destroyed_space_uid: Option<String>,
    },
}

#[derive(Clone, Debug)]
pub enum EngineFact {
    JobAdmitted(JobEvent),
    Event(GameEvent),
    LifecycleSettled {
        item_id: String,
        item_uid: String,
        location: BoardLocation,
        visible: bool,
        replacement_item_ids: Vec<String>,
    },
}

fn read_previous_ids<'a>(before: &'a CheckpointState, facts: &[EngineFact]) -> HashSet<&'a str> {
    // Requested keys borrow facts only here; returned keys belong to the pinned predecessor.
    let requested: HashSet<_> = facts
        .iter()
        .filter_map(|fact| match fact {
            EngineFact::LifecycleSettled { item_id, .. }
            | EngineFact::Event(GameEvent::CounterChanged { item_id, .. }) => {
                Some(item_id.as_str())
            }
            EngineFact::Event(GameEvent::ItemRemoved { snapshot }) => snapshot["id"].as_str(),
            EngineFact::JobAdmitted(_) | EngineFact::Event(_) => None,
        })
        .collect();
    let mut previous = HashSet::new();
    if requested.is_empty() {
        return previous;
    }
    for item in before.items.iter() {
        if requested.contains(item.id.as_str()) {
            previous.insert(item.id.as_str());
            if previous.len() == requested.len() {
                break;
            }
        }
    }
    previous
}

/// Publication filters transient identities and preserves exact calculation receipts.
pub fn project_committed_facts(
    before: &CheckpointState,
    after: &CheckpointState,
    facts: Vec<EngineFact>,
) -> Vec<GameEvent> {
    if facts.is_empty() && before.current_space == after.current_space {
        return Vec::new();
    }
    let mut live_jobs = HashSet::new();
    let mut settled_jobs = HashSet::new();
    if facts.iter().any(|fact| {
        matches!(
            fact,
            EngineFact::JobAdmitted(_) | EngineFact::Event(GameEvent::JobStarted(_))
        )
    }) {
        live_jobs.extend(after.jobs.iter().map(|job| job.id.as_str()));
        for fact in &facts {
            if let EngineFact::Event(
                GameEvent::JobCompleted(job) | GameEvent::JobAborted { job, .. },
            ) = fact
            {
                settled_jobs.insert(job.job_id.clone());
            }
        }
    }
    let destroyed_space_uid = if before.current_space != after.current_space
        && !after
            .space_uid_by_instance
            .contains_key(&before.current_space)
    {
        facts.iter().find_map(|fact| {
            if let EngineFact::Event(GameEvent::CurrentSpaceChanged {
                previous_space,
                destroyed_space_uid,
                ..
            }) = fact
                && *previous_space == before.current_space
            {
                destroyed_space_uid.clone()
            } else {
                None
            }
        })
    } else {
        None
    };
    // Only receipt participants need previous membership; finding them all ends the scan.
    let previous_ids = read_previous_ids(before, &facts);
    let previous_member = |id: &str| previous_ids.contains(id);
    let mut final_ids = None;
    let mut final_member = |id: &str| {
        final_ids
            .get_or_insert_with(|| {
                after
                    .items
                    .iter()
                    .map(|item| item.id.as_str())
                    .collect::<HashSet<_>>()
            })
            .contains(id)
    };
    let mut final_placements = None;
    let mut captured = HashSet::new();
    let mut events = Vec::new();
    for fact in facts.into_iter().rev() {
        let event = match fact {
            EngineFact::JobAdmitted(job) => GameEvent::JobStarted(job),
            EngineFact::Event(event) => event,
            EngineFact::LifecycleSettled {
                item_id,
                item_uid,
                location,
                visible,
                replacement_item_ids,
            } => {
                if previous_member(&item_id)
                    && visible
                    && !final_member(&item_id)
                    && !replacement_item_ids.iter().any(|id| final_member(id))
                {
                    events.push(GameEvent::ItemDisappeared {
                        space: location.space.clone(),
                        item_id,
                        item_uid,
                        location,
                    });
                }
                continue;
            }
        };
        let keep = match &event {
            GameEvent::JobStarted(job) => {
                live_jobs.contains(job.job_id.as_str()) || settled_jobs.contains(&job.job_id)
            }
            GameEvent::CounterChanged { item_id, .. } => {
                previous_member(item_id) || final_member(item_id)
            }
            GameEvent::ItemRemoved { snapshot } => {
                let id = snapshot["id"]
                    .as_str()
                    .expect("Terminal snapshot owns an Item ID");
                previous_member(id) && !final_member(id) && captured.insert(id.to_owned())
            }
            GameEvent::ItemSpawned {
                item_id,
                item_uid,
                location,
                ..
            }
            | GameEvent::ItemPlaced {
                item_id,
                item_uid,
                location,
                ..
            } => {
                // Exact tuples preserve `any` semantics even when an ID has several occurrences.
                final_placements
                    .get_or_insert_with(|| {
                        after
                            .items
                            .iter()
                            .map(|item| {
                                (
                                    item.id.as_str(),
                                    item.item_uid.as_str(),
                                    item.location.space.as_str(),
                                    item.location.position.x,
                                    item.location.position.y,
                                )
                            })
                            .collect::<HashSet<_>>()
                    })
                    .contains(&(
                        item_id.as_str(),
                        item_uid.as_str(),
                        location.space.as_str(),
                        location.position.x,
                        location.position.y,
                    ))
            }
            GameEvent::CurrentSpaceChanged { .. } => false,
            GameEvent::ItemConsumed { .. }
            | GameEvent::JobCompleted(_)
            | GameEvent::JobAborted { .. }
            | GameEvent::ItemMoved { .. }
            | GameEvent::ItemSwapped { .. }
            | GameEvent::ItemInteracted { .. }
            | GameEvent::ItemDisappeared { .. }
            | GameEvent::SpaceReset { .. } => true,
        };
        if keep {
            events.push(event);
        }
    }
    events.reverse();
    if before.current_space != after.current_space {
        events.push(GameEvent::CurrentSpaceChanged {
            previous_space: before.current_space.clone(),
            current_space: after.current_space.clone(),
            destroyed_space_uid,
        });
    }
    events
}
