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
}

/// Publication filters transient work and keeps exact terminal snapshots from calculation.
pub fn project_committed_facts(
    before: &CheckpointState,
    after: &CheckpointState,
    facts: Vec<EngineFact>,
) -> Vec<GameEvent> {
    let candidates: Vec<_> = facts
        .into_iter()
        .map(|fact| match fact {
            EngineFact::JobAdmitted(job) => GameEvent::JobStarted(job),
            EngineFact::Event(event) => event,
        })
        .collect();
    let mut live_or_settled_jobs: std::collections::HashSet<_> =
        after.jobs.iter().map(|job| job.id.as_str()).collect();
    for event in &candidates {
        if let GameEvent::JobCompleted(job) = event {
            live_or_settled_jobs.insert(job.job_id.as_str());
        }
    }
    let mut captured = std::collections::HashSet::new();
    let mut events = Vec::new();
    for event in candidates.iter().rev() {
        let keep = match event {
            GameEvent::JobStarted(job) => live_or_settled_jobs.contains(job.job_id.as_str()),
            GameEvent::CounterChanged { item_id, .. } => {
                before.items.iter().any(|item| item.id == *item_id)
                    || after.items.iter().any(|item| item.id == *item_id)
            }
            GameEvent::ItemRemoved { snapshot } => {
                let id = snapshot["id"]
                    .as_str()
                    .expect("Terminal snapshot owns an Item ID");
                before.items.iter().any(|item| item.id == id)
                    && !after.items.iter().any(|item| item.id == id)
                    && captured.insert(id.to_owned())
            }
            GameEvent::ItemSpawned {
                item_id,
                item_uid,
                location,
                ..
            } => after.items.iter().any(|item| {
                item.id == *item_id && item.item_uid == *item_uid && item.location == *location
            }),
            GameEvent::CurrentSpaceChanged { .. } => false,
            GameEvent::ItemConsumed { .. } | GameEvent::JobCompleted(_) => true,
        };
        if keep {
            events.push(event.clone());
        }
    }
    events.reverse();
    if before.current_space != after.current_space {
        let destroyed_space_uid = if after
            .space_uid_by_instance
            .contains_key(&before.current_space)
        {
            None
        } else {
            candidates.iter().find_map(|event| match event {
                GameEvent::CurrentSpaceChanged {
                    previous_space,
                    destroyed_space_uid,
                    ..
                } if *previous_space == before.current_space => destroyed_space_uid.clone(),
                _ => None,
            })
        };
        events.push(GameEvent::CurrentSpaceChanged {
            previous_space: before.current_space.clone(),
            current_space: after.current_space.clone(),
            destroyed_space_uid,
        });
    }
    events
}
