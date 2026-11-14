use crate::counter::CounterNumber;
use crate::game_persistence::CheckpointState;
use crate::game_time::GameTime;
use crate::item_location::{BoardLocation, Position};
use crate::item_query::Selector;
use crate::runtime_item::RuntimeItem;

pub struct TableContext<'a> {
    pub definition_uid: &'a str,
    pub subject: &'a RuntimeItem,
    pub origin: &'a BoardLocation,
    pub placement_origin: &'a BoardLocation,
    pub context_runtime: &'a CheckpointState,
    pub interaction_target_id: Option<&'a str>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Placement {
    Drop,
    Random,
}

#[derive(Clone, Debug, PartialEq)]
pub enum DropDestination {
    Parent {
        origin_space: String,
    },
    Space {
        space_uid: String,
    },
    Previous {
        space: Option<String>,
    },
    Inventory {
        owner_item_id: String,
        space_uid: String,
        owner_is_self: bool,
    },
}

#[derive(Clone, Debug, PartialEq)]
pub struct DropTarget {
    pub space_uid: String,
    pub position: Position,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ResolvedItemDrop {
    pub item_uid: String,
    pub quantity: u64,
    pub placement: Placement,
    pub destination: Option<DropDestination>,
    pub target: Option<DropTarget>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ResolvedSelfDrop {
    pub owner_item_id: String,
    pub placement: Placement,
    pub destination: Option<DropDestination>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ResolvedMove {
    pub owner_item_id: String,
    pub owner_item_uid: String,
    pub target: Option<Selector>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ResolvedOrder {
    pub self_item_id: Option<String>,
    pub production_uid: String,
    pub candidates: Vec<RuntimeItem>,
    // Nested Self retains its pre-effect Space environment. Query uses the outer
    // condition snapshot instead; live input payment never changes either view.
    pub condition_context_runtime: Option<CheckpointState>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum ResolvedOutcome {
    CounterTransfer {
        owner_item_id: String,
        counter_uid: String,
    },
    Counter {
        item_id: String,
        item_uid: String,
        counter_uid: String,
        delta: CounterNumber,
    },
    Time(GameTime),
    Atmosphere {
        space: String,
        atmosphere_uid: String,
        duration: f64,
    },
    Playlist {
        playlist_uid: String,
    },
    Item(ResolvedItemDrop),
    SelfDrop(ResolvedSelfDrop),
    Move(ResolvedMove),
    Order(ResolvedOrder),
    Remove {
        owner_item_id: String,
    },
    Replace {
        owner_item_id: String,
        item_uid: String,
    },
    Space {
        space: String,
        space_uid: Option<String>,
    },
    Inventory {
        owner_item_id: String,
        space_uid: String,
    },
    SpaceReset {
        space: String,
        space_uid: String,
    },
}

#[derive(Clone)]
pub struct PreparedTable<'snapshot> {
    pub condition_snapshot: &'snapshot CheckpointState,
    pub origin: BoardLocation,
    pub placement_origin: BoardLocation,
    pub origin_item_id: String,
    pub outcomes: Vec<ResolvedOutcome>,
}
