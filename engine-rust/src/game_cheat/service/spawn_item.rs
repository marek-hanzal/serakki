use std::rc::Rc;

use crate::board_geometry::read_geometry;
use crate::cheat_item_failure::{CheatCommand, CheatPositionFailure};
use crate::create_runtime_item::create;
use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::game_runtime::RuntimeDraft;
use crate::item_location::{BoardLocation, Position};
use crate::outcome_result::OutcomeBlockReason;
use crate::prepared_outcome::Placement;
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;

/// Cheat placement uses ordinary fresh Item construction but publishes no spawn animation fact.
pub fn spawn(
    draft: &mut RuntimeDraft,
    item_uid: &str,
    exact_location: Option<&BoardLocation>,
    cheats_enabled: bool,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<RuntimeItem, EngineError> {
    if !config.items.contains_key(item_uid) {
        return Err(EngineError::domain(
            DomainError::ItemNotFound {
                item_id: None,
                item_uid: Some(item_uid.to_owned()),
            },
            "Cheat Item definition is missing.",
        ));
    }
    if !cheats_enabled {
        return Err(EngineError::domain(
            DomainError::CheatModeDisabled {
                command: CheatCommand::SpawnItem,
            },
            "Cheats are disabled.",
        ));
    }
    let space = exact_location.map_or(draft.state.current_space.as_str(), |location| {
        location.space.as_str()
    });
    let geometry = read_geometry(&draft.state, space, config)?;
    if let Some(location) = exact_location {
        if !geometry.is_cell(&location.position) {
            let reason = if geometry.mask.contains(&location.position) {
                CheatPositionFailure::Disabled
            } else {
                CheatPositionFailure::OutOfBounds
            };
            return Err(EngineError::domain(
                DomainError::CheatItemPositionUnavailable {
                    location: location.clone(),
                    reason,
                },
                "The requested cheat position is not an enabled Board cell.",
            ));
        }
        if let Some(occupant) = draft
            .state
            .items
            .iter()
            .find(|item| item.location == *location)
        {
            return Err(EngineError::domain(
                DomainError::CheatItemPositionUnavailable {
                    location: location.clone(),
                    reason: CheatPositionFailure::Occupied {
                        occupant_item_id: occupant.id.clone(),
                    },
                },
                "The requested cheat position is occupied.",
            ));
        }
    }
    let origin = exact_location.map_or(
        Position {
            x: geometry.width / 2,
            y: geometry.height / 2,
        },
        |location| location.position.clone(),
    );
    let position = geometry
        .cells()
        .into_iter()
        .filter(|position| {
            !draft
                .state
                .items
                .iter()
                .any(|item| item.location.space == space && item.location.position == *position)
        })
        .min_by_key(|position| {
            (
                u128::from(position.x.abs_diff(origin.x))
                    + u128::from(position.y.abs_diff(origin.y)),
                position.y,
                position.x,
            )
        })
        .ok_or_else(|| {
            EngineError::blocked(
                OutcomeBlockReason::PlacementUnavailable {
                    item_uid: item_uid.to_owned(),
                    space: space.to_owned(),
                    placement: Placement::Drop,
                    quantity: 1,
                    remaining_quantity: 1,
                },
                "board:full",
            )
        })?;
    let item = create(
        item_uid,
        BoardLocation {
            space: space.to_owned(),
            position,
        },
        config,
        identity,
    )?;
    draft.invalidate_item_population();
    Rc::make_mut(&mut draft.state.items).push(item.clone());
    Ok(item)
}
