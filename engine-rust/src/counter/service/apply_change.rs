use crate::counter::{CounterNumber, CounterState};
use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;

/// Apply immediately to the same unchanged Item. The borrowed UID belongs to the caller's
/// authored operation, so detaching the Item population cannot invalidate it.
pub(crate) struct PreparedCounterChange<'a> {
    counter_uid: &'a str,
    state: CounterState,
    revision: String,
    fact: EngineFact,
}

/// All fallible admission and identity allocation precede the addressed write. Callers
/// detach their population only for an actual change, then apply it without another failure.
pub(crate) fn prepare_change<'a>(
    item: &RuntimeItem,
    counter_uid: &'a str,
    delta: CounterNumber,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<Option<PreparedCounterChange<'a>>, EngineError> {
    item.assert_available()?;
    if !config.counter_uids.contains(counter_uid) {
        return Err(EngineError::domain(
            DomainError::CounterMissing {
                item_id: Some(item.id.clone()),
                counter_uid: counter_uid.to_owned(),
            },
            "Counter identity is missing from the project catalog.",
        ));
    }
    let previous = item
        .counters
        .as_ref()
        .and_then(|values| values.get(counter_uid));
    let Some(previous) = previous else {
        return Ok(None);
    };
    let value = (previous.value.hundredths() + delta.hundredths()).clamp(
        previous.min.map_or(-100_000_000, CounterNumber::hundredths),
        previous.max.map_or(100_000_000, CounterNumber::hundredths),
    );
    if value == previous.value.hundredths() {
        return Ok(None);
    }
    let previous = previous.clone();
    let state = CounterState {
        value: CounterNumber::from_hundredths(value)?,
        min: previous.min,
        max: previous.max,
    };
    let revision = format!("revision:{}", identity.issue()?);
    let fact = EngineFact::Event(GameEvent::CounterChanged {
        item_id: item.id.clone(),
        item_uid: item.item_uid.clone(),
        counter_uid: counter_uid.to_owned(),
        previous,
        state: state.clone(),
    });
    Ok(Some(PreparedCounterChange {
        counter_uid,
        state,
        revision,
        fact,
    }))
}

pub(crate) fn apply_prepared(
    item: &mut RuntimeItem,
    change: PreparedCounterChange<'_>,
) -> EngineFact {
    *item
        .counters
        .as_mut()
        .expect("Counter map admitted")
        .get_mut(change.counter_uid)
        .expect("Counter admitted before the write") = change.state;
    item.revision = change.revision;
    change.fact
}
