use crate::engine_error::{EngineError, ErrorCode};
use crate::game_persistence::{Checkpoint, CheckpointState};
use crate::game_random::SeededRandom;

const MAX_SEQUENCE: u64 = 9_007_199_254_740_991;

/// One independently advancing shadow world; no JS Runtime or host I/O is retained here.
pub struct Runtime {
    checkpoint: Checkpoint,
    random: SeededRandom,
}

impl Runtime {
    pub fn new(checkpoint: Checkpoint, seed: &str) -> Result<Self, EngineError> {
        if checkpoint.sequence > MAX_SEQUENCE {
            return Err(EngineError::new(
                ErrorCode::InvalidRuntime,
                "Commit sequence exceeds the client number range.",
            ));
        }
        Ok(Self {
            checkpoint,
            random: SeededRandom::new(seed),
        })
    }

    pub fn checkpoint(&self) -> &Checkpoint {
        &self.checkpoint
    }

    /// Reads stay pinned to `before`; rejected candidates discard both writes and entropy.
    /// Whole-checkpoint cloning is an initial correctness baseline, not a performance result.
    pub fn transact<T>(
        &mut self,
        operation: impl FnOnce(
            &CheckpointState,
            &mut CheckpointState,
            &mut SeededRandom,
        ) -> Result<T, EngineError>,
    ) -> Result<T, EngineError> {
        let before = &self.checkpoint.state;
        let mut draft = before.clone();
        let mut random = self.random.clone();
        let result = operation(before, &mut draft, &mut random)?;
        let changed = draft != *before;
        if changed && self.checkpoint.sequence == MAX_SEQUENCE {
            return Err(EngineError::new(
                ErrorCode::InvalidRuntime,
                "Commit sequence exhausted.",
            ));
        }
        if changed {
            self.checkpoint = Checkpoint {
                sequence: self.checkpoint.sequence + 1,
                state: draft,
            };
        }
        self.random = random;
        Ok(result)
    }
}
