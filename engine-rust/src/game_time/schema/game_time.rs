use serde::{Deserialize, Serialize};

use crate::engine_error::{EngineError, ErrorKind};

/// Admission canonicalizes the clock to integer ten-thousandths within one day.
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

    #[expect(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "Finite input in [0,1440) rounds within 0..=14_400_000 ten-thousandths before conversion to u32."
    )]
    fn try_from(minutes: f64) -> Result<Self, Self::Error> {
        if !minutes.is_finite() || !(0.0..1440.0).contains(&minutes) {
            return Err(EngineError::new(
                ErrorKind::InvalidMessage,
                "World time must be finite and in [0, 1440).",
            ));
        }
        let scaled = minutes * 10_000.0;
        let lower = scaled.floor();
        // Match JS Math.round without a potentially rounded scaled+0.5 intermediate.
        let units = if scaled - lower < 0.5 {
            lower
        } else {
            lower + 1.0
        };
        Ok(Self(units as u32 % 14_400_000))
    }
}

impl From<GameTime> for f64 {
    fn from(time: GameTime) -> Self {
        f64::from(time.0) / 10_000.0
    }
}
