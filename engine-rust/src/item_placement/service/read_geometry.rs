use crate::outcome_result::OutcomeBlockReason;
use serde::Deserialize;

use crate::engine_error::EngineError;
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::item_location::Position;

#[derive(Clone, Debug, Deserialize)]
pub struct BoardGeometry {
    pub width: u64,
    pub height: u64,
    #[serde(default)]
    pub mask: Vec<Position>,
}

impl BoardGeometry {
    pub fn is_cell(&self, position: &Position) -> bool {
        position.x < self.width && position.y < self.height && !self.mask.contains(position)
    }

    pub fn cells(&self) -> Vec<Position> {
        let mut cells = Vec::new();
        for y in 0..self.height {
            for x in 0..self.width {
                let position = Position { x, y };
                if self.is_cell(&position) {
                    cells.push(position);
                }
            }
        }
        cells
    }
}

/// Geometry belongs to an initialized instance's active definition, including after reset.
pub fn read_geometry<'config>(
    state: &CheckpointState,
    space: &u64,
    config: &'config GameConfig,
) -> Result<&'config BoardGeometry, EngineError> {
    state
        .space_definition(space)
        .and_then(|uid| config.spaces.get(uid))
        .map(|definition| &definition.geometry)
        .ok_or_else(|| {
            EngineError::blocked(
                OutcomeBlockReason::SpaceNotFound {
                    space: Some(*space),
                    space_uid: state.space_definition(space).copied(),
                },
                "Space has no active Board geometry.",
            )
        })
}
