use wasm_bindgen::prelude::*;

use crate::game_persistence::Checkpoint;
use crate::game_worker::Engine;

#[wasm_bindgen]
pub struct WasmEngine {
    engine: Engine,
}

#[wasm_bindgen]
impl WasmEngine {
    #[wasm_bindgen(constructor)]
    pub fn new(checkpoint_json: &str, seed: &str) -> Result<WasmEngine, JsError> {
        let checkpoint: Checkpoint = serde_json::from_str(checkpoint_json)?;
        Ok(Self {
            engine: Engine::new(checkpoint, seed)?,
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
