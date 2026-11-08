use std::cmp::Ordering;

/// Exact identities use JS ordinal string order: UTF-16 units, with no locale or normalization.
pub fn compare(first: &str, second: &str) -> Ordering {
    first.encode_utf16().cmp(second.encode_utf16())
}
