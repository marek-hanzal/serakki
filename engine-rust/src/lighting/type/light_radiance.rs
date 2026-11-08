use crate::engine_error::{EngineError, ErrorKind};
use crate::light_numeric::pow;

/// Incident linear RGB energy; it is unbounded by display exposure or surface grading.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct LightRadiance {
    pub red: f64,
    pub green: f64,
    pub blue: f64,
}

impl LightRadiance {
    pub fn from_encoded(color: &str, intensity: f64) -> Result<Self, EngineError> {
        let digits = color
            .strip_prefix('#')
            .filter(|value| value.len() == 6)
            .ok_or_else(|| {
                EngineError::new(
                    ErrorKind::InvalidRuntime,
                    "TS-admitted light color is invalid.",
                )
            })?;
        let rgb = u32::from_str_radix(digits, 16).map_err(|_| {
            EngineError::new(
                ErrorKind::InvalidRuntime,
                "TS-admitted light color is invalid.",
            )
        })?;
        let channel =
            |shift: u32| pow(f64::from((rgb >> shift) & 255_u32) / 255.0, 2.2) * intensity;
        Ok(Self {
            red: channel(16),
            green: channel(8),
            blue: channel(0),
        })
    }
}
