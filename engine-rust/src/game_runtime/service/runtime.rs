use std::collections::HashMap;
use std::rc::Rc;

use crate::engine_error::{EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent, project_committed_facts};
use crate::game_persistence::{Checkpoint, CheckpointState};
use crate::game_random::WorldRandom;
use crate::runtime_admission::{assert_successor_valid, assert_valid};
use crate::runtime_identity::RuntimeIdAllocator;
use crate::runtime_item::RuntimeItem;

const MAX_SEQUENCE: u64 = 9_007_199_254_740_991;

#[derive(Clone, Copy)]
enum ValidationProvenance {
    Standalone,
    SessionUnvalidated,
    SessionAdmitted,
}

/// One independently advancing shadow world; no JS Runtime or host I/O is retained here.
#[derive(Clone)]
pub struct Runtime {
    checkpoint: Checkpoint,
    events: Vec<GameEvent>,
    // Derived topology matches this checkpoint; a rejected draft never replaces it.
    item_population: Option<Rc<ItemPopulation>>,
    validation: ValidationProvenance,
}

pub struct RuntimeDraft {
    pub state: CheckpointState,
    pub facts: Vec<EngineFact>,
    item_population: Option<Rc<ItemPopulation>>,
}

/// Derived identity and Space membership only; every caller reads current Item values.
pub(crate) struct ItemPopulation {
    first_slot_by_id: HashMap<u64, usize>,
    by_space: HashMap<u64, Vec<usize>>,
}

impl ItemPopulation {
    fn new(items: &[RuntimeItem]) -> Self {
        let mut first_slot_by_id = HashMap::with_capacity(items.len());
        let mut by_space: HashMap<u64, Vec<usize>> = HashMap::new();
        for (ordinal, item) in items.iter().enumerate() {
            first_slot_by_id.entry(item.id).or_insert(ordinal);
            if let Some(local) = by_space.get_mut(&item.location.space) {
                local.push(ordinal);
            } else {
                by_space.insert(item.location.space, vec![ordinal]);
            }
        }
        Self {
            first_slot_by_id,
            by_space,
        }
    }

    pub(crate) fn find_slot(
        &self,
        items: &[RuntimeItem],
        item_id: &u64,
        item_uid: Option<&u32>,
    ) -> Option<usize> {
        let first = *self.first_slot_by_id.get(item_id)?;
        match item_uid {
            None => Some(first),
            Some(uid) if items[first].item_uid == *uid => Some(first),
            // A later duplicate may be the first exact ID+UID occurrence.
            Some(uid) => items
                .iter()
                .position(|item| item.id == *item_id && item.item_uid == *uid),
        }
    }

    pub(crate) fn ordinals_in_space(&self, space: &u64) -> &[usize] {
        self.by_space.get(space).map_or(&[], Vec::as_slice)
    }

    pub(crate) fn has_unique_ids(&self, item_count: usize) -> bool {
        self.first_slot_by_id.len() == item_count
    }
}

impl RuntimeDraft {
    pub fn new(state: CheckpointState) -> Self {
        Self {
            state,
            facts: Vec::new(),
            item_population: None,
        }
    }

    /// Savepoints share immutable topology until their own structural writer invalidates it.
    pub fn fork(&self) -> Self {
        Self {
            state: self.state.clone(),
            facts: Vec::new(),
            item_population: self.item_population.clone(),
        }
    }

    pub fn adopt(&mut self, candidate: Self) {
        self.state = candidate.state;
        self.item_population = candidate.item_population;
        self.facts.extend(candidate.facts);
    }

    /// Call before inserting, removing, reordering or changing an Item's physical Space.
    /// Value-only writes preserve topology; neither pointer identity nor length proves it.
    pub fn invalidate_item_population(&mut self) {
        self.item_population = None;
    }

    pub(crate) fn prepared_item_population(&self) -> Option<&ItemPopulation> {
        self.item_population.as_deref()
    }

    /// Scalar reads reuse prepared membership but never build a population for one lookup.
    pub fn find_item_slot(&self, item_id: &u64, item_uid: Option<&u32>) -> Option<usize> {
        if let Some(population) = &self.item_population {
            return population.find_slot(&self.state.items, item_id, item_uid);
        }
        self.state.items.iter().position(|item| {
            item.id == *item_id && item_uid.is_none_or(|uid| item.item_uid == *uid)
        })
    }

    pub(crate) fn item_population(&mut self) -> Rc<ItemPopulation> {
        let items = &self.state.items;
        Rc::clone(
            self.item_population
                .get_or_insert_with(|| Rc::new(ItemPopulation::new(items))),
        )
    }
}

impl Runtime {
    pub fn new(checkpoint: Checkpoint) -> Result<Self, EngineError> {
        if checkpoint.sequence > MAX_SEQUENCE {
            return Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "Commit sequence exceeds the client number range.",
            ));
        }
        WorldRandom::new(checkpoint.random)?;
        crate::runtime_admission::assert_identity_values(
            &checkpoint.state,
            checkpoint.identity_cursor,
        )?;
        if checkpoint.identity_cursor > MAX_SEQUENCE {
            return Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "Identity cursor exceeds the safe integer bound.",
            ));
        }
        Ok(Self {
            checkpoint,
            events: Vec::new(),
            item_population: None,
            validation: ValidationProvenance::Standalone,
        })
    }

    /// Only Engine uses this constructor: it takes exclusive ownership of one immutable
    /// Config and never exposes this Runtime. Public native callers retain full validation.
    pub(crate) fn for_engine(checkpoint: Checkpoint) -> Result<Self, EngineError> {
        let mut runtime = Self::new(checkpoint)?;
        runtime.validation = ValidationProvenance::SessionUnvalidated;
        Ok(runtime)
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
            &mut WorldRandom,
            &mut RuntimeIdAllocator<'_>,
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
            &mut WorldRandom,
            &mut RuntimeIdAllocator<'_>,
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
            &mut WorldRandom,
            &mut RuntimeIdAllocator<'_>,
        ) -> Result<T, EngineError>,
    ) -> Result<T, EngineError> {
        let before = &self.checkpoint.state;
        let mut draft = RuntimeDraft::new(before.clone());
        draft.item_population = self.item_population.clone();
        let mut random = WorldRandom::new(self.checkpoint.random)?;
        let mut identity = RuntimeIdAllocator::new(&mut self.checkpoint.identity_cursor)?;
        let result = operation(before, &mut draft, &mut random, &mut identity)?;
        if !navigation_settled
            && draft.state.current_space != before.current_space
            && draft.state.contains_space(&before.current_space)
        {
            draft.state.previous_space = Some(before.current_space);
        }
        // Opt-in alone proves nothing about bootstrap. Only an admitted predecessor under
        // Engine's unchanged Config can prove unchanged immutable candidate inputs.
        match self.validation {
            ValidationProvenance::Standalone => {
                crate::runtime_admission::assert_identity_values(
                    &draft.state,
                    self.checkpoint.identity_cursor,
                )?;
                assert_valid(&draft.state, config)?;
            }
            ValidationProvenance::SessionUnvalidated => {
                assert_successor_valid(
                    &draft.state,
                    config,
                    None,
                    draft.item_population.as_deref(),
                )?;
            }
            ValidationProvenance::SessionAdmitted => {
                assert_successor_valid(
                    &draft.state,
                    config,
                    Some(before),
                    draft.item_population.as_deref(),
                )?;
            }
        }
        let events = project_committed_facts(before, &draft.state, draft.facts);
        let changed = draft.state != *before || !events.is_empty() || random.drawn();
        if changed && self.checkpoint.sequence == MAX_SEQUENCE {
            return Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "Commit sequence exhausted.",
            ));
        }
        if changed {
            self.checkpoint = Checkpoint {
                sequence: self.checkpoint.sequence + 1,
                identity_cursor: self.checkpoint.identity_cursor,
                random: random.state(),
                state: draft.state,
            };
            self.events = events;
        }
        // All admission and sequence checks passed. Unchanged work may still prepare
        // reusable topology for the same canonical checkpoint.
        self.item_population = draft.item_population;
        if !changed {
            self.events.clear();
        }
        if !matches!(self.validation, ValidationProvenance::Standalone) {
            self.validation = ValidationProvenance::SessionAdmitted;
        }
        Ok(result)
    }
}
