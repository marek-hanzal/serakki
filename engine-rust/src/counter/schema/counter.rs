use serde::{Deserialize, Serialize};

use crate::engine_error::{EngineError, ErrorKind};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(try_from = "f64", into = "f64")]
pub struct CounterNumber(i64);

impl CounterNumber {
    pub fn hundredths(self) -> i64 {
        self.0
    }

    pub fn from_hundredths(value: i64) -> Result<Self, EngineError> {
        if !(-100_000_000..=100_000_000).contains(&value) {
            return Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "Counter value exceeds its technical bound.",
            ));
        }
        Ok(Self(value))
    }
}

impl TryFrom<f64> for CounterNumber {
    type Error = EngineError;

    #[expect(
        clippy::cast_possible_truncation,
        reason = "Admission proves finite integral hundredths within -100_000_000..=100_000_000 before conversion."
    )]
    fn try_from(value: f64) -> Result<Self, Self::Error> {
        let units = (value * 100.0).round();
        if !value.is_finite() || units / 100.0 != value || value.abs() > 1_000_000.0 {
            return Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "Counter values require whole hundredths within the technical bound.",
            ));
        }
        Ok(Self(units as i64))
    }
}

impl From<CounterNumber> for f64 {
    #[expect(
        clippy::cast_precision_loss,
        reason = "Every CounterNumber constructor bounds its integer hundredths to +/-100_000_000, exactly representable in f64."
    )]
    fn from(value: CounterNumber) -> Self {
        value.0 as f64 / 100.0
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CounterState {
    pub value: CounterNumber,
}

#[derive(Clone, Debug, Deserialize)]
pub struct CounterDefinition {
    pub uid: String,
    pub min: Option<CounterNumber>,
    pub max: Option<CounterNumber>,
}
