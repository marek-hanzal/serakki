use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::runtime_check_result::RuntimeCheckIssue;

/// A saved front belongs to one initialized instance and two existing Atmosphere definitions.
pub fn check(state: &CheckpointState, config: &GameConfig) -> Vec<RuntimeCheckIssue> {
    let mut issues = Vec::new();
    for (space, atmosphere) in state
        .atmosphere_by_space
        .iter()
        .flat_map(|states| states.iter())
    {
        let invalid = !state.space_uid_by_instance.contains_key(space)
            || !config.atmospheres.contains_key(&atmosphere.atmosphere_uid)
            || atmosphere.transition.as_ref().is_some_and(|transition| {
                !config
                    .atmospheres
                    .contains_key(&transition.from_atmosphere_uid)
                    || !transition.duration.is_finite()
                    || transition.duration <= 0.0
                    || transition.duration > 1440.0
                    || !transition.elapsed.is_finite()
                    || transition.elapsed < 0.0
                    || transition.elapsed >= transition.duration
            });
        if invalid {
            issues.push(RuntimeCheckIssue::AtmosphereState {
                space: space.clone(),
            });
        }
    }
    issues
}
