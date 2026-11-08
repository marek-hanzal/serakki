use crate::outcome_result::OutcomeBlockReason;
use std::collections::HashSet;

use serde::Deserialize;

use crate::create_runtime_item::create;
use crate::destroy_inventories::destroy;
use crate::engine_error::{EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::game_runtime::RuntimeDraft;
use crate::item_location::{BoardLocation, BoardScope, Position};
use crate::resolve_space_instance::instance_id;
use crate::runtime_identity::RuntimeIdentity;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BoardCell {
    item_uid: String,
    x: u64,
    y: u64,
}

/// Rebuild one stable instance, then retire rooms owned by discarded identities. Returned
/// facts are deferred so callers can preserve their Outcome's semantic receipt order.
pub fn reset(
    draft: &mut RuntimeDraft,
    space: &str,
    space_uid: &str,
    creating_owner_id: Option<&str>,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<Vec<EngineFact>, EngineError> {
    let definition = config.spaces.get(space_uid).ok_or_else(|| {
        EngineError::blocked(
            OutcomeBlockReason::SpaceNotFound {
                space: Some(space.to_owned()),
                space_uid: Some(space_uid.to_owned()),
            },
            format!("Space definition {space_uid} is missing."),
        )
    })?;
    if !draft.state.space_uid_by_instance.contains_key(space) {
        let global = config
            .spaces
            .keys()
            .any(|uid| instance_id(uid, None) == space);
        let owned = creating_owner_id.is_some_and(|owner_id| {
            draft.state.items.iter().any(|item| item.id == owner_id)
                && instance_id(space_uid, Some(owner_id)) == space
        });
        if !global && !owned {
            return Err(EngineError::blocked(
                OutcomeBlockReason::SpaceNotFound {
                    space: Some(space.to_owned()),
                    space_uid: Some(space_uid.to_owned()),
                },
                format!("Space instance {space} is missing."),
            ));
        }
    }
    let board: Vec<BoardCell> = serde_json::from_value(definition["board"].clone())
        .map_err(|error| EngineError::new(ErrorKind::InvalidRuntime, error.to_string()))?;
    let mut removed = Vec::new();
    draft.state.items.retain(|item| {
        if item.location.space == space {
            removed.push(item.clone());
            false
        } else {
            true
        }
    });
    // Initial cells retain authored order; each fresh Item mints its ID then revision before
    // the next cell. No ordinary ItemSpawned fact belongs to Board initialization.
    for cell in board {
        draft.state.items.push(create(
            &cell.item_uid,
            BoardLocation {
                scope: BoardScope::Board,
                space: space.to_owned(),
                position: Position {
                    x: cell.x,
                    y: cell.y,
                },
            },
            config,
            identity,
        )?);
    }
    let discarded: HashSet<_> = removed.iter().map(|item| item.id.as_str()).collect();
    draft
        .state
        .jobs
        .retain(|job| !discarded.contains(job.owner_item_id.as_str()));
    if let Some(defaults) = &mut draft.state.default_production_by_owner_item_id {
        defaults.retain(|id, _| !discarded.contains(id.as_str()));
        if defaults.is_empty() {
            draft.state.default_production_by_owner_item_id = None;
        }
    }
    if let Some(atmospheres) = &mut draft.state.atmosphere_by_space {
        atmospheres.remove(space);
    }
    draft
        .state
        .space_uid_by_instance
        .insert(space.to_owned(), space_uid.to_owned());
    let destroyed = destroy(&mut draft.state, &removed, config);
    removed.extend(destroyed.removed);
    let mut facts = Vec::new();
    if let Some(evacuation) = destroyed.evacuation {
        facts.push(EngineFact::Event(evacuation));
    }
    for item in removed {
        facts.push(EngineFact::Event(GameEvent::ItemRemoved {
            snapshot: item.terminal_snapshot(config)?,
        }));
    }
    facts.push(EngineFact::Event(GameEvent::SpaceReset {
        space: space.to_owned(),
        space_uid: space_uid.to_owned(),
    }));
    Ok(facts)
}
