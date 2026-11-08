use serde::Deserialize;

use crate::item_location::BoardLocation;
use crate::item_reference::BoardItemReference;

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExactDropSource {
    pub item_id: String,
    pub revision: String,
    pub location: BoardLocation,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SemanticOccupant {
    pub item_id: String,
    pub item_uid: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExactOccupant {
    pub item_id: String,
    pub revision: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum DropTargetKind {
    Slot,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields, bound(deserialize = "T: Deserialize<'de>"))]
pub struct DropTarget<T> {
    pub kind: DropTargetKind,
    pub location: BoardLocation,
    #[serde(deserialize_with = "Option::deserialize")]
    pub occupant: Option<T>,
}

/// Active interactions capture this same command after resolving their private hold.
#[derive(Clone, Debug, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum DropCommand {
    Semantic {
        movement_hold_id: Option<String>,
        source: BoardItemReference,
        target: DropTarget<SemanticOccupant>,
    },
    Exact {
        movement_hold_id: Option<String>,
        source: ExactDropSource,
        target: DropTarget<ExactOccupant>,
    },
}

impl DropCommand {
    pub fn source_id(&self) -> &str {
        match self {
            Self::Semantic { source, .. } => &source.item_id,
            Self::Exact { source, .. } => &source.item_id,
        }
    }

    pub fn source_location(&self) -> &BoardLocation {
        match self {
            Self::Semantic { source, .. } => &source.location,
            Self::Exact { source, .. } => &source.location,
        }
    }

    pub fn target_id(&self) -> Option<&str> {
        match self {
            Self::Semantic { target, .. } => {
                target.occupant.as_ref().map(|item| item.item_id.as_str())
            }
            Self::Exact { target, .. } => {
                target.occupant.as_ref().map(|item| item.item_id.as_str())
            }
        }
    }

    pub fn target_location(&self) -> &BoardLocation {
        match self {
            Self::Semantic { target, .. } => &target.location,
            Self::Exact { target, .. } => &target.location,
        }
    }

    pub fn movement_hold_id(&self) -> Option<&str> {
        match self {
            Self::Semantic {
                movement_hold_id, ..
            }
            | Self::Exact {
                movement_hold_id, ..
            } => movement_hold_id.as_deref(),
        }
    }
}
