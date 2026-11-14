use std::fmt;
use std::marker::PhantomData;
use std::ops::Index;

use indexmap::{IndexMap, map};
use serde::{
    Deserialize, Deserializer, Serialize,
    de::{MapAccess, Visitor},
};

/// Canonical array-index keys precede other exact strings in a JS property record.
/// u32::MAX is an ordinary string key, as are leading-zero and nondecimal forms.
fn array_index(key: &str) -> Option<u32> {
    let bytes = key.as_bytes();
    if *bytes.first()? == b'0' && bytes.len() != 1 {
        return None;
    }
    let mut index = 0_u32;
    for byte in bytes {
        let digit = byte.checked_sub(b'0')?;
        if digit > 9 {
            return None;
        }
        index = index.checked_mul(10)?.checked_add(u32::from(digit))?;
    }
    (index != u32::MAX).then_some(index)
}

/// One record owns its values and observable property order. Array-index keys are
/// sorted first; other keys retain insertion order. Equality retains map-value
/// semantics for existing Runtime admission proofs, independently of iteration order.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(transparent)]
pub struct RuntimeRecord<V> {
    entries: IndexMap<String, V>,
}

impl<V> Default for RuntimeRecord<V> {
    fn default() -> Self {
        Self {
            entries: IndexMap::new(),
        }
    }
}

impl<V> RuntimeRecord<V> {
    pub fn len(&self) -> usize {
        self.entries.len()
    }
    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }
    pub fn get(&self, key: &str) -> Option<&V> {
        self.entries.get(key)
    }
    pub fn get_mut(&mut self, key: &str) -> Option<&mut V> {
        self.entries.get_mut(key)
    }
    pub fn contains_key(&self, key: &str) -> bool {
        self.entries.contains_key(key)
    }
    pub fn iter(&self) -> map::Iter<'_, String, V> {
        self.entries.iter()
    }
    pub fn keys(&self) -> map::Keys<'_, String, V> {
        self.entries.keys()
    }
    pub fn values(&self) -> map::Values<'_, String, V> {
        self.entries.values()
    }

    pub fn insert(&mut self, key: String, value: V) -> Option<V> {
        // Updating a value must not move its existing key, including an integer key.
        if let Some(previous) = self.entries.get_mut(key.as_str()) {
            return Some(std::mem::replace(previous, value));
        }
        let Some(index) = array_index(&key) else {
            return self.entries.insert(key, value);
        };
        let position = self
            .entries
            .keys()
            .position(|existing| array_index(existing).is_none_or(|existing| existing > index))
            .unwrap_or(self.entries.len());
        self.entries.shift_insert(position, key, value)
    }

    pub fn remove(&mut self, key: &str) -> Option<V> {
        self.entries.shift_remove(key)
    }

    pub fn retain(&mut self, keep: impl FnMut(&String, &mut V) -> bool) {
        self.entries.retain(keep);
    }
}

impl<V> Index<&str> for RuntimeRecord<V> {
    type Output = V;
    fn index(&self, key: &str) -> &Self::Output {
        &self.entries[key]
    }
}

impl<'a, V> IntoIterator for &'a RuntimeRecord<V> {
    type Item = (&'a String, &'a V);
    type IntoIter = map::Iter<'a, String, V>;
    fn into_iter(self) -> Self::IntoIter {
        self.entries.iter()
    }
}

impl<'a, V> IntoIterator for &'a mut RuntimeRecord<V> {
    type Item = (&'a String, &'a mut V);
    type IntoIter = map::IterMut<'a, String, V>;
    fn into_iter(self) -> Self::IntoIter {
        self.entries.iter_mut()
    }
}

impl<V> FromIterator<(String, V)> for RuntimeRecord<V> {
    fn from_iter<T: IntoIterator<Item = (String, V)>>(entries: T) -> Self {
        let mut record = Self::default();
        for (key, value) in entries {
            record.insert(key, value);
        }
        record
    }
}

impl<'de, V: Deserialize<'de>> Deserialize<'de> for RuntimeRecord<V> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct RecordVisitor<V>(PhantomData<V>);
        impl<'de, V: Deserialize<'de>> Visitor<'de> for RecordVisitor<V> {
            type Value = RuntimeRecord<V>;
            fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
                formatter.write_str("a runtime property record")
            }
            fn visit_map<A: MapAccess<'de>>(self, mut source: A) -> Result<Self::Value, A::Error> {
                let mut record = RuntimeRecord {
                    entries: IndexMap::with_capacity(source.size_hint().unwrap_or(0)),
                };
                while let Some((key, value)) = source.next_entry()? {
                    record.insert(key, value);
                }
                Ok(record)
            }
        }
        deserializer.deserialize_map(RecordVisitor(PhantomData))
    }
}
