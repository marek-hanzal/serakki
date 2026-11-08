#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ActionLineFailure {
    NoProduction,
    AmbiguousProduction,
    Hidden {
        production_uid: String,
        condition_uid: String,
    },
}
