use serde::Serialize;

use crate::interaction_schema::InteractionOn;
use crate::item_location::BoardLocation;
use crate::runtime_item::RuntimeItem;

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum DropRejectedReason {
    Occupied,
    Blocked,
    StaleSource,
    StaleTarget,
    InvalidTarget,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum DropIgnoredReason {
    SameLocation,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MovedActor {
    pub item_id: u64,
    pub revision: u64,
    pub previous_location: BoardLocation,
    pub location: BoardLocation,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrentActor {
    pub item_id: u64,
    pub item_uid: u32,
    pub revision: u64,
    pub location: BoardLocation,
}

impl From<&RuntimeItem> for CurrentActor {
    fn from(item: &RuntimeItem) -> Self {
        Self {
            item_id: item.id,
            item_uid: item.item_uid,
            revision: item.revision,
            location: item.location.clone(),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InteractedActor {
    pub item_id: u64,
    pub previous_revision: u64,
    pub previous_location: BoardLocation,
    pub current: Option<CurrentActor>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InteractedTarget {
    #[serde(flatten)]
    pub actor: InteractedActor,
    pub item_uid: u32,
}

/// Exact operation values are independent of coalesced state and gameplay events.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum DropResult {
    Move {
        #[serde(flatten)]
        actor: MovedActor,
    },
    Swap {
        source: MovedActor,
        target: MovedActor,
    },
    Interaction {
        interaction_uid: u32,
        on: InteractionOn,
        source: InteractedActor,
        target: InteractedTarget,
    },
    Ignored {
        reason: DropIgnoredReason,
        item_id: u64,
        location: BoardLocation,
    },
    Reject {
        reason: DropRejectedReason,
        item_id: u64,
        #[serde(skip_serializing_if = "Option::is_none")]
        target_item_id: Option<u64>,
    },
}
