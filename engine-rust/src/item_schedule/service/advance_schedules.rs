use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::game_random::WorldRandom;
use crate::game_runtime::RuntimeDraft;
use crate::outcome_attempt::attempt;
use crate::runtime_identity::RuntimeIdAllocator;
use crate::schedule_state::IntervalState;
use std::rc::Rc;

const STEP_MS: u64 = 100;

/// Step-start membership and exact receipt-map reference gate clock credit.
/// All sibling clocks advance before this owner's authored due attempts.
pub fn advance(
    draft: &mut RuntimeDraft,
    step_start: &CheckpointState,
    config: &GameConfig,
    identity: &mut RuntimeIdAllocator<'_>,
    random: &mut WorldRandom,
) -> Result<(), EngineError> {
    let mut owners: Vec<_> = step_start
        .items
        .iter()
        .filter(|item| item.schedule.is_some())
        .collect();
    owners.sort_by_key(|item| item.id);
    for snapshot in owners {
        let Some(index) = draft.find_item_slot(&snapshot.id, None) else {
            continue;
        };
        let item = &draft.state.items[index];
        let Some(state) = &item.schedule else {
            continue;
        };
        if snapshot
            .schedule
            .as_ref()
            .is_none_or(|captured| !state.shares_receipts(captured))
        {
            continue;
        }
        let definition = config.items.get(&item.item_uid).ok_or_else(|| {
            EngineError::domain(
                DomainError::ItemNotFound {
                    item_id: Some(item.id),
                    item_uid: Some(item.item_uid),
                },
                "Interval owner definition is missing.",
            )
        })?;
        if state.len() != definition.intervals.len() {
            return Err(EngineError::new(
                ErrorKind::InvalidRuntime,
                "Interval receipt UID set is invalid.",
            ));
        }
        let mut schedule = state.clone();
        let mut due = Vec::new();
        for timer in &definition.intervals {
            let receipt = state.get(&timer.uid).ok_or_else(|| {
                EngineError::new(ErrorKind::InvalidRuntime, "Interval receipt is missing.")
            })?;
            if receipt.remaining_ms == 0 || receipt.remaining_ms > timer.interval_ms {
                return Err(EngineError::new(
                    ErrorKind::InvalidRuntime,
                    "Interval phase is invalid.",
                ));
            }
            let remaining_ms = if receipt.remaining_ms <= STEP_MS {
                due.push(timer);
                timer.interval_ms - (STEP_MS - receipt.remaining_ms)
            } else {
                receipt.remaining_ms - STEP_MS
            };
            schedule.insert(timer.uid, IntervalState { remaining_ms });
        }
        Rc::make_mut(&mut draft.state.items)[index].schedule = Some(schedule.clone());
        for timer in due {
            let Some(index) = draft.find_item_slot(&snapshot.id, None) else {
                break;
            };
            if draft.state.items[index]
                .schedule
                .as_ref()
                .is_none_or(|current| !current.shares_receipts(&schedule))
            {
                break;
            }
            attempt(
                draft,
                index,
                &timer.outcome,
                timer.available.as_ref(),
                config,
                identity,
                random,
            )?;
        }
    }
    Ok(())
}
