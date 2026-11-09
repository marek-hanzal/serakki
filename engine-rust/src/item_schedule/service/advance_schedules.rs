use std::collections::{HashMap, HashSet};
use std::rc::Rc;

use serde_json::Value;

use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::game_runtime::{ItemSlotLayout, RuntimeDraft};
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

struct OwnerSlots<'a> {
    by_id: HashMap<&'a str, Option<usize>>,
    duplicate_owners: bool,
    layout: ItemSlotLayout,
}

impl<'a> OwnerSlots<'a> {
    fn new(owners: &[&'a RuntimeItem], draft: &RuntimeDraft) -> Self {
        let mut slots = Self {
            by_id: owners
                .iter()
                .map(|owner| (owner.id.as_str(), None))
                .collect(),
            duplicate_owners: false,
            layout: draft.item_slot_layout(),
        };
        slots.refresh(draft);
        slots
    }

    fn refresh(&mut self, draft: &RuntimeDraft) {
        self.layout = draft.item_slot_layout();
        self.duplicate_owners = false;
        let items = &draft.state.items;
        if let Some(population) = draft.prepared_item_population()
            && population.has_unique_ids(items.len())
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
                if slot.is_some() {
                    self.duplicate_owners = true;
                } else {
                    *slot = Some(index);
                }
            }
        }
    }

    fn repair_removal(&mut self, draft: &RuntimeDraft) -> bool {
        let layout = draft.item_slot_layout();
        let Some(removal) = layout.single_removal_since(self.layout) else {
            return false;
        };
        // A reused ID needs the ordinary first-match and duplicate checks.
        if removal.appends_replacement
            && draft
                .state
                .items
                .last()
                .is_none_or(|item| self.by_id.contains_key(item.id.as_str()))
        {
            return false;
        }
        for slot in self.by_id.values_mut() {
            *slot = slot.and_then(|index| match index.cmp(&removal.index) {
                std::cmp::Ordering::Less => Some(index),
                std::cmp::Ordering::Equal => None,
                std::cmp::Ordering::Greater => Some(index - 1),
            });
        }
        self.layout = layout;
        true
    }

    fn read(&mut self, draft: &RuntimeDraft, item_id: &str) -> Option<usize> {
        let items = &draft.state.items;
        if self.duplicate_owners {
            return items.iter().position(|item| item.id == item_id);
        }
        // Fresh identities never re-enter this frozen cohort after its old ID disappears.
        let index = self.by_id.get(item_id).copied().flatten()?;
        if items.get(index).is_some_and(|item| item.id == item_id) {
            return Some(index);
        }
        if !self.repair_removal(draft) {
            self.refresh(draft);
        }
        self.by_id.get(item_id).copied().flatten()
    }
}

/// Age only step-start identities in their selected physical scope. Each owner's complete
/// phase update consumes due ordinals before its ordered atomic attempts, regardless of result.
pub fn advance(
    draft: &mut RuntimeDraft,
    step_start: &CheckpointState,
    spaces: &HashSet<String>,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<(), EngineError> {
    let mut owners: Vec<_> = step_start
        .items
        .iter()
        .filter(|item| item.schedule.is_some() && spaces.contains(&item.location.space))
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
        // Current Counter/Time/Drop preserve existing schedule values. Fresh/replacement Items
        // use new IDs; value comparison admits ordinary revision/location changes, never births.
        if item.item_uid != snapshot.item_uid || item.schedule != snapshot.schedule {
            continue;
        }
        let definition = config.items.get(&item.item_uid).ok_or_else(|| {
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
        let state = item
            .schedule
            .as_ref()
            .expect("Step-start cohort retains an admitted schedule");
        if state.len() != timers.len() {
            return Err(invalid_schedule(
                "Interval state must address every exact authored UID.",
            ));
        }
        let mut schedule = state.clone();
        let mut schedule_changed = false;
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
            schedule_changed |=
                remaining_ms != receipt.remaining_ms || pulse_sequence != receipt.pulse_sequence;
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
        if schedule_changed {
            Rc::make_mut(&mut draft.state.items)[index].schedule = Some(schedule.clone());
        }
        for (timer_index, pulse_sequence) in due {
            let Some(current_index) = slots.read(draft, &snapshot.id) else {
                break;
            };
            let current = &draft.state.items[current_index];
            if current.item_uid != snapshot.item_uid || current.schedule.as_ref() != Some(&schedule)
            {
                break;
            }
            let timer = &timers[timer_index];
            let pulse_seed = serde_json::to_string(&(
                "item-interval",
                &snapshot.id,
                &snapshot.item_uid,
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
