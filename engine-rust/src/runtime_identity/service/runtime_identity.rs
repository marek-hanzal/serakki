use crate::engine_error::{EngineError, ErrorCode};

/// The shadow host supplies a unique session namespace, independently of gameplay seeds.
/// Allocation is external to drafts: rejected attempts must never recycle issued identities.
pub struct RuntimeIdentity {
    namespace: String,
    next: u64,
    ordering_locale: Option<String>,
}

impl RuntimeIdentity {
    pub fn new(namespace: &str) -> Self {
        Self {
            namespace: namespace.to_owned(),
            next: 0,
            ordering_locale: None,
        }
    }

    /// Native hosts must bind their reference locale before claiming ordered parity.
    /// WASM reads the exact JS host comparator directly and needs no locale declaration.
    pub fn with_ordering_locale(mut self, locale: &str) -> Self {
        self.ordering_locale = Some(locale.to_owned());
        self
    }

    pub fn ordering_locale(&self) -> Option<&str> {
        self.ordering_locale.as_deref()
    }

    pub fn issue(&mut self) -> Result<String, EngineError> {
        self.next = self.next.checked_add(1).ok_or_else(|| {
            EngineError::new(ErrorCode::InvalidRuntime, "Identity source exhausted.")
        })?;
        Ok(format!("{}:{}", self.namespace, self.next))
    }
}
