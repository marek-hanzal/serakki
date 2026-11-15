use crate::counter::CounterNumber;
use crate::game_persistence::CheckpointState;
use crate::game_time::GameTime;
use crate::item_location::{BoardLocation, Position};
use crate::item_query::Selector;
use crate::runtime_item::RuntimeItem;

pub struct TableContext<'a> {
    pub definition_uid: &'a u32,
    pub subject: &'a RuntimeItem,
    pub origin: &'a BoardLocation,
    pub placement_origin: &'a BoardLocation,
    pub context_runtime: &'a CheckpointState,
    pub interaction_target_id: Option<&'a u64>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Placement {
    Drop,
    Random,
}

#[derive(Clone, Debug, PartialEq)]
pub enum DropDestination {
    Parent {
        origin_space: u64,
    },
    Space {
        space_uid: u32,
    },
    Previous {
        space: Option<u64>,
    },
    Inventory {
        owner_item_id: u64,
        space_uid: u32,
        owner_is_self: bool,
    },
}

#[derive(Clone, Debug, PartialEq)]
pub struct DropTarget {
    pub space_uid: u32,
    pub position: Position,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ResolvedItemDrop {
    pub item_uid: u32,
    pub quantity: u64,
    pub placement: Placement,
    pub destination: Option<DropDestination>,
    pub target: Option<DropTarget>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ResolvedSelfDrop {
    pub owner_item_id: u64,
    pub placement: Placement,
    pub destination: Option<DropDestination>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ResolvedMove {
    pub owner_item_id: u64,
    pub owner_item_uid: u32,
    pub target: Option<Selector>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ResolvedOrder {
    pub self_item_id: Option<u64>,
    pub production_uid: u32,
    pub candidates: Vec<RuntimeItem>,
    // Nested Self retains its pre-effect Space environment. Query uses the outer
    // condition snapshot instead; live input payment never changes either view.
    pub condition_context_runtime: Option<CheckpointState>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum ResolvedOutcome {
    CounterTransfer {
        owner_item_id: u64,
        counter_uid: u32,
    },
    Counter {
        item_id: u64,
        item_uid: u32,
        counter_uid: u32,
        delta: CounterNumber,
    },
    Time(GameTime),
    Atmosphere {
        space: u64,
        atmosphere_uid: u32,
        duration: f64,
    },
    Playlist {
        playlist_uid: u32,
    },
    Item(ResolvedItemDrop),
    SelfDrop(ResolvedSelfDrop),
    Move(ResolvedMove),
    Order(ResolvedOrder),
    Remove {
        owner_item_id: u64,
    },
    Replace {
        owner_item_id: u64,
        item_uid: u32,
    },
    Space {
        space: u64,
        space_uid: Option<u32>,
    },
    Inventory {
        owner_item_id: u64,
        space_uid: u32,
    },
    SpaceReset {
        space: u64,
        space_uid: u32,
        target_space_uid: Option<u32>,
    },
}

#[derive(Clone)]
pub struct PreparedTable<'snapshot> {
    pub condition_snapshot: &'snapshot CheckpointState,
    pub origin: BoardLocation,
    pub placement_origin: BoardLocation,
    pub origin_item_id: u64,
    pub outcomes: Vec<ResolvedOutcome>,
}
