#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ConditionFailure {
    MissingCondition,
    EmptyCondition,
    EmptyRuleset,
    InvalidOrigin,
    MissingCounter {
        counter_uid: String,
    },
    MissingGroup {
        group_uid: String,
    },
    MissingSpace {
        space_uid: String,
        atmosphere_uid: Option<String>,
        phase_uid: Option<String>,
    },
    MissingAtmosphere {
        space_uid: Option<String>,
        atmosphere_uid: String,
        phase_uid: Option<String>,
    },
    MissingAtmospherePhase {
        space_uid: Option<String>,
        atmosphere_uid: String,
        phase_uid: String,
    },
}
