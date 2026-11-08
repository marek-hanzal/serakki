use crate::engine_error::EngineError;
use crate::light_numeric::hypot_three;
use crate::light_radiance::LightRadiance;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct LightColorComparison {
    pub distance: f64,
    pub accepted: bool,
}

fn normalize(light: &LightRadiance) -> LightRadiance {
    let peak = light.red.max(light.green).max(light.blue);
    if peak == 0.0 {
        return *light;
    }
    LightRadiance {
        red: light.red / peak,
        green: light.green / peak,
        blue: light.blue / peak,
    }
}

/// Normalize after summing HDR energy. Darkness remains black; no brightness gate is added.
pub fn compare_light_color(
    total: &LightRadiance,
    color: &str,
    tolerance: f64,
) -> Result<LightColorComparison, EngineError> {
    let target = normalize(&LightRadiance::from_encoded(color, 1.0)?);
    let light = normalize(total);
    let distance = hypot_three(
        light.red - target.red,
        light.green - target.green,
        light.blue - target.blue,
    );
    Ok(LightColorComparison {
        distance,
        accepted: distance <= tolerance,
    })
}
