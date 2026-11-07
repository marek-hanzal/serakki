use serde::{Deserialize, Serialize};

use crate::engine_error::{EngineError, ErrorCode};

/// Integer ten-thousandths retain the portable JS world's four-decimal-minute contract.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(try_from = "f64", into = "f64")]
pub struct GameTime(u32);

impl GameTime {
    /// One admitted 100 ms simulation step earns exactly 0.0375 game minutes.
    pub fn advance_step(self) -> Self {
        Self((self.0 + 375) % 14_400_000)
    }
}

impl TryFrom<f64> for GameTime {
    type Error = EngineError;

    fn try_from(minutes: f64) -> Result<Self, Self::Error> {
        let units = (minutes * 10_000.0).round();
        if !minutes.is_finite() || !(0.0..1440.0).contains(&minutes) || units / 10_000.0 != minutes
        {
            return Err(EngineError::new(
                ErrorCode::InvalidMessage,
                "World time must be in [0, 1440) with at most four decimal places.",
            ));
        }
        Ok(Self(units as u32))
    }
}

impl From<GameTime> for f64 {
    fn from(time: GameTime) -> Self {
        f64::from(time.0) / 10_000.0
    }
}
