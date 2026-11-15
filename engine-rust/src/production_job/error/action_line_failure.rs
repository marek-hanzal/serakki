#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ActionLineFailure {
    NoProduction,
    AmbiguousProduction,
    Hidden {
        production_uid: u32,
        condition_uid: u32,
    },
}
