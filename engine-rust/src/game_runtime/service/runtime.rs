use crate::engine_error::{EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent, project_committed_facts};
use crate::game_persistence::{Checkpoint, CheckpointState};
use crate::game_random::SeededRandom;
use crate::runtime_admission::assert_valid;

const MAX_SEQUENCE: u64 = 9_007_199_254_740_991;

/// One independently advancing shadow world; no JS Runtime or host I/O is retained here.
#[derive(Clone)]
pub struct Runtime {
    checkpoint: Checkpoint,
    random: SeededRandom,
    events: Vec<GameEvent>,
}

pub struct RuntimeDraft {
    pub state: CheckpointState,
    pub facts: Vec<EngineFact>,
}

impl Runtime {
    pub fn new(checkpoint: Checkpoint, seed: &str) -> Result<Self, EngineError> {
        if checkpoint.sequence > MAX_SEQUENCE {
            return Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "Commit sequence exceeds the client number range.",
            ));
        }
        Ok(Self {
            checkpoint,
            random: SeededRandom::new(seed),
            events: Vec::new(),
        })
    }

    pub fn checkpoint(&self) -> &Checkpoint {
        &self.checkpoint
    }

    pub fn events(&self) -> &[GameEvent] {
        &self.events
    }

    /// Reads stay pinned to `before`; rejected candidates discard both writes and entropy.
    /// Checkpoint clones share immutable Items; each first write detaches its addressed Item.
    pub fn transact<T>(
        &mut self,
        config: &GameConfig,
        operation: impl FnOnce(
            &CheckpointState,
            &mut RuntimeDraft,
            &mut SeededRandom,
        ) -> Result<T, EngineError>,
    ) -> Result<T, EngineError> {
        self.transact_with_navigation(config, false, operation)
    }

    /// Fixed-step replay has already settled navigation between each step under this lock.
    pub fn transact_settled<T>(
        &mut self,
        config: &GameConfig,
        operation: impl FnOnce(
            &CheckpointState,
            &mut RuntimeDraft,
            &mut SeededRandom,
        ) -> Result<T, EngineError>,
    ) -> Result<T, EngineError> {
        self.transact_with_navigation(config, true, operation)
    }

    fn transact_with_navigation<T>(
        &mut self,
        config: &GameConfig,
        navigation_settled: bool,
        operation: impl FnOnce(
            &CheckpointState,
            &mut RuntimeDraft,
            &mut SeededRandom,
        ) -> Result<T, EngineError>,
    ) -> Result<T, EngineError> {
        let before = &self.checkpoint.state;
        let mut draft = RuntimeDraft {
            state: before.clone(),
            facts: Vec::new(),
        };
        let mut random = self.random.clone();
        let result = operation(before, &mut draft, &mut random)?;
        if !navigation_settled
            && draft.state.current_space != before.current_space
            && draft
                .state
                .space_uid_by_instance
                .contains_key(&before.current_space)
        {
            draft.state.previous_space = Some(before.current_space.clone());
        }
        // Fresh sequence zero is temporarily uninitialized until start. Every successful
        // candidate, including an empty start, must pass before publication. Ordinary no-ops
        // already begin from an admitted world; checking them avoids a second dirty protocol.
        assert_valid(&draft.state, config)?;
        let events = project_committed_facts(before, &draft.state, draft.facts);
        let changed = draft.state != *before || !events.is_empty();
        if changed && self.checkpoint.sequence == MAX_SEQUENCE {
            return Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "Commit sequence exhausted.",
            ));
        }
        if changed {
            self.checkpoint = Checkpoint {
                sequence: self.checkpoint.sequence + 1,
                state: draft.state,
            };
            self.events = events;
        }
        self.random = random;
        Ok(result)
    }
}
