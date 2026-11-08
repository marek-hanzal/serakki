use serde::Serialize;

use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::identity_replay_failure::IdentityReplayFailure;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum IdentityReplayStatus {
    Matched,
    Exhausted,
    Unused,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct IdentityReplayReceipt {
    pub status: IdentityReplayStatus,
    pub consumed: usize,
    pub provided: usize,
}

struct RecordedIdentities {
    tokens: Vec<String>,
    consumed: usize,
    exhausted: bool,
}

/// The shadow host supplies a unique session namespace, independently of gameplay seeds.
/// Allocation is external to drafts: rejected attempts must never recycle issued identities.
pub struct RuntimeIdentity {
    namespace: String,
    next: u64,
    ordering_locale: Option<String>,
    recorded: Option<RecordedIdentities>,
}

impl RuntimeIdentity {
    pub fn new(namespace: &str) -> Self {
        Self {
            namespace: namespace.to_owned(),
            next: 0,
            ordering_locale: None,
            recorded: None,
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

    /// One canonical call supplies raw entropy, never complete prefixed Item/Job/revision IDs.
    /// Allocation remains outside draft rollback, including a rejected parent operation.
    pub fn begin_replay(&mut self, tokens: Vec<String>) {
        assert!(
            self.recorded.is_none(),
            "Identity replay calls cannot overlap"
        );
        self.recorded = Some(RecordedIdentities {
            tokens,
            consumed: 0,
            exhausted: false,
        });
    }

    pub fn replay_active(&self) -> bool {
        self.recorded.is_some()
    }

    pub fn finish_replay(&mut self) -> IdentityReplayReceipt {
        let recorded = self
            .recorded
            .take()
            .expect("Only an active identity replay can finish");
        IdentityReplayReceipt {
            status: if recorded.exhausted {
                IdentityReplayStatus::Exhausted
            } else if recorded.consumed < recorded.tokens.len() {
                IdentityReplayStatus::Unused
            } else {
                IdentityReplayStatus::Matched
            },
            consumed: recorded.consumed,
            provided: recorded.tokens.len(),
        }
    }

    pub fn issue(&mut self) -> Result<String, EngineError> {
        if let Some(recorded) = &mut self.recorded {
            let Some(token) = recorded.tokens.get(recorded.consumed) else {
                recorded.exhausted = true;
                return Err(EngineError::domain(
                    DomainError::IdentityReplay {
                        reason: IdentityReplayFailure::Exhausted {
                            consumed: recorded.consumed,
                            provided: recorded.tokens.len(),
                        },
                    },
                    "The canonical call's recorded identity entropy is exhausted.",
                ));
            };
            recorded.consumed += 1;
            return Ok(token.clone());
        }
        self.next = self.next.checked_add(1).ok_or_else(|| {
            EngineError::new(ErrorKind::InvalidRuntime, "Identity source exhausted.")
        })?;
        Ok(format!("{}:{}", self.namespace, self.next))
    }
}
