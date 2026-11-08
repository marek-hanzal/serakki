use serde::Deserialize;

use crate::engine_error::{EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::game_time::GameTime;

#[derive(Deserialize)]
struct Lighting {
    phases: Vec<Phase>,
}

#[derive(Deserialize)]
struct Phase {
    uid: String,
    time: GameTime,
}

fn invalid(error: impl std::fmt::Display) -> EngineError {
    EngineError::new(
        ErrorKind::InvalidRuntime,
        format!("TS-admitted Atmosphere observation is invalid: {error}."),
    )
}

fn read_lighting(config: &GameConfig, uid: Option<&str>) -> Result<Option<Lighting>, EngineError> {
    uid.and_then(|uid| config.atmospheres.get(uid))
        .and_then(|value| value.get("lighting"))
        .map(|value| serde_json::from_value(value.clone()).map_err(invalid))
        .transpose()
}

fn effective_uid<'a>(
    config: &'a GameConfig,
    context: &'a CheckpointState,
    space: &str,
) -> Option<&'a str> {
    context
        .atmosphere_by_space
        .as_ref()
        .and_then(|states| states.get(space))
        .map(|state| state.atmosphere_uid.as_str())
        .or_else(|| {
            context
                .space_uid_by_instance
                .get(space)
                .and_then(|uid| config.spaces.get(uid))
                .and_then(|value| value["atmosphereUid"].as_str())
        })
}

/// Identity follows the context target immediately; visual blends never delay its daily phase.
pub fn matches_phase(
    config: &GameConfig,
    facts: &CheckpointState,
    context: &CheckpointState,
    space: &str,
    atmosphere_uid: &str,
    phase_uid: Option<&str>,
) -> Result<bool, EngineError> {
    if !context.space_uid_by_instance.contains_key(space)
        || effective_uid(config, context, space) != Some(atmosphere_uid)
    {
        return Ok(false);
    }
    let Some(phase_uid) = phase_uid else {
        return Ok(true);
    };
    let lighting = read_lighting(config, Some(atmosphere_uid))?;
    // Visual blend openings never change gameplay phase identity. The last reached
    // phase owns the pinned clock until the next phase, wrapping across midnight.
    let phase = lighting.as_ref().and_then(|lighting| {
        lighting
            .phases
            .iter()
            .rev()
            .find(|phase| f64::from(phase.time) <= f64::from(facts.time))
            .or_else(|| lighting.phases.last())
    });
    Ok(phase.is_some_and(|phase| phase.uid == phase_uid))
}
