use crate::engine_error::{EngineError, ErrorKind};
use serde::{Deserialize, Deserializer};

pub const MAX_RUNTIME_ID: u64 = 9_007_199_254_740_991;

/// Required command references never use the checkpoint's zero-as-absence role.
pub(crate) fn deserialize_runtime_id<'de, D>(reader: D) -> Result<u64, D::Error>
where
    D: Deserializer<'de>,
{
    let value = u64::deserialize(reader)?;
    if value == 0 || value > MAX_RUNTIME_ID {
        return Err(serde::de::Error::custom(
            "Runtime identity must be a positive safe integer.",
        ));
    }
    Ok(value)
}

pub(crate) fn deserialize_optional_runtime_id<'de, D>(reader: D) -> Result<Option<u64>, D::Error>
where
    D: Deserializer<'de>,
{
    deserialize_runtime_id(reader).map(Some)
}

/// One session cursor is borrowed independently of every unpublished world candidate.
/// Allocation survives a rejected write; no retired identity is ever recycled.
pub struct RuntimeIdAllocator<'cursor> {
    cursor: &'cursor mut u64,
}

impl<'cursor> RuntimeIdAllocator<'cursor> {
    pub fn new(cursor: &'cursor mut u64) -> Result<Self, EngineError> {
        if *cursor > MAX_RUNTIME_ID {
            return Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "Runtime identity cursor exceeds the safe integer bound.",
            ));
        }
        Ok(Self { cursor })
    }

    pub fn issue(&mut self) -> Result<u64, EngineError> {
        if *self.cursor == MAX_RUNTIME_ID {
            return Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "Runtime identity cursor exhausted.",
            ));
        }
        *self.cursor += 1;
        Ok(*self.cursor)
    }
}
