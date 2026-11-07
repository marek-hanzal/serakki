use crate::engine_error::{EngineError, ErrorCode};

/// The shadow host supplies a unique session namespace, independently of gameplay seeds.
/// Allocation is external to drafts: rejected attempts must never recycle issued identities.
pub struct RuntimeIdentity {
    namespace: String,
    next: u64,
}

impl RuntimeIdentity {
    pub fn new(namespace: &str) -> Self {
        Self {
            namespace: namespace.to_owned(),
            next: 0,
        }
    }

    pub fn issue(&mut self) -> Result<String, EngineError> {
        self.next = self.next.checked_add(1).ok_or_else(|| {
            EngineError::new(ErrorCode::InvalidRuntime, "Identity source exhausted.")
        })?;
        Ok(format!("{}:{}", self.namespace, self.next))
    }
}
