use crate::outcome_result::OutcomeBlockReason;
use serde::Deserialize;
use serde_json::Value;

use crate::condition_failure::ConditionFailure;
use crate::counter::CounterNumber;
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::{GameConfig, ItemDefinition};
use crate::game_persistence::CheckpointState;
use crate::game_time::GameTime;
use crate::item_location::BoardLocation;
use crate::item_query::Selector;
use crate::runtime_item::RuntimeItem;

#[derive(Clone, Copy)]
enum Operator {
    And,
    Or,
}

enum Step {
    Group { operator: Operator, end: usize },
    Counter { rule: CounterRule, inverted: bool },
    Time { rule: TimeRule, inverted: bool },
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CounterRule {
    counter_uid: String,
    min: Option<CounterNumber>,
    max: Option<CounterNumber>,
    #[serde(default = "inclusive")]
    min_inclusive: bool,
    #[serde(default = "inclusive")]
    max_inclusive: bool,
}

#[derive(Deserialize)]
struct TimeRule {
    min: GameTime,
    max: GameTime,
}

fn inclusive() -> bool {
    true
}

fn condition_error(
    definitions_uid: &str,
    owner: &RuntimeItem,
    condition_uid: &str,
    reason: ConditionFailure,
) -> EngineError {
    let diagnostic = match &reason {
        ConditionFailure::MissingCondition => "missing-condition".to_owned(),
        ConditionFailure::EmptyRuleset => "empty-ruleset".to_owned(),
        ConditionFailure::MissingCounter { counter_uid } => {
            format!("missing-counter {counter_uid}")
        }
        ConditionFailure::MissingGroup { group } => format!("missing-group {group}"),
    };
    EngineError::domain(
        DomainError::ConditionEvaluation {
            definitions_uid: definitions_uid.to_owned(),
            subject_item_id: owner.id.clone(),
            condition_uid: condition_uid.to_owned(),
            reason,
        },
        format!(
            "Item {} Condition {condition_uid}: {diagnostic}.",
            owner.item_uid
        ),
    )
}

fn invalid_condition(error: impl std::fmt::Display) -> EngineError {
    EngineError::new(
        ErrorKind::InvalidRuntime,
        format!("TS-admitted Condition data is invalid: {error}."),
    )
}

fn admit_selector(
    selector: &Value,
    config: &GameConfig,
    owner: &RuntimeItem,
    condition_uid: &str,
    definitions_uid: &str,
) -> Result<(), EngineError> {
    let selector: Selector = serde_json::from_value(selector.clone()).map_err(invalid_condition)?;
    match selector {
        Selector::Any => Ok(()),
        Selector::Item { item_uid } => {
            if config.items.contains_key(&item_uid) {
                Ok(())
            } else {
                Err(EngineError::domain(
                    DomainError::ItemNotFound {
                        item_id: None,
                        item_uid: Some(item_uid.clone()),
                    },
                    format!("Condition selects missing Item {item_uid}."),
                ))
            }
        }
        Selector::Group { group } => {
            if config
                .items
                .values()
                .any(|item| item.groups.contains(&group))
            {
                Ok(())
            } else {
                Err(condition_error(
                    definitions_uid,
                    owner,
                    condition_uid,
                    ConditionFailure::MissingGroup { group },
                ))
            }
        }
    }
}

fn admit_spatial_rule(
    node: &Value,
    rule_type: &str,
    config: &GameConfig,
    state: &CheckpointState,
    owner: &RuntimeItem,
    condition_uid: &str,
    definitions_uid: &str,
) -> Result<(), EngineError> {
    // Definition checks precede the first origin admission, even in an unused alternative.
    match rule_type {
        "range" => admit_selector(
            &node["query"]["selector"],
            config,
            owner,
            condition_uid,
            definitions_uid,
        )?,
        "pattern" => {
            let cells = node["cells"]
                .as_array()
                .ok_or_else(|| invalid_condition("Pattern cells are missing"))?;
            for cell in cells {
                let expect = &cell["expect"];
                if expect.as_str() != Some("empty") && expect.as_str() != Some("occupied") {
                    admit_selector(expect, config, owner, condition_uid, definitions_uid)?;
                }
            }
        }
        // These Rules' reference admission and evaluation are still outside this partial evaluator.
        "in-space" | "atmosphere-point" => {
            return Err(EngineError::new(
                ErrorKind::UnsupportedOperation,
                format!(
                    "Condition Rule {rule_type} reference admission and evaluation are not ported."
                ),
            ));
        }
        _ => {}
    }
    if !state
        .space_uid_by_instance
        .contains_key(&owner.location.space)
    {
        return Err(EngineError::blocked(
            OutcomeBlockReason::SpaceNotFound {
                space: Some(owner.location.space.clone()),
                space_uid: None,
            },
            format!(
                "Condition origin Space {} is missing.",
                owner.location.space
            ),
        ));
    }
    // Placement has active Board geometry, but this evaluator has not ported spatial admission
    // and observation. A live instance mapping alone cannot establish those Rule facts.
    Err(EngineError::new(
        ErrorKind::UnsupportedOperation,
        format!("Condition Rule {rule_type} requires active Board geometry admission."),
    ))
}

/// Item-local gameplay availability (TS explain:false), read from one pinned snapshot.
/// Only Self Counter and world time Rules are ported; spatial Rules reject explicitly.
pub fn evaluate_condition(
    config: &GameConfig,
    state: &CheckpointState,
    owner: &RuntimeItem,
    condition_uid: &str,
) -> Result<bool, EngineError> {
    evaluate_condition_context(
        config,
        state,
        &owner.item_uid,
        owner,
        condition_uid,
        state,
        &owner.location,
    )
}

/// Definitions select the authored Condition namespace; captured Self supplies Counter values.
/// Fact time stays pinned independently of the pre-effect origin/geometry context.
pub fn evaluate_condition_context(
    config: &GameConfig,
    facts: &CheckpointState,
    definition_uid: &str,
    subject: &RuntimeItem,
    condition_uid: &str,
    context_runtime: &CheckpointState,
    origin: &BoardLocation,
) -> Result<bool, EngineError> {
    let definition = config.items.get(definition_uid).ok_or_else(|| {
        EngineError::domain(
            DomainError::ItemNotFound {
                item_id: None,
                item_uid: Some(definition_uid.to_owned()),
            },
            "Condition owner definition is missing.",
        )
    })?;
    let condition = definition.source["conditions"]
        .as_array()
        .and_then(|conditions| {
            conditions
                .iter()
                .find(|condition| condition["uid"].as_str() == Some(condition_uid))
        })
        .ok_or_else(|| {
            condition_error(
                definition_uid,
                subject,
                condition_uid,
                ConditionFailure::MissingCondition,
            )
        })?;
    let subject_definition = config.items.get(&subject.item_uid).ok_or_else(|| {
        EngineError::domain(
            DomainError::ItemNotFound {
                item_id: Some(subject.id.clone()),
                item_uid: Some(subject.item_uid.clone()),
            },
            "Condition Self definition is missing.",
        )
    })?;
    let mut context_subject = subject.clone();
    context_subject.location = origin.clone();
    let steps = admit_condition(
        &condition["root"],
        config,
        context_runtime,
        &context_subject,
        subject_definition,
        condition_uid,
        definition_uid,
    )?;
    evaluate_steps(&steps, facts, subject)
}

fn admit_condition(
    root: &Value,
    config: &GameConfig,
    state: &CheckpointState,
    owner: &RuntimeItem,
    definition: &ItemDefinition,
    condition_uid: &str,
    definitions_uid: &str,
) -> Result<Vec<Step>, EngineError> {
    enum Pending<'a> {
        Visit(&'a Value, bool),
        Close(usize),
    }
    let mut pending = vec![Pending::Visit(root, false)];
    let mut steps = Vec::new();
    // Iteration preserves arbitrary authored nesting without recursive evaluator stack growth.
    // Admission visits every primitive in authored preorder before any boolean is evaluated.
    while let Some(entry) = pending.pop() {
        let (node, inherited_not) = match entry {
            Pending::Close(index) => {
                let end = steps.len();
                let Step::Group { end: group_end, .. } = &mut steps[index] else {
                    unreachable!("Close entries always address their own Group step");
                };
                *group_end = end;
                continue;
            }
            Pending::Visit(node, inverted) => (node, inverted),
        };
        let rule_type = node["type"]
            .as_str()
            .ok_or_else(|| invalid_condition("Node type is missing"))?;
        let local_not = match node.get("not") {
            Some(Value::Bool(value)) => *value,
            None => false,
            _ => return Err(invalid_condition("Node negation is invalid")),
        };
        let inverted = inherited_not ^ local_not;
        match rule_type {
            "group" => {
                let children = node["children"]
                    .as_array()
                    .ok_or_else(|| invalid_condition("Group children are missing"))?;
                if children.is_empty() {
                    return Err(condition_error(
                        definitions_uid,
                        owner,
                        condition_uid,
                        ConditionFailure::EmptyRuleset,
                    ));
                }
                let and = match node["operator"].as_str() {
                    Some("and") => true,
                    Some("or") => false,
                    _ => return Err(invalid_condition("Group operator is invalid")),
                };
                let index = steps.len();
                steps.push(Step::Group {
                    operator: if and ^ inverted {
                        Operator::And
                    } else {
                        Operator::Or
                    },
                    end: 0,
                });
                pending.push(Pending::Close(index));
                pending.extend(
                    children
                        .iter()
                        .rev()
                        .map(|child| Pending::Visit(child, inverted)),
                );
            }
            "counter" => {
                let rule: CounterRule =
                    serde_json::from_value(node.clone()).map_err(invalid_condition)?;
                if !definition
                    .counters
                    .iter()
                    .any(|counter| counter.uid == rule.counter_uid)
                    || owner
                        .counters
                        .as_ref()
                        .is_none_or(|counters| !counters.contains_key(&rule.counter_uid))
                {
                    return Err(condition_error(
                        definitions_uid,
                        owner,
                        condition_uid,
                        ConditionFailure::MissingCounter {
                            counter_uid: rule.counter_uid,
                        },
                    ));
                }
                steps.push(Step::Counter { rule, inverted });
            }
            "time" => {
                let rule = serde_json::from_value(node.clone()).map_err(invalid_condition)?;
                steps.push(Step::Time { rule, inverted });
            }
            "range" | "pattern" | "in-space" | "illumination" | "light-color"
            | "atmosphere-point" => {
                admit_spatial_rule(
                    node,
                    rule_type,
                    config,
                    state,
                    owner,
                    condition_uid,
                    definitions_uid,
                )?;
            }
            _ => {
                return Err(EngineError::new(
                    ErrorKind::UnsupportedOperation,
                    format!("Condition Rule {rule_type} is not ported."),
                ));
            }
        }
    }
    Ok(steps)
}

fn evaluate_steps(
    steps: &[Step],
    state: &CheckpointState,
    owner: &RuntimeItem,
) -> Result<bool, EngineError> {
    let mut groups = Vec::new();
    let mut cursor = 0;
    while let Some(step) = steps.get(cursor) {
        cursor += 1;
        let active = match step {
            Step::Group { operator, end } => {
                groups.push((*operator, *end));
                continue;
            }
            Step::Counter { rule, inverted } => {
                let value = owner
                    .counters
                    .as_ref()
                    .and_then(|counters| counters.get(&rule.counter_uid))
                    .expect("Counter definition/state were admitted on this immutable owner")
                    .value
                    .hundredths();
                let accepted = rule.min.is_none_or(|min| {
                    if rule.min_inclusive {
                        value >= min.hundredths()
                    } else {
                        value > min.hundredths()
                    }
                }) && rule.max.is_none_or(|max| {
                    if rule.max_inclusive {
                        value <= max.hundredths()
                    } else {
                        value < max.hundredths()
                    }
                });
                accepted != *inverted
            }
            Step::Time { rule, inverted } => {
                let (min, max, time) = (
                    f64::from(rule.min),
                    f64::from(rule.max),
                    f64::from(state.time),
                );
                let accepted = if min <= max {
                    time >= min && time <= max
                } else {
                    time >= min || time <= max
                };
                accepted != *inverted
            }
        };
        while let Some(&(operator, end)) = groups.last() {
            // Earlier children left this group open only with its neutral result
            // (true for AND, false for OR), so no separate accumulated value is needed.
            let decided = match operator {
                Operator::And => !active,
                Operator::Or => active,
            };
            if !decided && cursor < end {
                break;
            }
            if decided {
                cursor = end;
            }
            groups.pop();
        }
        if groups.is_empty() {
            return Ok(active);
        }
    }
    Err(invalid_condition("Condition has no primitive"))
}
