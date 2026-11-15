use std::collections::HashSet;

use crate::runtime_item::RuntimeItem;
use serde::Serialize;

use crate::counter::CounterState;
use crate::game_persistence::CheckpointState;
use crate::item_location::BoardLocation;

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobEvent {
    pub space: u64,
    pub job_id: u64,
    pub owner_item_id: u64,
    pub item_uid: u32,
    pub production_uid: u32,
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
    SpaceReset { space: u64, space_uid: u32 },
    #[serde(rename = "item:moved")]
    ItemMoved {
        item_id: u64,
        item_uid: u32,
        previous_location: BoardLocation,
        location: BoardLocation,
    },
    #[serde(rename = "item:placed")]
    ItemPlaced {
        item_id: u64,
        item_uid: u32,
        origin_item_id: u64,
        previous_location: BoardLocation,
        location: BoardLocation,
    },
    #[serde(rename = "item:swapped")]
    ItemSwapped {
        source_item_id: u64,
        source_item_uid: u32,
        target_item_id: u64,
        target_item_uid: u32,
        source_location: BoardLocation,
        target_location: BoardLocation,
    },
    #[serde(rename = "item:interacted")]
    ItemInteracted {
        space: u64,
        source_item_id: u64,
        source_item_uid: u32,
        target_item_id: u64,
        target_item_uid: u32,
        interaction_uid: u32,
        on: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        via: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        target_location: Option<BoardLocation>,
    },
    #[serde(rename = "item:disappeared")]
    ItemDisappeared {
        space: u64,
        item_id: u64,
        item_uid: u32,
        location: BoardLocation,
    },
    #[serde(rename = "counter:changed")]
    CounterChanged {
        item_id: u64,
        item_uid: u32,
        counter_uid: u32,
        previous: CounterState,
        state: CounterState,
    },
    #[serde(rename = "item:removed")]
    ItemRemoved { snapshot: RuntimeItem },
    #[serde(rename = "item:spawned")]
    ItemSpawned {
        item_id: u64,
        item_uid: u32,
        origin_item_id: u64,
        location: BoardLocation,
    },
    #[serde(rename = "item:consumed")]
    ItemConsumed {
        space: u64,
        source_item_id: u64,
        owner_item_id: u64,
        item_uid: u32,
        source_location: BoardLocation,
    },
    #[serde(rename = "current-space:changed")]
    CurrentSpaceChanged {
        previous_space: u64,
        current_space: u64,
        #[serde(skip_serializing_if = "Option::is_none")]
        destroyed_space_uid: Option<u32>,
    },
}

#[derive(Clone, Debug)]
pub enum EngineFact {
    JobAdmitted(JobEvent),
    Event(GameEvent),
    LifecycleSettled {
        item_id: u64,
        item_uid: u32,
        location: BoardLocation,
        visible: bool,
        replacement_item_ids: Vec<u64>,
    },
}

fn read_previous_ids(before: &CheckpointState, facts: &[EngineFact]) -> HashSet<u64> {
    let requested: HashSet<_> = facts
        .iter()
        .filter_map(|fact| match fact {
            EngineFact::LifecycleSettled { item_id, .. }
            | EngineFact::Event(GameEvent::CounterChanged { item_id, .. }) => Some(*item_id),
            EngineFact::Event(GameEvent::ItemRemoved { snapshot }) => Some(snapshot.id),
            EngineFact::JobAdmitted(_) | EngineFact::Event(_) => None,
        })
        .collect();
    let mut previous = HashSet::new();
    for item in before.items.iter() {
        if previous.len() == requested.len() {
            break;
        }
        if requested.contains(&item.id) {
            previous.insert(item.id);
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
        live_jobs.extend(after.jobs.iter().map(|job| job.id));
        for fact in &facts {
            if let EngineFact::Event(
                GameEvent::JobCompleted(job) | GameEvent::JobAborted { job, .. },
            ) = fact
            {
                settled_jobs.insert(job.job_id);
            }
        }
    }
    let destroyed_space_uid = if before.current_space != after.current_space
        && !after.contains_space(&before.current_space)
    {
        facts.iter().find_map(|fact| {
            if let EngineFact::Event(GameEvent::CurrentSpaceChanged {
                previous_space,
                destroyed_space_uid,
                ..
            }) = fact
                && *previous_space == before.current_space
            {
                *destroyed_space_uid
            } else {
                None
            }
        })
    } else {
        None
    };
    // Only receipt participants need previous membership; finding them all ends the scan.
    let previous_ids = read_previous_ids(before, &facts);
    let previous_member = |id: &u64| previous_ids.contains(id);
    let mut final_ids = None;
    let mut final_member = |id: &u64| {
        final_ids
            .get_or_insert_with(|| {
                after
                    .items
                    .iter()
                    .map(|item| item.id)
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
                    && !replacement_item_ids.iter().any(&mut final_member)
                {
                    events.push(GameEvent::ItemDisappeared {
                        space: location.space,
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
                live_jobs.contains(&job.job_id) || settled_jobs.contains(&job.job_id)
            }
            GameEvent::CounterChanged { item_id, .. } => {
                previous_member(item_id) || final_member(item_id)
            }
            GameEvent::ItemRemoved { snapshot } => {
                previous_member(&snapshot.id)
                    && !final_member(&snapshot.id)
                    && captured.insert(snapshot.id)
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
                                    item.id,
                                    item.item_uid,
                                    item.location.space,
                                    item.location.position.x,
                                    item.location.position.y,
                                )
                            })
                            .collect::<HashSet<_>>()
                    })
                    .contains(&(
                        *item_id,
                        *item_uid,
                        location.space,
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
            previous_space: before.current_space,
            current_space: after.current_space,
            destroyed_space_uid,
        });
    }
    events
}
