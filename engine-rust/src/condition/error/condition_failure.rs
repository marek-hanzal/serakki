#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ConditionFailure {
    MissingCondition,
    EmptyRuleset,
    MissingCounter { counter_uid: String },
    MissingGroup { group: String },
}
