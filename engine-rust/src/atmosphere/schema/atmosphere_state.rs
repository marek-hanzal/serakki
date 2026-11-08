use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AtmosphereTransition {
    pub from_atmosphere_uid: String,
    pub duration: f64,
    pub elapsed: f64,
}

/// A sparse instance override; absence inherits that instance's active Space definition.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AtmosphereState {
    pub atmosphere_uid: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub transition: Option<AtmosphereTransition>,
}

pub type AtmosphereStateBySpace = BTreeMap<String, AtmosphereState>;
