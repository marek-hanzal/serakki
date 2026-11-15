use serde::Deserialize;

use crate::item_location::BoardLocation;
use crate::item_reference::BoardItemReference;

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExactDropSource {
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    pub item_id: u64,
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    pub revision: u64,
    pub location: BoardLocation,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SemanticOccupant {
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    pub item_id: u64,
    #[serde(deserialize_with = "crate::game_config::deserialize_author_uid")]
    pub item_uid: u32,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExactOccupant {
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    pub item_id: u64,
    #[serde(deserialize_with = "crate::runtime_identity::deserialize_runtime_id")]
    pub revision: u64,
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
        #[serde(
            default,
            deserialize_with = "crate::runtime_identity::deserialize_optional_runtime_id"
        )]
        item_hold_id: Option<u64>,
        source: BoardItemReference,
        target: DropTarget<SemanticOccupant>,
    },
    Exact {
        #[serde(
            default,
            deserialize_with = "crate::runtime_identity::deserialize_optional_runtime_id"
        )]
        item_hold_id: Option<u64>,
        source: ExactDropSource,
        target: DropTarget<ExactOccupant>,
    },
}

impl DropCommand {
    pub fn source_id(&self) -> &u64 {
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

    pub fn target_id(&self) -> Option<&u64> {
        match self {
            Self::Semantic { target, .. } => target.occupant.as_ref().map(|item| &item.item_id),
            Self::Exact { target, .. } => target.occupant.as_ref().map(|item| &item.item_id),
        }
    }

    pub fn target_location(&self) -> &BoardLocation {
        match self {
            Self::Semantic { target, .. } => &target.location,
            Self::Exact { target, .. } => &target.location,
        }
    }

    pub fn item_hold_id(&self) -> Option<&u64> {
        match self {
            Self::Semantic { item_hold_id, .. } | Self::Exact { item_hold_id, .. } => {
                item_hold_id.as_ref()
            }
        }
    }
}
