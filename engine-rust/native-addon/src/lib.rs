use napi::{Env, Error, JsValue, Result, Unknown, bindgen_prelude::Uint8Array, sys};
use napi_derive::napi;
use serakki_engine::engine_error::EngineError;
use serakki_engine::game_worker::Engine;
use serde::Serialize;

// SDK Uint8Array conversion alone admits SharedArrayBuffer. Keep the raw value
// rooted by this callback and inspect its actual backing before creating a slice.
fn input_bytes<'input>(env: Env, source: &'input Unknown<'_>) -> Result<&'input [u8]> {
    let invalid = || {
        Error::from_reason(
            "NativeEngine input requires an attached Uint8Array backed by an ordinary ArrayBuffer.",
        )
    };
    let raw_env = env.raw();
    let mut typed = false;
    let mut kind = 0;
    let mut length = 0;
    let mut data = std::ptr::null_mut();
    let mut backing = std::ptr::null_mut();
    let mut ordinary = false;
    let mut detached = false;
    // SAFETY: env/value are live callback arguments. These metadata queries never
    // invoke JS or create a Rust slice. The returned data already includes byteOffset.
    unsafe {
        if sys::napi_is_typedarray(raw_env, source.raw(), &mut typed) != sys::Status::napi_ok
            || !typed
        {
            return Err(invalid());
        }
        if sys::napi_get_typedarray_info(
            raw_env,
            source.raw(),
            &mut kind,
            &mut length,
            &mut data,
            &mut backing,
            std::ptr::null_mut(),
        ) != sys::Status::napi_ok
            || kind != sys::TypedarrayType::uint8_array
        {
            return Err(invalid());
        }
        if sys::napi_is_arraybuffer(raw_env, backing, &mut ordinary) != sys::Status::napi_ok
            || !ordinary
        {
            return Err(invalid());
        }
        if sys::napi_is_detached_arraybuffer(raw_env, backing, &mut detached)
            != sys::Status::napi_ok
            || detached
            || (data.is_null() && length != 0)
            || length > isize::MAX as usize
        {
            return Err(invalid());
        }
    }
    if length == 0 {
        return Ok(&[]);
    }
    // SAFETY: the checked attached ordinary u8 view supplies non-null data for
    // length bytes. Its rooted argument outlives this borrow; synchronous core
    // parsing has no host callbacks, so JS cannot detach/resize/mutate it meanwhile.
    Ok(unsafe { std::slice::from_raw_parts(data.cast(), length) })
}

fn encode(output: &mut Vec<u8>, value: &impl Serialize) -> Result<Uint8Array> {
    output.clear();
    serde_json::to_writer(&mut *output, value)
        .map_err(|_| Error::from_reason("Native output encoding failed."))?;
    Ok(Uint8Array::with_data_copied(output.as_slice()))
}
fn engine_mut(engine: &mut Option<Engine>) -> Result<&mut Engine> {
    engine
        .as_mut()
        .ok_or_else(|| Error::from_reason("Engine has been released"))
}
fn engine_error(error: EngineError) -> Error {
    Error::from_reason(
        serde_json::to_string(&error).unwrap_or_else(|_| "Native initialization failed.".into()),
    )
}

/// Inputs are callback-scoped borrows. Each output owns a separate byte vector
/// transferred to JS, so a later command or free cannot mutate an older buffer.
#[napi]
pub struct NativeEngine {
    engine: Option<Engine>,
    output: Vec<u8>,
}

#[napi]
impl NativeEngine {
    #[napi(constructor)]
    pub fn new(env: Env, source: Unknown<'_>) -> Result<Self> {
        let source = input_bytes(env, &source)?;
        Ok(Self {
            engine: Some(Engine::from_bytes(source).map_err(engine_error)?),
            output: Vec::new(),
        })
    }
    #[napi]
    pub fn command(&mut self, env: Env, source: Unknown<'_>) -> Result<Uint8Array> {
        let source = input_bytes(env, &source)?;
        encode(
            &mut self.output,
            &engine_mut(&mut self.engine)?
                .command(source)
                .map_err(engine_error)?,
        )
    }
    #[napi]
    pub fn snapshot(&mut self) -> Result<Uint8Array> {
        encode(&mut self.output, engine_mut(&mut self.engine)?.checkpoint())
    }
    #[napi]
    pub fn diagnostics(&mut self) -> Result<Uint8Array> {
        encode(
            &mut self.output,
            &engine_mut(&mut self.engine)?.diagnostics(),
        )
    }
    #[napi]
    pub fn free(&mut self) {
        self.engine = None;
        self.output = Vec::new();
    }
}
