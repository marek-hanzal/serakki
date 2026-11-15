use crate::engine_error::{DomainError, EngineError};
use crate::game_config::{GameConfig, ItemDefinition};
use crate::interaction_schema::{InteractionOn, InteractionRule};
use crate::item_query::Selector;
use crate::runtime_item::RuntimeItem;
use std::rc::Rc;

#[derive(Clone, Debug)]
pub struct SelectedInteraction {
    pub rule: Rc<InteractionRule>,
    pub index: usize,
}

#[derive(Clone, Debug)]
pub enum InteractionSelection {
    Selected(SelectedInteraction),
    NoMatchingRule,
}

fn matches(definition: &ItemDefinition, item_uid: &u32, selector: &Selector) -> bool {
    match selector {
        Selector::Any => true,
        Selector::Item { item_uid: expected } => expected == item_uid,
        Selector::Group { group_uid } => definition.groups.contains(group_uid),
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
                item_id: Some(source.id),
                item_uid: Some(source.item_uid),
            },
            "Interaction source definition is missing.",
        )
    })?;
    let target_definition = config.items.get(&target.item_uid).ok_or_else(|| {
        EngineError::domain(
            DomainError::ItemNotFound {
                item_id: Some(target.id),
                item_uid: Some(target.item_uid),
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
        for (index, rule) in definition.interactions.iter().enumerate() {
            if rule.on == on && matches(counterpart, counterpart_uid, &rule.selector) {
                return Ok(InteractionSelection::Selected(SelectedInteraction {
                    rule: Rc::clone(rule),
                    index,
                }));
            }
        }
    }
    Ok(InteractionSelection::NoMatchingRule)
}
