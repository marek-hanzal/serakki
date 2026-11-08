#[derive(Clone, Debug, PartialEq, Eq)]
pub enum DefaultLineFailure {
    NoProduction,
    Unconfigured,
    Disabled,
    StaleRecipe {
        production_uid: String,
    },
    Hidden {
        production_uid: String,
        condition_uid: String,
    },
}
