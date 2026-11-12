use std::collections::{BTreeMap, BTreeSet};

use serde::Deserialize;
use serde_json::Value;

use crate::counter::CounterDefinition;
use crate::engine_error::{EngineError, ErrorKind};
use crate::production::Production;

/// One immutable TS-admitted Config. Unported authored values remain in the exact source.
pub struct GameConfig {
    pub counter_uids: BTreeSet<String>,
    pub group_uids: BTreeSet<String>,
    pub items: BTreeMap<String, ItemDefinition>,
    pub spaces: BTreeMap<String, Value>,
    pub atmospheres: BTreeMap<String, Value>,
    pub home_instance: String,
    pub playlist_uids: BTreeSet<String>,
    pub default_playlist_uid: Option<String>,
}

pub struct ItemDefinition {
    pub source: Value,
    pub groups: Vec<String>,
    pub counters: Vec<CounterDefinition>,
    pub production: Option<Production>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Start {
    current_space_uid: String,
}

#[derive(Deserialize)]
struct ConfigSource {
    counters: Vec<CounterIdentity>,
    groups: Vec<GroupIdentity>,
    start: Start,
    items: BTreeMap<String, Value>,
    spaces: Vec<Value>,
    #[serde(default)]
    atmospheres: Vec<Value>,
    music: Option<MusicSource>,
}

#[derive(Deserialize)]
struct GroupIdentity {
    uid: String,
}

#[derive(Deserialize)]
struct CounterIdentity {
    uid: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MusicSource {
    default_playlist_uid: Option<String>,
    playlists: BTreeMap<String, Value>,
}

#[derive(Deserialize)]
struct ItemFields {
    #[serde(default)]
    groups: Vec<String>,
    #[serde(default)]
    counters: Vec<CounterDefinition>,
    production: Option<Production>,
}

impl GameConfig {
    pub fn from_value(source: Value) -> Result<Self, EngineError> {
        let source: ConfigSource = serde_json::from_value(source)
            .map_err(|error| EngineError::new(ErrorKind::InvalidRuntime, error.to_string()))?;
        let items = source
            .items
            .into_iter()
            .map(|(uid, source)| {
                let fields: ItemFields =
                    serde_json::from_value(source.clone()).map_err(|error| {
                        EngineError::new(ErrorKind::InvalidRuntime, error.to_string())
                    })?;
                Ok((
                    uid,
                    ItemDefinition {
                        source,
                        groups: fields.groups,
                        counters: fields.counters,
                        production: fields.production,
                    },
                ))
            })
            .collect::<Result<_, EngineError>>()?;
        let spaces = source
            .spaces
            .into_iter()
            .map(|space| {
                let uid = space["uid"]
                    .as_str()
                    .ok_or_else(|| {
                        EngineError::new(
                            ErrorKind::InvalidRuntime,
                            "Space definition UID is missing.",
                        )
                    })?
                    .to_owned();
                Ok((uid, space))
            })
            .collect::<Result<_, EngineError>>()?;
        Ok(Self {
            group_uids: source.groups.into_iter().map(|group| group.uid).collect(),
            counter_uids: source
                .counters
                .into_iter()
                .map(|counter| counter.uid)
                .collect(),
            default_playlist_uid: source
                .music
                .as_ref()
                .and_then(|music| music.default_playlist_uid.clone()),
            playlist_uids: source
                .music
                .map_or_else(BTreeSet::new, |music| music.playlists.into_keys().collect()),
            items,
            spaces,
            atmospheres: source
                .atmospheres
                .into_iter()
                .map(|value| {
                    let uid = value["uid"]
                        .as_str()
                        .ok_or_else(|| {
                            EngineError::new(
                                ErrorKind::InvalidRuntime,
                                "Atmosphere UID is missing.",
                            )
                        })?
                        .to_owned();
                    Ok((uid, value))
                })
                .collect::<Result<_, EngineError>>()?,
            home_instance: serde_json::to_string(&["global", &source.start.current_space_uid])
                .expect("String arrays serialize"),
        })
    }
}
