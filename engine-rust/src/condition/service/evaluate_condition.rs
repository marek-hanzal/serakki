use serde::Deserialize;
use serde_json::Value;

use crate::board_geometry::read_geometry;
use crate::condition_failure::ConditionFailure;
use crate::condition_result::ConditionResult;
use crate::counter::CounterNumber;
use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::GameConfig;
use crate::game_persistence::CheckpointState;
use crate::game_time::GameTime;
use crate::item_location::{BoardLocation, Distance};
use crate::item_query::Selector;
use crate::runtime_item::RuntimeItem;

#[derive(Clone, Copy)]
enum Operator {
    And,
    Or,
}

#[derive(Clone, Copy, Default)]
struct Provenance {
    rule_set_uid: Option<u32>,
    rule_index: Option<usize>,
}

enum Step {
    Failure {
        reason: ConditionFailure,
        provenance: Provenance,
    },
    Group {
        operator: Operator,
        end: usize,
        last_hint: Option<usize>,
    },
    Rule {
        rule: Rule,
        inverted: bool,
        provenance: Provenance,
        has_hint: bool,
    },
}

#[derive(Deserialize)]
#[serde(
    tag = "type",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
enum Rule {
    HasCounter {
        counter_uid: u32,
    },
    Counter {
        counter_uid: u32,
        #[serde(default, deserialize_with = "CounterNumber::deserialize_optional")]
        min: Option<CounterNumber>,
        #[serde(default, deserialize_with = "CounterNumber::deserialize_optional")]
        max: Option<CounterNumber>,
        #[serde(default = "inclusive")]
        min_inclusive: bool,
        #[serde(default = "inclusive")]
        max_inclusive: bool,
    },
    Time {
        min: GameTime,
        max: GameTime,
    },
    Range {
        query: ConditionQuery,
        min: Option<u64>,
        max: Option<u64>,
    },
    Pattern {
        cells: Vec<PatternCell>,
    },
    InSpace {
        space_uid: u32,
    },
    AtmospherePhase {
        space: PhaseSpace,
        atmosphere_uid: u32,
        phase_uid: Option<u32>,
    },
}

#[derive(Deserialize)]
struct ConditionQuery {
    selector: Selector,
    distance: QueryReach,
}

#[derive(Deserialize)]
#[serde(rename_all = "kebab-case")]
enum QueryReach {
    Spaces,
    #[serde(untagged)]
    Board(Distance),
}

#[derive(Deserialize)]
struct PatternCell {
    dx: i8,
    dy: i8,
    #[serde(rename = "expect")]
    expected: CellExpectation,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum CellExpectation {
    Empty,
    #[serde(untagged)]
    Selector(Selector),
}

#[derive(Deserialize)]
#[serde(
    tag = "type",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
enum PhaseSpace {
    Origin,
    Space { space_uid: u32 },
}

struct Evaluation<'a> {
    config: &'a GameConfig,
    facts: &'a CheckpointState,
    definition_uid: &'a u32,
    subject: &'a RuntimeItem,
    condition_uid: &'a u32,
    context_runtime: &'a CheckpointState,
    origin: &'a BoardLocation,
}

fn inclusive() -> bool {
    true
}

fn condition_error(
    context: &Evaluation<'_>,
    provenance: Provenance,
    reason: ConditionFailure,
) -> EngineError {
    let diagnostic = match &reason {
        ConditionFailure::MissingCondition => "missing-condition".to_owned(),
        ConditionFailure::EmptyCondition => "empty-condition".to_owned(),
        ConditionFailure::EmptyRuleset => "empty-ruleset".to_owned(),
        ConditionFailure::InvalidOrigin => "invalid-origin".to_owned(),
        ConditionFailure::MissingCounter { counter_uid } => {
            format!("missing-counter {counter_uid}")
        }
        ConditionFailure::MissingGroup { group_uid } => format!("missing-group {group_uid}"),
        ConditionFailure::MissingSpace { space_uid, .. } => format!("missing-space {space_uid}"),
        ConditionFailure::MissingAtmosphere { atmosphere_uid, .. } => {
            format!("missing-atmosphere {atmosphere_uid}")
        }
        ConditionFailure::MissingAtmospherePhase {
            atmosphere_uid,
            phase_uid,
            ..
        } => format!("missing-atmosphere-phase {atmosphere_uid}:{phase_uid}"),
    };
    EngineError::domain(
        DomainError::ConditionEvaluation {
            definitions_uid: context.definition_uid.to_owned(),
            subject_item_id: context.subject.id,
            condition_uid: context.condition_uid.to_owned(),
            rule_set_uid: provenance.rule_set_uid,
            rule_index: provenance.rule_index,
            reason,
        },
        format!(
            "Item {} Condition {}: {diagnostic}.",
            context.subject.item_uid, context.condition_uid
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
    selector: &Selector,
    context: &Evaluation<'_>,
    provenance: Provenance,
) -> Result<(), EngineError> {
    match selector {
        Selector::Any => Ok(()),
        Selector::Item { item_uid } => {
            if context.config.items.contains_key(item_uid) {
                Ok(())
            } else {
                Err(EngineError::domain(
                    DomainError::ItemNotFound {
                        item_id: None,
                        item_uid: Some(*item_uid),
                    },
                    format!("Condition selects missing Item {item_uid}."),
                ))
            }
        }
        Selector::Group { group_uid } => {
            if context.config.group_uids.contains(group_uid) {
                Ok(())
            } else {
                Err(condition_error(
                    context,
                    provenance,
                    ConditionFailure::MissingGroup {
                        group_uid: *group_uid,
                    },
                ))
            }
        }
    }
}

fn admit_phase(
    space: &PhaseSpace,
    atmosphere_uid: &u32,
    phase_uid: Option<&u32>,
    context: &Evaluation<'_>,
    provenance: Provenance,
) -> Result<(), EngineError> {
    let space_uid = match space {
        PhaseSpace::Origin => None,
        PhaseSpace::Space { space_uid } => Some(space_uid),
    };
    if let Some(space_uid) = space_uid
        && !context.config.spaces.contains_key(space_uid)
    {
        return Err(condition_error(
            context,
            provenance,
            ConditionFailure::MissingSpace {
                space_uid: space_uid.to_owned(),
                atmosphere_uid: Some(atmosphere_uid.to_owned()),
                phase_uid: phase_uid.copied(),
            },
        ));
    }
    let atmosphere = context
        .config
        .atmospheres
        .get(atmosphere_uid)
        .ok_or_else(|| {
            condition_error(
                context,
                provenance,
                ConditionFailure::MissingAtmosphere {
                    space_uid: space_uid.copied(),
                    atmosphere_uid: atmosphere_uid.to_owned(),
                    phase_uid: phase_uid.copied(),
                },
            )
        })?;
    let Some(phase_uid) = phase_uid else {
        return Ok(());
    };
    if !atmosphere
        .phases
        .iter()
        .any(|phase| phase.uid == *phase_uid)
    {
        return Err(condition_error(
            context,
            provenance,
            ConditionFailure::MissingAtmospherePhase {
                space_uid: space_uid.copied(),
                atmosphere_uid: atmosphere_uid.to_owned(),
                phase_uid: phase_uid.to_owned(),
            },
        ));
    }
    Ok(())
}

/// Reference failures precede this Rule's origin admission, while an earlier admitted origin
/// still wins over later references. Every primitive is admitted before boolean evaluation.
fn admit_rule(
    rule: &Rule,
    context: &Evaluation<'_>,
    provenance: Provenance,
    origin_prepared: &mut bool,
) -> Result<(), EngineError> {
    let spatial = match rule {
        Rule::Counter { .. } | Rule::HasCounter { .. } | Rule::Time { .. } => false,
        Rule::Range { query, .. } => {
            admit_selector(&query.selector, context, provenance)?;
            true
        }
        Rule::Pattern { cells } => {
            for cell in cells {
                if !(-1..=1).contains(&cell.dx) || !(-1..=1).contains(&cell.dy) {
                    return Err(invalid_condition(
                        "Pattern offset is outside its neighborhood",
                    ));
                }
                if let CellExpectation::Selector(selector) = &cell.expected {
                    admit_selector(selector, context, provenance)?;
                }
            }
            true
        }
        Rule::InSpace { space_uid } => {
            if !context.config.spaces.contains_key(space_uid) {
                return Err(condition_error(
                    context,
                    provenance,
                    ConditionFailure::MissingSpace {
                        space_uid: *space_uid,
                        atmosphere_uid: None,
                        phase_uid: None,
                    },
                ));
            }
            true
        }
        Rule::AtmospherePhase {
            space,
            atmosphere_uid,
            phase_uid,
        } => {
            admit_phase(
                space,
                atmosphere_uid,
                phase_uid.as_ref(),
                context,
                provenance,
            )?;
            matches!(space, PhaseSpace::Origin)
        }
    };
    if spatial && !*origin_prepared {
        let geometry = read_geometry(
            context.context_runtime,
            &context.origin.space,
            context.config,
        )?;
        if !geometry.is_cell(&context.origin.position) {
            return Err(condition_error(
                context,
                provenance,
                ConditionFailure::InvalidOrigin,
            ));
        }
        *origin_prepared = true;
    }
    if let Rule::Counter { counter_uid, .. } | Rule::HasCounter { counter_uid } = rule
        && !context.config.counter_uids.contains(counter_uid)
    {
        return Err(condition_error(
            context,
            provenance,
            ConditionFailure::MissingCounter {
                counter_uid: *counter_uid,
            },
        ));
    }
    Ok(())
}

/// Item-local gameplay availability (TS explain:false), read from one pinned snapshot.
pub fn evaluate_condition(
    config: &GameConfig,
    state: &CheckpointState,
    owner: &RuntimeItem,
    condition_uid: &u32,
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

/// Authored definitions, exact captured Self and physical origin have separate owners.
/// Population/time remain pinned; context supplies active geometry, definition and atmosphere.
pub fn evaluate_condition_context(
    config: &GameConfig,
    facts: &CheckpointState,
    definition_uid: &u32,
    subject: &RuntimeItem,
    condition_uid: &u32,
    context_runtime: &CheckpointState,
    origin: &BoardLocation,
) -> Result<bool, EngineError> {
    let context = Evaluation {
        config,
        facts,
        definition_uid,
        subject,
        condition_uid,
        context_runtime,
        origin,
    };
    Ok(evaluate(&context, false)?.active)
}

/// Interaction refusal carries the first relevant authored blocking hint and its exact
/// primitive position. Boolean gameplay checks use the same evaluator without hint search.
pub fn explain_condition_context(
    config: &GameConfig,
    facts: &CheckpointState,
    definition_uid: &u32,
    subject: &RuntimeItem,
    condition_uid: &u32,
    context_runtime: &CheckpointState,
    origin: &BoardLocation,
) -> Result<ConditionResult, EngineError> {
    let context = Evaluation {
        config,
        facts,
        definition_uid,
        subject,
        condition_uid,
        context_runtime,
        origin,
    };
    let result = evaluate(&context, true)?;
    Ok(ConditionResult {
        active: result.active,
        condition_uid: condition_uid.to_owned(),
        rule_set_uid: result.witness.provenance.rule_set_uid,
        rule_index: result
            .witness
            .provenance
            .rule_index
            .expect("Only a primitive decides an admitted Condition"),
        has_hint: !result.active && result.witness.has_hint,
    })
}

fn evaluate(context: &Evaluation<'_>, explain: bool) -> Result<Observation, EngineError> {
    let definition = context
        .config
        .items
        .get(context.definition_uid)
        .ok_or_else(|| {
            EngineError::domain(
                DomainError::ItemNotFound {
                    item_id: None,
                    item_uid: Some(context.definition_uid.to_owned()),
                },
                "Condition owner definition is missing.",
            )
        })?;
    let condition = definition
        .conditions
        .get(context.condition_uid)
        .ok_or_else(|| {
            condition_error(
                context,
                Provenance::default(),
                ConditionFailure::MissingCondition,
            )
        })?;
    let steps = &condition.steps;
    let mut origin_prepared = false;
    for step in steps {
        match step {
            Step::Group { .. } => (),
            Step::Failure { reason, provenance } => {
                return Err(condition_error(context, *provenance, reason.clone()));
            }
            Step::Rule {
                rule, provenance, ..
            } => admit_rule(rule, context, *provenance, &mut origin_prepared)?,
        }
    }
    // Numeric availability belongs to the complete Condition, before every AND/OR/NOT.
    // Presence tests remain ordinary booleans and never require the Counter to exist.
    let mut missing_counter = None;
    for step in steps {
        if let Step::Rule {
            rule: Rule::Counter { counter_uid, .. },
            provenance,
            has_hint,
            ..
        } = step
            && context
                .subject
                .counters
                .as_ref()
                .is_none_or(|counters| !counters.contains_key(counter_uid))
        {
            let witness = Witness {
                provenance: *provenance,
                has_hint: *has_hint,
            };
            missing_counter.get_or_insert(witness);
            // Explanation may prefer a later missing input with an authored hint;
            // boolean-only admission stops at the first missing numeric input.
            if !explain || *has_hint {
                missing_counter = Some(witness);
                break;
            }
        }
    }
    if let Some(witness) = missing_counter {
        return Ok(Observation {
            active: false,
            witness,
        });
    }
    evaluate_steps(steps, context, explain)
}

pub struct ConditionProgram {
    steps: Vec<Step>,
}

/// Decode and flatten authored syntax once. Reference/origin admission remains
/// ordered at invocation, against its captured facts and context snapshots.
pub fn compile_condition(root: &Value) -> Result<ConditionProgram, EngineError> {
    enum Pending<'a> {
        Visit {
            node: &'a Value,
            inverted: bool,
            provenance: Provenance,
        },
        Close(usize),
    }
    let mut pending = vec![Pending::Visit {
        node: root,
        inverted: false,
        provenance: Provenance {
            rule_set_uid: None,
            rule_index: Some(0),
        },
    }];
    let mut steps = Vec::new();
    let mut last_hint = None;
    while let Some(entry) = pending.pop() {
        let (node, inherited_not, provenance) = match entry {
            Pending::Close(index) => {
                let end = steps.len();
                let Step::Group {
                    end: group_end,
                    last_hint: group_hint,
                    ..
                } = &mut steps[index]
                else {
                    unreachable!("Close entries address their own Group step");
                };
                *group_end = end;
                *group_hint = last_hint.filter(|last| *last > index);
                continue;
            }
            Pending::Visit {
                node,
                inverted,
                provenance,
            } => (node, inverted, provenance),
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
        if rule_type == "group" {
            let uid = node["uid"]
                .as_u64()
                .and_then(|uid| u32::try_from(uid).ok())
                .filter(|uid| *uid != 0)
                .ok_or_else(|| invalid_condition("Group UID is missing"))?;
            let children = node["children"]
                .as_array()
                .ok_or_else(|| invalid_condition("Group children are missing"))?;
            if children.is_empty() {
                steps.push(Step::Failure {
                    provenance: Provenance {
                        rule_set_uid: Some(uid),
                        rule_index: None,
                    },
                    reason: ConditionFailure::EmptyRuleset,
                });
                continue;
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
                last_hint: None,
            });
            pending.push(Pending::Close(index));
            pending.extend(children.iter().enumerate().rev().map(|(index, child)| {
                Pending::Visit {
                    node: child,
                    inverted,
                    provenance: Provenance {
                        rule_set_uid: Some(uid),
                        rule_index: Some(index),
                    },
                }
            }));
        } else {
            let rule: Rule = serde_json::from_value(node.clone()).map_err(invalid_condition)?;
            let has_hint = match node.get("hasHint") {
                None => false,
                Some(Value::Bool(value)) => *value,
                _ => return Err(invalid_condition("Rule hasHint is invalid")),
            };
            if has_hint {
                last_hint = Some(steps.len());
            }
            steps.push(Step::Rule {
                rule,
                inverted,
                provenance,
                has_hint,
            });
        }
    }
    Ok(ConditionProgram { steps })
}

fn matches_selector(selector: &Selector, item: &RuntimeItem, config: &GameConfig) -> bool {
    match selector {
        Selector::Any => true,
        Selector::Item { item_uid } => *item_uid == item.item_uid,
        Selector::Group { group_uid } => config
            .items
            .get(&item.item_uid)
            .expect("A pinned canonical Item retains its immutable definition")
            .groups
            .contains(group_uid),
    }
}

fn matches_range(
    query: &ConditionQuery,
    min: Option<u64>,
    max: Option<u64>,
    context: &Evaluation<'_>,
) -> bool {
    let limit = max.map_or(u128::from(min.unwrap_or(0)), |max| u128::from(max) + 1);
    let mut count = 0_u128;
    for item in context.facts.items.iter() {
        if count >= limit {
            break;
        }
        if !matches_selector(&query.selector, item, context.config) {
            continue;
        }
        let reached = match &query.distance {
            QueryReach::Spaces => true,
            QueryReach::Board(distance) => distance.matches(context.origin, &item.location),
        };
        if reached {
            count += 1;
        }
    }
    min.is_none_or(|min| count >= u128::from(min)) && max.is_none_or(|max| count <= u128::from(max))
}

/// One pinned population scan; unmatched empty requirements remain guards through the last Item.
fn matches_pattern(cells: &[PatternCell], context: &Evaluation<'_>) -> bool {
    if cells.is_empty() {
        return false;
    }
    let mut remaining: [Option<&CellExpectation>; 9] = [None; 9];
    let mut count = 0;
    for cell in cells {
        let key = (i16::from(cell.dy) + 1) * 3 + i16::from(cell.dx) + 1;
        let key = usize::try_from(key)
            .expect("Pattern offsets were admitted inside the 3x3 neighborhood");
        if remaining[key].replace(&cell.expected).is_none() {
            count += 1;
        }
    }
    for item in context.facts.items.iter() {
        if item.location.space != context.origin.space {
            continue;
        }
        let dx = i128::from(item.location.position.x) - i128::from(context.origin.position.x);
        let dy = i128::from(item.location.position.y) - i128::from(context.origin.position.y);
        if !(-1..=1).contains(&dx) || !(-1..=1).contains(&dy) {
            continue;
        }
        let key =
            usize::try_from((dy + 1) * 3 + dx + 1).expect("A neighboring offset has a 3x3 index");
        let Some(expected) = remaining[key] else {
            continue;
        };
        let matched = match expected {
            CellExpectation::Empty => return false,
            CellExpectation::Selector(selector) => matches_selector(selector, item, context.config),
        };
        if matched {
            remaining[key] = None;
            count -= 1;
            if count == 0 {
                return true;
            }
        }
    }
    remaining
        .iter()
        .all(|expected| matches!(expected, None | Some(CellExpectation::Empty)))
}

fn evaluate_rule(rule: &Rule, context: &Evaluation<'_>) -> Result<bool, EngineError> {
    Ok(match rule {
        Rule::HasCounter { counter_uid } => context
            .subject
            .counters
            .as_ref()
            .is_some_and(|counters| counters.contains_key(counter_uid)),
        Rule::Counter {
            counter_uid,
            min,
            max,
            min_inclusive,
            max_inclusive,
        } => {
            let value = context
                .subject
                .counters
                .as_ref()
                .and_then(|counters| counters.get(counter_uid))
                .expect("Numeric Counter availability was checked for this complete Condition")
                .value
                .hundredths();
            min.is_none_or(|min| {
                if *min_inclusive {
                    value >= min.hundredths()
                } else {
                    value > min.hundredths()
                }
            }) && max.is_none_or(|max| {
                if *max_inclusive {
                    value <= max.hundredths()
                } else {
                    value < max.hundredths()
                }
            })
        }
        Rule::Time { min, max } => {
            let (min, max, time) = (
                f64::from(*min),
                f64::from(*max),
                f64::from(context.facts.time),
            );
            if min <= max {
                time >= min && time <= max
            } else {
                time >= min || time <= max
            }
        }
        Rule::Range { query, min, max } => matches_range(query, *min, *max, context),
        Rule::Pattern { cells } => matches_pattern(cells, context),
        Rule::InSpace { space_uid } => {
            context
                .context_runtime
                .space_definition(&context.origin.space)
                == Some(space_uid)
        }
        Rule::AtmospherePhase {
            space,
            atmosphere_uid,
            phase_uid,
        } => {
            let space = match space {
                PhaseSpace::Origin => context.origin.space,
                PhaseSpace::Space { space_uid } => context
                    .context_runtime
                    .find_space(0, *space_uid)
                    .map_or(0, |space| space.id),
            };
            crate::atmosphere_observation::matches_phase(
                context.config,
                context.facts,
                context.context_runtime,
                &space,
                atmosphere_uid,
                phase_uid.as_ref(),
            )?
        }
    })
}

#[derive(Clone, Copy)]
struct Witness {
    provenance: Provenance,
    has_hint: bool,
}

struct Observation {
    active: bool,
    witness: Witness,
}

struct Frame {
    operator: Operator,
    end: usize,
    last_hint: Option<usize>,
    first: Option<Witness>,
    failure: Option<Witness>,
}

/// One cursor owns boolean short-circuiting and the authored witness through nested NOT.
/// Explanation may cross a silent AND blocker, but never a decided passing OR branch.
fn evaluate_steps(
    steps: &[Step],
    context: &Evaluation<'_>,
    explain: bool,
) -> Result<Observation, EngineError> {
    let mut groups = Vec::new();
    let mut cursor = 0;
    while let Some(step) = steps.get(cursor) {
        cursor += 1;
        let (mut active, mut witness) = match step {
            Step::Failure { reason, provenance } => {
                return Err(condition_error(context, *provenance, reason.clone()));
            }
            Step::Group {
                operator,
                end,
                last_hint,
            } => {
                groups.push(Frame {
                    operator: *operator,
                    end: *end,
                    last_hint: *last_hint,
                    first: None,
                    failure: None,
                });
                continue;
            }
            Step::Rule {
                rule,
                inverted,
                provenance,
                has_hint,
            } => (
                evaluate_rule(rule, context)? != *inverted,
                Witness {
                    provenance: *provenance,
                    has_hint: *has_hint,
                },
            ),
        };
        while let Some(frame) = groups.last_mut() {
            frame.first.get_or_insert(witness);
            if !active
                && frame
                    .failure
                    .is_none_or(|failure| !failure.has_hint && witness.has_hint)
            {
                frame.failure = Some(witness);
            }
            let decided = match frame.operator {
                Operator::And => frame.failure.is_some_and(|failure| {
                    !explain || failure.has_hint || frame.last_hint.is_none_or(|last| cursor > last)
                }),
                Operator::Or => active,
            };
            if !decided && cursor < frame.end {
                break;
            }
            if decided {
                cursor = frame.end;
            }
            if matches!(frame.operator, Operator::And) {
                active = frame.failure.is_none();
                witness = frame
                    .failure
                    .or(frame.first)
                    .expect("A nonempty Group has evaluated its first primitive");
            } else if !active {
                witness = frame
                    .failure
                    .or(frame.first)
                    .expect("A nonempty Group has evaluated its first primitive");
            }
            groups.pop();
        }
        if groups.is_empty() {
            return Ok(Observation { active, witness });
        }
    }
    Err(condition_error(
        context,
        Provenance::default(),
        ConditionFailure::EmptyCondition,
    ))
}
