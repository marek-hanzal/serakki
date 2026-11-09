use std::time::Instant;

use napi::{Error, Result};
use napi_derive::napi;
use serakki_engine::engine_error::{EngineError, ErrorKind};
use serakki_engine::game_worker::{Applied, Engine};
use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MeasuredApplied<'a> {
    core_ms: f64,
    applied: Applied<'a>,
}

#[napi(object)]
pub struct MeasuredRecordedApply {
    pub source: String,
    pub recorded_apply_ms: f64,
}

fn encode(value: &impl Serialize) -> Result<String> {
    serde_json::to_string(value).map_err(|error| Error::from_reason(error.to_string()))
}

fn engine_error(error: EngineError) -> Error {
    Error::from_reason(serde_json::to_string(&error).unwrap_or_else(|cause| cause.to_string()))
}

fn parse_identities(source: &str) -> Result<Vec<String>> {
    serde_json::from_str(source).map_err(|error| {
        engine_error(EngineError::new(
            ErrorKind::InvalidMessage,
            format!("Recorded identities must be a JSON array of opaque strings: {error}"),
        ))
    })
}

// One engine belongs to one Node environment and is only called on that event loop.
#[napi]
pub struct NativeEngine {
    engine: Option<Engine>,
}

impl NativeEngine {
    fn engine_mut(&mut self) -> Result<&mut Engine> {
        self.engine
            .as_mut()
            .ok_or_else(|| Error::from_reason("Engine has been released"))
    }
}

#[napi]
impl NativeEngine {
    #[napi(constructor)]
    pub fn new(source: String) -> Result<Self> {
        let engine = Engine::from_bootstrap_json(&source).map_err(engine_error)?;
        Ok(Self {
            engine: Some(engine),
        })
    }

    #[napi(factory)]
    pub fn from_session(source: String, identities: String) -> Result<Self> {
        let engine = Engine::from_session_json(&source, parse_identities(&identities)?)
            .map_err(engine_error)?;
        Ok(Self {
            engine: Some(engine),
        })
    }

    #[napi(js_name = "bootstrap_json")]
    pub fn bootstrap_json(&mut self) -> Result<String> {
        encode(&self.engine_mut()?.take_bootstrap().map_err(engine_error)?)
    }

    #[napi(js_name = "apply_json")]
    pub fn apply_json(&mut self, source: String) -> Result<String> {
        encode(&self.engine_mut()?.apply(&source))
    }

    #[napi(js_name = "apply_measured_json")]
    pub fn apply_measured_json(&mut self, source: String) -> Result<String> {
        let engine = self.engine_mut()?;
        let start = Instant::now();
        let applied = engine.apply(&source);
        let core_ms = start.elapsed().as_secs_f64() * 1000.0;
        encode(&MeasuredApplied { core_ms, applied })
    }

    #[napi(js_name = "apply_recorded_json")]
    pub fn apply_recorded_json(&mut self, source: String, identities: String) -> Result<String> {
        encode(
            &self
                .engine_mut()?
                .apply_recorded(&source, parse_identities(&identities)?),
        )
    }

    #[napi(js_name = "apply_recorded_measured_json")]
    pub fn apply_recorded_measured_json(
        &mut self,
        source: String,
        identities: String,
    ) -> Result<MeasuredRecordedApply> {
        let identities = parse_identities(&identities)?;
        let engine = self.engine_mut()?;
        let start = Instant::now();
        let applied = engine.apply_recorded(&source, identities);
        let recorded_apply_ms = start.elapsed().as_secs_f64() * 1000.0;
        Ok(MeasuredRecordedApply {
            source: encode(&applied)?,
            recorded_apply_ms,
        })
    }

    #[napi(js_name = "checkpoint_json")]
    pub fn checkpoint_json(&mut self) -> Result<String> {
        encode(self.engine_mut()?.checkpoint())
    }

    #[napi]
    pub fn free(&mut self) {
        self.engine = None;
    }
}
