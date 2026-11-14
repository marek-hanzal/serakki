use std::collections::{HashMap, HashSet};
use std::rc::Rc;

use serde_json::Value;

use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::game_runtime::RuntimeDraft;
use crate::identity_order::compare;
use crate::outcome_attempt::attempt;
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;
use crate::schedule_state::IntervalState;

const STEP_MS: u64 = 100;
const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

struct Interval<'a> {
    uid: &'a str,
    interval_ms: u64,
    available: Option<&'a str>,
    plan: &'a Value,
}

fn invalid_schedule(message: impl Into<String>) -> EngineError {
    EngineError::new(ErrorKind::InvalidRuntime, message)
}

fn read_intervals(source: &Value) -> Result<Vec<Interval<'_>>, EngineError> {
    let Some(interval) = source.get("interval") else {
        return Ok(Vec::new());
    };
    let interval = interval
        .as_array()
        .ok_or_else(|| invalid_schedule("Item Interval definitions are not an array."))?;
    interval
        .iter()
        .map(|plan| {
            let uid = plan["uid"]
                .as_str()
                .ok_or_else(|| invalid_schedule("Interval UID is missing."))?;
            let interval_ms = plan["intervalMs"]
                .as_u64()
                .filter(|value| (STEP_MS..=MAX_SAFE_INTEGER).contains(value))
                .ok_or_else(|| {
                    invalid_schedule("Interval period must be a safe integer of at least 100 ms.")
                })?;
            let available = match plan.get("available") {
                None => None,
                Some(Value::String(uid)) => Some(uid.as_str()),
                _ => {
                    return Err(invalid_schedule(
                        "Interval Available must be a local Condition UID.",
                    ));
                }
            };
            Ok(Interval {
                uid,
                interval_ms,
                available,
                plan,
            })
        })
        .collect()
}

enum OwnerLookup {
    First,
    Last,
}

struct OwnerSlots<'a> {
    by_id: HashMap<&'a str, Option<usize>>,
    lookup: OwnerLookup,
}

impl<'a> OwnerSlots<'a> {
    fn new(owners: &[&'a RuntimeItem], draft: &RuntimeDraft) -> Self {
        // TS chooses indexed first-occurrence or fallback last-occurrence reads
        // once from the initial live population. Later births cannot change that mode.
        let unique = match draft.prepared_item_population() {
            Some(population) => population.has_unique_ids(draft.state.items.len()),
            None => {
                let mut ids = HashSet::with_capacity(draft.state.items.len());
                draft
                    .state
                    .items
                    .iter()
                    .all(|item| ids.insert(item.id.as_str()))
            }
        };
        let mut slots = Self {
            by_id: owners
                .iter()
                .map(|owner| (owner.id.as_str(), None))
                .collect(),
            lookup: if unique {
                OwnerLookup::First
            } else {
                OwnerLookup::Last
            },
        };
        slots.refresh(draft);
        slots
    }

    fn refresh(&mut self, draft: &RuntimeDraft) {
        let items = &draft.state.items;
        if matches!(self.lookup, OwnerLookup::First)
            && let Some(population) = draft.prepared_item_population()
        {
            for (&id, slot) in &mut self.by_id {
                *slot = population.find_slot(items, id, None);
            }
            return;
        }
        for slot in self.by_id.values_mut() {
            *slot = None;
        }
        for (index, item) in items.iter().enumerate() {
            if let Some(slot) = self.by_id.get_mut(item.id.as_str()) {
                match self.lookup {
                    OwnerLookup::First => {
                        if slot.is_none() {
                            *slot = Some(index);
                        }
                    }
                    OwnerLookup::Last => *slot = Some(index),
                }
            }
        }
    }

    fn read(&mut self, draft: &RuntimeDraft, item_id: &str) -> Option<usize> {
        let items = &draft.state.items;
        // A still-valid ordinal keeps its selected duplicate even when a later
        // alias is appended. Only a failed ID check permits layout repair.
        let index = self.by_id.get(item_id).copied().flatten()?;
        if items.get(index).is_some_and(|item| item.id == item_id) {
            return Some(index);
        }
        match self.lookup {
            OwnerLookup::First => {
                let slot = draft.find_item_slot(item_id, None);
                // Indexed TS repairs only this owner. Updating another still-valid
                // hint could replace its newborn alias with the retired cohort member.
                *self
                    .by_id
                    .get_mut(item_id)
                    .expect("The owner already had a hint") = slot;
                slot
            }
            OwnerLookup::Last => {
                self.refresh(draft);
                self.by_id.get(item_id).copied().flatten()
            }
        }
    }
}

/// Age only step-start identities in their selected physical scope. Each owner's complete
/// phase update consumes due ordinals before its ordered atomic attempts, regardless of result.
pub fn advance(
    draft: &mut RuntimeDraft,
    step_start: &CheckpointState,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<(), EngineError> {
    let mut owners: Vec<_> = step_start
        .items
        .iter()
        .filter(|item| item.schedule.is_some())
        .collect();
    owners.sort_by(|first, second| compare(&first.id, &second.id));
    if owners.is_empty() {
        return Ok(());
    }
    let mut slots = OwnerSlots::new(&owners, draft);
    for snapshot in owners {
        let Some(index) = slots.read(draft, &snapshot.id) else {
            continue;
        };
        let item = &draft.state.items[index];
        let Some(state) = item.schedule.as_ref() else {
            continue;
        };
        // Counter/Time/Drop preserve the exact schedule object. A fresh Item must
        // not inherit credit even when replay reuses its retired ID and phase values.
        if snapshot
            .schedule
            .as_ref()
            .is_none_or(|captured| !state.shares_receipts(captured))
        {
            continue;
        }
        let (owner_uid, definition) =
            config.items.get_key_value(&item.item_uid).ok_or_else(|| {
                EngineError::domain(
                    DomainError::ItemNotFound {
                        item_id: Some(item.id.clone()),
                        item_uid: Some(item.item_uid.clone()),
                    },
                    "Interval owner definition is missing.",
                )
            })?;
        let timers = read_intervals(&definition.source)?;
        if timers.is_empty() {
            continue;
        }
        if state.len() != timers.len() {
            return Err(invalid_schedule(
                "Interval state must address every exact authored UID.",
            ));
        }
        let mut schedule = state.clone();
        let mut due = Vec::new();
        for (index, timer) in timers.iter().enumerate() {
            let receipt = state
                .get(timer.uid)
                .ok_or_else(|| invalid_schedule("Interval state UID is missing."))?;
            if receipt.remaining_ms == 0 || receipt.remaining_ms > timer.interval_ms {
                return Err(invalid_schedule(
                    "Interval saved phase or ordinal is invalid.",
                ));
            }
            let (remaining_ms, pulse_sequence) = if receipt.remaining_ms <= STEP_MS {
                // An admitted ordinal can become 2^53 within this unpublished budget. JS
                // Number + 1 then remains 2^53 on later steps. Final admission rejects a
                // surviving unsafe receipt; a retired owner has no remaining saved phase.
                let pulse_sequence = receipt.pulse_sequence.min(MAX_SAFE_INTEGER) + 1;
                due.push((index, receipt.pulse_sequence));
                (
                    timer.interval_ms - (STEP_MS - receipt.remaining_ms),
                    pulse_sequence,
                )
            } else {
                (receipt.remaining_ms - STEP_MS, receipt.pulse_sequence)
            };
            schedule.insert(
                timer.uid.to_owned(),
                IntervalState {
                    remaining_ms,
                    pulse_sequence,
                },
            );
        }
        // Clock-only writes do not revise the Item. All sibling clocks are visible to the
        // first due attempt, while later owners have not earned their step yet.
        Rc::make_mut(&mut draft.state.items)[index].schedule = Some(schedule.clone());
        for (timer_index, pulse_sequence) in due {
            let Some(current_index) = slots.read(draft, &snapshot.id) else {
                break;
            };
            let current = &draft.state.items[current_index];
            if current
                .schedule
                .as_ref()
                .is_none_or(|current| !current.shares_receipts(&schedule))
            {
                break;
            }
            let timer = &timers[timer_index];
            let pulse_seed = serde_json::to_string(&(
                "item-interval",
                &snapshot.id,
                owner_uid,
                timer.uid,
                pulse_sequence,
            ))
            .expect("Interval identity and ordinal serialize");
            let seed = serde_json::to_string(&("timer-outcome", pulse_seed))
                .expect("Interval attempt seed serializes");
            // Applied, unavailable and blocked all retain the consumed phase. Typed errors
            // propagate so the owning Tick transaction discards every earlier phase/effect.
            attempt(
                draft,
                current_index,
                timer.plan,
                timer.available,
                &seed,
                config,
                identity,
            )?;
        }
    }
    Ok(())
}
