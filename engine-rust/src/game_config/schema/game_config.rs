use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Deserializer};
use serde_json::Value;
use std::rc::Rc;

use crate::board_geometry::BoardGeometry;
use crate::condition::{ConditionProgram, compile_condition};
use crate::counter::CounterDefinition;
use crate::engine_error::{EngineError, ErrorKind};
use crate::game_time::GameTime;
use crate::interaction_schema::InteractionRule;
use crate::item_location::Position;
use crate::outcome_program::OutputTable;
use crate::production::Production;
use crate::start_spec::StartSpec;

/// Authored references share the positive u32 definition namespace.
pub(crate) fn deserialize_author_uid<'de, D>(reader: D) -> Result<u32, D::Error>
where
    D: Deserializer<'de>,
{
    let value = u32::deserialize(reader)?;
    if value == 0 {
        return Err(serde::de::Error::custom(
            "Authored UID must be a positive u32 number.",
        ));
    }
    Ok(value)
}

/// Immutable functional definitions. Presentation metadata belongs only to the JS
/// project catalog; runtime execution never decodes JSON or interns authored text.
pub struct GameConfig {
    pub counter_uids: BTreeSet<u32>,
    pub group_uids: BTreeSet<u32>,
    pub items: BTreeMap<u32, ItemDefinition>,
    pub spaces: BTreeMap<u32, SpaceDefinition>,
    pub atmospheres: BTreeMap<u32, AtmosphereDefinition>,
    pub playlist_uids: BTreeSet<u32>,
    pub default_playlist_uid: Option<u32>,
    pub start: StartSpec,
}

pub struct ItemDefinition {
    pub groups: Vec<u32>,
    pub counters: Vec<CounterDefinition>,
    pub conditions: BTreeMap<u32, ConditionProgram>,
    pub production: Option<Production>,
    pub intervals: Vec<IntervalDefinition>,
    pub interactions: Vec<Rc<InteractionRule>>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IntervalDefinition {
    pub uid: u32,
    pub interval_ms: u64,
    pub available: Option<u32>,
    #[serde(flatten)]
    pub outcome: OutputTable,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InitialOccupant {
    pub item_uid: u32,
    #[serde(flatten)]
    pub position: Position,
}

pub struct SpaceDefinition {
    pub geometry: BoardGeometry,
    pub board: Vec<InitialOccupant>,
    pub atmosphere_uid: Option<u32>,
}

#[derive(Deserialize)]
pub struct AtmospherePhase {
    pub uid: u32,
    pub time: GameTime,
}

pub struct AtmosphereDefinition {
    pub phases: Vec<AtmospherePhase>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ConfigSource {
    counters: Vec<Identity>,
    groups: Vec<Identity>,
    start: StartSpec,
    items: BTreeMap<u32, ItemSource>,
    spaces: Vec<SpaceSource>,
    #[serde(default)]
    atmospheres: Vec<AtmosphereSource>,
    music: Option<MusicSource>,
}

#[derive(Deserialize)]
struct Identity {
    uid: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MusicSource {
    default_playlist_uid: Option<u32>,
    playlists: BTreeMap<u32, Value>,
}

#[derive(Deserialize)]
struct ConditionSource {
    uid: u32,
    root: Value,
}

#[derive(Deserialize)]
struct ItemSource {
    uid: u32,
    #[serde(default)]
    groups: Vec<u32>,
    #[serde(default)]
    counters: Vec<CounterDefinition>,
    #[serde(default)]
    conditions: Vec<ConditionSource>,
    production: Option<Production>,
    #[serde(default)]
    interval: Vec<IntervalDefinition>,
    #[serde(default)]
    interactions: Vec<InteractionRule>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SpaceSource {
    uid: u32,
    #[serde(flatten)]
    geometry: BoardGeometry,
    board: Vec<InitialOccupant>,
    atmosphere_uid: Option<u32>,
}

#[derive(Deserialize)]
struct Lighting {
    phases: Vec<AtmospherePhase>,
}

#[derive(Deserialize)]
struct AtmosphereSource {
    uid: u32,
    lighting: Option<Lighting>,
}

fn invalid(error: impl std::fmt::Display) -> EngineError {
    EngineError::new(ErrorKind::InvalidRuntime, error.to_string())
}

impl GameConfig {
    pub fn from_value(source: Value) -> Result<Self, EngineError> {
        // Construction checks numeric references without conflating Item Counter seeds
        // with owned definitions. Ownership uniqueness is admitted explicitly below.
        fn admit_ids(value: &Value) -> Result<(), EngineError> {
            match value {
                Value::Array(values) => {
                    for value in values {
                        admit_ids(value)?;
                    }
                }
                Value::Object(values) => {
                    for (key, value) in values {
                        if key == "uid" || key.ends_with("Uid") {
                            value
                                .as_u64()
                                .and_then(|uid| u32::try_from(uid).ok())
                                .filter(|uid| *uid != 0)
                                .ok_or_else(|| invalid("Authored UID must be in 1..UINT32_MAX."))?;
                        }
                        admit_ids(value)?;
                    }
                }
                Value::Null => {
                    return Err(invalid("Functional Config does not admit null values."));
                }
                Value::Bool(_) | Value::Number(_) | Value::String(_) => (),
            }
            Ok(())
        }
        admit_ids(&source)?;
        let source: ConfigSource = serde_json::from_value(source).map_err(invalid)?;
        let mut owned = BTreeSet::new();
        let mut own = |uid: u32| -> Result<(), EngineError> {
            if uid == 0 || !owned.insert(uid) {
                return Err(invalid(
                    "Owned authored UID is zero or duplicated across the project.",
                ));
            }
            Ok(())
        };
        for entry in source.counters.iter().chain(&source.groups) {
            own(entry.uid)?;
        }
        for space in &source.spaces {
            own(space.uid)?;
        }
        for atmosphere in &source.atmospheres {
            own(atmosphere.uid)?;
            if let Some(lighting) = &atmosphere.lighting {
                for phase in &lighting.phases {
                    own(phase.uid)?;
                }
            }
        }
        if let Some(music) = &source.music {
            for uid in music.playlists.keys() {
                own(*uid)?;
            }
        }
        for (uid, item) in &source.items {
            own(*uid)?;
            if let Some(production) = &item.production {
                for line in &production.lines {
                    own(line.uid)?;
                }
            }
            for interval in &item.interval {
                own(interval.uid)?;
            }
            for rule in &item.interactions {
                own(rule.uid)?;
            }
            for condition in &item.conditions {
                own(condition.uid)?;
                let mut nodes = vec![&condition.root];
                while let Some(node) = nodes.pop() {
                    if node["type"].as_str() == Some("group") {
                        let uid = node["uid"]
                            .as_u64()
                            .and_then(|value| u32::try_from(value).ok())
                            .ok_or_else(|| invalid("Condition group UID is missing."))?;
                        own(uid)?;
                        if let Some(children) = node["children"].as_array() {
                            nodes.extend(children);
                        }
                    }
                }
            }
        }
        let initial: BTreeSet<_> = source.start.initial_space_uids.iter().copied().collect();
        if initial.contains(&0)
            || initial.len() != source.start.initial_space_uids.len()
            || !initial.contains(&source.start.current_space_uid)
        {
            return Err(invalid(
                "Startup requires unique initial Spaces including currentSpaceUid.",
            ));
        }
        let mut items = BTreeMap::new();
        for (uid, item) in source.items {
            if item.groups.contains(&0) {
                return Err(invalid("Group references must be positive authored UIDs."));
            }
            if uid == 0 || uid != item.uid {
                return Err(invalid("Item catalog key must equal its numeric UID."));
            }
            if let Some(production) = &item.production {
                for line in &production.lines {
                    line.outcome.validate().map_err(invalid)?;
                }
            }
            for interval in &item.interval {
                if !(100..=9_007_199_254_740_991).contains(&interval.interval_ms) {
                    return Err(invalid("Interval period is outside its technical bounds."));
                }
                interval.outcome.validate().map_err(invalid)?;
            }
            for rule in &item.interactions {
                for branch in [&rule.dragged, &rule.receiver].into_iter().flatten() {
                    branch.outcome.validate().map_err(invalid)?;
                }
            }
            let conditions = item
                .conditions
                .into_iter()
                .map(|condition| Ok((condition.uid, compile_condition(&condition.root)?)))
                .collect::<Result<_, EngineError>>()?;
            items.insert(
                uid,
                ItemDefinition {
                    groups: item.groups,
                    counters: item.counters,
                    conditions,
                    production: item.production,
                    intervals: item.interval,
                    interactions: item.interactions.into_iter().map(Rc::new).collect(),
                },
            );
        }
        let mut spaces = BTreeMap::new();
        for space in source.spaces {
            if !(1..=64).contains(&space.geometry.width)
                || !(1..=64).contains(&space.geometry.height)
            {
                return Err(invalid("Board dimensions must be in 1..64."));
            }
            spaces.insert(
                space.uid,
                SpaceDefinition {
                    geometry: space.geometry,
                    board: space.board,
                    atmosphere_uid: space.atmosphere_uid,
                },
            );
        }
        let atmospheres = source
            .atmospheres
            .into_iter()
            .map(|atmosphere| {
                (
                    atmosphere.uid,
                    AtmosphereDefinition {
                        phases: atmosphere
                            .lighting
                            .map_or_else(Vec::new, |lighting| lighting.phases),
                    },
                )
            })
            .collect();
        Ok(Self {
            counter_uids: source.counters.into_iter().map(|entry| entry.uid).collect(),
            group_uids: source.groups.into_iter().map(|entry| entry.uid).collect(),
            default_playlist_uid: source
                .music
                .as_ref()
                .and_then(|music| music.default_playlist_uid),
            playlist_uids: source
                .music
                .map_or_else(BTreeSet::new, |music| music.playlists.into_keys().collect()),
            start: source.start,
            items,
            spaces,
            atmospheres,
        })
    }
}
