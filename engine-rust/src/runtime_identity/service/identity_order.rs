use std::cmp::Ordering;

use crate::engine_error::EngineError;
use crate::runtime_identity::RuntimeIdentity;

#[cfg(target_arch = "wasm32")]
use wasm_bindgen::prelude::wasm_bindgen;

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = ["String", "prototype", "localeCompare"], js_name = call)]
    fn compare_host_strings(first: &str, second: &str) -> f64;
}

/// TS and WASM share the exact JS host collation, including locale-specific contractions.
pub fn compare(first: &str, second: &str) -> Ordering {
    #[cfg(target_arch = "wasm32")]
    {
        compare_host_strings(first, second)
            .partial_cmp(&0.0)
            .unwrap_or(Ordering::Equal)
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        first.cmp(second)
    }
}

/// Native proofs use only an explicitly declared English reference with compatible ASCII
/// cohorts. Other native locales end coverage; WASM uses its host comparator for all IDs.
pub fn admit_order(sorted_ids: &[&str], _identity: &RuntimeIdentity) -> Result<(), EngineError> {
    #[cfg(target_arch = "wasm32")]
    {
        let _ = sorted_ids;
        Ok(())
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        use crate::engine_error::ErrorKind;
        if sorted_ids.len() < 2 {
            return Ok(());
        }
        if !matches!(_identity.ordering_locale(), Some("en" | "en-US")) {
            return Err(EngineError::new(
                ErrorKind::UnsupportedOperation,
                "Native identity ordering needs a declared supported English reference locale.",
            ));
        }
        let unsupported_alphabet = sorted_ids.iter().any(|id| {
            !id.bytes().all(|byte| {
                byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b':' || byte == b'-'
            })
        });
        let unsupported_comparison = sorted_ids.windows(2).any(|pair| {
            pair[0]
                .bytes()
                .zip(pair[1].bytes())
                .find(|(first, second)| first != second)
                .is_some_and(|(first, second)| {
                    !first.is_ascii_alphanumeric() || !second.is_ascii_alphanumeric()
                })
        });
        if unsupported_alphabet || unsupported_comparison {
            return Err(EngineError::new(
                ErrorKind::UnsupportedOperation,
                "Runtime identity locale collation is not ported for this cohort.",
            ));
        }
        Ok(())
    }
}
