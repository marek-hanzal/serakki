/// Inclusive authored light thresholds use the actual JS host's mathematical intrinsics.
/// Inputs and outputs are numbers only; no clock, random stream or world state crosses here.
#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = Math, js_name = pow)]
    fn host_pow(value: f64, exponent: f64) -> f64;
    #[wasm_bindgen(js_namespace = Math, js_name = hypot)]
    fn host_hypot_two(x: f64, y: f64) -> f64;
    #[wasm_bindgen(js_namespace = Math, js_name = hypot)]
    fn host_hypot_three(x: f64, y: f64, z: f64) -> f64;
}

pub fn pow(value: f64, exponent: f64) -> f64 {
    #[cfg(target_arch = "wasm32")]
    {
        host_pow(value, exponent)
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        value.powf(exponent)
    }
}

pub fn hypot_two(x: f64, y: f64) -> f64 {
    #[cfg(target_arch = "wasm32")]
    {
        host_hypot_two(x, y)
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        x.hypot(y)
    }
}

pub fn hypot_three(x: f64, y: f64, z: f64) -> f64 {
    #[cfg(target_arch = "wasm32")]
    {
        host_hypot_three(x, y, z)
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        x.hypot(y).hypot(z)
    }
}
