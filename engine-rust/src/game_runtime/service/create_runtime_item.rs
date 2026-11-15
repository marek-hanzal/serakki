use crate::counter::CounterState;
use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::item_location::BoardLocation;
use crate::runtime_identity::RuntimeIdAllocator;
use crate::runtime_item::{RuntimeItem, RuntimeItemFields};
use crate::schedule_state::IntervalState;

/// Identity allocation is Item then revision immediately; every fresh schedule
/// owns a new receipt-map reference even if its phases equal an older object.
pub fn create(
    item_uid: &u32,
    location: BoardLocation,
    config: &GameConfig,
    identity: &mut RuntimeIdAllocator<'_>,
) -> Result<RuntimeItem, EngineError> {
    let id = identity.issue()?;
    let definition = config.items.get(item_uid).ok_or_else(|| {
        EngineError::domain(
            DomainError::ItemNotFound {
                item_id: None,
                item_uid: Some(*item_uid),
            },
            "Item definition is missing.",
        )
    })?;
    let revision = identity.issue()?;
    let counters = (!definition.counters.is_empty()).then(|| {
        definition
            .counters
            .iter()
            .map(|counter| {
                (
                    counter.uid,
                    CounterState {
                        value: counter.initial,
                        min: counter.min,
                        max: counter.max,
                    },
                )
            })
            .collect()
    });
    let schedule = (!definition.intervals.is_empty()).then(|| {
        definition
            .intervals
            .iter()
            .map(|timer| {
                (
                    timer.uid,
                    IntervalState {
                        remaining_ms: timer.interval_ms,
                    },
                )
            })
            .collect()
    });
    Ok(RuntimeItem::from(RuntimeItemFields {
        id,
        item_uid: *item_uid,
        location,
        counters,
        schedule,
        item_hold_id: None,
        revision,
    }))
}
