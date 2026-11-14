use crate::runtime_record::RuntimeRecord;
use serde::{Deserialize, Deserializer, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AtmosphereTransition {
    #[serde(deserialize_with = "deserialize_uid")]
    pub from_atmosphere_uid: String,
    pub duration: f64,
    pub elapsed: f64,
}

impl AtmosphereTransition {
    pub(crate) fn is_valid(&self) -> bool {
        self.duration.is_finite()
            && self.duration > 0.0
            && self.duration <= 1440.0
            && self.elapsed.is_finite()
            && self.elapsed >= 0.0
            && self.elapsed < self.duration
    }
}

fn deserialize_uid<'de, D>(deserializer: D) -> Result<String, D::Error>
where
    D: Deserializer<'de>,
{
    let uid = String::deserialize(deserializer)?;
    if uid.is_empty() {
        return Err(serde::de::Error::custom("Atmosphere UID must not be empty"));
    }
    Ok(uid)
}

/// Intrinsic saved-front validity precedes hydration identity draws.
fn deserialize_transition<'de, D>(deserializer: D) -> Result<Option<AtmosphereTransition>, D::Error>
where
    D: Deserializer<'de>,
{
    let transition = AtmosphereTransition::deserialize(deserializer)?;
    if !transition.is_valid() {
        return Err(serde::de::Error::custom(
            "Invalid Atmosphere transition duration or elapsed",
        ));
    }
    Ok(Some(transition))
}

/// A sparse instance override; absence inherits that instance's active Space definition.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AtmosphereState {
    #[serde(deserialize_with = "deserialize_uid")]
    pub atmosphere_uid: String,
    #[serde(
        default,
        deserialize_with = "deserialize_transition",
        skip_serializing_if = "Option::is_none"
    )]
    pub transition: Option<AtmosphereTransition>,
}

pub type AtmosphereStateBySpace = RuntimeRecord<AtmosphereState>;

pub(crate) fn deserialize_states<'de, D>(
    deserializer: D,
) -> Result<AtmosphereStateBySpace, D::Error>
where
    D: Deserializer<'de>,
{
    let states = AtmosphereStateBySpace::deserialize(deserializer)?;
    if states.contains_key("") {
        return Err(serde::de::Error::custom(
            "Atmosphere instance identity must not be empty",
        ));
    }
    Ok(states)
}
