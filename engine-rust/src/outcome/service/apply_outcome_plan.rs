use serde::Deserialize;
use serde_json::Value;

use crate::condition::evaluate_condition;
use crate::counter::{CounterNumber, CounterState};
use crate::drop_outcome::{DropStatus, apply_drop};
use crate::engine_error::{EngineError, ErrorCode};
use crate::game_config::GameConfig;
use crate::game_event::{EngineFact, GameEvent};
use crate::game_persistence::CheckpointState;
use crate::game_random::SeededRandom;
use crate::game_runtime::RuntimeDraft;
use crate::game_time::GameTime;
use crate::runtime_identity::RuntimeIdentity;
use crate::runtime_item::RuntimeItem;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum OutcomeStatus {
    Applied { changed: bool },
    Blocked,
}

enum ResolvedOutcome {
    Counter(CounterOutcome),
    Time(GameTime),
    Drop { item_uid: String, quantity: u64 },
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CounterOutcome {
    counter_uid: String,
    delta: CounterNumber,
}

#[derive(Deserialize)]
struct Quantity {
    min: u64,
    max: u64,
}

fn invalid_outcome(error: impl std::fmt::Display) -> EngineError {
    EngineError::new(
        ErrorCode::InvalidRuntime,
        format!("TS-admitted Outcome data is invalid: {error}."),
    )
}

fn unsupported(message: impl Into<String>) -> EngineError {
    EngineError::new(ErrorCode::UnsupportedOperation, message)
}

fn gate(
    entry: &Value,
    snapshot: &CheckpointState,
    owner: &RuntimeItem,
    config: &GameConfig,
) -> Result<bool, EngineError> {
    match entry.get("available") {
        None => Ok(true),
        Some(Value::String(condition_uid)) => {
            evaluate_condition(config, snapshot, owner, condition_uid)
        }
        _ => Err(invalid_outcome("Available must be a local Condition UID")),
    }
}

fn select_group<'a>(
    plan: &'a Value,
    snapshot: &CheckpointState,
    owner: &RuntimeItem,
    config: &GameConfig,
    random: &mut SeededRandom,
) -> Result<Option<&'a Value>, EngineError> {
    match plan["type"].as_str() {
        Some("sequence" | "roll") => Ok(Some(plan)),
        Some("roll-set") => {
            let sets = plan["sets"]
                .as_array()
                .ok_or_else(|| invalid_outcome("Weighted sets are missing"))?;
            let mut eligible = Vec::new();
            for candidate in sets {
                if gate(candidate, snapshot, owner, config)? {
                    eligible.push(candidate);
                }
            }
            if eligible.len() <= 1 {
                return Ok(eligible.first().copied());
            }
            let mut total = 0.0;
            let mut weighted = Vec::with_capacity(eligible.len());
            for candidate in &eligible {
                let weight = candidate["weight"]
                    .as_f64()
                    .filter(|weight| weight.is_finite() && *weight >= 1.0 && weight.fract() == 0.0)
                    .ok_or_else(|| invalid_outcome("Set weight must be a positive integer"))?;
                total += weight;
                weighted.push((*candidate, total));
            }
            if !total.is_finite() {
                return Err(invalid_outcome("Total set weight is not finite"));
            }
            let selected = random.next_f64() * total;
            Ok(weighted
                .into_iter()
                .find_map(|(candidate, maximum)| (selected < maximum).then_some(candidate))
                .or_else(|| eligible.last().copied()))
        }
        _ => Err(unsupported("Outcome plan type is not ported.")),
    }
}

fn resolve_group(
    outcomes: &Value,
    resolved: &mut Vec<ResolvedOutcome>,
    snapshot: &CheckpointState,
    owner: &RuntimeItem,
    config: &GameConfig,
    random: &mut SeededRandom,
) -> Result<(), EngineError> {
    let outcomes = outcomes
        .as_array()
        .ok_or_else(|| invalid_outcome("Ordered outcomes are missing"))?;
    for outcome in outcomes {
        if !gate(outcome, snapshot, owner, config)? {
            continue;
        }
        resolved.push(match outcome["type"].as_str() {
            Some("counter") => {
                let counter: CounterOutcome =
                    serde_json::from_value(outcome.clone()).map_err(invalid_outcome)?;
                if config.items.get(&owner.item_uid).is_none_or(|item| {
                    !item.counters.iter().any(|value| value.uid == counter.counter_uid)
                }) || owner.counters.as_ref().is_none_or(|values| {
                    !values.contains_key(&counter.counter_uid)
                }) {
                    return Err(EngineError::domain(
                        "CounterEvaluationError",
                        format!("Outcome Self Counter {} is missing.", counter.counter_uid),
                    ));
                }
                ResolvedOutcome::Counter(counter)
            }
            Some("time") => ResolvedOutcome::Time(
                serde_json::from_value(outcome["time"].clone()).map_err(invalid_outcome)?,
            ),
            Some("item") => {
                if outcome["subject"].as_str() != Some("item")
                    || outcome["placement"].as_str().is_some_and(|placement| placement != "drop")
                    || outcome.get("destination").is_some()
                    || outcome.get("target").is_some()
                {
                    return Err(unsupported(
                        "Only Item Drop at the captured origin without destination/target is ported.",
                    ));
                }
                let item_uid = outcome["itemUid"]
                    .as_str()
                    .ok_or_else(|| invalid_outcome("Drop Item UID is missing"))?;
                let quantity: Quantity = serde_json::from_value(outcome["quantity"].clone())
                    .map_err(invalid_outcome)?;
                if quantity.min == 0 || quantity.min > quantity.max {
                    return Err(invalid_outcome("Drop quantity bounds are invalid"));
                }
                let quantity = if quantity.min == quantity.max {
                    quantity.min
                } else {
                    let width = quantity.max.checked_sub(quantity.min)
                        .and_then(|difference| difference.checked_add(1))
                        .ok_or_else(|| invalid_outcome("Drop quantity range exceeds integers"))?;
                    quantity.min + ((random.next_f64() * width as f64).floor() as u64).min(width - 1)
                };
                ResolvedOutcome::Drop { item_uid: item_uid.to_owned(), quantity }
            }
            Some(rule_type) => {
                return Err(unsupported(format!("Outcome {rule_type} is not ported.")));
            }
            None => return Err(invalid_outcome("Outcome type is missing")),
        });
    }
    Ok(())
}

fn apply_counter(
    draft: &mut RuntimeDraft,
    owner: &RuntimeItem,
    outcome: &CounterOutcome,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
) -> Result<(), EngineError> {
    let Some(item) = draft
        .state
        .items
        .iter_mut()
        .find(|item| item.id == owner.id && item.item_uid == owner.item_uid)
    else {
        return Ok(());
    };
    let definition = config.items.get(&item.item_uid).and_then(|item| {
        item.counters
            .iter()
            .find(|counter| counter.uid == outcome.counter_uid)
    });
    let previous = item
        .counters
        .as_ref()
        .and_then(|values| values.get(&outcome.counter_uid));
    let (Some(definition), Some(previous)) = (definition, previous) else {
        return Err(EngineError::domain(
            "CounterEvaluationError",
            "Outcome Self Counter is missing.",
        ));
    };
    let value = (previous.value.hundredths() + outcome.delta.hundredths()).clamp(
        definition
            .min
            .map_or(-100_000_000, CounterNumber::hundredths),
        definition
            .max
            .map_or(100_000_000, CounterNumber::hundredths),
    );
    if value == previous.value.hundredths() {
        return Ok(());
    }
    let previous = previous.clone();
    let state = CounterState {
        value: CounterNumber::from_hundredths(value)?,
    };
    item.counters
        .as_mut()
        .expect("Self Counter map was checked")
        .insert(outcome.counter_uid.clone(), state.clone());
    item.revision = format!("revision:{}", identity.issue()?);
    draft
        .facts
        .push(EngineFact::Event(GameEvent::CounterChanged {
            item_id: item.id.clone(),
            item_uid: item.item_uid.clone(),
            counter_uid: outcome.counter_uid.clone(),
            previous,
            state,
        }));
    Ok(())
}

/// Resolve all selected gates/leaves against the pinned snapshot, then apply in authored order.
/// A Blocked result exposes no committed state; its caller must discard this entire candidate.
pub fn apply_outcome_plan(
    draft: &mut RuntimeDraft,
    snapshot: &CheckpointState,
    owner: &RuntimeItem,
    plan: &Value,
    config: &GameConfig,
    identity: &mut RuntimeIdentity,
    random: &mut SeededRandom,
) -> Result<OutcomeStatus, EngineError> {
    let Some(selected) = select_group(plan, snapshot, owner, config, random)? else {
        return Ok(OutcomeStatus::Applied { changed: false });
    };
    let mut resolved = Vec::new();
    match selected["type"].as_str() {
        Some("sequence") => resolve_group(
            &selected["outcome"],
            &mut resolved,
            snapshot,
            owner,
            config,
            random,
        )?,
        Some("roll") => {
            let rolls = selected["roll"]
                .as_array()
                .ok_or_else(|| invalid_outcome("Ordered rolls are missing"))?;
            for roll in rolls {
                let chance = roll["chance"]
                    .as_f64()
                    .filter(|chance| chance.is_finite() && (0.0..=1.0).contains(chance))
                    .ok_or_else(|| invalid_outcome("Roll chance is invalid"))?;
                if chance == 1.0 || random.next_f64() < chance {
                    resolve_group(
                        &roll["outcome"],
                        &mut resolved,
                        snapshot,
                        owner,
                        config,
                        random,
                    )?;
                }
            }
        }
        _ => return Err(unsupported("Selected Outcome group is not ported.")),
    }
    // Reaction closure follows accepted mutations, including a net-zero Time sequence.
    let mut changed = false;
    for outcome in resolved {
        if !draft
            .state
            .space_uid_by_instance
            .contains_key(&owner.location.space)
        {
            break;
        }
        match outcome {
            ResolvedOutcome::Counter(outcome) => {
                let facts_before = draft.facts.len();
                apply_counter(draft, owner, &outcome, config, identity)?;
                changed |= draft.facts.len() != facts_before;
            }
            ResolvedOutcome::Time(time) => {
                changed |= draft.state.time != time;
                draft.state.time = time;
            }
            ResolvedOutcome::Drop { item_uid, quantity } => {
                if apply_drop(
                    draft,
                    &owner.location,
                    &owner.id,
                    &item_uid,
                    quantity,
                    config,
                    identity,
                )? == DropStatus::Blocked
                {
                    return Ok(OutcomeStatus::Blocked);
                }
                changed = true;
            }
        }
    }
    Ok(OutcomeStatus::Applied { changed })
}
