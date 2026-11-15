use crate::engine_error::EngineError;
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;

pub(crate) fn effective_uid(
    config: &GameConfig,
    context: &CheckpointState,
    space: &u64,
) -> Option<u32> {
    context
        .atmosphere_by_space
        .as_ref()
        .and_then(|states| states.get(space))
        .map(|state| state.atmosphere_uid)
        .or_else(|| {
            context
                .space_definition(space)
                .and_then(|uid| config.spaces.get(uid))
                .and_then(|definition| definition.atmosphere_uid)
        })
}

/// The context target applies immediately; phase observes the pinned facts clock.
pub fn matches_phase(
    config: &GameConfig,
    facts: &CheckpointState,
    context: &CheckpointState,
    space: &u64,
    atmosphere_uid: &u32,
    phase_uid: Option<&u32>,
) -> Result<bool, EngineError> {
    if !context.contains_space(space)
        || effective_uid(config, context, space) != Some(*atmosphere_uid)
    {
        return Ok(false);
    }
    let Some(phase_uid) = phase_uid else {
        return Ok(true);
    };
    let phase = config
        .atmospheres
        .get(atmosphere_uid)
        .and_then(|atmosphere| {
            atmosphere
                .phases
                .iter()
                .rev()
                .find(|phase| f64::from(phase.time) <= f64::from(facts.time))
                .or_else(|| atmosphere.phases.last())
        });
    Ok(phase.is_some_and(|phase| phase.uid == *phase_uid))
}
