use std::collections::HashSet;
use std::rc::Rc;

use crate::atmosphere_failure::AtmosphereFailure;
use crate::atmosphere_state::{AtmosphereState, AtmosphereTransition};
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;

fn effective_uid<'a>(
    state: &'a CheckpointState,
    space: &str,
    config: &'a GameConfig,
) -> Option<&'a str> {
    state
        .atmosphere_by_space
        .as_ref()
        .and_then(|states| states.get(space))
        .map(|state| state.atmosphere_uid.as_str())
        .or_else(|| {
            state
                .space_uid_by_instance
                .get(space)
                .and_then(|uid| config.spaces.get(uid))
                .and_then(|definition| definition["atmosphereUid"].as_str())
        })
}

/// Select an Atmosphere on one live instance without initializing it. Reapplication preserves
/// progress; interruption starts from the previous target, never an interpolated appearance.
pub fn transition(
    state: &mut CheckpointState,
    space: &str,
    atmosphere_uid: &str,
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
    if !state.space_uid_by_instance.contains_key(space) {
        return Err(failure(AtmosphereFailure::MissingSpace));
    }
    let previous = effective_uid(state, space, config)
        .ok_or_else(|| failure(AtmosphereFailure::MissingAtmosphere))?;
    if previous == atmosphere_uid {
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

/// One selected fixed-step quantum, independent of clock assignments or elapsed wall time.
pub fn advance(state: &mut CheckpointState, spaces: &HashSet<String>) -> Result<(), EngineError> {
    let Some(states) = &mut state.atmosphere_by_space else {
        return Ok(());
    };
    // Settled and unselected overrides stay shared with every pinned predecessor.
    if !states
        .iter()
        .any(|(space, atmosphere)| spaces.contains(space) && atmosphere.transition.is_some())
    {
        return Ok(());
    }
    for (space, state) in Rc::make_mut(states) {
        if !spaces.contains(space) {
            continue;
        }
        let Some(transition) = &mut state.transition else {
            continue;
        };
        if !transition.duration.is_finite()
            || transition.duration <= 0.0
            || transition.duration > 1440.0
            || !transition.elapsed.is_finite()
            || transition.elapsed < 0.0
            || transition.elapsed >= transition.duration
        {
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
