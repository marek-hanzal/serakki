use serde::Deserialize;

use crate::atmosphere_observation;
use crate::board_geometry::read_geometry;
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::item_location::BoardLocation;
use crate::light_numeric::{hypot_two, pow};
use crate::light_radiance::LightRadiance;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TileLighting {
    pub total: LightRadiance,
    pub illuminance: f64,
}

#[derive(Deserialize)]
struct Source {
    color: String,
    intensity: f64,
    radius: f64,
}

#[expect(
    clippy::cast_precision_loss,
    reason = "TS-admitted canonical coordinates and Board dimensions are safe integers, exactly representable in f64."
)]
fn coordinate(value: u64) -> f64 {
    value as f64
}

fn falloff(distance: f64, radius: f64) -> f64 {
    if distance >= radius {
        return 0.0;
    }
    let squared = pow(distance.max(0.0), 2.0);
    let window = 1.0 - pow(squared / (radius * radius), 2.0);
    (window * window) / (1.0 + squared)
}

/// One immutable observation: context owns geometry/environment; facts own time and sources.
pub fn read_tile_lighting(
    config: &GameConfig,
    facts: &CheckpointState,
    context: &CheckpointState,
    origin: &BoardLocation,
) -> Result<TileLighting, EngineError> {
    let geometry = read_geometry(context, &origin.space, config)?;
    if !geometry.is_cell(&origin.position) {
        return Err(EngineError::domain(
            DomainError::LightingLocation {
                space: origin.space.clone(),
                x: origin.position.x,
                y: origin.position.y,
            },
            "Lighting location is outside the active Board.",
        ));
    }
    let ambient = atmosphere_observation::sample_board(
        config,
        context,
        &origin.space,
        f64::from(facts.time),
        (coordinate(origin.position.x) + 0.5) / coordinate(geometry.width),
    )?;
    let mut local = LightRadiance::default();
    for item in &facts.items {
        if item.location.space != origin.space {
            continue;
        }
        let definition = config.items.get(&item.item_uid).ok_or_else(|| {
            EngineError::domain(
                DomainError::ItemNotFound {
                    item_id: Some(item.id.clone()),
                    item_uid: Some(item.item_uid.clone()),
                },
                "Lighting source Item definition is missing.",
            )
        })?;
        let Some(source) = definition
            .source
            .get("lighting")
            .and_then(|lighting| lighting.get("source"))
        else {
            continue;
        };
        let source: Source = serde_json::from_value(source.clone()).map_err(|error| {
            EngineError::new(
                ErrorKind::InvalidRuntime,
                format!("TS-admitted light source is invalid: {error}."),
            )
        })?;
        if source.intensity == 0.0 {
            continue;
        }
        let distance = hypot_two(
            (coordinate(origin.position.x) + 0.5) - (coordinate(item.location.position.x) + 0.5),
            (coordinate(origin.position.y) + 0.5) - (coordinate(item.location.position.y) + 0.5),
        );
        let intensity = source.intensity * falloff(distance, source.radius);
        if intensity <= 0.0 {
            continue;
        }
        let radiance = LightRadiance::from_encoded(&source.color, intensity)?;
        local.red += radiance.red;
        local.green += radiance.green;
        local.blue += radiance.blue;
    }
    let total = LightRadiance {
        red: ambient.red + local.red,
        green: ambient.green + local.green,
        blue: ambient.blue + local.blue,
    };
    Ok(TileLighting {
        illuminance: 0.2126 * total.red + 0.7152 * total.green + 0.0722 * total.blue,
        total,
    })
}
