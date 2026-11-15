use crate::counter::CounterNumber;
use crate::game_time::GameTime;
use crate::item_location::{Distance, Position};
use crate::item_query::Selector;
use serde::Deserialize;

#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
pub enum OutputTable {
    Sequence { outcome: Vec<OutcomeEntry> },
    Roll { roll: Vec<ChanceRoll> },
    RollSet { sets: Vec<WeightedGroup> },
}

#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
pub enum OutputGroup {
    Sequence { outcome: Vec<OutcomeEntry> },
    Roll { roll: Vec<ChanceRoll> },
}

#[derive(Clone, Debug, Deserialize)]
pub struct WeightedGroup {
    pub weight: f64,
    pub available: Option<u32>,
    #[serde(flatten)]
    pub group: OutputGroup,
}

#[derive(Clone, Debug, Deserialize)]
pub struct ChanceRoll {
    pub chance: f64,
    pub outcome: Vec<OutcomeEntry>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct OutcomeEntry {
    pub available: Option<u32>,
    #[serde(flatten)]
    pub outcome: Outcome,
}

#[derive(Clone, Debug, Deserialize)]
pub struct Quantity {
    pub min: u64,
    pub max: u64,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Placement {
    #[default]
    Drop,
    Random,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum OrderTarget {
    #[serde(rename = "self")]
    SelfOnly,
    Query {
        item_uid: u32,
        distance: Distance,
    },
}

#[derive(Clone, Debug, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum NamedDestination {
    Parent,
    Space {
        space_uid: u32,
    },
    Inventory {
        space_uid: u32,
        owner: InventoryOwner,
    },
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum InventoryOwner {
    #[serde(rename = "self")]
    SelfOnly,
    InteractionTarget,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Destination {
    Previous,
    #[serde(untagged)]
    Named(NamedDestination),
}

#[derive(Clone, Debug, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum NamedSpace {
    Space { space_uid: u32 },
    Inventory { space_uid: u32 },
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SpaceTarget {
    Previous,
    #[serde(untagged)]
    Named(NamedSpace),
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DropTarget {
    pub space_uid: u32,
    #[serde(flatten)]
    pub position: Position,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(
    tag = "subject",
    rename_all = "lowercase",
    rename_all_fields = "camelCase"
)]
pub enum DropSubject {
    #[serde(rename = "self")]
    SelfOnly,
    Item {
        item_uid: u32,
        quantity: Quantity,
        target: Option<DropTarget>,
    },
}

#[derive(Clone, Debug, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum Outcome {
    CounterTransfer {
        counter_uid: u32,
    },
    Counter {
        counter_uid: u32,
        delta: CounterNumber,
    },
    Time {
        time: GameTime,
    },
    Atmosphere {
        atmosphere_uid: u32,
        duration: f64,
    },
    Playlist {
        playlist_uid: u32,
    },
    Remove,
    Replace {
        item_uid: u32,
    },
    Move {
        target: Option<Selector>,
    },
    Order {
        production_uid: u32,
        target: OrderTarget,
    },
    Item {
        #[serde(flatten)]
        subject: DropSubject,
        #[serde(default)]
        placement: Placement,
        destination: Option<Destination>,
    },
    Space {
        space: SpaceTarget,
    },
    SpaceReset {
        target_space_uid: Option<u32>,
        space_uid: u32,
    },
}

impl OutputTable {
    /// Cold immutable preparation rejects impossible ranges before any world write.
    pub fn validate(&self) -> Result<(), &'static str> {
        fn leaves(entries: &[OutcomeEntry]) -> Result<(), &'static str> {
            for entry in entries {
                if let Outcome::Item {
                    subject: DropSubject::Item { quantity, .. },
                    ..
                } = &entry.outcome
                    && (quantity.min == 0
                        || quantity.min > quantity.max
                        || quantity.max > 9_007_199_254_740_991)
                {
                    return Err("Drop quantity range is invalid.");
                }
            }
            Ok(())
        }
        fn rolls(values: &[ChanceRoll]) -> Result<(), &'static str> {
            for value in values {
                if !value.chance.is_finite() || !(0.0..=1.0).contains(&value.chance) {
                    return Err("Chance is invalid.");
                }
                leaves(&value.outcome)?;
            }
            Ok(())
        }
        match self {
            Self::Sequence { outcome } => leaves(outcome),
            Self::Roll { roll } => rolls(roll),
            Self::RollSet { sets } => {
                let mut total = 0.0;
                for set in sets {
                    if !set.weight.is_finite() || set.weight < 1.0 || set.weight.fract() != 0.0 {
                        return Err("Weighted group is invalid.");
                    }
                    total += set.weight;
                    match &set.group {
                        OutputGroup::Sequence { outcome } => leaves(outcome)?,
                        OutputGroup::Roll { roll } => rolls(roll)?,
                    }
                }
                if !total.is_finite() {
                    return Err("Maximum total weight must be finite.");
                }
                Ok(())
            }
        }
    }
}
