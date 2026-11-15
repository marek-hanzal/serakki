#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ConditionFailure {
    MissingCondition,
    EmptyCondition,
    EmptyRuleset,
    InvalidOrigin,
    MissingCounter {
        counter_uid: u32,
    },
    MissingGroup {
        group_uid: u32,
    },
    MissingSpace {
        space_uid: u32,
        atmosphere_uid: Option<u32>,
        phase_uid: Option<u32>,
    },
    MissingAtmosphere {
        space_uid: Option<u32>,
        atmosphere_uid: u32,
        phase_uid: Option<u32>,
    },
    MissingAtmospherePhase {
        space_uid: Option<u32>,
        atmosphere_uid: u32,
        phase_uid: u32,
    },
}
