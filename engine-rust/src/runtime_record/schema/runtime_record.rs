/// Counter receipts use authored numeric UID order; no string/insertion mirror exists.
pub type RuntimeRecord<V> = std::collections::BTreeMap<u32, V>;
