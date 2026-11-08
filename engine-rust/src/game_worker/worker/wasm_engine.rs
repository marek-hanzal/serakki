use serde::Serialize;
use wasm_bindgen::prelude::*;

use crate::engine_error::{EngineError, ErrorKind};
use crate::game_worker::{Applied, Engine};

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = JSON, js_name = parse)]
    fn parse_error_json(source: &str) -> JsValue;

    #[wasm_bindgen(js_namespace = performance, js_name = now)]
    fn benchmark_now() -> f64;
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MeasuredApplied<'a> {
    core_ms: f64,
    applied: Applied<'a>,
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

    pub fn from_session_json(source: &str, identities_json: &str) -> Result<WasmEngine, JsValue> {
        Ok(Self {
            engine: Engine::from_session_json(source, parse_identities(identities_json)?)
                .map_err(wire_error)?,
        })
    }

    pub fn bootstrap_json(&mut self) -> Result<String, JsValue> {
        self.engine
            .take_bootstrap()
            .map(|receipt| {
                serde_json::to_string(&receipt).expect("Admitted initialization fields serialize")
            })
            .map_err(wire_error)
    }

    pub fn apply_json(&mut self, operation_json: &str) -> String {
        serde_json::to_string(&self.engine.apply(operation_json))
            .expect("Admitted JSON values and finite world time serialize")
    }

    /// Repository diagnostics time the ordinary dispatcher before snapshot serialization.
    /// The result still carries the complete Applied value; no benchmark shortcut changes work.
    pub fn apply_measured_json(&mut self, operation_json: &str) -> String {
        let started = benchmark_now();
        let applied = self.engine.apply(operation_json);
        let core_ms = benchmark_now() - started;
        serde_json::to_string(&MeasuredApplied { core_ms, applied })
            .expect("Admitted JSON values and finite world time serialize")
    }

    pub fn apply_recorded_json(
        &mut self,
        operation_json: &str,
        identities_json: &str,
    ) -> Result<String, JsValue> {
        let identities = parse_identities(identities_json)?;
        Ok(
            serde_json::to_string(&self.engine.apply_recorded(operation_json, identities))
                .expect("Admitted JSON values and finite world time serialize"),
        )
    }

    pub fn checkpoint_json(&self) -> String {
        serde_json::to_string(self.engine.checkpoint())
            .expect("Admitted JSON values and finite world time serialize")
    }
}

fn wire_error(error: EngineError) -> JsValue {
    parse_error_json(&serde_json::to_string(&error).expect("Typed Engine errors serialize"))
}

fn parse_identities(source: &str) -> Result<Vec<String>, JsValue> {
    serde_json::from_str(source).map_err(|error| {
        wire_error(EngineError::new(
            ErrorKind::InvalidMessage,
            format!("Recorded identities must be a JSON array of opaque strings: {error}"),
        ))
    })
}
