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
struct Provenance<'a> {
    rule_set_uid: Option<&'a str>,
    rule_index: Option<usize>,
}

enum Step<'a> {
    Group {
        operator: Operator,
        end: usize,
        last_hint: Option<usize>,
    },
    Rule {
        rule: Rule,
        inverted: bool,
        provenance: Provenance<'a>,
        hint: Option<&'a str>,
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
        counter_uid: String,
    },
    Counter {
        counter_uid: String,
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
        space_uid: String,
    },
    Illumination {
        min: Option<f64>,
        max: Option<f64>,
    },
    AtmospherePhase {
        space: PhaseSpace,
        atmosphere_uid: String,
        phase_uid: Option<String>,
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
    Occupied,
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
    Space { space_uid: String },
}

struct Evaluation<'a> {
    config: &'a GameConfig,
    facts: &'a CheckpointState,
    definition_uid: &'a str,
    subject: &'a RuntimeItem,
    condition_uid: &'a str,
    context_runtime: &'a CheckpointState,
    origin: &'a BoardLocation,
}

fn inclusive() -> bool {
    true
}

fn condition_error(
    context: &Evaluation<'_>,
    provenance: Provenance<'_>,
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
        ConditionFailure::MissingGroup { group } => format!("missing-group {group}"),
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
            subject_item_id: context.subject.id.clone(),
            condition_uid: context.condition_uid.to_owned(),
            rule_set_uid: provenance.rule_set_uid.map(str::to_owned),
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
    provenance: Provenance<'_>,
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
                        item_uid: Some(item_uid.clone()),
                    },
                    format!("Condition selects missing Item {item_uid}."),
                ))
            }
        }
        Selector::Group { group } => {
            if context
                .config
                .items
                .values()
                .any(|item| item.groups.contains(group))
            {
                Ok(())
            } else {
                Err(condition_error(
                    context,
                    provenance,
                    ConditionFailure::MissingGroup {
                        group: group.clone(),
                    },
                ))
            }
        }
    }
}

fn admit_phase(
    space: &PhaseSpace,
    atmosphere_uid: &str,
    phase_uid: Option<&str>,
    context: &Evaluation<'_>,
    provenance: Provenance<'_>,
) -> Result<(), EngineError> {
    let space_uid = match space {
        PhaseSpace::Origin => None,
        PhaseSpace::Space { space_uid } => Some(space_uid.as_str()),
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
                phase_uid: phase_uid.map(str::to_owned),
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
                    space_uid: space_uid.map(str::to_owned),
                    atmosphere_uid: atmosphere_uid.to_owned(),
                    phase_uid: phase_uid.map(str::to_owned),
                },
            )
        })?;
    let Some(phase_uid) = phase_uid else {
        return Ok(());
    };
    let phases = atmosphere["lighting"]["phases"]
        .as_array()
        .ok_or_else(|| invalid_condition("Atmosphere lighting phases are missing"))?;
    if !phases
        .iter()
        .any(|phase| phase["uid"].as_str() == Some(phase_uid))
    {
        return Err(condition_error(
            context,
            provenance,
            ConditionFailure::MissingAtmospherePhase {
                space_uid: space_uid.map(str::to_owned),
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
    provenance: Provenance<'_>,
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
                        space_uid: space_uid.clone(),
                        atmosphere_uid: None,
                        phase_uid: None,
                    },
                ));
            }
            true
        }
        Rule::Illumination { .. } => true,
        Rule::AtmospherePhase {
            space,
            atmosphere_uid,
            phase_uid,
        } => {
            admit_phase(
                space,
                atmosphere_uid,
                phase_uid.as_deref(),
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
                counter_uid: counter_uid.clone(),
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

/// Authored definitions, exact captured Self and physical origin have separate owners.
/// Population/time remain pinned; context supplies active geometry, definition and atmosphere.
pub fn evaluate_condition_context(
    config: &GameConfig,
    facts: &CheckpointState,
    definition_uid: &str,
    subject: &RuntimeItem,
    condition_uid: &str,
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
    definition_uid: &str,
    subject: &RuntimeItem,
    condition_uid: &str,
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
        rule_set_uid: result.witness.provenance.rule_set_uid.map(str::to_owned),
        rule_index: result
            .witness
            .provenance
            .rule_index
            .expect("Only a primitive decides an admitted Condition"),
        hint: if result.active {
            None
        } else {
            result.witness.hint.map(str::to_owned)
        },
    })
}

fn evaluate<'a>(context: &Evaluation<'a>, explain: bool) -> Result<Observation<'a>, EngineError> {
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
    let condition = definition.source["conditions"]
        .as_array()
        .and_then(|conditions| {
            conditions
                .iter()
                .find(|condition| condition["uid"].as_str() == Some(context.condition_uid))
        })
        .ok_or_else(|| {
            condition_error(
                context,
                Provenance::default(),
                ConditionFailure::MissingCondition,
            )
        })?;
    let steps = admit_condition(&condition["root"], context)?;
    // Numeric availability belongs to the complete Condition, before every AND/OR/NOT.
    // Presence tests remain ordinary booleans and never require the Counter to exist.
    for step in &steps {
        if let Step::Rule {
            rule: Rule::Counter { counter_uid, .. },
            provenance,
            hint,
            ..
        } = step
            && context
                .subject
                .counters
                .as_ref()
                .is_none_or(|counters| !counters.contains_key(counter_uid))
        {
            return Ok(Observation {
                active: false,
                witness: Witness {
                    provenance: *provenance,
                    hint: *hint,
                },
            });
        }
    }
    evaluate_steps(&steps, context, explain)
}

fn admit_condition<'a>(
    root: &'a Value,
    context: &Evaluation<'_>,
) -> Result<Vec<Step<'a>>, EngineError> {
    enum Pending<'a> {
        Visit {
            node: &'a Value,
            inverted: bool,
            provenance: Provenance<'a>,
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
    let mut origin_prepared = false;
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
                .as_str()
                .ok_or_else(|| invalid_condition("Group UID is missing"))?;
            let children = node["children"]
                .as_array()
                .ok_or_else(|| invalid_condition("Group children are missing"))?;
            if children.is_empty() {
                return Err(condition_error(
                    context,
                    Provenance {
                        rule_set_uid: Some(uid),
                        rule_index: None,
                    },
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
            admit_rule(&rule, context, provenance, &mut origin_prepared)?;
            let hint = match node.get("hint") {
                None => None,
                Some(Value::String(hint)) => {
                    last_hint = Some(steps.len());
                    Some(hint.as_str())
                }
                _ => return Err(invalid_condition("Rule hint is invalid")),
            };
            steps.push(Step::Rule {
                rule,
                inverted,
                provenance,
                hint,
            });
        }
    }
    Ok(steps)
}

fn matches_selector(selector: &Selector, item: &RuntimeItem, config: &GameConfig) -> bool {
    match selector {
        Selector::Any => true,
        Selector::Item { item_uid } => *item_uid == item.item_uid,
        Selector::Group { group } => config
            .items
            .get(&item.item_uid)
            .expect("A pinned canonical Item retains its immutable definition")
            .groups
            .contains(group),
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
    for item in &context.facts.items {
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
    for item in &context.facts.items {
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
            CellExpectation::Occupied => true,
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

fn read_lighting(
    context: &Evaluation<'_>,
    provenance: Provenance<'_>,
) -> Result<crate::tile_lighting::TileLighting, EngineError> {
    crate::tile_lighting::read_tile_lighting(
        context.config,
        context.facts,
        context.context_runtime,
        context.origin,
    )
    .map_err(|error| match &error.kind {
        ErrorKind::Domain(domain)
            if matches!(domain.as_ref(), DomainError::LightingLocation { .. }) =>
        {
            condition_error(context, provenance, ConditionFailure::InvalidOrigin)
        }
        ErrorKind::Domain(_)
        | ErrorKind::InvalidMessage
        | ErrorKind::InvalidRuntime
        | ErrorKind::CheatsDisabled
        | ErrorKind::UnsupportedOperation => error,
    })
}

fn evaluate_rule(
    rule: &Rule,
    provenance: Provenance<'_>,
    context: &Evaluation<'_>,
) -> Result<bool, EngineError> {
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
                .space_uid_by_instance
                .get(&context.origin.space)
                == Some(space_uid)
        }
        Rule::Illumination { min, max } => {
            let lighting = read_lighting(context, provenance)?;
            min.is_none_or(|min| lighting.illuminance >= min)
                && max.is_none_or(|max| lighting.illuminance <= max)
        }
        Rule::AtmospherePhase {
            space,
            atmosphere_uid,
            phase_uid,
        } => {
            let space = match space {
                PhaseSpace::Origin => context.origin.space.clone(),
                PhaseSpace::Space { space_uid } => {
                    crate::resolve_space_instance::instance_id(space_uid, None)
                }
            };
            crate::atmosphere_observation::matches_phase(
                context.config,
                context.facts,
                context.context_runtime,
                &space,
                atmosphere_uid,
                phase_uid.as_deref(),
            )?
        }
    })
}

#[derive(Clone, Copy)]
struct Witness<'a> {
    provenance: Provenance<'a>,
    hint: Option<&'a str>,
}

struct Observation<'a> {
    active: bool,
    witness: Witness<'a>,
}

struct Frame<'a> {
    operator: Operator,
    end: usize,
    last_hint: Option<usize>,
    first: Option<Witness<'a>>,
    failure: Option<Witness<'a>>,
}

/// One cursor owns boolean short-circuiting and the authored witness through nested NOT.
/// Explanation may cross a silent AND blocker, but never a decided passing OR branch.
fn evaluate_steps<'a>(
    steps: &[Step<'a>],
    context: &Evaluation<'_>,
    explain: bool,
) -> Result<Observation<'a>, EngineError> {
    let mut groups = Vec::new();
    let mut cursor = 0;
    while let Some(step) = steps.get(cursor) {
        cursor += 1;
        let (mut active, mut witness) = match step {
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
                hint,
            } => (
                evaluate_rule(rule, *provenance, context)? != *inverted,
                Witness {
                    provenance: *provenance,
                    hint: *hint,
                },
            ),
        };
        while let Some(frame) = groups.last_mut() {
            frame.first.get_or_insert(witness);
            if !active
                && frame
                    .failure
                    .is_none_or(|failure| failure.hint.is_none() && witness.hint.is_some())
            {
                frame.failure = Some(witness);
            }
            let decided = match frame.operator {
                Operator::And => frame.failure.is_some_and(|failure| {
                    !explain
                        || failure.hint.is_some()
                        || frame.last_hint.is_none_or(|last| cursor > last)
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
