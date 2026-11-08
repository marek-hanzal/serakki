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
        group: String,
    },
    MissingSpace {
        space_uid: String,
        atmosphere_uid: Option<String>,
        point_uid: Option<String>,
    },
    MissingAtmosphere {
        space_uid: Option<String>,
        atmosphere_uid: String,
        point_uid: Option<String>,
    },
    MissingAtmospherePoint {
        space_uid: Option<String>,
        atmosphere_uid: String,
        point_uid: String,
    },
}
