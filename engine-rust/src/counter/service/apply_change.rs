use crate::counter::{CounterNumber, CounterState};
use crate::engine_error::{DomainError, EngineError};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;

/// All fallible admission and identity allocation precede the addressed write. Callers
/// can apply this single leaf without a world savepoint and retain older Rc snapshots.
pub fn apply_change(
    item: &mut RuntimeItem,
    counter_uid: &str,
    delta: CounterNumber,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<Option<EngineFact>, EngineError> {
    item.assert_available()?;
    let definition = config.items.get(&item.item_uid).and_then(|item| {
        item.counters
            .iter()
            .find(|counter| counter.uid == counter_uid)
    });
    let previous = item
        .counters
        .as_ref()
        .and_then(|values| values.get(counter_uid));
    let (Some(definition), Some(previous)) = (definition, previous) else {
        return Err(EngineError::domain(
            DomainError::CounterMissing {
                item_id: item.id.clone(),
                counter_uid: counter_uid.to_owned(),
            },
            "Self Counter is missing.",
        ));
    };
    let value = (previous.value.hundredths() + delta.hundredths()).clamp(
        definition
            .min
            .map_or(-100_000_000, CounterNumber::hundredths),
        definition
            .max
            .map_or(100_000_000, CounterNumber::hundredths),
    );
    if value == previous.value.hundredths() {
        return Ok(None);
    }
    let previous = previous.clone();
    let state = CounterState {
        value: CounterNumber::from_hundredths(value)?,
    };
    let revision = format!("revision:{}", identity.issue()?);
    let fact = EngineFact::Event(GameEvent::CounterChanged {
        item_id: item.id.clone(),
        item_uid: item.item_uid.clone(),
        counter_uid: counter_uid.to_owned(),
        previous,
        state: state.clone(),
    });
    *item
        .counters
        .as_mut()
        .expect("Counter map admitted")
        .get_mut(counter_uid)
        .expect("Counter admitted before the write") = state;
    item.revision = revision;
    Ok(Some(fact))
}
