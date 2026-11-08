use crate::engine_error::{DomainError, EngineError, ErrorKind};
use crate::game_config::{GameConfig, ItemDefinition};
use crate::interaction_schema::{InteractionOn, InteractionRule};
use crate::item_query::Selector;
use crate::runtime_item::RuntimeItem;

#[derive(Clone, Debug)]
pub struct SelectedInteraction {
    pub rule: InteractionRule,
    pub index: usize,
}

#[derive(Clone, Debug)]
pub enum InteractionSelection {
    Selected(SelectedInteraction),
    NoMatchingRule,
}

fn matches(definition: &ItemDefinition, item_uid: &str, selector: &Selector) -> bool {
    match selector {
        Selector::Any => true,
        Selector::Item { item_uid: expected } => expected == item_uid,
        Selector::Group { group } => definition.groups.contains(group),
    }
}

/// Selector choice ignores readiness: the first Apply shadows every Receive, including
/// when that exact selected action will later reject. Callers never probe alternatives.
pub fn select(
    source: &RuntimeItem,
    target: &RuntimeItem,
    config: &GameConfig,
) -> Result<InteractionSelection, EngineError> {
    let source_definition = config.items.get(&source.item_uid).ok_or_else(|| {
        EngineError::domain(
            DomainError::ItemNotFound {
                item_id: Some(source.id.clone()),
                item_uid: Some(source.item_uid.clone()),
            },
            "Interaction source definition is missing.",
        )
    })?;
    let target_definition = config.items.get(&target.item_uid).ok_or_else(|| {
        EngineError::domain(
            DomainError::ItemNotFound {
                item_id: Some(target.id.clone()),
                item_uid: Some(target.item_uid.clone()),
            },
            "Interaction target definition is missing.",
        )
    })?;
    for (definition, counterpart, counterpart_uid, on) in [
        (
            source_definition,
            target_definition,
            &target.item_uid,
            InteractionOn::Apply,
        ),
        (
            target_definition,
            source_definition,
            &source.item_uid,
            InteractionOn::Receive,
        ),
    ] {
        let Some(rules) = definition.source.get("interactions") else {
            continue;
        };
        let rules = rules.as_array().ok_or_else(|| {
            EngineError::new(
                ErrorKind::InvalidRuntime,
                "Interaction definitions must be an array.",
            )
        })?;
        for (index, rule) in rules.iter().enumerate() {
            let rule: InteractionRule = serde_json::from_value(rule.clone())
                .map_err(|error| EngineError::new(ErrorKind::InvalidRuntime, error.to_string()))?;
            if rule.on == on && matches(counterpart, counterpart_uid, &rule.selector) {
                return Ok(InteractionSelection::Selected(SelectedInteraction {
                    rule,
                    index,
                }));
            }
        }
    }
    Ok(InteractionSelection::NoMatchingRule)
}

/// Causal visits qualify the authored rule on its captured definition owner, not a successor.
pub fn visit_key(
    source: &RuntimeItem,
    target: &RuntimeItem,
    selected: &SelectedInteraction,
) -> String {
    format!(
        "{}:{}:{}:{}:{}:{}",
        source.id,
        source.item_uid,
        target.id,
        target.item_uid,
        if selected.rule.on == InteractionOn::Receive {
            "receiver"
        } else {
            "source"
        },
        selected.index
    )
}
