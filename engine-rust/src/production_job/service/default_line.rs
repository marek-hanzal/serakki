use crate::default_line_failure::DefaultLineFailure;
use crate::engine_error::{DomainError, EngineError};
use crate::game_config::{GameConfig, ItemDefinition};
use crate::game_persistence::CheckpointState;
use crate::game_runtime::RuntimeDraft;
use crate::production::ProductionLine;
use crate::runtime_item::RuntimeItem;

pub enum DefaultSelectionStatus {
    Changed,
    Unchanged,
    Stale,
}

pub struct DefaultSelectionChange {
    pub status: DefaultSelectionStatus,
    pub production_uid: Option<String>,
}

fn definition<'a>(
    config: &'a GameConfig,
    owner: &RuntimeItem,
) -> Result<&'a ItemDefinition, EngineError> {
    config.items.get(&owner.item_uid).ok_or_else(|| {
        EngineError::domain(
            DomainError::ItemNotFound {
                item_id: Some(owner.id.clone()),
                item_uid: Some(owner.item_uid.clone()),
            },
            "Production owner definition is missing.",
        )
    })
}

fn effective_line<'a>(
    state: &CheckpointState,
    owner: &RuntimeItem,
    definition: &'a ItemDefinition,
) -> Result<&'a ProductionLine, DefaultLineFailure> {
    let production = definition
        .production
        .as_ref()
        .filter(|production| !production.lines.is_empty())
        .ok_or(DefaultLineFailure::NoProduction)?;
    let override_uid = state
        .default_production_by_owner_item_id
        .as_ref()
        .and_then(|defaults| defaults.get(&owner.id));
    let uid = match override_uid {
        Some(Some(uid)) => uid.as_str(),
        Some(None) => return Err(DefaultLineFailure::Disabled),
        None => production
            .default_line_uid
            .as_deref()
            .ok_or(DefaultLineFailure::Unconfigured)?,
    };
    production
        .lines
        .iter()
        .find(|line| line.uid == uid)
        .ok_or_else(|| DefaultLineFailure::StaleRecipe {
            production_uid: uid.to_owned(),
        })
}

/// A present null override disables the authored fallback; an invalid override never rebases it.
pub fn read_default<'a>(
    config: &'a GameConfig,
    state: &CheckpointState,
    owner: &RuntimeItem,
) -> Result<&'a ProductionLine, EngineError> {
    effective_line(state, owner, definition(config, owner)?).map_err(|reason| {
        EngineError::domain(
            DomainError::DefaultLineUnavailable {
                owner_item_id: owner.id.clone(),
                reason,
            },
            "No effective Default Production is available.",
        )
    })
}

/// Manual default selection owns no Item revision, work cancellation or gameplay facts.
pub fn set_default(
    draft: &mut RuntimeDraft,
    owner_id: &str,
    production_uid: &str,
    selected: bool,
    config: &GameConfig,
) -> Result<DefaultSelectionChange, EngineError> {
    let owner = draft
        .state
        .items
        .iter()
        .find(|item| item.id == owner_id)
        .ok_or_else(|| {
            EngineError::domain(
                DomainError::ItemNotFound {
                    item_id: Some(owner_id.to_owned()),
                    item_uid: None,
                },
                "Production owner is missing.",
            )
        })?;
    let definition = definition(config, owner)?;
    let production = definition
        .production
        .as_ref()
        .filter(|production| !production.lines.is_empty())
        .ok_or_else(|| {
            EngineError::domain(
                DomainError::ItemNotFound {
                    item_id: Some(owner_id.to_owned()),
                    item_uid: Some(owner.item_uid.clone()),
                },
                "The Item owns no Production recipes.",
            )
        })?;
    let current = match effective_line(&draft.state, owner, definition) {
        Ok(line) => Some(line.uid.clone()),
        Err(
            DefaultLineFailure::NoProduction
            | DefaultLineFailure::Unconfigured
            | DefaultLineFailure::Disabled
            | DefaultLineFailure::StaleRecipe { .. },
        ) => None,
        Err(DefaultLineFailure::Hidden { .. }) => {
            unreachable!("Effective selection does not evaluate visibility")
        }
    };
    if !selected && current.as_deref() != Some(production_uid) {
        return Ok(DefaultSelectionChange {
            status: DefaultSelectionStatus::Stale,
            production_uid: current,
        });
    }
    if selected
        && !production
            .lines
            .iter()
            .any(|line| line.uid == production_uid)
    {
        return Err(EngineError::domain(
            DomainError::ProductionLineNotFound {
                item_id: owner_id.to_owned(),
                production_uid: production_uid.to_owned(),
            },
            "Production recipe is missing.",
        ));
    }
    let next = selected.then(|| production_uid.to_owned());
    let defaults = draft
        .state
        .default_production_by_owner_item_id
        .get_or_insert_default();
    if defaults.get(owner_id) == Some(&next) {
        return Ok(DefaultSelectionChange {
            status: DefaultSelectionStatus::Unchanged,
            production_uid: next,
        });
    }
    defaults.insert(owner_id.to_owned(), next.clone());
    Ok(DefaultSelectionChange {
        status: DefaultSelectionStatus::Changed,
        production_uid: next,
    })
}
