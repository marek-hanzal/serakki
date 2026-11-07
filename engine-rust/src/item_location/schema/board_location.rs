use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Position {
    pub x: u64,
    pub y: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct BoardLocation {
    pub scope: BoardScope,
    pub space: String,
    pub position: Position,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum BoardScope {
    #[serde(rename = "board")]
    Board,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Distance {
    Any,
    #[serde(rename = "self")]
    SelfOnly,
    Close,
    NearClose,
    Near,
    Far,
}

impl Distance {
    pub fn matches(&self, origin: &BoardLocation, candidate: &BoardLocation) -> bool {
        if origin.space != candidate.space {
            return false;
        }
        let distance = origin
            .position
            .x
            .abs_diff(candidate.position.x)
            .max(origin.position.y.abs_diff(candidate.position.y));
        match self {
            Self::Any => true,
            Self::SelfOnly => distance == 0,
            Self::Close => distance == 1,
            Self::NearClose => (1..=2).contains(&distance),
            Self::Near => distance == 2,
            Self::Far => distance > 0,
        }
    }
}
