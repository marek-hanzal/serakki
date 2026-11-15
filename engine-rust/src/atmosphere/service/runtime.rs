use std::rc::Rc;

use crate::atmosphere_failure::AtmosphereFailure;
use crate::atmosphere_observation::effective_uid;
use crate::atmosphere_state::{AtmosphereState, AtmosphereTransition};
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::space_instance::SpaceInstance;

/// Select an Atmosphere on one live instance without initializing it. Reapplication preserves
/// progress; interruption starts from the previous target, never an interpolated appearance.
pub fn transition(
    state: &mut CheckpointState,
    space: &u64,
    atmosphere_uid: &u32,
    duration: f64,
    config: &GameConfig,
) -> Result<(), EngineError> {
    let failure = |reason: AtmosphereFailure| {
        EngineError::domain(
            DomainError::AtmosphereTransition {
                space: space.to_owned(),
                atmosphere_uid: atmosphere_uid.to_owned(),
                reason,
            },
            format!(
                "Atmosphere {atmosphere_uid} in {space}: {}.",
                reason.as_str()
            ),
        )
    };
    if !config.atmospheres.contains_key(atmosphere_uid) {
        return Err(failure(AtmosphereFailure::MissingAtmosphere));
    }
    if !state.contains_space(space) {
        return Err(failure(AtmosphereFailure::MissingSpace));
    }
    let previous = effective_uid(config, state, space)
        .ok_or_else(|| failure(AtmosphereFailure::MissingAtmosphere))?;
    if previous == *atmosphere_uid {
        return Ok(());
    }
    if !duration.is_finite() || !(0.0..=1440.0).contains(&duration) {
        return Err(EngineError::new(
            ErrorKind::InvalidRuntime,
            "Atmosphere duration is invalid.",
        ));
    }
    let transition = (duration != 0.0).then(|| AtmosphereTransition {
        from_atmosphere_uid: previous.to_owned(),
        duration,
        elapsed: 0.0,
    });
    Rc::make_mut(state.atmosphere_by_space.get_or_insert_default()).insert(
        space.to_owned(),
        AtmosphereState {
            atmosphere_uid: atmosphere_uid.to_owned(),
            transition,
        },
    );
    Ok(())
}

/// One quantum for every step-start instance, independent of navigation or clock assignments.
pub fn advance(
    state: &mut CheckpointState,
    initialized_instances: &[SpaceInstance],
) -> Result<(), EngineError> {
    let Some(states) = &mut state.atmosphere_by_space else {
        return Ok(());
    };
    // Settled fronts and instances born in this step retain their pinned predecessor pages.
    if !states.iter().any(|(space, atmosphere)| {
        initialized_instances.iter().any(|row| row.id == *space) && atmosphere.transition.is_some()
    }) {
        return Ok(());
    }
    for (space, state) in Rc::make_mut(states) {
        if !initialized_instances.iter().any(|row| row.id == *space) {
            continue;
        }
        let Some(transition) = &mut state.transition else {
            continue;
        };
        if !transition.is_valid() {
            return Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "Atmosphere transition state is invalid.",
            ));
        }
        let elapsed = ((transition.elapsed + 0.0375) * 10_000.0).round() / 10_000.0;
        if elapsed >= transition.duration {
            state.transition = None;
        } else {
            transition.elapsed = elapsed;
        }
    }
    Ok(())
}
