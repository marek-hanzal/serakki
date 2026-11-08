use crate::outcome_result::OutcomeBlockReason;
use serde::Deserialize;

use crate::engine_error::{EngineError, ErrorKind};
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
pub fn read_geometry(
    state: &CheckpointState,
    space: &str,
    config: &GameConfig,
) -> Result<BoardGeometry, EngineError> {
    let source = state
        .space_uid_by_instance
        .get(space)
        .and_then(|uid| config.spaces.get(uid))
        .ok_or_else(|| {
            EngineError::blocked(
                OutcomeBlockReason::SpaceNotFound {
                    space: Some(space.to_owned()),
                    space_uid: state.space_uid_by_instance.get(space).cloned(),
                },
                format!("Space {space} has no active Board geometry."),
            )
        })?;
    serde_json::from_value(source.clone()).map_err(|error| {
        EngineError::new(
            ErrorKind::InvalidRuntime,
            format!("TS-admitted Board geometry is invalid: {error}."),
        )
    })
}
