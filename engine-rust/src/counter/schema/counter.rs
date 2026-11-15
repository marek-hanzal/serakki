use serde::{Deserialize, Deserializer, Serialize};

use crate::engine_error::{EngineError, ErrorKind};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(try_from = "f64", into = "f64")]
pub struct CounterNumber(i64);

impl CounterNumber {
    /// Serde's Option normally erases explicit null. Only an omitted endpoint is unbounded.
    pub(crate) fn deserialize_optional<'de, D>(deserializer: D) -> Result<Option<Self>, D::Error>
    where
        D: Deserializer<'de>,
    {
        Self::deserialize(deserializer).map(Some)
    }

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
        reason = "Finite input within the technical bounds rounds to integral hundredths within +/-100_000_000 before conversion."
    )]
    fn try_from(value: f64) -> Result<Self, Self::Error> {
        if !value.is_finite() || value.abs() > 1_000_000.0 {
            return Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "Counter values must be finite and within the technical bound.",
            ));
        }
        let scaled = value * 100.0;
        let lower = scaled.floor();
        // JS Math.round sends ties toward +infinity. Adding 0.5 before floor can itself
        // round a value immediately below a positive half, so compare the fraction instead.
        let units = if scaled - lower < 0.5 {
            lower
        } else {
            lower + 1.0
        };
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
#[serde(try_from = "CounterStateInput")]
pub struct CounterState {
    pub value: CounterNumber,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min: Option<CounterNumber>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max: Option<CounterNumber>,
}

impl CounterState {
    pub(crate) fn is_valid(&self) -> bool {
        (self.min.is_some() || self.max.is_some())
            && self
                .min
                .zip(self.max)
                .is_none_or(|(min, max)| min.hundredths() <= max.hundredths())
            && self
                .min
                .is_none_or(|min| self.value.hundredths() >= min.hundredths())
            && self
                .max
                .is_none_or(|max| self.value.hundredths() <= max.hundredths())
    }
}

// Scalar admission normalizes first; reject invalid receipts before hydration issues revisions.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CounterStateInput {
    value: CounterNumber,
    #[serde(default, deserialize_with = "CounterNumber::deserialize_optional")]
    min: Option<CounterNumber>,
    #[serde(default, deserialize_with = "CounterNumber::deserialize_optional")]
    max: Option<CounterNumber>,
}

impl TryFrom<CounterStateInput> for CounterState {
    type Error = &'static str;

    fn try_from(input: CounterStateInput) -> Result<Self, Self::Error> {
        let state = Self {
            value: input.value,
            min: input.min,
            max: input.max,
        };
        if !state.is_valid() {
            return Err("Counter state requires ordered bounds containing its value.");
        }
        Ok(state)
    }
}

#[derive(Clone, Debug, Deserialize)]
pub struct CounterDefinition {
    pub uid: u32,
    pub initial: CounterNumber,
    #[serde(default, deserialize_with = "CounterNumber::deserialize_optional")]
    pub min: Option<CounterNumber>,
    #[serde(default, deserialize_with = "CounterNumber::deserialize_optional")]
    pub max: Option<CounterNumber>,
}
