use wasm_bindgen::prelude::*;

use crate::game_worker::Engine;

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = JSON, js_name = parse)]
    fn parse_error_json(source: &str) -> JsValue;
}

#[wasm_bindgen]
pub struct WasmEngine {
    engine: Engine,
}

#[wasm_bindgen]
impl WasmEngine {
    #[wasm_bindgen(constructor)]
    pub fn new(bootstrap_json: &str) -> Result<WasmEngine, JsValue> {
        Ok(Self {
            engine: Engine::from_bootstrap_json(bootstrap_json).map_err(|error| {
                parse_error_json(
                    &serde_json::to_string(&error).expect("Typed Engine errors serialize"),
                )
            })?,
        })
    }

    pub fn apply_json(&mut self, operation_json: &str) -> String {
        serde_json::to_string(&self.engine.apply(operation_json))
            .expect("Admitted JSON values and finite world time serialize")
    }

    pub fn checkpoint_json(&self) -> String {
        serde_json::to_string(self.engine.checkpoint())
            .expect("Admitted JSON values and finite world time serialize")
    }
}
